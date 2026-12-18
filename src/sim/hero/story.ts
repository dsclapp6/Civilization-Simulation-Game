// The story engine (docs/STORY.md): walks the chapters and side quests of script.ts through the open world. A chapter is a
// list of steps (talk to someone of the tale, reach a place, fight what waits there, a duel, clear an outlaws' camp, ride
// with the lord's host, hire men, keep a vigil, make a choice, raise a banner, march under it). People of the tale are
// bound to real people of the world (the liege, the priest of his seat, the lord of a rival town, the High King of the
// largest city); the wild places (a wolves' den, the Green Chapel, the mere) are found once from the land and saved.
// The story only reads and writes the hero's save and asks the world through the ports the hero runtime gives it.
import { createPerson } from '../people';
import { foundHouse } from '../family';
import { Rng } from '../../core/rng';
import { fullName, NONE, type Person, type PersonId } from '../state';
import { formatMoney } from '../money';
import type { AnimalKind } from '../../core/domain';
import type { HeroCore } from './campaign';
import * as C from './campaign';
import { escortDest } from './scenarios';
import {
  ACTS, CHAPTERS, SCENES, SIDE_BY_ID, SIDE_QUESTS, STORY_TITLE,
  type Chapter, type FoeSpec, type PlaceId, type Reward, type Role, type Scene, type SceneRef, type SideQuest, type SpotId, type Step,
} from './script';
import type { HeroSave, LootSource, StorySave } from './types';
import { MAX_LEVEL } from './types';

// ---------------------------------------------------------------------------------------------
// Ports
// ---------------------------------------------------------------------------------------------

export interface StoryZone {
  agent(id: PersonId): { x: number; z: number } | null | undefined;
  animals(): ReadonlyArray<{ id: number }>;
  summon?(id: PersonId, x: number, z: number, yaw?: number): void;
  dismiss?(id: PersonId): void;
  summonAnimal?(kind: AnimalKind, x: number, z: number, hostile: boolean): number;
  dismissAnimal?(id: number): void;
}
export interface StoryCombat {
  engage(sides: Array<{ faction: string; people: PersonId[]; animals?: number[] }>, opts?: { at?: { x: number; z: number }; reason?: string; yieldAllowed?: boolean }): number;
  isFighting(id: PersonId): boolean;
}

/** What the story needs of the hero runtime (index.ts storyPorts). */
export interface StoryPorts {
  H: HeroCore;
  zone: StoryZone | undefined;
  combat: StoryCombat | undefined;
  /** Where the hero stands. */
  at: { x: number; z: number } | null;
  lordOf(sid: number): PersonId;
  addItem(def: string, level: number, why: string): number;
  giveLoot(src: LootSource, level: number, why: string): void;
  owned(): Set<string>;
  recompute(): void;
  /** The liege's host marches on a place, the hero with it (no renown asked: the tale sends him). */
  march(sid: number): { ok: boolean; reason?: string; message?: string };
  /** The hero's own host marches on a place. */
  marchOwn(sid: number, size: number): { ok: boolean; reason?: string };
  /** Put the marker on a person of the tale or a place (the objectives' "Find"), or clear it. */
  pin(target: { person?: PersonId; x: number; z: number; label: string } | null): void;
  /** The realm's map of who holds what is stale (a house founded). */
  realmChanged(): void;
  /** Is the hero in the field with a host? */
  inHost(): boolean;
  /** Open the Story tab (a scene to read). */
  open(): void;
  /** The settlement the hero stands in, else −1. */
  settlementAt(x: number, z: number): number;
}

type Result = { ok: boolean; reason?: string; message?: string };

// ---------------------------------------------------------------------------------------------
// The save
// ---------------------------------------------------------------------------------------------

export function storyOf(d: HeroSave | null | undefined): StorySave | null {
  const S = d?.story && d.story.on ? d.story : null;
  if (S) syncChapter(S);
  return S;
}

/** The chapters of the first script, in its order: a save from before `chId` was kept is read by it. */
export const CHAPTER_ORDER_V1: readonly string[] = [
  'muster', 'wolves', 'letter', 'greenwood', 'firstblood', 'vigil', 'trial', 'greenknight', 'secondvillage', 'company', 'lands', 'hermit',
  'twrch', 'lady', 'perilous', 'siege', 'banner', 'blackknight', 'crown', 'grail',
];

/** Keeps the chapter index on the chapter the save names, wherever the script has put it since. */
export function syncChapter(S: StorySave): void {
  if (S.chId === undefined) S.chId = S.ch < CHAPTER_ORDER_V1.length ? CHAPTER_ORDER_V1[S.ch] : '#done';
  const at = S.chId === '#done' ? CHAPTERS.length : CHAPTERS.findIndex((c) => c.id === S.chId);
  if (at >= 0 && at !== S.ch) S.ch = at;
}

/** Where a chapter stands in the script (CHAPTERS.length when it is not in it). */
export function chapterIndex(id: string): number { const i = CHAPTERS.findIndex((c) => c.id === id); return i < 0 ? CHAPTERS.length : i; }

/** Begins the story of a hero run that has none yet (unless the run was made without it). */
export function ensureStory(P: StoryPorts): StorySave | null {
  const d = P.H.data();
  if (!d) return null;
  if (d.story) return d.story.on ? d.story : null;
  if (P.H.sim.state.run.hero?.story === false) return null;
  const S: StorySave = { on: true, ch: 0, chId: CHAPTERS[0].id, step: 0, at: P.H.day, flags: {}, cast: {}, places: {}, spots: {}, side: {}, foes: {}, beasts: {}, sites: {}, scenes: [], log: [] };
  d.story = S;
  S.places.seat = d.home;
  chronicle(P, S, `The tale of ${STORY_TITLE} begins at {seat}.`);
  P.H.notify('quest', fill(P, S, `${ACTS[1].title}. The muster bell rings at {seat}: speak to {lord} (the Hero page, U, has the Story).`));
  P.H.touch();
  return S;
}

function chronicle(P: StoryPorts, S: StorySave, text: string): void {
  S.log.push({ day: Math.floor(P.H.day), text: fill(P, S, text) });
  if (S.log.length > 80) S.log.splice(0, S.log.length - 80);
}

// ---------------------------------------------------------------------------------------------
// The cast, the places, the wild spots
// ---------------------------------------------------------------------------------------------

const CHURCHES: ReadonlySet<string> = new Set(['church', 'chapel', 'abbey_church', 'cathedral']);
const RELIGIOUS: ReadonlySet<string> = new Set(['abbey', 'priory', 'nunnery']);

function alive(P: StoryPorts, id: PersonId | undefined): Person | undefined {
  if (!id) return undefined;
  const p = P.H.sim.state.persons.get(id);
  return p && !p.death && !p.flags.captive ? p : undefined;
}

function residents(P: StoryPorts, sid: number): Person[] {
  if (sid < 0) return [];
  return P.H.sim.state.residentsOf(sid).filter((p) => !p.death && !p.flags.captive && !p.flags.player);
}

function ageOf(P: StoryPorts, p: Person): number { return (P.H.day - p.birthDay) / 16; }

/** Settlements by distance from a point (the nearest first). */
function byDistance(P: StoryPorts, x: number, z: number, pred: (s: { id: number; kind: string }) => boolean): number[] {
  return P.H.sim.world.settlements.filter((s) => pred(s)).map((s) => ({ id: s.id, d: Math.hypot(s.x - x, s.z - z) })).sort((a, b) => a.d - b.d).map((s) => s.id);
}

function homeXZ(P: StoryPorts, S: StorySave): { x: number; z: number } {
  const s = P.H.sim.world.settlements[S.places.seat ?? P.H.data()?.home ?? 0];
  return s ? { x: s.x, z: s.z } : { x: 0, z: 0 };
}

/** A settlement of the tale, found once (rivalSeat and city again if they have been taken since). */
export function placeOf(P: StoryPorts, S: StorySave, id: PlaceId): number {
  const d = P.H.data();
  const world = P.H.sim.world;
  const home = homeXZ(P, S);
  const have = S.places[id];
  // a place that can be taken and held: foreign, not yet the hero's, with a lordship of its own to be given (a bare castle has none)
  const foreign = (sid: number): boolean => P.H.foreignHouseOf(sid) !== 0 && !(d?.held ?? []).includes(sid) && !!C.titleOfPlace(P.H.sim, sid);
  if (id === 'held') return C.heldPlaces(P.H)[0] ?? (d?.held ?? [])[0] ?? -1;
  if (id === 'seat') return S.places.seat ?? d?.home ?? -1;
  if (have !== undefined && have >= 0 && ((id !== 'rivalSeat' && id !== 'city') || foreign(have) || S.ownTarget === have)) return have;
  let sid = -1;
  switch (id) {
    case 'dest': sid = escortDest(P.H.sim, S.places.seat ?? 0); if (sid < 0) sid = byDistance(P, home.x, home.z, (s) => s.id !== S.places.seat && !RELIGIOUS.has(s.kind))[0] ?? -1; break;
    case 'town': sid = byDistance(P, home.x, home.z, (s) => s.id !== S.places.seat && (s.kind === 'town' || s.kind === 'city'))[0] ?? byDistance(P, home.x, home.z, (s) => s.id !== S.places.seat)[0] ?? -1; break;
    case 'abbey': sid = byDistance(P, home.x, home.z, (s) => RELIGIOUS.has(s.kind))[0] ?? (S.places.seat ?? -1); break;
    case 'court': {
      // the High King's court: the greatest city (the most people), else the greatest town
      let best = -1, n = -1;
      for (const s of world.settlements) {
        if (s.kind !== 'city' && s.kind !== 'town') continue;
        const k = P.H.sim.state.residentsOf(s.id).length + (s.kind === 'city' ? 100000 : 0);
        if (k > n) { n = k; best = s.id; }
      }
      sid = best >= 0 ? best : (S.places.seat ?? -1);
      break;
    }
    case 'rivalSeat': {
      const from = C.heldPlaces(P.H).length && S.ch >= chapterIndex('banner') ? world.settlements[C.heldPlaces(P.H)[0]] : world.settlements[S.places.seat ?? 0];
      const fx = from?.x ?? home.x, fz = from?.z ?? home.z;
      const near = byDistance(P, fx, fz, (s) => !RELIGIOUS.has(s.kind) && foreign(s.id));
      const walled = near.find((x) => { const s = world.settlements[x]; return (s.kind === 'town' || s.kind === 'city' || s.kind === 'castle') && Math.hypot(s.x - fx, s.z - fz) < 9000; });
      sid = walled ?? near[0] ?? byDistance(P, home.x, home.z, (s) => s.id !== S.places.seat && !RELIGIOUS.has(s.kind))[0] ?? -1;
      break;
    }
    case 'city': {
      const held = C.heldPlaces(P.H);
      const from = held.length ? world.settlements[held[0]] : world.settlements[S.places.seat ?? 0];
      const fx = from?.x ?? home.x, fz = from?.z ?? home.z;
      sid = byDistance(P, fx, fz, (s) => s.kind === 'city' && foreign(s.id))[0] ?? byDistance(P, fx, fz, (s) => s.kind === 'town' && foreign(s.id))[0] ?? -1;
      break;
    }
  }
  S.places[id] = sid;
  return sid;
}

/** A person of the tale: found once, found again if he has died. */
export function castOf(P: StoryPorts, S: StorySave, role: Role): Person | undefined {
  const have = alive(P, S.cast[role]);
  if (have && (role !== 'lord' || have.id === P.H.data()?.liege)) return have;
  const d = P.H.data();
  if (!d) return undefined;
  const seat = S.places.seat ?? d.home;
  const near = (sid: number, pred: (p: Person) => boolean): Person | undefined => residents(P, sid).find(pred);
  const nearAny = (pred: (p: Person) => boolean, from = seat): Person | undefined => {
    const s = P.H.sim.world.settlements[from];
    for (const sid of byDistance(P, s?.x ?? 0, s?.z ?? 0, () => true).slice(0, 14)) { const p = near(sid, pred); if (p) return p; }
    return undefined;
  };
  let p: Person | undefined;
  switch (role) {
    case 'lord': p = alive(P, d.liege); break;
    case 'captain': {
      // the captain of the garrison: a sergeant or man-at-arms of the seat, else its oldest soldier (never the lord himself)
      const men = residents(P, seat).filter((x) => x.id !== d.liege && x.id !== d.person && x.sex === 'm');
      p = men.find((x) => x.career === 'sergeant') ?? men.find((x) => x.career === 'man_at_arms' || x.career === 'knight')
        ?? men.filter((x) => x.career === 'soldier' || x.career === 'archer' || x.career === 'crossbowman').sort((a, b) => a.birthDay - b.birthDay)[0]
        ?? nearAny((x) => x.career === 'sergeant' || x.career === 'man_at_arms') ?? alive(P, d.liege);
      break;
    }
    case 'priest': p = near(seat, (x) => x.career === 'priest') ?? nearAny((x) => x.career === 'priest') ?? alive(P, d.liege); break;
    case 'hermit': { const ab = placeOf(P, S, 'abbey'); p = near(ab, (x) => x.career === 'prior' || x.career === 'monk' || x.career === 'abbot') ?? near(ab, (x) => x.estate === 'clergy') ?? castOf(P, S, 'priest'); break; }
    case 'rival': { const rs = placeOf(P, S, 'rivalSeat'); p = alive(P, rs >= 0 ? P.lordOf(rs) : 0) ?? near(rs, (x) => x.rankTier >= 4); break; }
    case 'king': { const ct = placeOf(P, S, 'court'); p = alive(P, ct >= 0 ? P.lordOf(ct) : 0) ?? near(ct, (x) => x.rankTier >= 5) ?? near(ct, (x) => x.career === 'clerk' || x.career === 'merchant'); break; }
    case 'smith': p = nearAny((x) => x.career === 'smith'); break;
    case 'shepherd': p = near(seat, (x) => x.career === 'shepherd' || x.career === 'swineherd') ?? nearAny((x) => x.career === 'shepherd' || x.career === 'farmer'); break;
    case 'tavern': p = nearAny((x) => x.career === 'tavern_keeper' || x.career === 'alewife'); break;
    case 'merchant': p = near(placeOf(P, S, 'town'), (x) => x.career === 'merchant' || x.career === 'shopkeeper') ?? nearAny((x) => x.career === 'merchant' || x.career === 'peddler' || x.career === 'shopkeeper'); break;
    case 'herald': p = near(placeOf(P, S, 'town'), (x) => x.career === 'clerk' || x.career === 'steward') ?? nearAny((x) => x.career === 'clerk') ?? castOf(P, S, 'merchant'); break;
    case 'lady': p = near(placeOf(P, S, 'town'), (x) => x.sex === 'f' && ageOf(P, x) >= 55 && x.rankTier < 5) ?? nearAny((x) => x.sex === 'f' && ageOf(P, x) >= 55 && x.rankTier < 5); break;
  }
  if (p) { S.cast[role] = p.id; P.H.touch(); }
  return p;
}

const SPOT_RULE: Record<SpotId, { min: number; max: number; prefer: 'forest' | 'high' | 'open' | 'low' }> = {
  den: { min: 300, max: 650, prefer: 'forest' }, green: { min: 0, max: 0, prefer: 'open' }, chapel: { min: 1800, max: 3200, prefer: 'low' },
  boar: { min: 2000, max: 4200, prefer: 'forest' }, lake: { min: 1500, max: 3000, prefer: 'low' }, stone: { min: 900, max: 2400, prefer: 'high' },
  barrow: { min: 700, max: 1600, prefer: 'open' }, moor: { min: 1300, max: 3000, prefer: 'high' }, herne: { min: 900, max: 2400, prefer: 'forest' },
  glen: { min: 500, max: 1300, prefer: 'forest' }, relic: { min: 800, max: 1800, prefer: 'forest' }, road: { min: 0, max: 0, prefer: 'open' },
  robin: { min: 1100, max: 2600, prefer: 'forest' }, tourney: { min: 0, max: 0, prefer: 'open' }, ambush: { min: 0, max: 0, prefer: 'forest' },
  well: { min: 600, max: 1400, prefer: 'high' }, fisher: { min: 4000, max: 7000, prefer: 'low' },
  beacon: { min: 600, max: 1500, prefer: 'high' }, ford: { min: 700, max: 1800, prefer: 'low' }, bridge: { min: 1200, max: 3200, prefer: 'low' },
  raid: { min: 1500, max: 3200, prefer: 'open' }, field: { min: 2200, max: 4200, prefer: 'open' }, fountain: { min: 1200, max: 2800, prefer: 'forest' },
  isle: { min: 2000, max: 4500, prefer: 'low' }, beast: { min: 2500, max: 5000, prefer: 'forest' }, wash: { min: 2500, max: 6000, prefer: 'low' },
  commons: { min: 800, max: 2000, prefer: 'open' }, fen: { min: 1500, max: 3500, prefer: 'low' },
};

function dry(P: StoryPorts, x: number, z: number): boolean {
  const w = P.H.sim.world;
  const s = w.waterSurfaceAt(x, z);
  return s === null || s === undefined || s < w.heightAt(x, z) - 0.05;
}

/** The best point of a ring round (cx, cz), away from every settlement and out of the water. */
function wild(P: StoryPorts, id: string, cx: number, cz: number, min: number, max: number, prefer: 'forest' | 'high' | 'open' | 'low'): { x: number; z: number } {
  const w = P.H.sim.world;
  const rng = new Rng(`${P.H.sim.state.seed}:story-spot:${id}`);
  let best: { x: number; z: number; v: number } | null = null;
  for (let i = 0; i < 90; i++) {
    const a = rng.next() * Math.PI * 2, r = min + rng.next() * (max - min);
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    if (!dry(P, x, z)) continue;
    let crowd = false;
    for (const s of w.settlements) if (Math.hypot(s.x - x, s.z - z) < s.radius + 160) { crowd = true; break; }
    if (crowd) continue;
    const h = w.heightAt(x, z), f = w.forestAt(x, z);
    const v = prefer === 'forest' ? f * 100 - h * 0.02 : prefer === 'high' ? h : prefer === 'low' ? -h + f * 20 : (1 - f) * 100 + h * 0.02;
    if (!best || v > best.v) best = { x, z, v };
  }
  return best ? { x: best.x, z: best.z } : { x: cx + min, z: cz };
}

/** The nearest river bank in a ring round a point, a few metres off the water. */
function bank(P: StoryPorts, from: { x: number; z: number }, min: number, max: number, off: number): { x: number; z: number } | null {
  let best: { x: number; z: number; d: number } | null = null;
  for (const r of P.H.sim.world.rivers) {
    for (let i = 0; i < r.points.length; i++) {
      const pt = r.points[i];
      const d = Math.hypot(pt.x - from.x, pt.z - from.z);
      if (d > min && d < max && (!best || d < best.d)) best = { x: pt.x + (r.widths[i] ?? 6) / 2 + off, z: pt.z, d };
    }
  }
  return best ? { x: best.x, z: best.z } : null;
}

/** A wild place of the tale, found once from the land. */
export function spotOf(P: StoryPorts, S: StorySave, id: SpotId): { x: number; z: number } {
  const have = S.spots[id];
  if (have) return have;
  const w = P.H.sim.world;
  const home = homeXZ(P, S);
  let at: { x: number; z: number } | null = null;
  const sett = (sid: number) => (sid >= 0 ? w.settlements[sid] : undefined);
  if (id === 'green') at = { x: home.x + 14, z: home.z + 10 };
  else if (id === 'tourney') { const t = sett(placeOf(P, S, 'town')); at = t ? { x: t.x + t.radius * 0.5, z: t.z + 12 } : { x: home.x + 30, z: home.z }; }
  else if (id === 'road' || id === 'ambush') {
    const to = sett(placeOf(P, S, id === 'road' ? 'abbey' : 'dest'));
    if (to) {
      const mx = (home.x + to.x) / 2, mz = (home.z + to.z) / 2;
      at = wild(P, id, mx, mz, 0, 260, 'forest');
    }
  } else if (id === 'lake') {
    // the mere: the nearest lake shore, else the nearest river bank
    let best: { x: number; z: number; d: number } | null = null;
    for (const l of w.lakes) for (const pt of l.outline) { const d = Math.hypot(pt.x - home.x, pt.z - home.z); if (d > 300 && d < 12000 && (!best || d < best.d)) best = { x: pt.x, z: pt.z, d }; }
    at = best ?? bank(P, home, 600, 9000, 6);
  } else if (id === 'fisher') at = bank(P, home, 4000, 9000, 8);
  else if (id === 'bridge' || id === 'ford') at = bank(P, home, SPOT_RULE[id].min, SPOT_RULE[id].max * 2.5, 3);
  else if (id === 'wash' || id === 'isle') at = bank(P, home, SPOT_RULE[id].min, 9000, 7);
  else if (id === 'raid') {
    // the rival's farms: the fields round his seat
    const r = sett(placeOf(P, S, 'rivalSeat'));
    if (r) at = wild(P, id, r.x, r.z, r.radius + 120, r.radius + 600, 'open');
  }
  if (!at) { const r = SPOT_RULE[id]; at = wild(P, id, home.x, home.z, Math.max(200, r.min), Math.max(400, r.max), r.prefer); }
  S.spots[id] = { x: Math.round(at.x), z: Math.round(at.z) };
  P.H.touch();
  return S.spots[id]!;
}

// ---------------------------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------------------------

function nameOf(p: Person | undefined, fallback: string): string { return p ? fullName(p) : fallback; }

/** Fills the script's {placeholders} from the world. */
export function fill(P: StoryPorts, S: StorySave, text: string): string {
  if (!text.includes('{')) return text;
  const me = P.H.me();
  const sname = (sid: number, fb: string): string => (sid >= 0 ? P.H.sim.world.settlements[sid]?.name ?? fb : fb);
  const sir = S.flags.knighted ? 'Sir ' : '';
  const held = C.heldPlaces(P.H).map((sid) => sname(sid, ''));
  return text.replace(/\{(\w+)\}/g, (_m, k: string) => {
    switch (k) {
      case 'hero': return me?.first ?? 'you';
      case 'Hero': return `${sir}${me ? fullName(me) : 'you'}`;
      case 'lord': return nameOf(castOf(P, S, 'lord'), 'your lord');
      case 'seat': return sname(S.places.seat ?? -1, 'your lord\'s seat');
      case 'captain': return nameOf(castOf(P, S, 'captain'), 'the captain');
      case 'priest': return nameOf(castOf(P, S, 'priest'), 'the priest');
      case 'hermit': return nameOf(castOf(P, S, 'hermit'), 'the hermit');
      case 'abbey': return sname(placeOf(P, S, 'abbey'), 'the abbey');
      case 'rival': return nameOf(castOf(P, S, 'rival'), 'the rival lord');
      case 'rivalSeat': return sname(placeOf(P, S, 'rivalSeat'), 'his town');
      case 'king': return nameOf(castOf(P, S, 'king'), 'the High King');
      case 'court': return sname(placeOf(P, S, 'court'), 'the court');
      case 'dest': return sname(placeOf(P, S, 'dest'), 'the next town');
      case 'town': return sname(placeOf(P, S, 'town'), 'the town');
      case 'city': return sname(placeOf(P, S, 'city'), 'the city');
      case 'held': return held[0] ?? 'your manor';
      case 'heldList': return held.length ? held.join(', ') : 'nothing yet but his sword';
      case 'smith': case 'shepherd': case 'tavern': case 'merchant': case 'herald': case 'lady':
        return nameOf(castOf(P, S, k as Role), k);
      case 'site': { const site = boundSite(P, S); return site?.label ?? 'the place'; }
      default: return k;
    }
  });
}

function speaker(P: StoryPorts, S: StorySave, who: string): string {
  if (who === 'narrator') return '';
  if (who === 'you') return fill(P, S, '{Hero}');
  const roles: readonly string[] = ['lord', 'captain', 'priest', 'hermit', 'rival', 'king', 'smith', 'shepherd', 'tavern', 'merchant', 'herald', 'lady'];
  if (roles.includes(who)) {
    const p = castOf(P, S, who as Role);
    if (!p) return who;
    const tag = who === 'lord' ? ', your lord' : who === 'king' ? ', the High King' : who === 'rival' ? ', the Black Knight' : '';
    return `${fullName(p)}${tag}`;
  }
  return who;
}

/** A scene by id: "<scene>#<choice>" is the reply to a choice. */
export function sceneOf(id: string): Scene | undefined {
  const [base, choice] = id.split('#');
  const s = SCENES.get(base);
  if (!s || !choice) return s;
  const c = s.choices?.find((x) => x.id === choice);
  return c ? { id, title: s.title, lines: c.reply ?? [] } : undefined;
}

function resolveScene(S: StorySave, ref: SceneRef | undefined): string | undefined {
  if (!ref) return undefined;
  if (typeof ref === 'string') return ref;
  for (const r of ref) if (!r.flag || S.flags[r.flag]) return r.scene;
  return ref[ref.length - 1]?.scene;
}

// ---------------------------------------------------------------------------------------------
// Quests and steps
// ---------------------------------------------------------------------------------------------

/** A quest in progress: the main chapter or a side quest. */
interface Q { side: SideQuest | null; ch: Chapter | null; steps: readonly Step[]; idx: number; at: number; key: string }

function mainQ(S: StorySave): Q | null {
  const ch = CHAPTERS[S.ch];
  if (!ch) return null;
  return { side: null, ch, steps: ch.steps, idx: S.step, at: S.at, key: `m:${ch.id}:${S.step}` };
}
function sideQ(S: StorySave, q: SideQuest): Q | null {
  const st = S.side[q.id];
  if (!st || st.state !== 'active') return null;
  return { side: q, ch: null, steps: q.steps, idx: st.step, at: st.at, key: `s:${q.id}:${st.step}` };
}
function openQuests(S: StorySave): Q[] {
  const out: Q[] = [];
  const m = mainQ(S);
  if (m) out.push(m);
  for (const q of SIDE_QUESTS) { const s = sideQ(S, q); if (s) out.push(s); }
  return out;
}
function stepOf(q: Q): Step | undefined { return q.steps[q.idx]; }

function setIdx(S: StorySave, q: Q, idx: number, day: number): void {
  if (q.side) { const st = S.side[q.side.id]; st.step = idx; st.at = day; } else { S.step = idx; S.at = day; }
  q.idx = idx; q.at = day; q.key = q.side ? `s:${q.side.id}:${idx}` : `m:${q.ch!.id}:${idx}`;
}

function queueScene(P: StoryPorts, S: StorySave, id: string | undefined, open: boolean): void {
  if (!id || !sceneOf(id)) return;
  S.scenes.push(id);
  if (S.scenes.length > 12) S.scenes.splice(0, S.scenes.length - 12);
  if (open) P.open();
}

/** The step is done: its scene, the next step (skipping those whose choice was not made), the quest's end. */
function complete(P: StoryPorts, S: StorySave, q: Q, open: boolean): void {
  const st = stepOf(q);
  if (!st) return;
  queueScene(P, S, resolveScene(S, st.scene), open && !(P.combat?.isFighting(P.H.me()?.id ?? 0)));
  let next = q.idx + 1;
  while (next < q.steps.length && !whenOk(S, q.steps[next])) next++;
  setIdx(S, q, next, P.H.day);
  P.H.touch();
  if (next >= q.steps.length) finish(P, S, q, open);
  else P.H.notify('quest', fill(P, S, `${titleOf(q)}: ${q.steps[next].text}.`));
}

function whenOk(S: StorySave, st: Step): boolean {
  if (!st.when) return true;
  const has = !!S.flags[st.when.flag];
  return st.when.not ? !has : has;
}

function titleOf(q: Q): string { return q.side ? q.side.title : q.ch!.title; }

function finish(P: StoryPorts, S: StorySave, q: Q, open: boolean): void {
  if (q.side) {
    S.side[q.side.id].state = 'done';
    reward(P, S, q.side.reward, q.side.title);
    for (const [flag, r] of Object.entries(q.side.choiceRewards ?? {})) if (S.flags[flag]) reward(P, S, r, q.side.title);
    queueScene(P, S, resolveScene(S, q.side.end), open);
    chronicle(P, S, `Done: ${q.side.title}.`);
    P.H.notify('quest', `Side quest done: ${q.side.title}.`);
    return;
  }
  const ch = q.ch!;
  reward(P, S, ch.reward, ch.title);
  for (const [flag, r] of Object.entries(ch.choiceRewards ?? {})) if (S.flags[flag]) reward(P, S, r, ch.title);
  queueScene(P, S, resolveScene(S, ch.end), open);
  chronicle(P, S, `${ch.title}: done.`);
  S.ch++;
  S.chId = CHAPTERS[S.ch]?.id ?? '#done';
  S.step = 0;
  S.at = P.H.day;
  const next = CHAPTERS[S.ch];
  if (!next) { P.H.notify('quest', `Here ends ${STORY_TITLE}. The world is yours to ride on.`); return; }
  // a chapter whose first steps are already met moves on at the next tick
  if (next.act !== ch.act) { chronicle(P, S, ACTS[next.act].title); P.H.notify('quest', fill(P, S, `${ACTS[next.act].title}. ${ACTS[next.act].blurb}`)); }
  P.H.notify('quest', fill(P, S, `New chapter: ${next.title}. ${next.blurb}`));
  if (!whenOk(S, next.steps[0])) complete(P, S, mainQ(S)!, open);
}

function reward(P: StoryPorts, S: StorySave, r: Reward, why: string): void {
  const d = P.H.data();
  const me = P.H.me();
  if (!d || !me) return;
  if (r.pence) { me.money += r.pence; P.H.sim.state.touch(me); P.H.notify('gain', `${formatMoney(r.pence)}: ${why}.`); }
  if (r.renown) d.renown += r.renown;
  if (r.points) { d.points += r.points; P.H.notify('gain', `${r.points} skill point${r.points === 1 ? '' : 's'}: ${why}.`); }
  if (r.flag) S.flags[r.flag] = 1;
  if (r.items) {
    const def = r.items[d.cls] ?? r.items.any;
    if (def) {
      if (P.owned().has(def)) P.giveLoot('great-quest', d.level, why);
      else P.addItem(def, Math.min(MAX_LEVEL, d.level), why);
    }
  }
  if (r.loot) P.giveLoot(r.loot, d.level, why);
  if (r.sharpen) {
    const uid = d.equip.main;
    const it = uid !== undefined ? d.bag.find((x) => x.uid === uid) : undefined;
    if (it) { it.level = Math.min(MAX_LEVEL, Math.max(it.level, Math.min(it.level + r.sharpen, d.level + 3))); P.recompute(); P.H.notify('gain', 'Your blade is better by morning.'); }
  }
  if (r.xp) P.H.gainXp(r.xp, why);
  P.H.touch();
}

// ---------------------------------------------------------------------------------------------
// Where a step is, and the tick
// ---------------------------------------------------------------------------------------------

function boundSite(P: StoryPorts, S: StorySave): { id: number; x: number; z: number; label: string; done: boolean; guards: number; kind: string } | undefined {
  const d = P.H.data();
  if (!d) return undefined;
  for (const q of openQuests(S)) {
    const st = stepOf(q);
    if (st?.k !== 'clear') continue;
    let id = S.sites[q.key];
    if (id === undefined) {
      const home = homeXZ(P, S);
      const cands = d.sites.filter((s) => s.kind === st.site && !s.done).sort((a, b) => Math.hypot(a.x - home.x, a.z - home.z) - Math.hypot(b.x - home.x, b.z - home.z));
      id = cands[0]?.id ?? -1;
      S.sites[q.key] = id;
    }
    return d.sites.find((s) => s.id === id);
  }
  return undefined;
}

/** Where the step takes the hero, if anywhere. */
export function targetOf(P: StoryPorts, S: StorySave, q: Q): { x: number; z: number; label: string; r: number; person?: PersonId } | null {
  const st = stepOf(q);
  if (!st) return null;
  const world = P.H.sim.world;
  const place = (sid: number): { x: number; z: number; label: string; r: number } | null => {
    const s = sid >= 0 ? world.settlements[sid] : undefined;
    return s ? { x: s.x, z: s.z, label: s.name, r: s.radius + 60 } : null;
  };
  switch (st.k) {
    case 'talk': {
      const p = castOf(P, S, st.who);
      if (!p) return null;
      const a = P.zone?.agent(p.id);
      if (a) return { x: a.x, z: a.z, label: fullName(p), r: 4, person: p.id };
      const at = place(p.settlement);
      return at ? { ...at, label: fullName(p), person: p.id } : null;
    }
    case 'reach': {
      const places: readonly string[] = ['dest', 'town', 'abbey', 'court', 'rivalSeat', 'city', 'held', 'seat'];
      if (places.includes(st.at)) return place(placeOf(P, S, st.at as PlaceId));
      const s = spotOf(P, S, st.at as SpotId);
      return { ...s, label: SPOT_LABEL[st.at as SpotId] ?? 'the place', r: 30 };
    }
    case 'fight': case 'duel': { const s = spotOf(P, S, st.at); return { ...s, label: SPOT_LABEL[st.at] ?? 'the place', r: 40 }; }
    case 'clear': { const s = boundSite(P, S); return s ? { x: s.x, z: s.z, label: s.label, r: 30 } : null; }
    case 'vigil': {
      const seat = S.places.seat ?? -1;
      const b = (P.H.sim.state.buildingsAt.get(seat) ?? []).find((x) => CHURCHES.has(x.kind));
      return b ? { x: b.x, z: b.z, label: 'the church', r: 12 } : place(seat);
    }
    case 'found': return place(placeOf(P, S, 'held'));
    case 'own': return place(S.ownTarget ?? placeOf(P, S, st.target));
    case 'march': { const t = C.targets(P.H, 1)[0]; return t ? place(t.sid) : null; }
    default: return null;
  }
}

const SPOT_LABEL: Partial<Record<SpotId, string>> = {
  den: 'the wolves\' den', green: 'the green', chapel: 'the Green Chapel', boar: 'the boar\'s wood', lake: 'the mere', stone: 'the standing stone',
  barrow: 'Wayland\'s Smithy', moor: 'the moor', herne: 'Herne\'s Oak', glen: 'the glen', relic: 'the old quarry', road: 'the pilgrims\' road',
  robin: 'the greenwood', tourney: 'the lists', ambush: 'the road', well: 'the holy well', fisher: 'the Fisher King\'s hall',
};

function hourOk(day: number, hours: [number, number] | undefined): boolean {
  if (!hours) return true;
  const h = (((day % 1) + 1) % 1) * 24;
  const [a, b] = hours;
  return a <= b ? h >= a && h < b : h >= a || h < b;
}
function hoursText(hours: [number, number]): string { return `between ${hours[0]}:00 and ${hours[1]}:00`; }

const warned = new Map<string, number>();
function once(P: StoryPorts, key: string, seconds: number, kind: 'warn' | 'info' | 'danger' | 'quest', text: string): void {
  const now = P.H.day * 1800;
  if ((warned.get(key) ?? -1e9) + seconds > now) return;
  warned.set(key, now);
  P.H.notify(kind, text);
}

/** Each half-second: the steps that finish by themselves (places reached, foes dead, levels won), the marker. */
export function storyTick(P: StoryPorts): void {
  const d = P.H.data();
  const S = storyOf(d);
  if (!d || !S) return;
  for (const q of openQuests(S)) {
    const st = stepOf(q);
    if (!st) continue;
    if (!whenOk(S, st)) { complete(P, S, q, false); continue; }
    if (tickStep(P, S, q, st, d)) complete(P, S, q, true);
  }
  // the marker: the main chapter's step, else the first side quest's; set when the step changes (a person is followed)
  let pin: { person?: PersonId; x: number; z: number; label: string } | null = null;
  let key = '';
  for (const q of openQuests(S)) {
    const t = targetOf(P, S, q);
    if (t) { pin = { person: t.person, x: t.x, z: t.z, label: `${titleOf(q)}: ${t.label}` }; key = `${q.key}:${t.person ?? `${Math.round(t.x)}:${Math.round(t.z)}`}`; break; }
  }
  if (key !== S.pinned) { S.pinned = key; pinNear = false; P.pin(pin); }
  else if (pin && P.at) {
    // "Find" lets go of a marker once it is reached; walk away from it again and it comes back
    const dd = Math.hypot(pin.x - P.at.x, pin.z - P.at.z);
    if (dd < 14) pinNear = true;
    else if (pinNear && dd > 80) { pinNear = false; P.pin(pin); }
  }
}
/** Has the hero reached the marker since it was put (not saved). */
let pinNear = false;

function tickStep(P: StoryPorts, S: StorySave, q: Q, st: Step, d: HeroSave): boolean {
  const b = P.at;
  switch (st.k) {
    case 'reach': {
      const t = targetOf(P, S, q);
      if (!t || !b || Math.hypot(t.x - b.x, t.z - b.z) > t.r) return false;
      if (!hourOk(P.H.day, st.hours)) { once(P, `h:${q.key}`, 120, 'info', fill(P, S, `${titleOf(q)}: come back ${hoursText(st.hours!)}.`)); return false; }
      if (st.pay) {
        const me = P.H.me();
        if (!me || me.money < st.pay) { once(P, `p:${q.key}`, 120, 'warn', `You need ${formatMoney(st.pay)} for this.`); return false; }
        me.money -= st.pay;
        P.H.sim.state.touch(me);
      }
      return true;
    }
    case 'fight': return fightTick(P, S, q, st, b);
    case 'duel': return duelTick(P, S, q, st, b);
    case 'clear': { const s = boundSite(P, S); return !s || s.done || s.guards <= 0; }
    case 'march': return (d.conquests ?? 0) >= st.n;
    case 'retinue': return C.aliveRetinue(P.H).length >= st.n;
    case 'level': return d.level >= st.n;
    case 'wait': return P.H.day >= q.at + st.days;
    case 'found': return !!S.flags.house;
    case 'own': return S.ownTarget !== undefined && !!S.flags[`own:${S.ownTarget}`];
    default: return false;
  }
}

// ---------------------------------------------------------------------------------------------
// Fights and duels
// ---------------------------------------------------------------------------------------------

function raiseFoes(P: StoryPorts, specs: readonly FoeSpec[], at: { x: number; z: number }, heroLevel: number, tierCap = 5): PersonId[] {
  const sim = P.H.sim;
  const near = sim.world.nearestSettlement(at.x, at.z);
  const rng = sim.rng('hero.story');
  const out: PersonId[] = [];
  for (const f of specs) {
    for (let i = 0; i < f.n; i++) {
      const knight = f.career === 'knight';
      const p = createPerson(sim.state, rng, {
        culture: near.culture, sex: 'm', age: rng.range(22, 44), day: sim.absDay, settlement: near.id, settlementName: near.name,
        house: NONE, career: f.career, stage: knight ? 2 : f.career === 'outlaw' ? 0 : 1, tier: (knight ? Math.min(4, tierCap) : f.career === 'man_at_arms' ? 3 : 2) as Person['rankTier'], estate: 'free',
      });
      p.flags.camp = true;
      p.lvl = Math.max(1, Math.min(MAX_LEVEL, heroLevel + f.lvl));
      if (f.first) p.first = f.first;
      if (f.byname) p.byname = f.byname;
      if (f.career === 'outlaw' && (f.bow || i % 3 === 2)) p.inventory.shortbow = 1;
      if (f.career === 'archer') p.skills.archery = Math.max(p.skills.archery, 2400);
      if (knight) { p.skills.melee = Math.max(p.skills.melee, 3000); p.skills.riding = Math.max(p.skills.riding, 2000); }
      sim.state.touch(p);
      out.push(p.id);
    }
  }
  return out;
}

const lastEngage = new Map<string, number>();

function fightTick(P: StoryPorts, S: StorySave, q: Q, st: Extract<Step, { k: 'fight' }>, b: { x: number; z: number } | null): boolean {
  const at = spotOf(P, S, st.at);
  const d = P.H.data()!;
  const me = P.H.me();
  const raised = (!st.foes || S.foes[q.key] !== undefined) && (!st.beasts || S.beasts[q.key] !== undefined);
  const men = (S.foes[q.key] ?? []).filter((id) => !!alive(P, id));
  const rec = S.beasts[q.key];
  const live = new Set((P.zone?.animals() ?? []).map((a) => a.id));
  const beasts = rec ? rec.ids.filter((id) => live.has(id)) : [];
  const owed = st.beasts && rec ? Math.max(0, st.beasts.n - rec.slain - beasts.length) : 0;
  if (raised && !men.length && !beasts.length && !owed) return true;
  if (!b || !me) return false;
  const dist = Math.hypot(at.x - b.x, at.z - b.z);
  if (dist > 450) { for (const id of men) if (!P.combat?.isFighting(id)) P.zone?.dismiss?.(id); return false; }
  if (dist > 160) return false;
  // the threat that comes only by night
  if (!raised && !hourOk(P.H.day, st.hours)) { once(P, `h:${q.key}`, 120, 'info', `${titleOf(q)}: nothing stirs. Come back ${hoursText(st.hours!)}.`); return false; }
  if (st.foes && S.foes[q.key] === undefined) S.foes[q.key] = raiseFoes(P, st.foes, at, d.level);
  if (st.beasts && !S.beasts[q.key]) S.beasts[q.key] = { ids: [], slain: 0 };
  const r = S.beasts[q.key];
  if (st.beasts && r && P.zone?.summonAnimal) {
    const owe = Math.max(0, st.beasts.n - r.slain - r.ids.filter((id) => live.has(id)).length);
    if (owe > 0) {
      r.ids = r.ids.filter((id) => live.has(id));
      for (let i = 0; i < owe; i++) {
        const a = (i / owe) * Math.PI * 2 + 0.6;
        r.ids.push(P.zone.summonAnimal(st.beasts.kind, at.x + Math.cos(a) * 8, at.z + Math.sin(a) * 8, true));
      }
    }
  }
  const menNow = (S.foes[q.key] ?? []).filter((id) => !!alive(P, id));
  if (dist < 130 && P.zone?.summon) menNow.forEach((id, i) => {
    if (P.zone!.agent(id)) return;
    const a = (i / Math.max(1, menNow.length)) * Math.PI * 2;
    P.zone!.summon!(id, at.x + Math.cos(a) * 5, at.z + Math.sin(a) * 5, Math.atan2(b.x - at.x, b.z - at.z));
  });
  const liveNow = new Set((P.zone?.animals() ?? []).map((a) => a.id));
  const beastsNow = (S.beasts[q.key]?.ids ?? []).filter((id) => liveNow.has(id));
  const since = P.H.day * 1800 - (lastEngage.get(q.key) ?? -1e9);
  const cb = P.combat;
  if (dist < 42 && cb && !cb.isFighting(me.id) && since > 6 && (menNow.length || beastsNow.length)) {
    lastEngage.set(q.key, P.H.day * 1800);
    const side = [me.id, ...(d.retinue ?? []).filter((id) => !!alive(P, id) && !cb.isFighting(id))];
    const id = cb.engage([{ faction: 'player', people: side }, { faction: st.faction, people: menNow, animals: beastsNow }], { at, reason: 'story' });
    if (id) P.H.notify('danger', st.warn);
  }
  P.H.touch();
  return false;
}

function duelTick(P: StoryPorts, S: StorySave, q: Q, st: Extract<Step, { k: 'duel' }>, b: { x: number; z: number } | null): boolean {
  if (S.flags[`duel:${q.key}`]) return true;
  const at = spotOf(P, S, st.at);
  const d = P.H.data()!;
  const me = P.H.me();
  const ids = S.foes[q.key];
  if (ids && !ids.some((id) => !!alive(P, id))) return true; // killed, not yielded: it counts all the same
  if (!b || !me) return false;
  const dist = Math.hypot(at.x - b.x, at.z - b.z);
  if (dist > 450) { for (const id of ids ?? []) if (!P.combat?.isFighting(id)) P.zone?.dismiss?.(id); return false; }
  if (dist > 160) return false;
  if (!ids) S.foes[q.key] = raiseFoes(P, [st.foe], at, d.level, 4);
  const champ = (S.foes[q.key] ?? []).find((id) => !!alive(P, id));
  if (!champ) return true;
  if (dist < 130 && P.zone?.summon && !P.zone.agent(champ)) P.zone.summon(champ, at.x, at.z, Math.atan2(b.x - at.x, b.z - at.z));
  if (dist < 24 && P.combat && !P.combat.isFighting(me.id) && !S.duel) {
    const id = P.combat.engage([{ faction: 'player', people: [me.id] }, { faction: 'champion', people: [champ] }], { at, reason: 'duel', yieldAllowed: true });
    if (id) { S.duel = { key: q.key, fight: id }; P.H.notify('danger', st.warn); }
  } else if (dist < 60 && !S.duel) once(P, `d:${q.key}`, 60, 'info', 'Walk up to him: the bout begins when you close.');
  P.H.touch();
  return false;
}

/** A fight ended: a duel of the tale won (he yielded or fell) or lost. */
export function storyFightEnded(P: StoryPorts, id: number, winner: string | null): void {
  const S = storyOf(P.H.data());
  if (!S?.duel || S.duel.fight !== id) return;
  const key = S.duel.key;
  delete S.duel;
  if (winner === 'player') {
    S.flags[`duel:${key}`] = 1;
    for (const f of S.foes[key] ?? []) P.zone?.dismiss?.(f);
  } else P.H.notify('warn', 'You are beaten. Mend, and come back to try again.');
  P.H.touch();
}

/** A beast of a story fight was killed. */
export function storyBeastSlain(S: StorySave | null, id: number): boolean {
  if (!S) return false;
  for (const r of Object.values(S.beasts)) {
    const i = r.ids.indexOf(id);
    if (i >= 0) { r.ids.splice(i, 1); r.slain++; return true; }
  }
  return false;
}

/** Is a duel of the tale being fought (the hired men keep out of it)? */
export function inDuel(d: HeroSave | null | undefined): boolean { return !!storyOf(d)?.duel; }

/** A place fell to a siege: taken by the hero's own host, it is his. */
export function storySiegeFell(P: StoryPorts, sid: number, besieger: number): void {
  const d = P.H.data();
  const S = storyOf(d);
  const me = P.H.me();
  if (!d || !S || !me || !S.flags.house || besieger !== me.house) return;
  const t = C.titleOfPlace(P.H.sim, sid);
  const pol = P.H.sim.services.politics as { bestow?(title: number, to: PersonId, liege: PersonId, why: string): { ok: boolean } } | undefined;
  if (t && pol?.bestow) pol.bestow(t.id, me.id, d.liege, 'taken under his own banner');
  d.held = [...new Set([...(d.held ?? []), sid])];
  d.conquests = (d.conquests ?? 0) + 1;
  S.flags[`own:${sid}`] = 1;
  d.renown += 15;
  P.H.notify('gain', `${P.H.sim.world.settlements[sid]?.name ?? 'The place'} is yours, taken under your own banner.`);
  chronicle(P, S, `${P.H.sim.world.settlements[sid]?.name ?? 'A place'} taken by the host of {Hero}.`);
  P.H.touch();
}

// ---------------------------------------------------------------------------------------------
// What the hero does (actions, the Story tab)
// ---------------------------------------------------------------------------------------------

/** Talk to someone of the tale (E on him): the scene, and the step is done. */
export function storyTalk(P: StoryPorts, key: string): Result {
  const S = storyOf(P.H.data());
  if (!S) return { ok: false, reason: 'No story' };
  const q = openQuests(S).find((x) => x.key === key);
  const st = q && stepOf(q);
  if (!q || !st || st.k !== 'talk') return { ok: false, reason: 'That is past.' };
  complete(P, S, q, false);
  return { ok: true, message: fill(P, S, st.label) };
}

/** A side quest's tale is told and taken. */
export function storyOffer(P: StoryPorts, id: string): Result {
  const S = storyOf(P.H.data());
  const q = SIDE_BY_ID.get(id);
  if (!S || !q || S.side[id]) return { ok: false, reason: 'Already taken.' };
  S.side[id] = { step: 0, at: P.H.day, state: 'active' };
  queueScene(P, S, q.offer, false);
  chronicle(P, S, `Taken: ${q.title}.`);
  P.H.notify('quest', fill(P, S, `Side quest: ${q.title}. ${q.steps[0].text}.`));
  P.H.touch();
  return { ok: true, message: `Side quest: ${q.title}` };
}

/** The vigil of arms, kept in the church at night. */
export function storyVigil(P: StoryPorts, key: string): Result {
  const S = storyOf(P.H.data());
  if (!S) return { ok: false };
  const q = openQuests(S).find((x) => x.key === key);
  const st = q && stepOf(q);
  if (!q || !st || st.k !== 'vigil') return { ok: false, reason: 'That is past.' };
  if (!hourOk(P.H.day, st.hours)) return { ok: false, reason: `The vigil is kept at night, ${hoursText(st.hours)}.` };
  complete(P, S, q, false);
  return { ok: true, message: 'The night passes in prayer.' };
}

/** The Story tab's "Continue": the scene read is put away. */
export function storyAck(P: StoryPorts): void {
  const S = storyOf(P.H.data());
  if (!S || !S.scenes.length) return;
  S.scenes.shift();
  P.H.touch();
}

/** A choice in a scene (the step the scene belongs to is done). */
export function storyChoose(P: StoryPorts, key: string, choice: string): Result {
  const S = storyOf(P.H.data());
  if (!S) return { ok: false };
  const q = openQuests(S).find((x) => x.key === key);
  const st = q && stepOf(q);
  if (!q || !st || st.k !== 'choice') return { ok: false, reason: 'That is past.' };
  const sc = SCENES.get(st.scene);
  if (!sc?.choices?.some((c) => c.id === choice)) return { ok: false, reason: 'No such answer.' };
  S.flags[`${st.scene}.${choice}`] = 1;
  queueScene(P, S, `${st.scene}#${choice}`, false);
  chronicle(P, S, `${sc.title}: ${sc.choices.find((c) => c.id === choice)!.text}.`);
  complete(P, S, q, false);
  return { ok: true };
}

/** Ride with the lord's host (a 'march' step): the nearest place he may be urged to take. */
export function storyMarch(P: StoryPorts): Result {
  const S = storyOf(P.H.data());
  const q = S ? mainQ(S) : null;
  if (!S || !q || stepOf(q)?.k !== 'march') return { ok: false, reason: 'Not now.' };
  const t = C.targets(P.H, 1)[0];
  if (!t) return { ok: false, reason: 'There is no place within a week\'s ride for him to take.' };
  if (P.H.data()!.tasks.some((x) => x.state === 'active' && x.what === 'conquer')) return { ok: false, reason: 'The host is already in the field: ride with it (the Tasks tab).' };
  return P.march(t.sid);
}

/** Raise the hero's own banner in a place he holds: a house of his own. */
export function storyFound(P: StoryPorts): Result {
  const d = P.H.data();
  const S = storyOf(d);
  const me = P.H.me();
  if (!d || !S || !me) return { ok: false };
  if (S.flags.house) return { ok: false, reason: 'Your banner already flies.' };
  const held = C.heldPlaces(P.H);
  if (!held.length) return { ok: false, reason: 'You hold no place to raise a banner over.' };
  const here = P.at ? P.settlementAt(P.at.x, P.at.z) : -1;
  if (!held.includes(here)) return { ok: false, reason: fill(P, S, 'Stand in a place of your own ({held}) to raise your banner over it.') };
  const st = P.H.sim.state;
  const house = foundHouse(st, P.H.sim.rng('hero.story'), me, 'noble');
  house.seat = here;
  me.estate = 'noble';
  me.rankTier = Math.max(me.rankTier, 5) as Person['rankTier'];
  st.touch(me);
  for (const t of st.titlesHeldBy(me.id)) st.touchTitle(t);
  st.run.houseId = house.id;
  S.flags.house = 1;
  P.realmChanged();
  chronicle(P, S, `House ${house.name} is founded at ${P.H.sim.world.settlements[here]?.name ?? 'its seat'}.`);
  P.H.touch();
  return { ok: true, message: `House ${house.name} is founded.` };
}

/** March under the hero's own banner on the step's target. */
export function storyOwnMarch(P: StoryPorts): Result {
  const d = P.H.data();
  const S = storyOf(d);
  const q = S ? mainQ(S) : null;
  const st = q ? stepOf(q) : undefined;
  if (!d || !S || !q || st?.k !== 'own') return { ok: false, reason: 'Not now.' };
  if (!S.flags.house) return { ok: false, reason: 'Raise your own banner first.' };
  const sid = placeOf(P, S, st.target);
  if (sid < 0) return { ok: false, reason: 'There is no such place within reach.' };
  if (P.inHost()) return { ok: false, reason: 'You are already in the field.' };
  // your own places send their men: each is garrisoned, and the host is made up from the garrisons and the levy
  P.realmChanged();
  for (const h of C.heldPlaces(P.H)) C.stiffen(P.H.sim, h);
  C.stiffen(P.H.sim, sid);
  const size = Math.min(90, 30 + 12 * C.heldPlaces(P.H).length + C.aliveRetinue(P.H).length);
  const r = P.marchOwn(sid, size);
  if (!r.ok) return r;
  S.ownTarget = sid;
  if (st.target === 'rivalSeat') S.cast.rival = P.lordOf(sid) || S.cast.rival;
  chronicle(P, S, `{Hero} marches on ${P.H.sim.world.settlements[sid]?.name} with ${size} men under his own banner.`);
  P.H.touch();
  return { ok: true, message: `Your host marches on ${P.H.sim.world.settlements[sid]?.name}. Ride with it.` };
}

// ---------------------------------------------------------------------------------------------
// The actions the tale puts on people and buildings (index.ts actions)
// ---------------------------------------------------------------------------------------------

export interface StoryOption { id: 'story.talk' | 'story.offer' | 'story.vigil'; label: string; preview: string; key: string; seconds?: number; enabled: boolean; reason?: string }

/** What the tale offers on a person (E): the step to talk to him, a side quest he tells. */
export function storyPersonOptions(P: StoryPorts, person: PersonId): StoryOption[] {
  const d = P.H.data();
  const S = storyOf(d);
  if (!d || !S) return [];
  const out: StoryOption[] = [];
  for (const q of openQuests(S)) {
    const st = stepOf(q);
    if (st?.k === 'talk' && castOf(P, S, st.who)?.id === person) out.push({ id: 'story.talk', label: `${q.side ? '' : 'Story: '}${fill(P, S, st.label)}`, preview: titleOf(q), key: q.key, enabled: true });
  }
  for (const q of SIDE_QUESTS) {
    if (S.side[q.id] || !sideOpen(P, S, q)) continue;
    if (castOf(P, S, q.giver)?.id !== person) continue;
    out.push({ id: 'story.offer', label: `Hear a tale: ${q.title}`, preview: fill(P, S, q.blurb), key: q.id, enabled: true });
  }
  return out;
}

/** What the tale offers on a building (E): the vigil in the church of the seat. */
export function storyBuildingOptions(P: StoryPorts, b: { kind: string; settlement: number }): StoryOption[] {
  const S = storyOf(P.H.data());
  if (!S || !CHURCHES.has(b.kind) || b.settlement !== S.places.seat) return [];
  const q = mainQ(S);
  const st = q && stepOf(q);
  if (!q || st?.k !== 'vigil') return [];
  const ok = hourOk(P.H.day, st.hours);
  return [{ id: 'story.vigil', label: st.label, preview: 'Kneel before the altar until dawn', key: q.key, seconds: st.seconds, enabled: ok, reason: ok ? undefined : `At night, ${hoursText(st.hours)}` }];
}

function actOf(S: StorySave): number { return CHAPTERS[Math.min(S.ch, CHAPTERS.length - 1)]?.act ?? 5; }

function sideOpen(P: StoryPorts, S: StorySave, q: SideQuest): boolean {
  const d = P.H.data();
  if (!d || d.level < q.gate.level) return false;
  if (q.gate.act && actOf(S) < q.gate.act) return false;
  if (q.gate.flag && !S.flags[q.gate.flag]) return false;
  return true;
}

// ---------------------------------------------------------------------------------------------
// The Story tab
// ---------------------------------------------------------------------------------------------

export interface StoryView {
  title: string;
  act: number;
  actTitle: string;
  actBlurb: string;
  done: boolean;
  chapter: { title: string; blurb: string; index: number; of: number } | null;
  objectives: Array<{ text: string; state: 'done' | 'now' | 'later' }>;
  /** Buttons the current step wants: ride with the host, raise a banner, march under it. */
  buttons: Array<{ id: 'march' | 'found' | 'own'; label: string; enabled: boolean; why?: string }>;
  /** A scene to read now (with choices if it asks one). */
  scene: { key: string; title: string; lines: Array<{ who: string; text: string }>; choices: Array<{ id: string; text: string }> } | null;
  side: Array<{ id: string; title: string; blurb: string; source: string; state: 'active' | 'done' | 'open' | 'later'; now?: string; giver?: string; gate?: string }>;
  chapters: Array<{ act: number; title: string; state: 'done' | 'now' | 'later' }>;
  log: Array<{ day: number; text: string }>;
}

export function storyView(P: StoryPorts): StoryView | null {
  const d = P.H.data();
  const S = storyOf(d);
  if (!d || !S) return null;
  const ch = CHAPTERS[S.ch];
  const act = ch?.act ?? 5;
  const q = mainQ(S);
  const objectives: StoryView['objectives'] = [];
  if (ch && q) ch.steps.forEach((st, i) => {
    if (i > q.idx && !whenOk(S, st)) return;
    objectives.push({ text: fill(P, S, stepLine(P, S, st, d)), state: i < q.idx ? 'done' : i === q.idx ? 'now' : 'later' });
  });
  const buttons: StoryView['buttons'] = [];
  const cur = q ? stepOf(q) : undefined;
  if (cur?.k === 'march') {
    const t = C.targets(P.H, 1)[0];
    const busy = d.tasks.some((x) => x.state === 'active' && x.what === 'conquer');
    buttons.push({ id: 'march', label: t ? `Ride with the host on ${t.name}` : 'Ride with the host', enabled: !!t && !busy, why: busy ? 'The host is already in the field: ride with it.' : t ? undefined : 'No place within reach.' });
  }
  if (cur?.k === 'found') {
    const here = P.at ? P.settlementAt(P.at.x, P.at.z) : -1;
    const ok = C.heldPlaces(P.H).includes(here);
    buttons.push({ id: 'found', label: 'Raise your banner here', enabled: ok, why: ok ? undefined : fill(P, S, 'Stand in a place of your own: {held}.') });
  }
  if (cur?.k === 'own') {
    const sid = placeOf(P, S, cur.target);
    const name = sid >= 0 ? P.H.sim.world.settlements[sid]?.name : '';
    const marching = S.ownTarget === sid && !S.flags[`own:${sid}`] && P.inHost();
    buttons.push({ id: 'own', label: marching ? `Your host marches on ${name}` : `March under your banner on ${name}`, enabled: !!name && !!S.flags.house && !marching, why: !S.flags.house ? 'Raise your banner first.' : marching ? 'Ride with it (the War tab shows the host).' : undefined });
  }
  // a scene to read: those queued, else the choice the current step asks
  let scene: StoryView['scene'] = null;
  const shown = S.scenes[0];
  const render = (key: string, sc: Scene, choices: boolean): StoryView['scene'] => ({
    key, title: fill(P, S, sc.title),
    lines: sc.lines.map((l) => ({ who: speaker(P, S, l.who), text: fill(P, S, l.text) })),
    choices: choices ? (sc.choices ?? []).map((c) => ({ id: c.id, text: fill(P, S, c.text) })) : [],
  });
  if (shown) { const sc = sceneOf(shown); if (sc) scene = render(`ack:${shown}`, sc, false); }
  if (!scene) for (const oq of openQuests(S)) {
    const st = stepOf(oq);
    if (st?.k === 'choice') { const sc = SCENES.get(st.scene); if (sc) { scene = render(oq.key, sc, true); break; } }
  }
  const side: StoryView['side'] = SIDE_QUESTS.map((sq) => {
    const st = S.side[sq.id];
    const open = sideOpen(P, S, sq);
    const giver = castOf(P, S, sq.giver);
    const gPlace = giver ? P.H.sim.world.settlements[giver.settlement]?.name ?? '' : '';
    const where = giver ? (fullName(giver).includes(gPlace) || !gPlace ? fullName(giver) : `${fullName(giver)} of ${gPlace}`) : undefined;
    const now = st?.state === 'active' ? sq.steps[st.step] : undefined;
    return {
      id: sq.id, title: sq.title, blurb: fill(P, S, sq.blurb), source: sq.source,
      state: st ? st.state : open ? 'open' : 'later',
      now: now ? fill(P, S, stepLine(P, S, now, d)) : undefined,
      giver: where,
      gate: !open && !st ? `From level ${sq.gate.level}${sq.gate.flag === 'knighted' ? ', once knighted' : ''}${sq.gate.act ? `, in ${ACTS[sq.gate.act].title.split(':')[0]}` : ''}` : undefined,
    };
  });
  return {
    title: STORY_TITLE, act, actTitle: ACTS[act].title, actBlurb: ACTS[act].blurb, done: !ch,
    chapter: ch ? { title: fill(P, S, ch.title), blurb: fill(P, S, ch.blurb), index: S.ch + 1, of: CHAPTERS.length } : null,
    objectives, buttons, scene, side,
    chapters: CHAPTERS.map((c, i) => ({ act: c.act, title: c.title, state: i < S.ch ? 'done' : i === S.ch ? 'now' : 'later' })),
    log: S.log.slice(-14).reverse(),
  };
}

function stepLine(P: StoryPorts, S: StorySave, st: Step, d: HeroSave): string {
  switch (st.k) {
    case 'level': return `${st.text} (you are level ${d.level})`;
    case 'retinue': return `${st.text} (${C.aliveRetinue(P.H).length} of ${st.n})`;
    case 'march': return `${st.text} (${d.conquests ?? 0} of ${st.n} taken)`;
    case 'wait': return st.text;
    default: return st.text;
  }
}

/** A line for the hero plate: the story's next step. */
export function storyNow(P: StoryPorts): string | null {
  const S = storyOf(P.H.data());
  const q = S ? mainQ(S) : null;
  const st = q ? stepOf(q) : undefined;
  return S && st ? fill(P, S, st.text) : null;
}
