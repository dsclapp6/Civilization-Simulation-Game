// Tasks (docs/HERO.md §Tasks): what a liege, a villager and a monastery ask of the hero. Offers are made fresh each day
// from the day and the giver (the same day gives the same offers), and only the ones taken are saved.
import { Rng } from '../../core/rng';
import type { AnimState, HeldItem } from '../../core/view';
import type { WorldModel } from '../../world/types';
import type { CareerId } from '../careers';
import { ageYears, fullName, type GameState, type Person, type PersonId } from '../state';
import { xpForTask } from './progress';

/** Experience of a task, its level counted no higher than two above the hero's (a far errand is not a fight). */
function xpAt(w: TaskWorld, kind: 'job' | 'mission' | 'abbey' | 'great', level: number): number {
  return xpForTask(kind, Math.min(level, w.save.level + 2));
}
import type { HeroSave, HeroSite, HeroTask } from './types';

export interface TaskWorld {
  state: GameState;
  world: WorldModel;
  day: number;
  save: HeroSave;
  hero: Person;
  /** Level of the wild at a point. */
  levelAt(x: number, z: number): number;
  /** The lord who holds a settlement's lands (0 = none). */
  lordOf(settlement: number): PersonId;
  /** Is the settlement held by a House at odds with the liege's (war, feud, rival)? Its holder's House, or 0. */
  enemyHouseOf(settlement: number): number;
  /** Second round (campaign.ts): the places the lord would take next, villages first while the hero is new to war. */
  targets?(): ReadonlyArray<{ sid: number }>;
}

/** The lord's order to take a place: the host marches, the hero rides with it. */
export function conquerTask(w: TaskWorld, lord: PersonId, sid: number, at: number): HeroTask {
  const s = w.world.settlements[sid];
  const lv = w.levelAt(s.x, s.z);
  const small = s.kind === 'village' || s.kind === 'hamlet';
  const t = blank(w, lord, at);
  Object.assign(t, {
    kind: 'mission', what: 'conquer', ref: s.id, title: `Take ${s.name} for your lord`,
    pence: Math.round((small ? 40 : 80) + 12 * lv), xp: xpAt(w, small ? 'mission' : 'great', lv) * (small ? 2 : 1),
    loot: small ? 'quest' : 'great-quest', lootLevel: Math.max(lv, w.save.level), dueDay: Math.floor(w.day) + 40,
  } satisfies Partial<HeroTask>);
  return t;
}

function rngFor(w: TaskWorld, giver: PersonId, salt: string): Rng {
  return new Rng(`${w.state.seed}:task:${salt}:${giver}:${Math.floor(w.day)}`);
}

function blank(w: TaskWorld, giver: PersonId, at: number): HeroTask {
  return {
    id: 0, kind: 'job', giver, title: '', objective: 0, what: 'work', ref: 0, need: 1, have: 0, pence: 0, xp: 0, food: 0,
    loot: null, lootLevel: 1, dueDay: Math.floor(w.day) + 3, state: 'active', at,
  };
}

const placeOf = (w: TaskWorld, sid: number): { x: number; z: number; name: string } | null => {
  const s = w.world.settlements[sid];
  return s ? { x: s.x, z: s.z, name: s.name } : null;
};

/** Sites still standing, nearest the hero's home first. */
function openSites(w: TaskWorld, kind: HeroSite['kind'], maxLevel: number): HeroSite[] {
  const home = placeOf(w, w.save.home);
  const hx = home?.x ?? 0, hz = home?.z ?? 0;
  return w.save.sites.filter((s) => s.kind === kind && !s.done && s.level <= maxLevel && !w.save.tasks.some((t) => t.state === 'active' && t.what === 'clear' && t.ref === s.id))
    .sort((a, b) => Math.hypot(a.x - hx, a.z - hz) - Math.hypot(b.x - hx, b.z - hz));
}

// ---------------------------------------------------------------------------------------------
// The liege
// ---------------------------------------------------------------------------------------------

/** Missions a lord has for the knight in his service: a camp to clear, a letter, a ride to look at a place, a city to take, a relic. */
export function liegeOffers(w: TaskWorld, lord: Person): HeroTask[] {
  const out: HeroTask[] = [];
  const lvl = w.save.level;
  const rng = rngFor(w, lord.id, 'liege');
  const home = placeOf(w, w.save.home);
  const at = lord.settlement;
  // 1. a camp of outlaws that troubles his lands
  const camp = openSites(w, 'camp', lvl + 3)[0];
  if (camp) {
    const t = blank(w, lord.id, at);
    Object.assign(t, {
      kind: 'mission', what: 'clear', ref: camp.id, title: `Clear the outlaws from ${camp.label}`,
      pence: Math.round(6 + 3 * camp.level), xp: xpAt(w, 'mission', camp.level), loot: 'quest', lootLevel: camp.level, dueDay: Math.floor(w.day) + 6,
    } satisfies Partial<HeroTask>);
    out.push(t);
  }
  // 2. a letter to a neighbouring lord
  if (home) {
    const others: Array<{ p: Person; d: number; sid: number }> = [];
    for (const s of w.world.settlements) {
      if (s.id === w.save.home) continue;
      const d = Math.hypot(s.x - home.x, s.z - home.z);
      if (d < 900 || d > 5200) continue;
      const lid = w.lordOf(s.id);
      const lp = lid ? w.state.persons.get(lid) : undefined;
      if (!lp || lp.death || lp.id === lord.id || lp.id === w.hero.id || others.some((o) => o.p.id === lp.id)) continue;
      others.push({ p: lp, d, sid: s.id });
    }
    if (others.length) {
      const near = others.filter((o) => w.levelAt(w.world.settlements[o.sid].x, w.world.settlements[o.sid].z) <= lvl + 4);
      const pool = near.length ? near : others.sort((a, b) => a.d - b.d).slice(0, 3);
      const o = pool[Math.floor(rng.next() * pool.length)];
      const t = blank(w, lord.id, at);
      const lv = w.levelAt(w.world.settlements[o.sid].x, w.world.settlements[o.sid].z);
      Object.assign(t, {
        kind: 'mission', what: 'deliver', ref: o.p.id, title: `Carry a letter to ${fullName(o.p)} at ${w.world.settlements[o.sid].name}`,
        pence: Math.round(4 + o.d / 500), xp: xpAt(w, 'mission', Math.max(1, lv - 2)), dueDay: Math.floor(w.day) + 3 + Math.ceil(o.d / 2500),
      } satisfies Partial<HeroTask>);
      out.push(t);
    }
    // 3. a ride to look at a place (a rival's walls, a far market)
    const ring = w.world.settlements.filter((s) => { const d = Math.hypot(s.x - home.x, s.z - home.z); return d > 1500 && d < 6500; });
    const fit = ring.filter((s) => w.levelAt(s.x, s.z) <= lvl + 5);
    const far = fit.length ? fit : ring;
    if (far.length) {
      const s = far[Math.floor(rng.next() * far.length)];
      const t = blank(w, lord.id, at);
      const lv = w.levelAt(s.x, s.z);
      Object.assign(t, {
        kind: 'mission', what: 'reach', ref: s.id, title: `Ride to ${s.name} and bring word of it`,
        pence: Math.round(5 + lv * 1.5), xp: xpAt(w, 'mission', lv), loot: lv >= 6 ? 'quest' : null, lootLevel: lv,
        dueDay: Math.floor(w.day) + 4 + Math.ceil(Math.hypot(s.x - home.x, s.z - home.z) / 2500),
      } satisfies Partial<HeroTask>);
      out.push(t);
    }
  }
  // 4. a place to take: from level 3, once the knight has a little name; villages first (campaign.ts targets)
  if (lvl >= 3 && w.save.renown >= 8 && home && !w.save.tasks.some((t) => t.state === 'active' && t.what === 'conquer')) {
    const first = w.targets?.()[0];
    if (first) out.push(conquerTask(w, lord.id, first.sid, at));
  }
  // 5. a relic of the old kings: from level 18
  if (lvl >= 18) {
    const cache = openSites(w, 'cache', 99)[0];
    if (cache) {
      const t = blank(w, lord.id, at);
      Object.assign(t, {
        kind: 'great', what: 'clear', ref: cache.id, title: `Win the relic of ${cache.label}`,
        pence: Math.round(120 + 10 * cache.level), xp: xpAt(w, 'great', cache.level), loot: 'great-quest', lootLevel: cache.level, dueDay: Math.floor(w.day) + 30,
      } satisfies Partial<HeroTask>);
      out.push(t);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Villagers: odd jobs for a few pence and a loaf
// ---------------------------------------------------------------------------------------------

interface JobKind { title: (n: string) => string; anim: AnimState; hand: HeldItem; food: string }
const JOBS: Partial<Record<CareerId, JobKind>> = {
  farmer: { title: (n) => `Help ${n} in the fields`, anim: 'work_hoe', hand: 'hoe', food: 'bread' },
  yeoman: { title: (n) => `Help ${n} bring in the crop`, anim: 'work_sickle', hand: 'sickle', food: 'bread' },
  cottar: { title: (n) => `Dig ${n}'s garden`, anim: 'work_dig', hand: 'spade', food: 'bread' },
  labourer: { title: (n) => `Carry loads with ${n}`, anim: 'work_lift', hand: 'none', food: 'bread' },
  shepherd: { title: (n) => `Mind ${n}'s flock for a morning`, anim: 'idle', hand: 'crook', food: 'cheese' },
  swineherd: { title: (n) => `Drive ${n}'s pigs to the wood`, anim: 'walk', hand: 'staff', food: 'bread' },
  woodward: { title: (n) => `Fell timber with ${n}`, anim: 'work_axe', hand: 'axe', food: 'bread' },
  miller: { title: (n) => `Carry sacks at ${n}'s mill`, anim: 'work_lift', hand: 'sack', food: 'bread' },
  baker: { title: (n) => `Knead dough for ${n}`, anim: 'work_knead', hand: 'none', food: 'bread' },
  alewife: { title: (n) => `Stir the mash for ${n}`, anim: 'work_stir', hand: 'ladle', food: 'ale' },
  tavern_keeper: { title: (n) => `Carry barrels for ${n}`, anim: 'work_lift', hand: 'none', food: 'ale' },
  cook: { title: (n) => `Turn the spit for ${n}`, anim: 'work_stir', hand: 'ladle', food: 'bread' },
  smith: { title: (n) => `Work the bellows for ${n}`, anim: 'work_hammer', hand: 'hammer', food: 'bread' },
  carpenter: { title: (n) => `Saw planks with ${n}`, anim: 'work_saw', hand: 'saw', food: 'bread' },
  wheelwright: { title: (n) => `Shape spokes for ${n}`, anim: 'work_saw', hand: 'saw', food: 'bread' },
  cooper: { title: (n) => `Hoop barrels for ${n}`, anim: 'work_hammer', hand: 'hammer', food: 'ale' },
  mason: { title: (n) => `Haul stone for ${n}`, anim: 'work_lift', hand: 'none', food: 'bread' },
  tanner: { title: (n) => `Scrape hides for ${n}`, anim: 'work_stir', hand: 'none', food: 'bread' },
  weaver: { title: (n) => `Card wool for ${n}`, anim: 'work_spin', hand: 'distaff', food: 'bread' },
  fuller: { title: (n) => `Tread cloth for ${n}`, anim: 'work_stir', hand: 'none', food: 'bread' },
  butcher: { title: (n) => `Hold the beasts for ${n}`, anim: 'work_lift', hand: 'none', food: 'meat' },
  fisher: { title: (n) => `Mend ${n}'s nets`, anim: 'work_spin', hand: 'none', food: 'fish' },
  merchant: { title: (n) => `Guard ${n}'s wares`, anim: 'idle', hand: 'none', food: 'bread' },
  shopkeeper: { title: (n) => `Mind ${n}'s shop`, anim: 'idle', hand: 'none', food: 'bread' },
  peddler: { title: (n) => `Carry ${n}'s pack to the next village`, anim: 'carry_walk', hand: 'none', food: 'bread' },
};

export function jobKindOf(p: Person): JobKind | null { return JOBS[p.career] ?? null; }

/** May this villager give the hero work? An adult commoner of a trade, at home, not a lord. */
export function canGiveJob(w: TaskWorld, p: Person): boolean {
  if (p.death || p.flags.player || p.flags.captive || p.flags.camp) return false;
  if (p.rankTier >= 5 || p.estate === 'noble' || p.estate === 'clergy') return false;
  const age = ageYears(p, w.day);
  return age >= 16 && age <= 66 && !!JOBS[p.career];
}

export function jobOffer(w: TaskWorld, p: Person): HeroTask | null {
  const kind = JOBS[p.career];
  if (!kind) return null;
  const s = w.world.settlements[p.settlement];
  const lv = s ? w.levelAt(s.x, s.z) : 1;
  const rng = rngFor(w, p.id, 'job');
  const bouts = rng.chance(0.4) ? 2 : 1;
  const t = blank(w, p.id, p.settlement);
  Object.assign(t, {
    kind: 'job', what: 'work', need: bouts, title: kind.title(p.first),
    pence: Math.round((1 + rng.next() * 2 + lv * 0.4) * bouts), food: rng.chance(0.6) ? bouts + 1 : 0, good: kind.food,
    xp: xpAt(w, 'job', lv) * bouts, dueDay: Math.floor(w.day) + 1,
  } satisfies Partial<HeroTask>);
  return t;
}

// ---------------------------------------------------------------------------------------------
// Monasteries: fetch what the brothers lack, drive off the rebels who rob them
// ---------------------------------------------------------------------------------------------

const ABBEY_WANTS: Array<{ good: string; qty: number; what: string }> = [
  { good: 'candle', qty: 6, what: 'candles for the altar' }, { good: 'honey', qty: 3, what: 'honey for the infirmary' },
  { good: 'bread', qty: 8, what: 'bread for the poor at the gate' }, { good: 'firewood', qty: 6, what: 'firewood for the warming room' },
  { good: 'cheese', qty: 4, what: 'cheese for the guest-house' }, { good: 'ale', qty: 2, what: 'ale for the brothers' },
  { good: 'fish', qty: 5, what: 'fish for the Friday table' }, { good: 'vellum', qty: 2, what: 'vellum for the scriptorium' },
];

export function isAbbeyGiver(w: TaskWorld, p: Person): boolean {
  if (p.death || p.flags.player) return false;
  const s = w.world.settlements[p.settlement];
  const house = s && (s.kind === 'abbey' || s.kind === 'priory' || s.kind === 'nunnery');
  return p.estate === 'clergy' && (!!house || p.career === 'priest');
}

export function abbeyOffers(w: TaskWorld, p: Person): HeroTask[] {
  const out: HeroTask[] = [];
  const rng = rngFor(w, p.id, 'abbey');
  const s = w.world.settlements[p.settlement];
  const lv = s ? w.levelAt(s.x, s.z) : 1;
  const want = ABBEY_WANTS[Math.floor(rng.next() * ABBEY_WANTS.length)];
  const f = blank(w, p.id, p.settlement);
  Object.assign(f, {
    kind: 'abbey', what: 'fetch', good: want.good, need: want.qty, title: `Bring ${want.qty} ${want.what}`,
    pence: Math.round(3 + lv), xp: xpAt(w, 'abbey', lv), loot: rng.chance(0.5) ? 'quest' : null, lootLevel: lv, dueDay: Math.floor(w.day) + 5,
  } satisfies Partial<HeroTask>);
  out.push(f);
  const rebels = openSites(w, 'rebels', w.save.level + 4)[0];
  if (rebels) {
    const t = blank(w, p.id, p.settlement);
    Object.assign(t, {
      kind: 'abbey', what: 'clear', ref: rebels.id, title: `Drive off the rebels at ${rebels.label}`,
      pence: Math.round(8 + 2.5 * rebels.level), xp: xpAt(w, 'abbey', rebels.level) * 2, loot: 'quest', lootLevel: rebels.level, dueDay: Math.floor(w.day) + 7,
    } satisfies Partial<HeroTask>);
    out.push(t);
  }
  return out;
}
