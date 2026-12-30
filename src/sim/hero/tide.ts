// The tide of war (docs/WAR.md §The tide of war): the kings and great lords do not wait for the hero. Every few days one of them gathers a
// host against a place of another's; word of it comes to the hero, and a few days later the letter that it has fallen — the place and
// the villages about it, with fires in it, his flags over it and his men on its roads from then on. A conqueror who is no friend of
// the hero's lord has his name too, and sends men after him for as long as he holds what he took, until a treaty with the place, or
// time, calls them off. Places the hero holds, his lord's seat, and wherever he happens to be are never taken behind his back: those
// are fought for with him there (sieges, missions.ts). State in HeroSave.tide.
import { dist, type P2 } from '../../core/math';
import type { Zone } from './companions';
import { fullName, NONE, TITLE_RANK, type HouseId, type TitleKind } from '../state';
import type { HeroCore } from './campaign';
import { titleOfPlace } from './campaign';
import { marshalHolds } from './marshal';

export interface TideWord { day: number; text: string; sid: number }
export interface TideFoe { house: HouseId; sid: number; by: string; until: number; next: number; sent: number; /** The lord he left (turncoat.ts): not a conqueror, and no treaty stops him. */ lord?: number }
export interface TideSave {
  /** Day the next host gathers. */
  next: number;
  plan?: { house: HouseId; from: HouseId; sids: number[]; day: number };
  word: TideWord[];
  foes: TideFoe[];
}

/** The first host gathers in the hero's second week or so, and one every so many days after it. */
const FIRST: readonly [number, number] = [4, 7];
const EVERY: readonly [number, number] = [6, 11];
/** From the word to the fall. */
const MARCH: readonly [number, number] = [2, 3.5];
/** A place this near a conqueror's own is in his reach (m); villages this near the place fall with it. */
const REACH = 9000, ABOUT = 3000;
/** The hero is this far from a place that falls (m). */
const AWAY = 700;
/** How long they look for him, and the days between one party and the next. */
const HATE_DAYS = 26;
const HUNT: readonly [number, number] = [1.6, 3.6];

export interface TidePorts {
  at: { x: number; z: number } | null;
  zone: Zone | null | undefined;
  /** Nothing is sent at him now (a fight, a scene, a roof over his head). */
  quiet: boolean;
  hunt(from: number, label: string): boolean;
}

interface Realm { holderOf(sid: number): HouseId; root(h: HouseId): HouseId; chain(h: HouseId): HouseId[] }
type Mil = { realm?: Realm; holderOf?(sid: number): HouseId; occupy?(sid: number, by: HouseId): void; declareFeud?(a: HouseId, b: HouseId, days?: number, why?: string): void };

const TITLE: Partial<Record<TitleKind, [string, string]>> = { kingdom: ['King', 'Queen'], county: ['Earl', 'Countess'], barony: ['Baron', 'Lady'] };

/** "King Harold", "Earl Ralph of Kirkstad"… */
export function styled(H: HeroCore, house: HouseId): string {
  const st = H.sim.state, h = st.houses.get(house), p = h ? st.persons.get(h.head) : undefined;
  if (!p) return h?.name ? `the House of ${h.name}` : 'a strange lord';
  const top = [...st.titlesHeldBy(p.id)].map((t) => t.kind).filter((k) => TITLE[k]).sort((a, b) => TITLE_RANK[b] - TITLE_RANK[a])[0];
  const w = top ? TITLE[top] : undefined;
  return top === 'kingdom' && w ? `${w[p.sex === 'f' ? 1 : 0]} ${p.first}` : `${w ? w[p.sex === 'f' ? 1 : 0] : p.sex === 'f' ? 'Lady' : 'Lord'} ${fullName(p)}`;
}

const realmOf = (H: HeroCore, m: Mil | undefined): { holder(sid: number): HouseId; root(h: HouseId): HouseId } | null => {
  if (!m?.holderOf) return null;
  const pol = H.sim.services.politics as { liegeOf?(h: HouseId): HouseId } | undefined;
  return {
    holder: (sid) => m.holderOf!(sid),
    root: (h) => { let c = h; for (let i = 0; i < 8; i++) { const l = pol?.liegeOf?.(c) ?? NONE; if (!l || l === c) break; c = l; } return c; },
  };
};

export function tideSave(H: HeroCore): TideSave | null { return save(H); }
function save(H: HeroCore): TideSave | null {
  const d = H.data();
  if (!d) return null;
  if (!d.tide) { const rng = H.sim.rng('hero.tide'); d.tide = { next: H.day + rng.range(FIRST[0], FIRST[1]), word: [], foes: [] }; H.touch(); }
  return d.tide;
}

function tell(H: HeroCore, t: TideSave, kind: 'info' | 'danger' | 'quest' | 'gain', text: string, sid: number): void {
  t.word.unshift({ day: Math.floor(H.day), text, sid });
  t.word.length = Math.min(t.word.length, 12);
  H.notify(kind, text);
}

/** Metres outside a place within which he counts as standing in it. */
const CLOSE = 150;

/** Who goes for what: the power with the most to win nearest its own land, and nearest the hero, so that he sees something of it. */
export function choose(H: HeroCore, at: P2 | null): { house: HouseId; from: HouseId; sids: number[] } | null {
  const d = H.data(), m = H.sim.services.military as Mil | undefined, R = realmOf(H, m), w = H.sim.world;
  if (!d || !R) return null;
  const rng = H.sim.rng('hero.tide');
  const holder = w.settlements.map((s) => R.holder(s.id));
  // the independent powers; with one crown over everyone, its great vassals against each other
  let side = holder.map((h) => (h ? R.root(h) : NONE));
  if (new Set(side.filter(Boolean)).size < 2) side = holder;
  const mine = new Set(d.held ?? []);
  let best: { house: HouseId; from: HouseId; sids: number[] } | null = null, bs = -Infinity;
  for (const s of w.settlements) {
    if (!holder[s.id] || mine.has(s.id) || s.id === d.home || (at && dist(at.x, at.z, s.x, s.z) < s.radius + AWAY)) continue;
    const near = new Map<HouseId, number>();
    for (const q of w.settlements) {
      const a = side[q.id];
      if (!a || a === side[s.id]) continue;
      near.set(a, Math.min(near.get(a) ?? Infinity, dist(q.x, q.z, s.x, s.z)));
    }
    for (const [a, far] of near) {
      if (far > REACH) continue;
      const head = H.sim.state.persons.get(H.sim.state.houses.get(a)?.head ?? 0);
      if (!head || head.death || head.id === d.person) continue;
      const score = -far / 1500 - (at ? dist(at.x, at.z, s.x, s.z) / 2600 : 0) + (s.kind === 'city' || s.kind === 'castle' || s.kind === 'town' ? 0.8 : 0) + rng.range(0, 3.2);
      if (score > bs) { bs = score; best = { house: a, from: holder[s.id], sids: [s.id] }; }
    }
  }
  if (!best) return null;
  const s0 = w.settlements[best.sids[0]];
  for (const q of w.settlements.map((s) => ({ s, d: dist(s.x, s.z, s0.x, s0.z) })).sort((a, b) => a.d - b.d)) {
    if (best.sids.length >= 4 || q.d > ABOUT) break;
    if (q.s.id === s0.id || holder[q.s.id] !== best.from || mine.has(q.s.id) || q.s.id === d.home) continue;
    if (at && dist(at.x, at.z, q.s.x, q.s.z) < q.s.radius + AWAY) continue;
    best.sids.push(q.s.id);
  }
  return best;
}

const names = (H: HeroCore, sids: readonly number[]): string => {
  const n = sids.map((s) => H.sim.world.settlements[s]?.name ?? 'a village');
  return n.length < 2 ? n[0] : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
};

/** The place is his: flags, lordship, fires, and what he thinks of the hero. */
export function fall(H: HeroCore, t: TideSave, plan: { house: HouseId; from: HouseId; sids: number[] }): void {
  const d = H.data(), sim = H.sim, m = sim.services.military as Mil | undefined, R = realmOf(H, m);
  if (!d || !R) return;
  const rng = sim.rng('hero.tide');
  const who = styled(H, plan.house), was = styled(H, plan.from);
  const head = sim.state.houses.get(plan.house)?.head ?? NONE;
  const pol = sim.services.politics as { bestow?(title: number, to: number, liege: number, why: string): { ok: boolean } } | undefined;
  const hap = sim.services.happenings;
  if (plan.from && plan.from !== plan.house) m?.declareFeud?.(plan.house, plan.from, 24, `the taking of ${sim.world.settlements[plan.sids[0]]?.name}`);
  for (const sid of plan.sids) {
    const title = titleOfPlace(sim, sid);
    if (title && head && title.holder !== head) pol?.bestow?.(title.id, head, NONE, 'taken by the sword');
    m?.occupy?.(sid, plan.house);
    // it did not go without a fight: some of it is burnt out, and some of it still burns
    const homes = (sim.state.buildingsAt.get(sid) ?? []).filter((b) => b.construction >= 1 && b.damage < 0.4 && !b.onFire && !hap?.wouldBurn?.(b.id));
    const n = Math.min(homes.length, sid === plan.sids[0] ? 5 : 2);
    for (let i = 0; i < n; i++) {
      const b = homes.splice(rng.int(0, homes.length - 1), 1)[0];
      hap?.setFire?.(b.id, { burnt: i % 2 === 0 });
    }
  }
  sim.view?.lordsChanged?.();
  const liege = sim.state.persons.get(d.liege), myRoot = liege?.house ? R.root(liege.house) : NONE;
  const ours = !!myRoot && myRoot === R.root(plan.house);
  const lost = !!myRoot && myRoot === R.root(plan.from) && !ours;
  const main = plan.sids[0], area = names(H, plan.sids);
  t.foes = t.foes.filter((f) => f.lord || !plan.sids.includes(f.sid));
  let tail = ours ? ' It is your own lord\'s side that has it.' : '';
  if (!ours && (lost || rng.chance(0.6))) {
    t.foes.push({ house: plan.house, sid: main, by: who, until: H.day + HATE_DAYS, next: H.day + rng.range(HUNT[0], HUNT[1]), sent: 0 });
    tail = lost ? ' It was your lord\'s side that lost it, and he has your name: watch the roads.' : ' He has heard of you, and does not like what he heard: watch the roads.';
  }
  tell(H, t, lost ? 'danger' : 'quest', `A rider brings a letter: ${who} has taken ${area} from ${was}.${tail}`, main);
  sim.state.log(H.day, 'war', `${who} took ${area} from ${was}.`, head ? [head] : []);
  H.touch();
}

export function tideHourly(H: HeroCore, P: TidePorts): void {
  const d = H.data(), t = save(H);
  if (!d || !t) return;
  const rng = H.sim.rng('hero.tide');
  if (!t.plan && H.day >= t.next) {
    const c = choose(H, P.at);
    t.next = H.day + (c ? rng.range(EVERY[0], EVERY[1]) : 1);
    if (c) {
      const days = rng.range(MARCH[0], MARCH[1]);
      t.plan = { ...c, day: H.day + days };
      tell(H, t, 'info', `Word on the road: ${styled(H, c.house)} is gathering a host, and means to have ${names(H, c.sids.slice(0, 1))}.`, c.sids[0]);
    }
    H.touch();
  }
  if (t.plan && H.day >= t.plan.day) {
    const s = H.sim.world.settlements[t.plan.sids[0]];
    const mine = new Set(d.held ?? []);
    // he stands in it, or it has become his own meanwhile: not behind his back
    if (mine.has(s.id) || s.id === d.home) { delete t.plan; H.touch(); }
    // (half a day late he comes though the hero is within sight of it; while he stands in the place itself, not at all)
    else if (H.day > t.plan.day + 2) {
      tell(H, t, 'gain', `${styled(H, t.plan.house)} came within sight of ${s.name}, heard who was in it, and has gone home to think.`, s.id);
      delete t.plan;
      H.touch();
    } else if (!P.at || dist(P.at.x, P.at.z, s.x, s.z) >= s.radius + (H.day > t.plan.day + 0.5 ? CLOSE : AWAY * 0.6)) {
      const plan = t.plan;
      delete t.plan;
      plan.sids = plan.sids.filter((q) => !mine.has(q) && q !== d.home);
      // (a host of the hero's may be standing in it: marshal.ts)
      if (marshalHolds(H, s.id, styled(H, plan.house)) !== true) fall(H, t, plan);
      else H.touch();
    }
  }
  hunt(H, t, P);
}

/** A conqueror's men come after the hero on the road. */
function hunt(H: HeroCore, t: TideSave, P: TidePorts): void {
  const d = H.data()!, m = H.sim.services.military as Mil | undefined;
  const was = t.foes.length;
  t.foes = t.foes.filter((f) => f.lord || f.until > H.day && (m?.holderOf?.(f.sid) ?? f.house) === f.house && !d.treaties?.some((q) => q.sid === f.sid));
  if (t.foes.length !== was) H.touch();
  if (P.quiet || !P.at) return;
  for (const f of t.foes) {
    if (H.day < f.next) continue;
    if (!P.hunt(f.sid, `${f.by}'s men`)) continue; // (no road by him: they will find him on one)
    const rng = H.sim.rng('hero.tide');
    f.sent++;
    f.next = H.day + rng.range(HUNT[0], HUNT[1]) * (1 + f.sent * 0.15);
    H.touch();
    return;
  }
}

/** What the War page shows. */
export function tideView(H: HeroCore): { word: TideWord[]; foes: Array<{ by: string; place: string; days: number; nemesis?: true }> } {
  const t = H.data()?.tide;
  return { word: t?.word ?? [], foes: (t?.foes ?? []).map((f) => ({ by: f.by, place: H.sim.world.settlements[f.sid]?.name ?? '', days: Math.max(1, Math.ceil(f.until - H.day)), ...(f.lord ? { nemesis: true as const } : {}) })) };
}
