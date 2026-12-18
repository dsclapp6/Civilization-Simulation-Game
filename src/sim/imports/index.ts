// Imports (overhaul): goods and people sent for from afar, paid for now, arriving days later.
//
//   goods    the head of a household (or the lord, from the treasury) sends a carter to the markets: the economy's `procure` buys
//            at the best markets within reach, pays from the household's purse (the sender's own purse makes up what it lacks)
//            and the cart brings the goods to the household's stores after the days on the road. A note comes when it is in.
//   people   a lord sends for folk to settle a place he holds: a family of settlers, or a master craftsman (smith, carpenter,
//            mason …) with his wife. Each needs an empty cottage at the place when they come; they set up a household of their
//            own and work as their trade is. The head of any household may also take on a hired hand, who joins the household.
//            Paid on sending, they arrive after a few days on the road.
// Saved in state.ext['imports']; deterministic (the 'imports' rng stream).
import { BUILDINGS } from '../../content/types';
import type { CareerId } from '../careers';
import { foundHouse } from '../family';
import { formatMoney } from '../money';
import { createPerson } from '../people';
import type { Simulation } from '../sim';
import { ageYears, NONE, type BuildingState, type HouseholdId, type Person, type PersonId } from '../state';
import { pickHome } from '../succession';
import type { Wave3Deps } from '../wave3deps';

export interface Result { ok: boolean; reason?: string; message?: string }

export interface GoodsOffer {
  good: string; name: string; unit: string;
  /** About this much a unit, the carriage included (the markets decide the true price). */
  price: number;
  /** Units the nearest market has in stock (−1 = unknown). */
  stock: number;
}

export type PeopleKind = 'hand' | 'settlers' | 'craftsman';

export interface PeopleOffer {
  id: string;
  kind: PeopleKind;
  career: CareerId;
  label: string;
  detail: string;
  cost: number;
  days: number;
  heads: number;
  ok: boolean;
  reason?: string;
}

export interface Arrival {
  id: number;
  kind: 'goods' | 'people';
  /** "40 planks", "A smith and his wife". */
  what: string;
  /** Absolute day they are due. */
  arrive: number;
  /** Where they go (settlement). */
  to: number;
}

export interface ImportsApi {
  /** Goods one may send for and about what they cost a unit now. */
  goodsOffer(person: PersonId): GoodsOffer[];
  sendForGoods(person: PersonId, good: string, qty: number): Result;
  /** People one may send for to a place (default: the seat, else the household's place). */
  peopleOffer(person: PersonId, settlement?: number): PeopleOffer[];
  sendForPeople(person: PersonId, offer: string, settlement?: number): Result;
  /** What is on the road to the person's household and the places they hold. */
  coming(person: PersonId): Arrival[];
  /** Places the person may send folk to settle (the settlements they hold). */
  places(person: PersonId): number[];
  version(): number;
}

export interface ImportsRuntime extends ImportsApi {
  /** Runs the arrivals now (tests). */
  hourly(): void;
  dispose(): void;
}

export const IMPORTS_KEY = 'imports';
const VERSION = 1;

/** What may be sent for by cart (those the economy knows). */
export const IMPORT_GOODS: readonly string[] = [
  'timber', 'planks', 'stone', 'brick', 'clay', 'nails', 'iron', 'iron_ore', 'charcoal', 'firewood', 'straw', 'hay',
  'wheat', 'rye', 'barley', 'oats', 'peas', 'beans', 'flour', 'bread', 'ale', 'salt', 'salt_meat', 'wool', 'cloth', 'hide', 'leather', 'candles',
];

/** The folk one may send for: fee (pence, at the knight's difficulty), days on the road, heads. */
const PEOPLE: ReadonlyArray<{ id: string; kind: PeopleKind; career: CareerId; label: string; detail: string; cost: number; days: number; heads: number }> = [
  { id: 'hand', kind: 'hand', career: 'labourer', label: 'A hired hand', detail: 'A strong pair of arms for the household: works your strips and the yard', cost: 24, days: 2, heads: 1 },
  { id: 'settlers', kind: 'settlers', career: 'cottar', label: 'A family of settlers', detail: 'A cottar, his wife and their children, to till the land and pay you rent', cost: 96, days: 4, heads: 4 },
  { id: 'smith', kind: 'craftsman', career: 'smith', label: 'A smith', detail: 'Tools, nails and blades made and mended at home', cost: 180, days: 5, heads: 2 },
  { id: 'carpenter', kind: 'craftsman', career: 'carpenter', label: 'A carpenter', detail: 'Frames, roofs and carts: building goes quicker', cost: 150, days: 5, heads: 2 },
  { id: 'mason', kind: 'craftsman', career: 'mason', label: 'A mason', detail: 'Stone walls, towers, a church: the works go up in stone', cost: 170, days: 6, heads: 2 },
  { id: 'weaver', kind: 'craftsman', career: 'weaver', label: 'A weaver', detail: 'Wool into cloth for the market', cost: 120, days: 5, heads: 2 },
  { id: 'baker', kind: 'craftsman', career: 'baker', label: 'A baker', detail: 'Bread for the place, flour into loaves', cost: 110, days: 4, heads: 2 },
  { id: 'miller', kind: 'craftsman', career: 'miller', label: 'A miller', detail: 'Grain ground at home instead of carted away', cost: 160, days: 5, heads: 2 },
  { id: 'tanner', kind: 'craftsman', career: 'tanner', label: 'A tanner', detail: 'Hides into leather', cost: 120, days: 5, heads: 2 },
  { id: 'potter', kind: 'craftsman', career: 'potter', label: 'A potter', detail: 'Pots, jugs and tiles', cost: 100, days: 4, heads: 2 },
];
const COST_MUL = { squire: 0.8, knight: 1, lord: 1.25, king: 1.6 } as const;

interface PeopleOrder { id: number; offer: string; sid: number; hh: HouseholdId; at: number; paid: number; by: PersonId }
interface GoodsOrder { id: number; good: string; qty: number; hh: HouseholdId; at: number; from: number; by: PersonId }
interface ImportsData { v: number; seq: number; people: PeopleOrder[]; goods: GoodsOrder[]; stats: { goods: number; spent: number; people: number } }

class Imports {
  data: ImportsData;
  rev = 0;

  constructor(readonly sim: Simulation, readonly deps: Wave3Deps) {
    const saved = sim.state.ext[IMPORTS_KEY] as ImportsData | undefined;
    this.data = saved && saved.v === VERSION && Array.isArray(saved.people) ? saved : { v: VERSION, seq: 1, people: [], goods: [], stats: { goods: 0, spent: 0, people: 0 } };
    sim.state.ext[IMPORTS_KEY] = this.data;
  }

  get state() { return this.sim.state; }
  get day(): number { return this.sim.absDay; }
  touch(): void { this.state.ext[IMPORTS_KEY] = this.data; this.state.touchExt(IMPORTS_KEY); this.rev++; }
  person(id: PersonId): Person | undefined { const p = this.state.persons.get(id); return p && !p.death ? p : undefined; }
  placeName(sid: number): string { return this.sim.world.settlements.find((s) => s.id === sid)?.name ?? 'a place'; }
  notify(kind: 'info' | 'gain' | 'warn', text: string, to: PersonId): void { if (to === this.sim.state.run.playerId) this.sim.events.emit('notify', { kind, text, person: to }); }

  /** The household that pays and receives: the one the person heads (a lord's is the treasury). */
  household(p: Person) { const hh = this.state.households.get(p.household); return hh && hh.head === p.id ? hh : undefined; }

  places(person: PersonId): number[] {
    const v = this.sim.services.realm?.view(person);
    return v ? [...v.settlements] : [];
  }

  means(p: Person): number { const hh = this.state.households.get(p.household); return Math.floor(p.money + (hh && hh.head === p.id ? hh.purse : 0)); }

  /** Pays from the person's own purse first, then the household's. */
  pay(p: Person, amount: number): boolean {
    if (this.means(p) + 1e-6 < amount) return false;
    let left = amount;
    const own = Math.min(p.money, left);
    p.money = Math.round((p.money - own) * 100) / 100;
    left -= own;
    this.state.touch(p);
    const hh = this.household(p);
    if (left > 0 && hh) { hh.purse = Math.max(0, Math.round((hh.purse - left) * 100) / 100); this.state.touchHousehold(hh); this.sim.services.realm?.note?.(hh.id, -left, 'Folk sent for'); }
    return true;
  }

  // ---- goods ----

  goodsOffer(person: PersonId): GoodsOffer[] {
    const p = this.person(person);
    const eco = this.deps.economy;
    if (!p) return [];
    const sid = this.state.households.get(p.household)?.settlement ?? p.settlement;
    const out: GoodsOffer[] = [];
    for (const g of IMPORT_GOODS) {
      const def = eco.good(g);
      if (!def) continue;
      let price = 0;
      try { price = eco.price(sid, g, 'buy'); } catch { price = def.basePrice; }
      out.push({ good: g, name: def.name, unit: def.unit, price: Math.round(price * 1.12 * 100) / 100, stock: eco.stockAt ? Math.floor(eco.stockAt(sid, g)) : -1 });
    }
    return out;
  }

  sendForGoods(person: PersonId, good: string, qty: number): Result {
    const p = this.person(person);
    const eco = this.deps.economy;
    if (!p) return { ok: false, reason: 'No one to send' };
    if (!eco.procure) return { ok: false, reason: 'There are no carters to send' };
    if (!IMPORT_GOODS.includes(good) || !eco.good(good)) return { ok: false, reason: 'That is not sent for by cart' };
    if (!(qty >= 1) || !Number.isFinite(qty)) return { ok: false, reason: 'Say how much' };
    const hh = this.household(p);
    if (!hh) return { ok: false, reason: 'Only the head of a household sends for goods' };
    if (p.flags.captive) return { ok: false, reason: 'You are a prisoner' };
    const unit = this.goodsOffer(person).find((o) => o.good === good)?.price ?? eco.good(good)!.basePrice;
    const estimate = unit * qty;
    if (this.means(p) + 1e-6 < unit) return { ok: false, reason: `Not even one: about ${formatMoney(Math.ceil(unit))} a ${eco.good(good)!.unit.replace(/s$/, '')}` };
    // the sender's own purse makes up what the household's lacks; what is not spent goes back
    const purse0 = hh.purse;
    const moved = Math.max(0, Math.min(p.money, estimate - hh.purse));
    if (moved > 0) { p.money = Math.round((p.money - moved) * 100) / 100; hh.purse = Math.round((hh.purse + moved) * 100) / 100; }
    const r = eco.procure(hh.id, good, Math.floor(qty));
    const fromPlayer = Math.max(0, Math.min(moved, r.cost - purse0));
    const back = Math.round((moved - fromPlayer) * 100) / 100;
    if (back > 0) { p.money = Math.round((p.money + back) * 100) / 100; hh.purse = Math.max(0, Math.round((hh.purse - back) * 100) / 100); }
    this.state.touch(p);
    this.state.touchHousehold(hh);
    if (r.got < 0.5) return { ok: false, reason: 'No market within reach has any to sell, or the purse is too thin' };
    if (r.cost > 0) this.sim.services.realm?.note?.(hh.id, -r.cost, 'Goods sent for');
    const days = Math.max(0.25, r.days);
    const rec: GoodsOrder = { id: this.data.seq++, good, qty: Math.round(r.got * 100) / 100, hh: hh.id, at: this.day + days + 0.01, from: r.settlement, by: person };
    this.data.goods.push(rec);
    this.data.stats.goods++;
    this.data.stats.spent += r.cost;
    this.touch();
    const def = eco.good(good)!;
    const part = r.got + 0.5 < qty ? ` (all the markets had: ${Math.floor(r.got)})` : '';
    return { ok: true, message: `A carter goes to ${this.placeName(r.settlement)}: ${Math.floor(r.got)} ${def.unit}${part} for ${formatMoney(Math.round(r.cost))}, home in about ${Math.ceil(days)} ${Math.ceil(days) === 1 ? 'day' : 'days'}.` };
  }

  // ---- people ----

  /** An empty, finished cottage at the place (or null). */
  emptyHome(sid: number, taken: ReadonlySet<number> = new Set()): BuildingState | null {
    for (const b of this.state.buildingsAt.get(sid) ?? []) {
      if (BUILDINGS[b.kind]?.cat !== 'home' || b.construction < 1 || b.household || b.damage >= 0.6 || taken.has(b.id)) continue;
      return b;
    }
    return null;
  }

  /** How many folk already on the road to the place will need a home there. */
  private homesClaimed(sid: number): number { return this.data.people.filter((o) => o.sid === sid && PEOPLE.find((x) => x.id === o.offer)?.kind !== 'hand').length; }

  private emptyHomes(sid: number): number {
    let n = 0;
    for (const b of this.state.buildingsAt.get(sid) ?? []) if (BUILDINGS[b.kind]?.cat === 'home' && b.construction >= 1 && !b.household && b.damage < 0.6) n++;
    return n;
  }

  peopleOffer(person: PersonId, settlement?: number): PeopleOffer[] {
    const p = this.person(person);
    if (!p) return [];
    const mul = COST_MUL[this.state.difficulty];
    const hh = this.household(p);
    const places = this.places(person);
    const sid = settlement ?? this.sim.services.realm?.view(person)?.seat ?? places[0] ?? hh?.settlement ?? p.settlement;
    const holds = places.includes(sid);
    const free = holds ? this.emptyHomes(sid) - this.homesClaimed(sid) : 0;
    const means = this.means(p);
    return PEOPLE.map((o) => {
      const cost = Math.round(o.cost * mul);
      let reason: string | undefined;
      if (p.flags.captive) reason = 'You are a prisoner';
      else if (o.kind === 'hand') { if (!hh) reason = 'Only the head of a household takes on a hand'; }
      else if (!holds) reason = 'Only a lord sends for folk to settle his land';
      else if (free < 1) reason = `No empty cottage at ${this.placeName(sid)}: build one first`;
      if (!reason && means + 1e-6 < cost) reason = `${formatMoney(cost)} is asked; you have ${formatMoney(means)}`;
      return { id: o.id, kind: o.kind, career: o.career, label: o.label, detail: o.detail, cost, days: o.days, heads: o.heads, ok: !reason, reason };
    });
  }

  sendForPeople(person: PersonId, offer: string, settlement?: number): Result {
    const p = this.person(person);
    if (!p) return { ok: false, reason: 'No one to send' };
    const o = this.peopleOffer(person, settlement).find((x) => x.id === offer);
    if (!o) return { ok: false, reason: 'No such folk to send for' };
    if (!o.ok) return { ok: false, reason: o.reason };
    if (!this.pay(p, o.cost)) return { ok: false, reason: 'You cannot raise it' };
    const hh = this.household(p);
    const places = this.places(person);
    const sid = o.kind === 'hand' ? (hh?.settlement ?? p.settlement) : (settlement ?? this.sim.services.realm?.view(person)?.seat ?? places[0]);
    const rec: PeopleOrder = { id: this.data.seq++, offer, sid, hh: hh?.id ?? p.household, at: Math.floor(this.day) + o.days + 0.4, paid: o.cost, by: person };
    this.data.people.push(rec);
    this.data.stats.spent += o.cost;
    this.touch();
    return { ok: true, message: `You pay ${formatMoney(o.cost)}. ${o.label} will come to ${this.placeName(sid)} in about ${o.days} days.` };
  }

  /** They come: a household of their own in an empty cottage (or a hand in the sender's household). */
  arrive(o: PeopleOrder): void {
    const def = PEOPLE.find((x) => x.id === o.offer);
    const s = this.sim.world.settlements.find((x) => x.id === o.sid);
    if (!def || !s) return;
    const st = this.state;
    const rng = this.sim.rng('imports');
    const now = this.day;
    if (def.kind === 'hand') {
      const hh = st.households.get(o.hh);
      if (!hh) return;
      const by = this.state.persons.get(o.by);
      const hand = createPerson(st, rng, {
        culture: s.culture, sex: 'm', age: rng.range(17, 30), day: now, settlement: hh.settlement, settlementName: s.name, household: hh,
        house: by?.house ?? NONE, career: 'labourer', stage: 0, tier: 1, estate: 'free',
      });
      const house = by?.house ? st.houses.get(by.house) : undefined;
      if (house) { house.sworn.push(hand.id); st.touchHouse(house); }
      st.stats.current.arrivals++;
      this.data.stats.people++;
      this.notify('gain', `${hand.first}, the hand you sent for, has come to ${s.name} and joined your household.`, o.by);
      return;
    }
    const hh = st.addHousehold({ id: st.households.alloc(), kind: 'family', head: NONE, members: [], home: -1, settlement: s.id, purse: 12, stores: { rye: 6 } });
    const craftsman = def.kind === 'craftsman';
    const man = createPerson(st, rng, {
      culture: s.culture, sex: 'm', age: rng.range(craftsman ? 26 : 22, craftsman ? 44 : 38), day: now, settlement: s.id, settlementName: s.name, household: hh,
      house: NONE, career: def.career, stage: craftsman ? 1 : 0, tier: craftsman ? 2 : 1, estate: 'free', money: craftsman ? 20 : 4,
    });
    foundHouse(st, rng, man, 'peasant');
    st.setHead(hh, man);
    const wife = createPerson(st, rng, {
      culture: s.culture, sex: 'f', age: Math.max(18, ageYears(man, now) - rng.range(0, 6)), day: now, settlement: s.id, settlementName: s.name, household: hh,
      house: man.house, career: 'none', stage: 0, tier: 1, estate: 'free', byname: man.byname,
    });
    st.marry(man, wife, now);
    let n = 2;
    if (def.kind === 'settlers') {
      const kids = 1 + Math.floor(rng.next() * 2);
      for (let i = 0; i < kids; i++) {
        const c = createPerson(st, rng, {
          culture: s.culture, sex: rng.next() < 0.5 ? 'm' : 'f', age: rng.range(2, 11), day: now, settlement: s.id, settlementName: s.name, household: hh,
          house: man.house, career: 'child', stage: 0, tier: 1, estate: 'free', father: man, mother: wife,
        });
        st.addChild(man, c.id);
        st.addChild(wife, c.id);
        n++;
      }
    }
    const home = this.emptyHome(s.id) ?? pickHome(st, rng, s.id, ['cottage', 'hovel']);
    if (home) st.setHome(hh, home.id);
    st.stats.current.arrivals += n;
    this.data.stats.people += n;
    const who = def.kind === 'settlers' ? `A family of settlers, ${man.first} ${man.byname} and his household (${n})` : `${man.first} ${man.byname}, the ${def.career}, with his wife`;
    this.notify('gain', `${who}, have come to ${s.name}${home ? '' : ', but find no cottage empty and crowd in with neighbours'}.`, o.by);
  }

  hourly(): void {
    const now = this.day;
    let changed = false;
    for (const o of this.data.people.slice()) {
      if (now < o.at) continue;
      this.data.people.splice(this.data.people.indexOf(o), 1);
      changed = true;
      this.arrive(o);
    }
    for (const g of this.data.goods.slice()) {
      if (now < g.at) continue;
      this.data.goods.splice(this.data.goods.indexOf(g), 1);
      changed = true;
      const def = this.deps.economy.good(g.good);
      this.notify('gain', `The cart from ${this.placeName(g.from)} is in: ${Math.floor(g.qty)} ${def?.unit ?? g.good} in your stores.`, g.by);
    }
    if (changed) this.touch();
  }

  coming(person: PersonId): Arrival[] {
    const p = this.person(person);
    if (!p) return [];
    const places = new Set(this.places(person));
    const out: Arrival[] = [];
    for (const o of this.data.people) {
      if (o.by !== person && o.hh !== p.household && !places.has(o.sid)) continue;
      const def = PEOPLE.find((x) => x.id === o.offer);
      out.push({ id: o.id, kind: 'people', what: def ? def.label : 'Folk', arrive: o.at, to: o.sid });
    }
    for (const g of this.data.goods) {
      if (g.by !== person && g.hh !== p.household) continue;
      const def = this.deps.economy.good(g.good);
      const hh = this.state.households.get(g.hh);
      out.push({ id: g.id, kind: 'goods', what: `${Math.floor(g.qty)} ${def?.unit ?? g.good}`, arrive: g.at, to: hh?.settlement ?? -1 });
    }
    return out.sort((a, b) => a.arrive - b.arrive);
  }
}

export function installImports(sim: Simulation, deps: Wave3Deps): ImportsRuntime {
  const I = new Imports(sim, deps);
  const offs: Array<() => void> = [];
  offs.push(sim.registerSystem({ name: 'imports.hour', phase: 'hourly', order: 64, run: () => I.hourly() }));
  const api: ImportsRuntime = {
    goodsOffer: (person) => I.goodsOffer(person),
    sendForGoods: (person, good, qty) => I.sendForGoods(person, good, qty),
    peopleOffer: (person, settlement) => I.peopleOffer(person, settlement),
    sendForPeople: (person, offer, settlement) => I.sendForPeople(person, offer, settlement),
    coming: (person) => I.coming(person),
    places: (person) => I.places(person),
    version: () => I.rev,
    hourly: () => I.hourly(),
    dispose: () => {
      for (const off of offs.splice(0)) off();
      if (sim.services.imports === api) delete sim.services.imports;
    },
  };
  sim.services.imports = api;
  return api;
}
