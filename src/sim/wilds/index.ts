// The open country (owner's pass, Dec 2026; docs/ROADS.md): what grows and lies there (things.ts), who goes along the roads
// (parties.ts) and the levy at the cities' gates (gates.ts). Registered as `sim.services.wilds`.
import type { SiegeWorkDrawItem, WorldPropView } from '../../core/view';
import type { ActionGain, ActionOption, ActionOutcome, ActionProvider } from '../actions';
import { itemKey } from '../economy/types';
import { BEAST_DROPS } from '../hero/loot';
import type { Simulation } from '../sim';
import type { StandingRuntime } from '../standing';
import { fullName } from '../state';
import type { WildsApi, WildThing } from '../wave3';
import type { Wave3Deps } from '../wave3deps';
import { Gates } from './gates';
import { Roads, type Meeting, type PartyKind, type PartySave } from './parties';
import { berryName, Things } from './things';

export type { Meeting } from './parties';

const KEY = 'wilds';
interface Save extends PartySave { v: 1; picked: Record<number, number>; gathered: number }

export interface WildsRuntime extends WildsApi {
  readonly roads: Roads;
  readonly gates: Gates;
  readonly things: Things;
  /** No one new on the roads, no toll asked, while this says so (a campaign's march, a story scene). */
  hush(fn: () => boolean): void;
  dispose(): void;
}

const BIG: ReadonlySet<string> = new Set(['horse', 'ox', 'cow']);
const SMALL: ReadonlySet<string> = new Set(['chicken', 'goose', 'cat']);

export function installWilds(sim: Simulation, deps: Wave3Deps, standing: StandingRuntime): WildsRuntime {
  const state = sim.state;
  let clock = 0;
  const data = (): Save => {
    let d = state.ext[KEY] as Save | undefined;
    if (!d || d.v !== 1) { d = { v: 1, bag: 0, met: 0, picked: {}, gathered: 0 }; state.ext[KEY] = d; }
    return d;
  };
  const touched = (): void => state.touchExt(KEY);
  const notify = (kind: 'info' | 'gain' | 'loss' | 'warn' | 'danger' | 'quest', text: string): void => { sim.events.emit('notify', { kind, text }); };
  // whoever was on the road when the game was saved has long since gone by
  for (const p of [...state.persons.values()]) if (p.flags.road && !p.death && !p.flags.captive) state.forgetPerson(p);

  const things = new Things(sim.world, () => data().picked, () => sim.absDay, () => clock);
  const roads = new Roads(sim, deps, data, touched, notify);
  const gates = new Gates(sim, deps, standing, notify);
  const hushes: Array<() => boolean> = [];
  roads.quiet = gates.quiet = () => hushes.some((f) => f());

  const out: WildThing[] = [];
  const near = (x: number, z: number, range: number): readonly WildThing[] => {
    out.length = 0;
    things.near(x, z, range, out);
    for (const p of roads.parties) {
      const w = p.wagon;
      if (!w) continue;
      // the nearest point of its side, so it can be reached from anywhere along it
      const sin = Math.sin(w.yaw), cos = Math.cos(w.yaw);
      const along = Math.max(-1.7, Math.min(1.7, (x - w.x) * sin + (z - w.z) * cos));
      const px = w.x + sin * along, pz = w.z + cos * along;
      if (Math.hypot(px - x, pz - z) > range + 1) continue;
      const coach = w.kind === 'coach';
      out.push({ id: roads.wagonId(p), x: px, z: pz, label: p.robbed ? (coach ? 'Empty carriage' : 'Empty wagon') : coach ? 'Carriage' : 'Laden wagon', kind: 'wagon', first: !p.robbed && p.state === 'broken' });
    }
    return out;
  };

  function takeMeat(id: number): ActionOutcome {
    const me = state.persons.get(state.run.playerId);
    const c = things.carcass(id);
    if (!me || !c) return { ok: false, message: 'There is nothing left to take.' };
    things.take(c);
    sim.services.combat?.takeBeast?.(c.id);
    const rng = sim.rng('wilds');
    const t = BEAST_DROPS[c.kind];
    const gains: ActionGain[] = [];
    for (const g of t.goods) {
      if (!rng.chance(g.chance)) continue;
      const n = rng.int(g.n[0], g.n[1]);
      const key = itemKey(g.good);
      me.inventory[key] = (me.inventory[key] ?? 0) + n;
      gains.push({ label: g.good[0].toUpperCase() + g.good.slice(1), amount: n, ref: key });
    }
    state.touch(me);
    return { ok: true, message: gains.length ? `From the ${t.label.toLowerCase()}: ${gains.map((g) => `${g.amount} ${g.label.toLowerCase()}`).join(' and ')}.` : 'There is nothing on it worth taking.', gains };
  }

  function pickBerries(id: number, fraction: number): ActionOutcome {
    const me = state.persons.get(state.run.playerId);
    if (!me || !things.ripe(id)) return { ok: false, message: 'The bush is bare.' };
    const n = Math.max(1, Math.round((3 + Math.floor(sim.rng('wilds').next() * 4)) * Math.min(1, fraction + 0.1)));
    things.pick(id);
    const key = itemKey('berries');
    me.inventory[key] = (me.inventory[key] ?? 0) + n;
    data().gathered += n;
    touched();
    state.touch(me);
    return { ok: true, message: `You pick ${n === 1 ? 'a handful' : `${n} handfuls`} of ${berryName(sim.absDay)}.`, gains: [{ label: 'Berries', amount: n, ref: key }] };
  }

  const provider: ActionProvider = {
    id: 'wilds',
    partial: true,
    list(_ctx, actor, target, list: ActionOption[]) {
      if (actor !== state.run.playerId || target.kind !== 'item') return;
      const opt = (o: Partial<ActionOption> & Pick<ActionOption, 'id' | 'label' | 'seconds'>): void => {
        list.push({ provider: 'wilds', category: 'use', target, enabled: true, range: 2.6, priority: 60, ...o });
      };
      const c = things.carcass(target.id);
      if (c) { opt({ id: 'wilds.meat', label: `Take the meat (${BEAST_DROPS[c.kind].label.toLowerCase()})`, seconds: 2.4, anim: 'kneel', mainHand: 'dagger', priority: 90 }); return; }
      const p = roads.wagonOf(target.id);
      if (p) {
        if (p.robbed) return;
        const guards = roads.guardsOf(p).length;
        const what = p.wagon!.kind === 'coach' ? 'carriage' : 'wagon';
        opt({
          id: 'wilds.rob', label: guards ? `Rob the ${what}` : `Search the ${what}`, category: 'combat', seconds: guards ? 0.4 : 3.2,
          anim: 'work_lift', range: 3.4, priority: guards ? 20 : 95,
          preview: guards ? `${guards} armed ${guards === 1 ? 'man guards' : 'men guard'} it. It will be known where they come from.` : p.label,
        });
        return;
      }
      if (things.bush(target.id) && things.ripe(target.id)) opt({ id: 'wilds.pick', label: `Pick ${berryName(sim.absDay)}`, seconds: 2.6, anim: 'work_sow', offHand: 'basket', range: 2.4, priority: 70 });
    },
    complete(_ctx, _actor, o, fraction) {
      const t = o.target;
      if (t.kind !== 'item') return { ok: false };
      if (o.id === 'wilds.meat') return fraction >= 1 ? takeMeat(t.id) : { ok: false, message: 'You leave it.' };
      if (o.id === 'wilds.pick') return fraction > 0.35 ? pickBerries(t.id, fraction) : { ok: false };
      const p = roads.wagonOf(t.id);
      if (!p || fraction < 1) return { ok: false };
      const r = roads.rob(p);
      return { ok: r.ok, message: r.message };
    },
  };

  /** Somebody's beast was killed: their household is the poorer, and the village hears of it. */
  function theirs(kind: string, household: number, pid: number): void {
    const me = state.persons.get(pid);
    const hh = state.households.get(household);
    if (!me || !hh || me.household === household) return;
    if ((hh.stores[kind] ?? 0) > 0) { hh.stores[kind]--; if (hh.stores[kind] <= 0) delete hh.stores[kind]; state.touchHousehold(hh); }
    const head = state.persons.get(hh.head);
    const what = (BEAST_DROPS[kind]?.label ?? kind).toLowerCase();
    if (head && !head.death) deps.social?.adjustOpinion(head.id, pid, BIG.has(kind) ? -30 : -15, `killed my ${what}`);
    standing.change(hh.settlement, BIG.has(kind) ? -7 : SMALL.has(kind) ? -1 : -4, head ? `you killed ${fullName(head)}'s ${what}` : `you killed a ${what} of theirs`, 0.3);
  }

  const offs: Array<() => void> = [
    sim.registerSystem({ name: 'wilds.step', phase: 'perStep', order: 61, run: (_c, info) => { clock += info.dt; roads.step(info.dt); gates.step(info.dt); } }),
    sim.registerSystem({
      name: 'wilds.hour', phase: 'hourly', order: 70,
      run: () => {
        things.sweep();
        const d = data();
        let gone = false;
        for (const k of Object.keys(d.picked)) if (sim.absDay - d.picked[Number(k)] > 6) { delete d.picked[Number(k)]; gone = true; }
        if (gone) touched();
      },
    }),
    sim.actions.register(provider),
    sim.events.on('beast-slain', (e) => {
      if (e.id === undefined) return;
      const pid = state.run.playerId;
      things.lay(e.kind, e.id, e.x, e.z, e.owner ?? 0);
      if (e.owner && (e.killer === pid || !!sim.services.hero?.save()?.retinue?.includes(e.killer))) theirs(e.kind, e.owner, pid);
    }),
    sim.events.on('gameOver', () => { roads.clear(); gates.clear(); }),
  ];

  // ---- the view: bushes with the world's props, wagons with the siege works, their teams with the animals ----
  const view = sim.view;
  type Sources = { worldProps?: () => readonly WorldPropView[]; worldPropsVersion?: () => number; siegeWorks?: () => readonly SiegeWorkDrawItem[] };
  const src = (view as unknown as { sources: Sources }).sources;
  const prevProps = src.worldProps, prevVer = src.worldPropsVersion, prevWorks = src.siegeWorks;
  const body = (): { x: number; z: number } => deps.player?.body() ?? { x: -1e6, z: -1e6 };
  view.setSource('worldProps', () => {
    const base = prevProps ? prevProps() : [];
    const b = body();
    const mine = things.draw(b.x, b.z);
    return mine.length ? [...base, ...mine] : base;
  });
  view.setSource('worldPropsVersion', () => { const b = body(); things.draw(b.x, b.z); return (prevVer ? prevVer() : 0) * 100_003 + things.version; });
  view.setSource('siegeWorks', () => {
    const base = prevWorks ? prevWorks() : [];
    const mine = roads.wagons();
    return mine.length ? [...base, ...mine] : base;
  });
  const prevAnimals = view.animals.bind(view);
  view.animals = () => { const base = prevAnimals(); const more = roads.teams(); return more.length ? [...base, ...more] : base; };

  const api: WildsRuntime = {
    near,
    parties: () => roads.parties.filter((p) => p.state !== 'lurk').map((p) => ({ id: p.id, kind: p.kind, label: p.label, x: p.spot.x, z: p.spot.z, from: p.way.from, to: p.way.to, robbed: p.robbed })),
    raise: (kind, tale) => roads.raise(kind as PartyKind, undefined, tale)?.id ?? 0,
    wreck: (at) => roads.wreck(at),
    meeting: () => roads.meeting() ?? gates.meeting(),
    answer: (id) => (roads.meeting() ? roads.answer(id) : gates.answer(id)),
    gathered: () => data().gathered,
    roads, gates, things,
    hush: (fn) => { hushes.push(fn); },
    dispose: () => { for (const off of offs.splice(0)) off(); roads.clear(); gates.clear(); if (sim.services.wilds === api) sim.services.wilds = undefined; },
  };
  sim.services.wilds = api;
  return api;
}
