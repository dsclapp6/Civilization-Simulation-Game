// Matters in your charge (civilization pass): whoever has people and land in their charge has a round of things to see to,
// and what is not seen to goes wrong. The head of a household and the lord of a manor get them; a child or a hand does not.
//
//   fields   weekly, while a crop stands: weeding and the fences. The head works the strips (three bouts) or sends a grown
//            member; the lord orders the boon-work through his reeve (a penny for every two demesne strips). Left undone at
//            the holy day the weeds choke the crop: the yield falls by almost half, and a second week of neglect kills it.
//            A dead crop is a hungry winter: the stores are not filled, the household must buy bread, and hunger comes.
//   noon     each working day: the noon meal and the ale go out to the hands in the field (from the household's stores).
//            Missed, the hands knock off hungry and dry: they think less of you and the work on the crop is poorer.
//   arms     weekly, for men of arms and lords: the blade goes to the grindstone (yourself, steady-handed, or the smith for
//            a penny). Left, rust and use take the edge off it (sim/edge.ts): a blunt blade bites less in a fight.
//   seisin   when land comes into your hands: hear its reeve on the state of the place ("!" over him) …
//   petition … and its tenants come with their asks ("!" over each): grant one (it costs) or refuse it (they remember).
//            Left unheard, both cost their good opinion.
//
// Each matter is an objective of source 'charge' (the tracker, the journal, the beacon and the "!" over the person to see
// come with it). The `charge` action provider offers the matter's verb on that person; doing it finishes the matter.
// What neglect does is applied when the matter lapses (`chargeFinished`). Deterministic: picks are hashes, nothing random.
import { hash01 } from '../../core/math';
import type { ActionOption, ActionOutcome, ActionProvider, TargetRef } from '../actions';
import { dayOfWeek, isHolyDay } from '../calendar';
import { EDGE_KEY, edgeOf, edgeWord, setEdge } from '../edge';
import { FARM_KEY, extraOf, farmOf } from '../farming';
import { formatMoney } from '../money';
import type { Household, Person, PersonId, StripState } from '../state';
import type { NewObjective, Obj, ObjRec } from './core';
import { managesRealm } from './duties';
import { awayFromHome, personTarget, stripPhrase, stripTarget } from './places';
import { residentWith } from './roles';

export type ChargeKind = 'fields' | 'noon' | 'arms' | 'seisin' | 'petition' | 'rescue';

const ARMS = new Set(['knight', 'squire', 'man_at_arms', 'soldier', 'sergeant', 'archer', 'crossbowman', 'lord', 'noble']);
const GROWING = new Set(['sown', 'growing']);
/** Yield left after one week of weeds; a second week kills the crop. */
export const NEGLECT_YIELD = 0.55;
export const DEAD_YIELD = 0.05;
/** Care a crop loses when the hands go without their noon meal. */
export const NOON_CARE_LOSS = 0.08;
/** Edge lost each week to rust and wear, and more when the blade is left past the holy day. */
export const EDGE_WEEKLY_WEAR = 0.1;
export const EDGE_NEGLECT_WEAR = 0.15;
/** The noon meal: rations per hand, gallons of ale per hand. */
const NOON_RATION = 0.4;
const NOON_ALE = 0.25;
/** What the foods of a larder are worth in rations (diet.ts, rounded). */
const LARDER: ReadonlyArray<readonly [string, number]> = [
  ['bread', 0.7], ['cheese', 0.8], ['pottage', 0.6], ['porridge', 0.45], ['wheat', 3.6], ['rye', 3.6], ['barley', 3.2], ['oats', 2.4], ['peas', 3.4], ['beans', 3.4],
];

interface ChargeData { kind: ChargeKind; who: PersonId; sid: number; cost: number; hands?: number; ask?: string; [k: string]: number | string | undefined }

const weekOf = (day: number): number => Math.floor(day / 4);
const weekStart = (day: number): number => weekOf(day) * 4;

function dataOf(o: ObjRec): ChargeData { return o.data as unknown as ChargeData; }

// ---------------------------------------------------------------------------------------------
// Who is in whose charge
// ---------------------------------------------------------------------------------------------

/** The settlements whose land the player holds (the realm's view, else the manors and towns of their titles). */
export function heldSettlements(O: Obj, me: Person): number[] {
  const v = O.sim.services.realm?.view(me.id);
  if (v && v.settlements.length) return [...v.settlements];
  const out: number[] = [];
  for (const t of O.state.titlesHeldBy(me.id)) if ((t.kind === 'manor' || t.kind === 'town') && O.settlementById.has(t.place)) out.push(t.place);
  return out;
}

/** The household the player heads, with somebody in it besides them. */
function headedHousehold(O: Obj, me: Person): Household | undefined {
  const hh = O.state.households.get(me.household);
  if (!hh || hh.head !== me.id) return undefined;
  return hh.members.some((id) => id !== me.id && grown(O, id, 12)) ? hh : undefined;
}

function grown(O: Obj, id: PersonId, age: number): Person | undefined {
  const p = O.state.persons.get(id);
  return p && !p.death && O.age(p) >= age ? p : undefined;
}

/** The household members (not the player) old enough to work, oldest first. */
function hands(O: Obj, me: Person, hh: Household, age = 14): Person[] {
  return hh.members.filter((id) => id !== me.id).map((id) => grown(O, id, age)).filter((p): p is Person => !!p).sort((a, b) => a.birthDay - b.birthDay || a.id - b.id);
}

/** Whom the lord speaks to about a place: its steward or bailiff, else the senior farmer (the reeve the tenants chose). */
export function reeveOf(O: Obj, sid: number): Person | undefined {
  let best: Person | undefined;
  for (const p of O.state.residentsOf(sid)) {
    if (p.death || p.id === O.playerId || O.age(p) < 20) continue;
    const rank = p.career === 'steward' || p.career === 'bailiff' ? 0 : p.career === 'yeoman' ? 1 : p.career === 'farmer' ? 2 : 3;
    if (!best) { best = p; continue; }
    const br = best.career === 'steward' || best.career === 'bailiff' ? 0 : best.career === 'yeoman' ? 1 : best.career === 'farmer' ? 2 : 3;
    if (rank < br || (rank === br && (p.birthDay < best.birthDay || (p.birthDay === best.birthDay && p.id < best.id)))) best = p;
  }
  return best;
}

/** Who sends the meal out: the cook or a servant of the house, else the spouse, else the eldest woman, else any grown member. */
function cookOf(O: Obj, me: Person, hh: Household): Person | undefined {
  const members = hh.members.map((id) => grown(O, id, 12)).filter((p): p is Person => !!p && p.id !== me.id);
  return members.find((p) => p.career === 'cook') ?? members.find((p) => p.career === 'servant')
    ?? members.find((p) => p.id === me.spouse) ?? members.filter((p) => p.sex === 'f').sort((a, b) => a.birthDay - b.birthDay)[0] ?? members[0];
}

function stripsIn(O: Obj, sid: number, holder: number): StripState[] {
  const s = O.settlementById.get(sid);
  if (!s) return [];
  const out: StripState[] = [];
  for (const id of s.strips) {
    const st = O.state.strips.get(id);
    if (st && st.holder === holder) out.push(st);
  }
  return out;
}

function householdStrips(O: Obj, hh: Household): StripState[] { return stripsIn(O, hh.settlement, hh.id); }

// ---------------------------------------------------------------------------------------------
// Making the matters
// ---------------------------------------------------------------------------------------------

function base(O: Obj, kind: ChargeKind, key: string, title: string, why: string, due: number, data: ChargeData, giver?: Person): Omit<NewObjective, 'steps'> {
  const spec: Omit<NewObjective, 'steps'> = { source: 'charge', key, title, why, dueDay: due, data: data as unknown as Record<string, number | string> };
  if (giver) spec.giver = giver.id;
  void O; void kind;
  return spec;
}

const act = (ids: string[], need: number, at?: Person): NewObjective['steps'][number]['m'] => (at ? { k: 'act', ids, need, at: { kind: 'person', id: at.id } } : { k: 'act', ids, need });

/** The week's fields: one matter for the household's own strips, one for each held place's demesne (three at most). */
function makeFields(O: Obj, me: Person, lord: boolean, hh: Household | undefined): number {
  const wk = weekOf(O.dayNo);
  const due = O.sunrise(weekStart(O.dayNo) + 3);
  let n = 0;
  if (hh && !lord) {
    const strips = householdStrips(O, hh).filter((s) => GROWING.has(s.state));
    if (strips.length) {
      const hand = hands(O, me, hh)[0];
      const ph = stripPhrase(O, strips[0].id);
      const title = `See the crops weeded (${strips.length} strip${strips.length > 1 ? 's' : ''})`;
      const why = `Weeds choke a crop left alone: a week untended costs almost half the harvest, two kill it, and a dead crop is a hungry winter.`;
      const spec: NewObjective = {
        ...base(O, 'fields', `charge:fields:${wk}:hh`, title, why, due, { kind: 'fields', who: hand?.id ?? 0, sid: hh.settlement, cost: 0 }, hand),
        steps: [{
          text: hand ? `Weed the strips yourself (3 bouts), or send ${hand.first} to do it` : `Weed ${ph.phrase} (3 bouts of work)`,
          hint: 'Before the holy day', target: hand ? personTarget(O, hand) : stripTarget(O, strips[0].id), m: act(['farm.*', 'charge.fields'], 3), goal: 3,
        }],
      };
      if (O.add(spec)) n++;
    }
  }
  if (lord) {
    const seat = me.settlement;
    const held = heldSettlements(O, me).sort((a, b) => (a === seat ? -1 : b === seat ? 1 : a - b)).slice(0, 3);
    for (const sid of held) {
      const strips = stripsIn(O, sid, 0).filter((s) => GROWING.has(s.state));
      const reeve = reeveOf(O, sid);
      if (!strips.length || !reeve) continue;
      const name = O.settlementById.get(sid)?.name ?? 'the manor';
      const cost = Math.max(1, Math.ceil(strips.length / 2));
      const spec: NewObjective = {
        ...base(O, 'fields', `charge:fields:${wk}:${sid}`, `The demesne of ${name}: order the boon-work`, `${strips.length} demesne strips stand in crop. Unweeded past the holy day they lose half their yield; two weeks and the crop is dead.`, due,
          { kind: 'fields', who: reeve.id, sid, cost }, reeve),
        steps: [{ text: `Tell ${reeve.first}, the reeve, to put the hands on the demesne (${formatMoney(cost)})`, hint: 'Before the holy day', target: personTarget(O, reeve), m: act(['charge.fields'], 1, reeve) }],
      };
      if (O.add(spec)) n++;
    }
  }
  return n;
}

/** Today's noon meal for the hands in the field. */
function makeNoon(O: Obj, me: Person, lord: boolean, hh: Household | undefined): number {
  const house = O.state.households.get(me.household);
  if (!house) return 0;
  let count = 0;
  if (lord) {
    const demesne = stripsIn(O, me.settlement, 0).filter((s) => s.state !== 'fallow' && s.state !== 'bare').length;
    if (demesne > 0) count = Math.max(3, Math.min(10, Math.round(demesne / 2)));
  } else if (hh) {
    count = hands(O, me, hh).length;
    if (!householdStrips(O, hh).some((s) => s.state !== 'fallow' && s.state !== 'bare')) count = 0;
  }
  if (count <= 0) return 0;
  // the lord's hands are fed by his kitchen, else by the reeve's wife at the lord's cost
  const cook = cookOf(O, me, house) ?? (lord ? residentWith(O, me, ['cook', 'servant']) ?? reeveOf(O, me.settlement) : undefined);
  if (!cook) return 0;
  const due = O.dayNo + 14.5 / 24;
  const spec: NewObjective = {
    ...base(O, 'noon', `charge:noon:${O.dayNo}`, `The noon meal for ${count} hand${count > 1 ? 's' : ''} in the field`, 'Bread and ale at noon, or the hands knock off hungry and dry and the work on the crop is poor.', due,
      { kind: 'noon', who: cook.id, sid: me.settlement, cost: 0, hands: count }, cook),
    steps: [{ text: `Have ${cook.first} send out bread and ale`, hint: 'Before half past two', target: personTarget(O, cook), m: act(['charge.noon'], 1, cook) }],
  };
  return O.add(spec) ? 1 : 0;
}

/** The week's look at the blade (men of arms and lords). The week's rust is taken first. */
function makeArms(O: Obj, me: Person): number {
  const wk = weekOf(O.dayNo);
  const key = `charge:arms:${wk}`;
  if (O.save.seen[`arms:${wk}`] !== undefined) return 0;
  O.save.seen[`arms:${wk}`] = O.dayNo;
  setEdge(O.state, me.id, edgeOf(O.state, me.id) - EDGE_WEEKLY_WEAR);
  const edge = edgeOf(O.state, me.id);
  if (edge >= 0.8) return 0;
  const smith = residentWith(O, me, ['smith']);
  const due = O.sunrise(weekStart(O.dayNo) + 4);
  const spec: NewObjective = {
    ...base(O, 'arms', key, `Your blade is ${edgeWord(edge)} (${Math.round(edge * 100)}%): see it ground`, 'A blunt blade glances off where a keen one bites. Grind it yourself on a wheel (steady hand), hone it on a whetstone, or pay the smith.', due,
      { kind: 'arms', who: smith?.id ?? 0, sid: me.settlement, cost: 1 }, smith),
    steps: [{
      text: smith ? `Grind it on a wheel or a whetstone, or pay ${smith.first} the smith (8 coins)` : 'Grind it on a wheel, or hone it on a whetstone',
      hint: 'Before the week is out', target: smith ? personTarget(O, smith) : undefined, m: act(['edge.grind', 'edge.hone', 'charge.arms'], 1),
    }],
  };
  return O.add(spec) ? 1 : 0;
}

const ASKS: ReadonlyArray<{ ask: string; title: (n: string) => string; cost: number }> = [
  { ask: 'seed', title: (n) => `${n} asks for seed corn: last year's rotted in the barn`, cost: 3 },
  { ask: 'roof', title: (n) => `${n} asks for timber: the roof of the house is falling in`, cost: 4 },
  { ask: 'heriot', title: (n) => `${n} asks you to forgive the heriot: the old man died at harvest`, cost: 2 },
  { ask: 'boundary', title: (n) => `${n} asks you to judge a boundary: a neighbour has ploughed into the strip`, cost: 1 },
];

/** Land that came into the player's hands since the last look: hear the reeve, and the tenants' petitions. */
function makeSeisin(O: Obj, me: Person): number {
  const held = heldSettlements(O, me);
  let n = 0;
  const first = O.save.seen['charge:init'] === undefined;
  if (first) O.save.seen['charge:init'] = O.dayNo;
  for (const sid of held) {
    const k = `held:${sid}`;
    if (O.save.seen[k] !== undefined) continue;
    O.save.seen[k] = O.dayNo;
    if (first) continue; // what the player started with is no news
    const s = O.settlementById.get(sid);
    const reeve = reeveOf(O, sid);
    if (!s || !reeve) continue;
    const due = O.dayNo + 4;
    const spec: NewObjective = {
      ...base(O, 'seisin', `charge:seisin:${sid}`, `Take possession of ${s.name}`, 'New land knows nothing of its lord. Hear the reeve on the state of the place before the tenants make up their minds about you.', due,
        { kind: 'seisin', who: reeve.id, sid, cost: 0 }, reeve),
      steps: [{ text: `Hear ${reeve.first}, the reeve of ${s.name}`, hint: 'Within four days', target: personTarget(O, reeve), m: act(['charge.seisin'], 1, reeve) }],
    };
    if (O.add(spec)) n++;
    // two tenants come with their asks: heads of households, not the reeve
    const heads = O.state.residentsOf(sid).filter((p) => !p.death && p.id !== reeve.id && p.id !== me.id && O.age(p) >= 20 && O.state.households.get(p.household)?.head === p.id)
      .sort((a, b) => hash01(a.id, sid, 7) - hash01(b.id, sid, 7)).slice(0, 2);
    heads.forEach((p, i) => {
      const a = ASKS[Math.floor(hash01(p.id, sid, 11 + i) * ASKS.length) % ASKS.length];
      const pet: NewObjective = {
        ...base(O, 'petition', `charge:petition:${sid}:${p.id}`, a.title(p.first), `Grant it (${formatMoney(a.cost)}) and ${p.first} and the neighbours think better of their new lord; refuse, and they remember. Ignore it, and they remember that too.`, due,
          { kind: 'petition', who: p.id, sid, cost: a.cost, ask: a.ask }, p),
        steps: [{ text: `Hear ${p.first}'s petition: grant or refuse it`, hint: 'Within four days', target: personTarget(O, p), m: act(['charge.petition', 'charge.refuse'], 1, p) }],
      };
      if (O.add(pet)) n++;
    });
  }
  return n;
}

/** Every game hour: makes what is due (the week's matters at dawn, the noon meal in the late morning, new land at once). */
export function chargeHour(O: Obj, hour: number): number {
  const me = O.me;
  if (!me || O.age(me) < 14) return 0;
  const lord = managesRealm(O, me);
  const hh = headedHousehold(O, me);
  let n = lord ? makeSeisin(O, me) : 0;
  if (!lord && !hh && !ARMS.has(me.career)) return n;
  const holy = isHolyDay(O.day);
  const dawn = O.dawnHour();
  if (hour >= dawn && hour <= 20 && !holy && O.save.seen[`fields:${weekOf(O.dayNo)}`] === undefined) {
    O.save.seen[`fields:${weekOf(O.dayNo)}`] = O.dayNo;
    n += makeFields(O, me, lord, hh);
  }
  if (hour >= dawn && hour <= 20 && dayOfWeek(O.day) >= 2 && (lord || ARMS.has(me.career))) n += makeArms(O, me);
  if (!holy && hour >= 10 && hour <= 12 && (lord || hh) && !awayFromHome(O, me) && O.save.seen[`noon:${O.dayNo}`] === undefined) {
    O.save.seen[`noon:${O.dayNo}`] = O.dayNo;
    n += makeNoon(O, me, lord, hh);
  }
  if (n > 0) O.touch();
  return n;
}

// ---------------------------------------------------------------------------------------------
// Doing them: the `charge` verbs on the person to see
// ---------------------------------------------------------------------------------------------

/** What the larder holds for the noon meal: rations of food and gallons of ale. */
function larder(hh: Household): { rations: number; ale: number } {
  let rations = 0;
  for (const [g, r] of LARDER) rations += (hh.stores[g] ?? 0) * r;
  return { rations, ale: hh.stores.ale ?? 0 };
}

/** Takes `rations` from the larder, prepared food first; returns what was taken. */
function takeRations(hh: Household, rations: number): number {
  let left = rations;
  for (const [g, r] of LARDER) {
    if (left <= 1e-6) break;
    const have = hh.stores[g] ?? 0;
    if (have <= 0) continue;
    const q = Math.min(have, left / r);
    hh.stores[g] = Math.round((have - q) * 1000) / 1000;
    if (hh.stores[g] <= 1e-6) delete hh.stores[g];
    left -= q * r;
  }
  return rations - left;
}

function pay(O: Obj, me: Person, pence: number): boolean {
  if (pence <= 0) return true;
  if (me.money + 1e-9 >= pence) { me.money = Math.round((me.money - pence) * 100) / 100; O.state.touch(me); return true; }
  const hh = O.state.households.get(me.household);
  if (hh && hh.head === me.id && hh.purse + 1e-9 >= pence) { hh.purse = Math.round((hh.purse - pence) * 100) / 100; O.state.touchHousehold(hh); return true; }
  return false;
}

function canPay(O: Obj, me: Person, pence: number): boolean {
  const hh = O.state.households.get(me.household);
  return me.money + 1e-9 >= pence || (!!hh && hh.head === me.id && hh.purse + 1e-9 >= pence);
}

/** The live matter for this person and verb, if any. */
function matterFor(O: Obj, who: PersonId, kinds: readonly ChargeKind[]): ObjRec | undefined {
  return O.active().find((o) => o.source === 'charge' && kinds.includes(dataOf(o).kind) && dataOf(o).who === who);
}

export function chargeProvider(O: Obj): ActionProvider {
  const opt = (target: TargetRef, id: string, label: string, o: ObjRec, preview: string, why?: string): ActionOption => ({
    id, provider: 'charge', label, category: 'manage', target, enabled: !why, reason: why, seconds: 0, range: 5, priority: 75, preview, repeat: false, data: { obj: o.id },
  });
  return {
    id: 'charge',
    list(_ctx, actor, target, out) {
      if (actor !== O.playerId || target.kind !== 'person') return;
      const me = O.me;
      if (!me) return;
      for (const o of O.active()) {
        if (o.source !== 'charge') continue;
        const d = dataOf(o);
        if (d.who !== target.id) continue;
        const p = O.state.persons.get(target.id);
        if (!p) continue;
        switch (d.kind) {
          case 'fields':
            if (d.cost > 0) out.push(opt(target, 'charge.fields', `Order the boon-work on the demesne (${formatMoney(d.cost)})`, o, 'The hands weed and mend the fences this week', canPay(O, me, d.cost) ? undefined : `It costs ${formatMoney(d.cost)} in the hands' bread`));
            else out.push(opt(target, 'charge.fields', `Send ${p.first} to weed the strips this week`, o, 'The crop is tended'));
            break;
          case 'noon': {
            const hh = O.state.households.get(me.household);
            const l = hh ? larder(hh) : { rations: 0, ale: 0 };
            const want = (d.hands ?? 1) * NOON_RATION;
            const why = l.rations + 1e-6 < want * 0.5 ? 'The larder cannot feed them: buy bread or grain' : undefined;
            out.push(opt(target, 'charge.noon', `Send out bread and ale for ${d.hands} hand${(d.hands ?? 1) > 1 ? 's' : ''}`, o, l.ale >= (d.hands ?? 1) * NOON_ALE ? 'From the stores: bread and ale' : 'From the stores (no ale: water only)', why));
            break;
          }
          case 'arms':
            out.push(opt(target, 'charge.arms', `Pay ${p.first} to grind your blade (${formatMoney(d.cost)})`, o, 'A keen edge', canPay(O, me, d.cost) ? undefined : `It costs ${formatMoney(d.cost)}`));
            break;
          case 'seisin':
            out.push(opt(target, 'charge.seisin', `Hear ${p.first} on the state of the place`, o, 'You take the place in hand'));
            break;
          case 'petition':
            out.push(opt(target, 'charge.petition', `Grant ${p.first}'s petition (${formatMoney(d.cost)})`, o, `${p.first} and the neighbours will think better of you`, canPay(O, me, d.cost) ? undefined : `It costs ${formatMoney(d.cost)}`));
            out.push({ ...opt(target, 'charge.refuse', `Refuse ${p.first}'s petition`, o, `${p.first} will remember`), priority: 20 });
            break;
        }
      }
    },
    complete(_ctx, actor, option): ActionOutcome {
      const me = O.me;
      const o = O.byId((option.data as { obj: number }).obj);
      if (!me || actor !== me.id || !o || o.state !== 'active') return { ok: false, message: 'That is settled already.' };
      const d = dataOf(o);
      const who = O.state.persons.get(d.who);
      const social = O.deps.social;
      let message = '';
      switch (option.id) {
        case 'charge.fields':
          if (!pay(O, me, d.cost)) return { ok: false, message: 'You cannot pay the hands.' };
          if (who) social.adjustOpinion(who.id, me.id, 1, 'given charge');
          message = d.cost > 0 ? `${who?.first ?? 'The reeve'} will put the hands on the demesne: the weeds come out this week.` : `${who?.first ?? 'They'} will see to the strips this week.`;
          break;
        case 'charge.noon': {
          const hh = O.state.households.get(me.household);
          if (!hh) return { ok: false };
          const n = d.hands ?? 1;
          const got = takeRations(hh, n * NOON_RATION);
          if (got + 1e-6 < n * NOON_RATION * 0.5) return { ok: false, message: 'The larder cannot feed them.' };
          const ale = Math.min(hh.stores.ale ?? 0, n * NOON_ALE);
          if (ale > 0) { hh.stores.ale = Math.round(((hh.stores.ale ?? 0) - ale) * 1000) / 1000; if (hh.stores.ale <= 1e-6) delete hh.stores.ale; }
          O.state.touchHousehold(hh);
          message = ale + 1e-6 >= n * NOON_ALE
            ? `${who?.first ?? 'The cook'} sends bread and ale out to the field. The hands eat in the shade of the hedge.`
            : `${who?.first ?? 'The cook'} sends bread out, and water: there is no ale. The hands grumble, but they eat.`;
          break;
        }
        case 'charge.arms':
          if (!pay(O, me, d.cost)) return { ok: false, message: 'You cannot pay the smith.' };
          setEdge(O.state, me.id, Math.max(edgeOf(O.state, me.id), 0.92));
          O.state.touchExt(EDGE_KEY);
          message = `${who?.first ?? 'The smith'} puts your blade to the wheel: it comes back keen.`;
          break;
        case 'charge.seisin': {
          const s = O.settlementById.get(d.sid);
          const households = new Set(O.state.residentsOf(d.sid).map((p) => p.household)).size;
          const demesne = stripsIn(O, d.sid, 0).length;
          if (who) social.adjustOpinion(who.id, me.id, 2, 'took possession');
          message = `${who?.first ?? 'The reeve'} tells you of ${s?.name ?? 'the place'}: ${households} households, ${demesne} demesne strips. The place is yours in fact now, not only in law.`;
          break;
        }
        case 'charge.petition':
          if (!pay(O, me, d.cost)) return { ok: false, message: 'You cannot afford it.' };
          if (who) {
            social.adjustOpinion(who.id, me.id, 5, 'granted a petition');
            for (const p of O.state.residentsOf(d.sid)) if (p.id !== who.id && p.household === who.household) social.adjustOpinion(p.id, me.id, 2, 'granted a petition');
          }
          message = `You grant ${who ? `${who.first}'s` : 'the'} petition. Word of it goes round the village.`;
          break;
        case 'charge.refuse':
          if (who) social.adjustOpinion(who.id, me.id, -4, 'refused a petition');
          message = `You refuse. ${who?.first ?? 'The tenant'} bows stiffly and goes.`;
          break;
        default:
          return { ok: false };
      }
      O.finish(o, 'done');
      return { ok: true, message };
    },
  };
}

// ---------------------------------------------------------------------------------------------
// What neglect does
// ---------------------------------------------------------------------------------------------

/** A matter ended: done resets the run of neglect; a lapse does the damage. */
export function chargeFinished(O: Obj, o: ObjRec, state: 'done' | 'failed' | 'expired'): void {
  const d = dataOf(o);
  if (!d || d.kind === 'rescue') return; // a rescue's ending is the raids module's: freed, sold or dead
  const me = O.me;
  const scope = `neglect:${d.kind}:${d.sid}`;
  if (state === 'done') {
    if (O.save.seen[scope]) { delete O.save.seen[scope]; O.touch(); }
    return;
  }
  if (!me) return;
  const social = O.deps.social;
  switch (d.kind) {
    case 'fields': {
      const run = (O.save.seen[scope] ?? 0) + 1;
      O.save.seen[scope] = run;
      const holder = d.cost > 0 ? 0 : me.household;
      const strips = stripsIn(O, d.sid, holder).filter((s) => GROWING.has(s.state));
      blight(O, strips, run >= 2 ? DEAD_YIELD : NEGLECT_YIELD, run >= 2);
      const where = d.cost > 0 ? `the demesne of ${O.settlementById.get(d.sid)?.name ?? 'the manor'}` : 'your strips';
      O.notify(run >= 2
        ? `The weeds have won on ${where}: the crop is dead in the ground. There will be little to eat this winter.`
        : `Nobody weeded ${where} this week: thistle and charlock are choking the crop. Half the harvest is lost already.`, 'danger');
      break;
    }
    case 'noon': {
      const holder = managesRealm(O, me) ? 0 : me.household;
      const strips = stripsIn(O, d.sid, holder).filter((s) => GROWING.has(s.state));
      const farm = farmOf(O.state);
      for (const st of strips) { const ex = extraOf(farm, st.id); ex.c = Math.round(Math.max(0, (ex.c ?? 0.6) - NOON_CARE_LOSS) * 1000) / 1000; }
      if (strips.length) O.state.touchExt(FARM_KEY);
      const hh = O.state.households.get(me.household);
      const people = managesRealm(O, me) ? (d.who ? [d.who] : []) : (hh ? hands(O, me, hh, 12).map((p) => p.id) : []);
      for (const id of people.slice(0, 6)) social.adjustOpinion(id, me.id, -1, 'no noon meal');
      O.notify('No meal went out at noon. The hands knocked off hungry and dry, and the afternoon\'s work on the crop was poor.', 'loss');
      break;
    }
    case 'arms':
      setEdge(O.state, me.id, edgeOf(O.state, me.id) - EDGE_NEGLECT_WEAR);
      O.notify(`Your blade has gone ${edgeWord(edgeOf(O.state, me.id))}, spotted with rust. It will glance where it should bite.`, 'loss');
      break;
    case 'seisin':
    case 'petition': {
      const who = O.state.persons.get(d.who);
      if (who) social.adjustOpinion(who.id, me.id, d.kind === 'petition' ? -3 : -2, 'ignored by the new lord');
      O.notify(d.kind === 'petition'
        ? `${who?.first ?? 'A tenant'}'s petition went unheard. In ${O.settlementById.get(d.sid)?.name ?? 'the village'} they say the new lord does not care.`
        : `You never came to hear the reeve of ${O.settlementById.get(d.sid)?.name ?? 'your new land'}. The tenants take note.`, 'loss', who?.id);
      break;
    }
  }
  O.touch();
}

/** Weeds take the crop: the yield multiplier falls (and a second week leaves almost nothing). */
function blight(O: Obj, strips: readonly StripState[], factor: number, dead: boolean): void {
  if (!strips.length) return;
  const farm = farmOf(O.state);
  for (const st of strips) {
    const ex = extraOf(farm, st.id);
    ex.y = Math.round((dead ? DEAD_YIELD : (ex.y ?? 1) * factor) * 1000) / 1000;
    delete ex.w;
  }
  O.state.touchExt(FARM_KEY);
}

/** For the HUD's "the hands are waiting" and tests: is a matter of this kind open? */
export function openMatter(O: Obj, kind: ChargeKind): ObjRec | undefined {
  return O.active().find((o) => o.source === 'charge' && dataOf(o).kind === kind);
}
