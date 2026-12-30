// The story engine (docs/STORY.md): walks the chapters and side quests of script.ts through the open world. A chapter is a
// list of steps (talk to someone of the tale, reach a place, fight what waits there, a duel, clear an outlaws' camp, ride
// with the lord's host, hire men, keep a vigil, make a choice, raise a banner, march under it). People of the tale are
// bound to real people of the world (the liege, the priest of his seat, the lord of a rival town, the High King of the
// largest city); the wild places (a wolves' den, the Green Chapel, the mere) are found once from the land and saved.
// The story only reads and writes the hero's save and asks the world through the ports the hero runtime gives it.
import { hash01 } from '../../core/math';
import { greatCity } from '../../world/crafts';
import * as TR from './treaties';
import { createPerson } from '../people';
import { foundHouse } from '../family';
import { Rng } from '../../core/rng';
import { pointInPolygon } from '../../core/math';
import { toDate } from '../../core/time';
import type { HeldItem } from '../../core/view';
import type { StrawArrow, StrawButt } from '../wave3';
import { buttProps, buttVersion, matchHint, matchTick, resetButts, strawArrow, strawOf, tidyButts, type Lane } from './butts';
import { nearestRoad } from '../wilds/roads';
import { fullName, NONE, type Person, type PersonId } from '../state';
import { formatMoney } from '../money';
import type { AnimalKind } from '../../core/domain';
import type { HeroCore } from './campaign';
import * as C from './campaign';
import { HIRE_OPENS } from './progress';
import { aliveCompany, followers } from './company';
import { escortDest } from './scenarios';
import {
  ACTS, CHAPTERS, SCENES, SIDE_BY_ID, SIDE_QUESTS, STORY_TITLE,
  type Band, type Chapter, type FoeSpec, type PlaceId, type Reward, type Role, type Scene, type SceneRef, type SideQuest, type SpotId, type Step,
} from './script';
import type { HeroClass, HeroSave, LootSource, StorySave } from './types';
import { MAX_LEVEL } from './types';

// ---------------------------------------------------------------------------------------------
// Ports
// ---------------------------------------------------------------------------------------------

export interface StoryZone {
  agent(id: PersonId): { x: number; z: number } | null | undefined;
  animals(): ReadonlyArray<{ id: number; kind?: string; x?: number; z?: number }>;
  /** Where someone is who is not about (in a hall, in bed): the building to ask at. */
  whereabouts?(id: PersonId): { building: number; indoors: boolean; x: number; z: number; label: string };
  summon?(id: PersonId, x: number, z: number, yaw?: number, opts?: { mounted?: boolean; coat?: number; main?: HeldItem; off?: HeldItem }): void;
  command?(id: PersonId, order: { kind: 'follow'; leader: PersonId; distance?: number } | { kind: 'perform'; anim: 'shoot_bow' | 'draw_bow' | 'idle'; mainHand?: HeldItem; seconds: number; yaw?: number } | { kind: 'goto'; x: number; z: number; run?: boolean }): void;
  dismiss?(id: PersonId): void;
  say?(id: PersonId, text: string, seconds?: number): void;
  summonAnimal?(kind: AnimalKind, x: number, z: number, hostile: boolean): number;
  dismissAnimal?(id: number): void;
}
export interface StoryCombat {
  engage(sides: Array<{ faction: string; people: PersonId[]; animals?: number[]; mounted?: PersonId[] }>, opts?: { at?: { x: number; z: number }; reason?: string; yieldAllowed?: boolean }): number;
  isFighting(id: PersonId): boolean;
  fightOf?(id: PersonId): number;
  reasonOf?(id: PersonId): string;
  joinAlly?(id: PersonId, ally: PersonId): boolean;
  /** An arrow at a beast, from someone out hunting. */
  shootBeast?(id: PersonId, animal: number): boolean;
  /** The straw of a match (butts.ts). */
  setButts?(list: readonly StrawButt[], heard?: (a: StrawArrow) => void): void;
  shootButt?(id: PersonId, butt: number, u: number, v: number): boolean;
  pullArrows?(): void;
  /** Whole again: wounds bound and closed, on his feet. */
  mend?(id: PersonId): void;
}

/** What the story needs of the hero runtime (index.ts storyPorts). */
export interface StoryPorts {
  H: HeroCore;
  zone: StoryZone | undefined;
  combat: StoryCombat | undefined;
  /** Where the hero stands (and faces). */
  at: { x: number; z: number; yaw?: number } | null;
  lordOf(sid: number): PersonId;
  addItem(def: string, level: number, why: string): number;
  giveLoot(src: LootSource, level: number, why: string): void;
  /** Once in a great while somebody from round here will not go home again (companions.ts rareFriend). */
  friend?(): void;
  owned(): Set<string>;
  recompute(): void;
  /** The liege's host marches on a place, the hero with it (no renown asked: the tale sends him). */
  march(sid: number): { ok: boolean; reason?: string; message?: string };
  /** The hero's own host marches on a place. */
  marchOwn(sid: number, size: number): { ok: boolean; reason?: string };
  /** The places his lord has had from him are reported, and paid for. */
  settleWar?(): void;
  /** The realm's map of who holds what is stale (a house founded). */
  realmChanged(): void;
  /** Is the hero in the field with a host? */
  inHost(): boolean;
  /** Open the scene to read, or the choice to make (ui/panels/scene.ts). */
  open(): void;
  /** The settlement the hero stands in, else −1. */
  settlementAt(x: number, z: number): number;
  // ---- the rest is optional: a tale told without it passes over what it would have shown ----
  /** Is the hero in the saddle? */
  mounted?(): boolean;
  /** How much of these goods is in the bag, and taking some of it out. */
  count?(goods: readonly string[]): number;
  take?(goods: readonly string[], n: number): void;
  /** The nearest bush with fruit on it. */
  bush?(x: number, z: number): { x: number; z: number } | null;
  /** A carriage put on the road near the hero (its id, or 0), and how it stands: gone (null), on the road, robbed. */
  carriage?: { raise(from: number, label: string): number; get(id: number): { x: number; z: number; robbed: boolean } | null };
  /** A wagon lying by the road with its wheels in the air, or none. */
  wreck?(at: { x: number; z: number } | null): void;
  standing?(sid: number, by: number, why: string): void;
  /** A horse in the hero's own name; the crown of the realm this city is the head of. */
  horse?(tier: number): void;
  /** Goods into the hero's bag (`quiet`: they were his before). */
  gain?(goods: Record<string, number>, quiet?: boolean): void;
  /** Room to shoot in near a point, away from `from` (butts.ts findLane); the height of the ground; who is told of the arrows at the straw. */
  lane?(at: { x: number; z: number }, dist: number, from?: { x: number; z: number }, off?: { x: number; z: number; r: number }): Lane;
  groundY?(x: number, z: number): number;
  /** Nothing stands between two points. */
  clear?(x0: number, z0: number, x1: number, z1: number): boolean;
  straw?(a: StrawArrow): void;
  /** What the bow in the hero's hand shoots, or null when he has none in it. */
  bowed?(): 'arrow' | 'bolt' | null;
  /** Has he his weapon out, and drawing it or putting it away for him. */
  weapon?: { out(): boolean; draw(on: boolean): void };
  /** The door of the hall where a place's treaties are made. */
  hall?(sid: number): { x: number; z: number } | null;
  crown?(court: number): void;
  /** The dungeons (below.ts): carried off to one of that place (or the nearest that will do); how far he has got with leaving it (null: he is no prisoner). */
  below?: {
    take(sid: number, key: string): boolean; stage(): 'cell' | 'gear' | 'out' | null;
    /** Where he is under the ground; people let out of cells so far; has the place a sewer, a dungeon; the way down to either; the nearest dungeon of others. */
    where?(): { kind: 'dungeon' | 'sewer'; sid: number } | null; freed?(): number; drained?(sid: number): boolean; gaol?(sid: number): boolean;
    mouth?(sid: number, kind: 'sewer' | 'dungeon'): { x: number; z: number } | null; nearest?(): number;
  };
  /** The first city, from under its floor (stroke.ts). */
  stroke?: { start(sid: number): boolean; on(sid: number): boolean; taken(sid: number): boolean; spot(sid: number): { x: number; z: number; label: string } | null; hint(sid: number): string | undefined };
  /** The noble houses of a city (wilds/nobles.ts): has it two; how many errands he has done for such; the one in hand. */
  houses?: { of(sid: number): boolean; served(): number; errand(): { x: number; z: number; label: string } | null };
  /** The lord is dead by his hand: his lands, his men and his wars are the hero's (usurp.ts). */
  highSeat?(): void;
}

type Result = { ok: boolean; reason?: string; message?: string };

// ---------------------------------------------------------------------------------------------
// The save
// ---------------------------------------------------------------------------------------------

/** The men he keeps and those of a company in his pay. */
function menOf(H: C.HeroCore): number { return C.aliveRetinue(H).length + aliveCompany(H).length; }

export function storyOf(d: HeroSave | null | undefined): StorySave | null {
  const S = d?.story && d.story.on ? d.story : null;
  if (S) { syncChapter(S); callings.set(S, d!.cls); }
  return S;
}

/** The calling of the hero a tale is told of (script.ts gives a step and a line another form for some of them). */
const callings = new WeakMap<StorySave, HeroClass>();
function callingOf(S: StorySave): HeroClass { return callings.get(S) ?? 'knight'; }
const told = new Map<HeroClass, WeakMap<readonly Step[], readonly Step[]>>();
/** The steps of a chapter or a side quest as they are for this calling: as many, in the same order. */
export function stepsFor(steps: readonly Step[], cls: HeroClass): readonly Step[] {
  if (!steps.some((s) => s.by?.[cls])) return steps;
  let m = told.get(cls);
  if (!m) told.set(cls, m = new WeakMap());
  let r = m.get(steps);
  if (!r) m.set(steps, r = steps.map((s) => (s.by?.[cls] ? { ...s, ...s.by[cls] } as Step : s)));
  return r;
}

/** The people of the tale it still has need of: whoever speaks in a step still to come of the main line, or of a side quest in hand.
 *  The hero's hand is stayed against them (combat/freestrike.ts), so no chapter can be lost to a stray blow. */
export function storyNeeds(S: StorySave, id: PersonId): boolean {
  const roles = (Object.keys(S.cast) as Role[]).filter((r) => S.cast[r] === id);
  if (!roles.length) return false;
  if (roles.some((r) => BAND.has(r))) return true; // a companion, for good or ill
  const speaks = (steps: readonly Step[], from: number): boolean => steps.some((st, i) => i >= from && (st.k === 'talk' || st.k === 'duel') && !!st.who && roles.includes(st.who));
  for (let c = S.ch; c < CHAPTERS.length; c++) if (speaks(CHAPTERS[c].steps, c === S.ch ? S.step : 0)) return true;
  return Object.entries(S.side).some(([q, s]) => s.state === 'active' && speaks(SIDE_BY_ID.get(q)?.steps ?? [], s.step));
}

/** The first act is behind him: the world may come to him. */
export function pastFirstWork(S: StorySave): boolean { return S.ch > chapterIndex('oath'); }

/** The chapters of the first script, in its order: a save from before `chId` was kept is read by it. */
export const CHAPTER_ORDER_V1: readonly string[] = [
  'muster', 'wolves', 'letter', 'greenwood', 'firstblood', 'vigil', 'trial', 'greenknight', 'secondvillage', 'company', 'lands', 'hermit',
  'twrch', 'lady', 'perilous', 'siege', 'banner', 'blackknight', 'crown', 'grail',
];

/** The second script's main line in its order, and where the third (one plot, from the yard to the crown) takes each of them up. */
const OLD_CHAPTERS: ReadonlyArray<readonly [string, string]> = [
  ['muster', 'muster'], ['wolves', 'wolves'], ['beacon', 'beacon'], ['letter', 'letter'], ['greenwood', 'greenwood'], ['hue', 'beacon'], ['firstblood', 'embassy'],
  ['vigil', 'embassy'], ['trial', 'company'], ['pas', 'company'], ['greenknight', 'company'], ['secondvillage', 'secondvillage'], ['company', 'company'],
  ['chevauchee', 'chevauchee'], ['lands', 'lands'], ['hermit', 'banner'], ['twrch', 'banner'], ['lady', 'banner'], ['perilous', 'banner'], ['siege', 'banner'],
  ['banner', 'banner'], ['charter', 'charter'], ['blackknight', 'blackknight'], ['camlann', 'truth'], ['crown', 'truth'], ['grail', 'truth'], ['avalon', 'truth'],
];
/** Chapters of that line that are side quests now, with the flags the later ones wait for. */
const NOW_SIDE: Readonly<Record<string, string | null>> = { hue: null, trial: null, pas: null, greenknight: null, twrch: 'twrch', lady: 'lady', perilous: 'perilous', siege: 'roundTable', camlann: null, grail: 'grail', avalon: null };
export const TALE_VERSION = 3;

/** A save of the first two scripts goes on from the chapter of this one that its own comes nearest to. */
function retell(S: StorySave): void {
  const was = S.chId!;
  const at = was === '#done' ? OLD_CHAPTERS.length : OLD_CHAPTERS.findIndex(([id]) => id === was);
  S.tale = TALE_VERSION;
  if (at < 0) return; // already a chapter of this script
  OLD_CHAPTERS.forEach(([id], i) => {
    if (i >= at || !(id in NOW_SIDE)) return;
    S.side[id] = { step: 0, at: S.at, state: 'done' };
    const flag = NOW_SIDE[id];
    if (flag) S.flags[flag] = 1;
  });
  if (was !== '#done') {
    const to = OLD_CHAPTERS[at][1];
    S.chId = to;
    S.step = 0;
    if (chapterIndex(to) > chapterIndex('oath')) S.flags.sworn = 1;
    if (chapterIndex(to) > chapterIndex('vigil')) S.flags.knighted = 1;
    if (chapterIndex(to) > chapterIndex('blackknight')) S.flags.rivalFallen = 1;
    // what was raised for a step of the old telling is not looked for in the new
    for (const box of [S.foes, S.beasts, S.sites] as Array<Record<string, unknown>>) for (const k of Object.keys(box)) if (k.startsWith('m:')) delete box[k];
    for (const k of Object.keys(S.flags)) if (k.startsWith('duel:m:')) delete S.flags[k];
  }
  delete S.duel;
  S.scenes = [];
}

/** A run is begun or loaded: nothing of the one before it is remembered (who was sent out, what was shown, when the last fight was). */
export function resetStory(): void {
  shown = '';
  held = 0;
  bushAt = { key: '', at: null };
  lastLevel = 0;
  nextShot = 0;
  riding.clear();
  warned.clear();
  out.clear();
  walkOff = null;
  resetButts();
  lastEngage.clear();
  fights.clear();
  lapsed = null;
}

/** Keeps the chapter index on the chapter the save names, wherever the script has put it since. */
export function syncChapter(S: StorySave): void {
  if (S.chId === undefined) S.chId = S.ch < CHAPTER_ORDER_V1.length ? CHAPTER_ORDER_V1[S.ch] : '#done';
  if (S.tale !== TALE_VERSION) retell(S);
  const at = S.chId === '#done' ? CHAPTERS.length : CHAPTERS.findIndex((c) => c.id === S.chId);
  if (at >= 0 && at !== S.ch) S.ch = at;
}

/** Where a chapter stands in the script (CHAPTERS.length when it is not in it). */
/** Is the main line told to its end? */
export function storyTold(S: StorySave): boolean { return S.ch >= CHAPTERS.length; }
export function chapterIndex(id: string): number { const i = CHAPTERS.findIndex((c) => c.id === id); return i < 0 ? CHAPTERS.length : i; }

/** Begins the story of a hero run that has none yet (unless the run was made without it). */
export function ensureStory(P: StoryPorts): StorySave | null {
  const d = P.H.data();
  if (!d) return null;
  if (d.story) return d.story.on ? d.story : null;
  if (P.H.sim.state.run.hero?.story === false) return null;
  const S: StorySave = { on: true, tale: TALE_VERSION, ch: 0, chId: CHAPTERS[0].id, step: 0, at: P.H.day, flags: {}, cast: {}, places: {}, spots: {}, side: {}, foes: {}, beasts: {}, sites: {}, scenes: [], log: [] };
  d.story = S;
  S.places.seat = d.home;
  for (const id of ['court', 'rivalSeat', 'town', 'dest'] as const) placeOf(P, S, id); // in this order: each keeps clear of those before it
  chronicle(P, S, `The tale of ${STORY_TITLE} begins at {seat}.`);
  P.H.notify('quest', fill(P, S, `${ACTS[1].title}. You are on trial at {seat}: report to {captain} on the green.`));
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

const ALEHOUSES: ReadonlySet<string> = new Set(['tavern', 'alehouse', 'inn']);
const CHURCHES: ReadonlySet<string> = new Set(['church', 'chapel', 'abbey_church', 'cathedral']);
/** The church of a place that anyone may go into at night: not the chapel inside a castle's walls, if there is another. */
function churchOf(P: StoryPorts, sid: number): { id: number; x: number; z: number } | undefined {
  const all = P.H.sim.state.buildingsAt.get(sid) ?? [];
  const halls = all.filter((b) => b.kind === 'palace' || b.kind === 'great_hall');
  const shut = (c: { x: number; z: number }): number => (halls.some((h) => Math.hypot(h.x - c.x, h.z - c.z) < 45) ? 1 : 0);
  const churches = all.filter((b) => CHURCHES.has(b.kind));
  return churches.sort((a, b) => shut(a) - shut(b) || (a.kind === 'chapel' ? 1 : 0) - (b.kind === 'chapel' ? 1 : 0) || a.id - b.id)[0];
}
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
  const lordly = (sid: number): boolean => { const l = P.lordOf(sid); return l !== 0 && l !== d?.liege; };
  // a place that can be taken and held: foreign, not yet the hero's, with a lordship of its own to be given (a bare castle has none)
  const foreign = (sid: number): boolean => P.H.foreignHouseOf(sid) !== 0 && !(d?.held ?? []).includes(sid) && !!C.titleOfPlace(P.H.sim, sid);
  if (id === 'held') return C.heldPlaces(P.H)[0] ?? (d?.held ?? [])[0] ?? -1;
  if (id === 'seat') return S.places.seat ?? d?.home ?? -1;
  if (id === 'shields') return greatCity(world.settlements)?.id ?? byDistance(P, home.x, home.z, (s) => s.kind === 'town')[0] ?? -1;
  if (have !== undefined && have >= 0 && ((id !== 'rivalSeat' && id !== 'city') || foreign(have) || S.ownTarget === have)) return have;
  let sid = -1;
  switch (id) {
    case 'drain': {
      // a wall with a drain under it, and a dungeon behind it if there is one; not his own lord's
      const all = byDistance(P, home.x, home.z, (s) => s.id !== S.places.seat && !!P.below?.drained?.(s.id));
      sid = all.find((x) => !!P.below?.gaol?.(x) && lordly(x)) ?? all.find((x) => !!P.below?.gaol?.(x)) ?? all[0] ?? -1;
      break;
    }
    case 'prize': {
      // a city of others with a drain under its wall and a dungeon over that; not the king's own, nor the rival's (their turn comes)
      const court = placeOf(P, S, 'court'), all = byDistance(P, home.x, home.z, (s) => s.kind === 'city' && s.id !== S.places.seat && s.id !== court && foreign(s.id) && !!P.below?.drained?.(s.id) && !!P.below?.gaol?.(s.id));
      sid = all.find((x) => x !== S.places.rivalSeat && x === S.places.drain) ?? all.find((x) => x !== S.places.rivalSeat) ?? all[0] ?? -1;
      break;
    }
    case 'dest': sid = byDistance(P, home.x, home.z, (s) => s.id !== S.places.seat && s.id !== S.places.rivalSeat && s.id !== S.places.court && s.id !== S.places.town && !RELIGIOUS.has(s.kind) && Math.hypot(world.settlements[s.id].x - home.x, world.settlements[s.id].z - home.z) > 500)[0] ?? -1;
      if (sid >= 0) break;
      sid = escortDest(P.H.sim, S.places.seat ?? 0); if (sid < 0) sid = byDistance(P, home.x, home.z, (s) => s.id !== S.places.seat && !RELIGIOUS.has(s.kind))[0] ?? -1; break;
    case 'town': sid = byDistance(P, home.x, home.z, (s) => s.id !== S.places.seat && s.id !== S.places.court && s.id !== S.places.rivalSeat && (s.kind === 'town' || s.kind === 'city') && Math.hypot(world.settlements[s.id].x - home.x, world.settlements[s.id].z - home.z) < 8000)[0] ??
      byDistance(P, home.x, home.z, (s) => s.id !== S.places.seat && (s.kind === 'town' || s.kind === 'city'))[0] ?? byDistance(P, home.x, home.z, (s) => s.id !== S.places.seat)[0] ?? -1; break;
    case 'abbey': sid = byDistance(P, home.x, home.z, (s) => RELIGIOUS.has(s.kind))[0] ?? (S.places.seat ?? -1); break;
    case 'court': {
      // the king's court: the greatest city (the most people), else the greatest town; not the hero's own lord's
      let best = -1, n = -1;
      for (const s of world.settlements) {
        if (s.kind !== 'city' && s.kind !== 'town') continue;
        const k = P.H.sim.state.residentsOf(s.id).length + (s.kind === 'city' ? 100000 : 0) - (s.id === S.places.seat ? 1e7 : 0) - (lordly(s.id) ? 0 : 1e6);
        if (best < 0 || k > n) { n = k; best = s.id; }
      }
      sid = best >= 0 ? best : (S.places.seat ?? -1);
      break;
    }
    case 'rivalSeat': {
      const from = C.heldPlaces(P.H).length && S.ch >= chapterIndex('banner') ? world.settlements[C.heldPlaces(P.H)[0]] : world.settlements[S.places.seat ?? 0];
      const fx = from?.x ?? home.x, fz = from?.z ?? home.z;
      const court = placeOf(P, S, 'court');
      const near = byDistance(P, fx, fz, (s) => !RELIGIOUS.has(s.kind) && foreign(s.id) && s.id !== court);
      const walled = near.find((x) => { const s = world.settlements[x]; return (s.kind === 'town' || s.kind === 'city' || s.kind === 'castle') && Math.hypot(s.x - fx, s.z - fz) < 9000; });
      sid = walled ?? near[0] ?? byDistance(P, home.x, home.z, (s) => s.id !== S.places.seat && s.id !== court && !RELIGIOUS.has(s.kind))[0] ?? -1;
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

/** The companions, and the captain where the seat has none of its own: people the tale makes (flags.tale: blows bring them down, never kill them). */
const BAND: ReadonlySet<string> = new Set<Band>(['perrin', 'maud', 'cuddy']);
const MADE: Record<Band | 'captain', { first: string; byname: string; sex: 'm' | 'f'; age: number; career: 'soldier' | 'archer' | 'sergeant'; hand: HeldItem; off: HeldItem }> = {
  perrin: { first: 'Perrin', byname: 'Ash', sex: 'm', age: 19, career: 'soldier', hand: 'spear', off: 'none' },
  maud: { first: 'Maud', byname: 'Fletcher', sex: 'f', age: 20, career: 'archer', hand: 'longbow', off: 'none' },
  cuddy: { first: 'Cuddy', byname: 'One-Eye', sex: 'm', age: 57, career: 'soldier', hand: 'spear', off: 'shield_round' },
  captain: { first: 'Hob', byname: 'Garrard', sex: 'm', age: 51, career: 'sergeant', hand: 'sword', off: 'none' },
};
function make(P: StoryPorts, S: StorySave, role: Band | 'captain'): Person {
  const sim = P.H.sim, m = MADE[role];
  const seat = sim.world.settlements[S.places.seat ?? P.H.data()?.home ?? 0];
  const p = createPerson(sim.state, sim.rng('hero.story'), {
    culture: seat.culture, sex: m.sex, age: m.age, day: sim.absDay, settlement: seat.id, settlementName: seat.name, house: NONE, career: m.career,
    stage: 1, tier: 3, estate: 'free', first: m.first, byname: m.byname,
  });
  p.flags.camp = true;
  p.flags.tale = true;
  if (m.career === 'archer') { p.skills.archery = Math.max(p.skills.archery, 2800); p.inventory.longbow = 1; }
  else p.skills.melee = Math.max(p.skills.melee, role === 'captain' ? 3200 : 2200);
  sim.state.touch(p);
  return p;
}

/** He serves another lord now (turncoat.ts): the tale's seat is that lord's, its own people come after him there, and the lord he left is its enemy. */
export function newService(H: StoryPorts['H'], S: StorySave, home: number, oldHome: number, lord: PersonId, old: PersonId): void {
  const st = H.sim.state;
  S.places.seat = home;
  delete S.cast.lord; delete S.cast.priest;
  for (const k of Object.keys(S.places)) if (k !== 'seat' && S.places[k as PlaceId] === home) delete S.places[k as PlaceId];
  if (!S.flags.rivalFallen && old && S.places.rivalSeat !== oldHome) { S.places.rivalSeat = oldHome; S.cast.rival = old; }
  else if (S.cast.rival === lord) delete S.cast.rival;
  // the ground of the tale is found anew about the new seat
  S.spots = {};
  for (const role of ['captain', 'perrin', 'maud', 'cuddy'] as const) {
    const p = st.persons.get(S.cast[role] ?? 0);
    if (p && !p.death && p.flags.tale && p.settlement === oldHome) st.setSettlement(p, home);
  }
  S.flags.turncoat = 1;
}

/** A person of the tale: found once, found again if he has died. */
export function castOf(P: StoryPorts, S: StorySave, role: Role): Person | undefined {
  const have = alive(P, S.cast[role]);
  if (have && (role !== 'lord' || have.id === P.H.data()?.liege || (P.H.data()?.liege === P.H.data()?.person && have.id === S.cast.captain))) return have;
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
    // (once the high seat is the hero's own, the captain hears what the lord used to)
    case 'lord': p = d.liege === d.person ? make(P, S, 'captain') : alive(P, d.liege); break;
    case 'captain': {
      // the captain of the garrison: the tale's own man, who stands on the green whatever the hour
      p = make(P, S, 'captain');
      break;
    }
    case 'perrin': case 'maud': case 'cuddy': p = make(P, S, role); break;
    case 'priest': p = near(seat, (x) => x.career === 'priest') ?? nearAny((x) => x.career === 'priest') ?? alive(P, d.liege); break;
    case 'hermit': { const ab = placeOf(P, S, 'abbey'); p = near(ab, (x) => x.career === 'prior' || x.career === 'monk' || x.career === 'abbot') ?? near(ab, (x) => x.estate === 'clergy') ?? castOf(P, S, 'priest'); break; }
    case 'rival': { const rs = placeOf(P, S, 'rivalSeat'); p = alive(P, rs >= 0 ? P.lordOf(rs) : 0) ?? near(rs, (x) => x.rankTier >= 4); break; }
    case 'king': { const ct = placeOf(P, S, 'court'); const l = ct >= 0 ? P.lordOf(ct) : 0; p = (l !== d.liege ? alive(P, l) : undefined) ?? near(ct, (x) => x.rankTier >= 5) ?? near(ct, (x) => x.career === 'clerk' || x.career === 'merchant'); break; }
    case 'smith': {
      // one with a forge to stand at
      const forge = (x: Person): boolean => (P.H.sim.state.buildingsAt.get(x.settlement) ?? []).some((b) => (b.kind === 'smithy' || b.kind === 'bloomery') && b.construction >= 1);
      p = nearAny((x) => x.career === 'smith' && forge(x)) ?? nearAny((x) => x.career === 'smith');
      break;
    }
    case 'shepherd': p = near(seat, (x) => x.career === 'shepherd' || x.career === 'swineherd') ?? near(seat, (x) => (x.career === 'farmer' || x.career === 'cottar' || x.career === 'labourer') && ageOf(P, x) >= 25) ?? nearAny((x) => x.career === 'shepherd' || x.career === 'farmer'); break;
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
  robin: { min: 1100, max: 2600, prefer: 'forest' }, tourney: { min: 0, max: 0, prefer: 'open' }, ambush: { min: 0, max: 0, prefer: 'forest' }, lane: { min: 420, max: 1200, prefer: 'forest' },
  well: { min: 600, max: 1400, prefer: 'high' }, fisher: { min: 4000, max: 7000, prefer: 'low' },
  beacon: { min: 600, max: 1500, prefer: 'high' }, ford: { min: 700, max: 1800, prefer: 'low' }, bridge: { min: 1200, max: 3200, prefer: 'low' },
  raid: { min: 1500, max: 3200, prefer: 'open' }, field: { min: 2200, max: 4200, prefer: 'open' }, fountain: { min: 1200, max: 2800, prefer: 'forest' },
  isle: { min: 2000, max: 4500, prefer: 'low' }, beast: { min: 2500, max: 5000, prefer: 'forest' }, wash: { min: 2500, max: 6000, prefer: 'low' },
  commons: { min: 800, max: 2000, prefer: 'open' }, fen: { min: 1500, max: 3500, prefer: 'low' },
  fold: { min: 40, max: 240, prefer: 'open' }, barley: { min: 40, max: 260, prefer: 'open' }, chase: { min: 180, max: 620, prefer: 'forest' }, ditch: { min: 0, max: 0, prefer: 'open' },
  lists: { min: 40, max: 260, prefer: 'open' }, kingswood: { min: 350, max: 1600, prefer: 'forest' }, kingsway: { min: 0, max: 0, prefer: 'open' },
  hostfield: { min: 450, max: 1300, prefer: 'open' }, crossing: { min: 200, max: 2600, prefer: 'low' },
};

function dry(P: StoryPorts, x: number, z: number): boolean {
  const w = P.H.sim.world;
  const s = w.waterSurfaceAt(x, z);
  return s === null || s === undefined || s < w.heightAt(x, z) - 0.05;
}

/** Dry here and for `r` metres about. */
function dryRound(P: StoryPorts, x: number, z: number, r: number): boolean {
  if (!dry(P, x, z)) return false;
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; if (!dry(P, x + Math.sin(a) * r, z + Math.cos(a) * r)) return false; }
  return true;
}

/** The best point of a ring round (cx, cz), away from every settlement and out of the water. */
function wild(P: StoryPorts, id: string, cx: number, cz: number, min: number, max: number, prefer: 'forest' | 'high' | 'open' | 'low', off = 160): { x: number; z: number } {
  const w = P.H.sim.world;
  const rng = new Rng(`${P.H.sim.state.seed}:story-spot:${id}`);
  let best: { x: number; z: number; v: number } | null = null;
  for (let i = 0; i < 90; i++) {
    const a = rng.next() * Math.PI * 2, r = min + rng.next() * (max - min);
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    if (!dryRound(P, x, z, 10)) continue;
    let crowd = false;
    for (const s of w.settlements) if (Math.hypot(s.x - x, s.z - z) < s.radius + off) { crowd = true; break; }
    if (crowd || w.walkCostAt(x, z) > 20) continue;
    // and no robbers' camp within earshot: the tale brings its own troubles
    if (P.H.data()?.sites.some((s) => !s.done && Math.hypot(s.x - x, s.z - z) < 170)) continue;
    const h = w.heightAt(x, z), f = w.forestAt(x, z);
    const v = prefer === 'forest' ? f * 100 - h * 0.02 : prefer === 'high' ? h : prefer === 'low' ? -h + f * 20 : (1 - f) * 100 + h * 0.02;
    if (!best || v > best.v) best = { x, z, v };
  }
  return best ? { x: best.x, z: best.z } : { x: cx + min, z: cz };
}

/** The point of a road nearest to (x, z), out of every place's houses; else null. */
function wayside(P: StoryPorts, x: number, z: number, reach: number): { x: number; z: number } | null {
  const w = P.H.sim.world;
  const r = nearestRoad(w, x, z, reach);
  if (!r) return null;
  for (const s of w.settlements) if (Math.hypot(s.x - r.x, s.z - r.z) < s.radius + 40) return null;
  return dry(P, r.x, r.z) ? { x: r.x, z: r.z } : null;
}
/** Somewhere on the road between two places (the middle of the way first). */
function between(P: StoryPorts, a: { x: number; z: number }, b: { x: number; z: number }): { x: number; z: number } | null {
  for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.8]) {
    const at = wayside(P, a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, 500);
    if (at) return at;
  }
  return null;
}

/** Ground men can fight on: dry for `r` metres about, no house on it, and out in the open country. */
function ground(P: StoryPorts, x: number, z: number, r: number): boolean {
  const w = P.H.sim.world;
  if (!dryRound(P, x, z, r)) return false;
  for (const s of w.settlements) {
    const d = Math.hypot(s.x - x, s.z - z);
    if (d < s.radius + 20) return false;
    // mills and lone farms stand outside the place they belong to
    if (d < s.radius + 500) for (const b of P.H.sim.state.buildingsAt.get(s.id) ?? []) if (Math.hypot(b.x - x, b.z - z) < r + 12) return false;
  }
  return true;
}

/** Which way the river runs at one of its points (a unit vector). */
function flow(pts: ReadonlyArray<{ x: number; z: number }>, i: number): { x: number; z: number } {
  const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return { x: (b.x - a.x) / l, z: (b.z - a.z) / l };
}

/** The nearest river bank in a ring round a point, a few metres off the water, on the side he comes from if it will serve. */
function bank(P: StoryPorts, from: { x: number; z: number }, min: number, max: number, off: number): { x: number; z: number } | null {
  let best: { x: number; z: number; d: number } | null = null;
  for (const r of P.H.sim.world.rivers) {
    for (let i = 0; i < r.points.length; i++) {
      const pt = r.points[i];
      const d = Math.hypot(pt.x - from.x, pt.z - from.z);
      if (d <= min || d >= max || (best && d >= best.d)) continue;
      const f = flow(r.points, i), o = (r.widths[i] ?? 6) / 2 + off + 4;
      const near = (from.x - pt.x) * -f.z + (from.z - pt.z) * f.x >= 0 ? 1 : -1;
      for (const side of [near, -near]) {
        const x = pt.x - f.z * o * side, z = pt.z + f.x * o * side;
        if (ground(P, x, z, off + 2)) { best = { x, z, d }; break; }
      }
    }
  }
  return best ? { x: best.x, z: best.z } : null;
}

/** The near end of the nearest place a road goes over (or through) a river: where one man can hold it, or a host must wade. */
function crossing(P: StoryPorts, from: { x: number; z: number }, min: number, max: number, kinds: 'bridge' | 'ford' | 'any'): { x: number; z: number } | null {
  const w = P.H.sim.world;
  const all = [...(kinds !== 'ford' ? w.bridges.map((b) => ({ x: b.x, z: b.z, river: b.riverId, off: b.length / 2 + 6, rot: b.rot as number | undefined })) : []),
    ...(kinds !== 'bridge' ? w.fords.map((b) => ({ x: b.x, z: b.z, river: b.riverId, off: 0, rot: undefined as number | undefined })) : [])]
    .map((c) => ({ ...c, d: Math.hypot(c.x - from.x, c.z - from.z) })).filter((c) => c.d > min && c.d < max).sort((a, b) => a.d - b.d);
  for (const c of all) {
    const r = w.rivers.find((x) => x.id === c.river);
    let dir = c.rot !== undefined ? { x: Math.sin(c.rot), z: Math.cos(c.rot) } : null, off = c.off;
    if (!dir) {
      if (!r) continue;
      let i = 0, bd = Infinity;
      r.points.forEach((p, k) => { const d = Math.hypot(p.x - c.x, p.z - c.z); if (d < bd) { bd = d; i = k; } });
      const f = flow(r.points, i);
      dir = { x: -f.z, z: f.x };
      off = (r.widths[i] ?? 6) / 2 + 9;
    }
    const near = (from.x - c.x) * dir.x + (from.z - c.z) * dir.z >= 0 ? 1 : -1;
    for (const side of [near, -near]) {
      const x = c.x + dir.x * off * side, z = c.z + dir.z * off * side;
      if (ground(P, x, z, 5)) return { x, z };
    }
  }
  return null;
}

/** A wild place of the tale, found once from the land. */
/** The nearest wood worth the name to a point: trees overhead there and on most sides of it, dry, and out of every place's houses. */
function woodNear(P: StoryPorts, cx: number, cz: number, min: number, max: number): { x: number; z: number } | null {
  const w = P.H.sim.world;
  for (let r = min; r <= max; r += 30) {
    let best: { x: number; z: number; v: number } | null = null;
    const n = Math.ceil((r * Math.PI * 2) / 36);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
      let v = w.forestAt(x, z);
      if (v < 0.45) continue;
      for (let k = 0; k < 6; k++) { const q = (k / 6) * Math.PI * 2; v += w.forestAt(x + Math.sin(q) * 30, z + Math.cos(q) * 30); }
      v /= 7;
      if (v < 0.42 || (best && v <= best.v) || w.walkCostAt(x, z) > 20 || !dryRound(P, x, z, 12)) continue;
      if (w.settlements.some((s) => Math.hypot(s.x - x, s.z - z) < s.radius + 60)) continue;
      if (P.H.data()?.sites.some((s) => !s.done && Math.hypot(s.x - x, s.z - z) < 150)) continue;
      best = { x, z, v };
    }
    if (best) return best;
  }
  return null;
}

/** Spots of older saves already looked at again for a wood (not saved: the look is cheap and comes out the same). */
const looked = new WeakSet<StorySave>();

export function spotOf(P: StoryPorts, S: StorySave, id: SpotId): { x: number; z: number } {
  let have = S.spots[id];
  if (have && id === 'chase' && !looked.has(S)) {
    looked.add(S);
    // a hunt laid on a bare hill or a beach goes to a wood after all
    if (P.H.sim.world.forestAt(have.x, have.z) < 0.2) { const h = homeXZ(P, S), at = woodNear(P, h.x, h.z, 160, 1700); if (at) { have = S.spots[id] = { x: Math.round(at.x), z: Math.round(at.z) }; P.H.touch(); } }
  }
  if (have) return have;
  const w = P.H.sim.world;
  const home = homeXZ(P, S);
  let at: { x: number; z: number } | null = null;
  const sett = (sid: number) => (sid >= 0 ? w.settlements[sid] : undefined);
  if (id === 'chase') at = woodNear(P, home.x, home.z, 160, 1700);
  else if (id === 'green') at = { x: home.x + 14, z: home.z + 10 };
  else if (id === 'tourney') { const t = sett(placeOf(P, S, 'town')); at = t ? { x: t.x + t.radius * 0.5, z: t.z + 12 } : { x: home.x + 30, z: home.z }; }
  else if (id === 'road' || id === 'ambush') {
    const to = sett(placeOf(P, S, id === 'road' ? 'abbey' : 'dest'));
    if (to) {
      const mx = (home.x + to.x) / 2, mz = (home.z + to.z) / 2;
      at = between(P, home, to) ?? wild(P, id, mx, mz, 0, 260, 'forest');
    }
  } else if (id === 'ditch') {
    const to = sett(placeOf(P, S, 'town'));
    if (to) at = between(P, home, to);
    at ??= wild(P, id, home.x, home.z, 300, 900, 'open');
  } else if (id === 'fold' || id === 'barley') {
    const s = sett(S.places.seat ?? -1);
    const r = s?.radius ?? 100;
    at = wild(P, id, home.x, home.z, r + SPOT_RULE[id].min, r + SPOT_RULE[id].max, 'open', 35);
  } else if (id === 'lists' || id === 'kingswood' || id === 'hostfield') {
    // outside the king's city
    const c = sett(placeOf(P, S, 'court'));
    if (c) at = wild(P, id, c.x, c.z, c.radius + SPOT_RULE[id].min, c.radius + SPOT_RULE[id].max, SPOT_RULE[id].prefer, id === 'lists' ? 30 : 160);
  } else if (id === 'crossing') {
    const c = sett(placeOf(P, S, 'court'));
    if (c) at = crossing(P, c, c.radius + SPOT_RULE[id].min * 0.5, 6000, 'bridge') ?? crossing(P, c, c.radius, 6000, 'any') ?? bank(P, c, c.radius + SPOT_RULE[id].min, 6000, 4);
  } else if (id === 'kingsway') {
    // a road out of the king's city, on the side of the rival's country
    const c = sett(placeOf(P, S, 'court')), r = sett(placeOf(P, S, 'rivalSeat'));
    if (c) {
      const a0 = r ? Math.atan2(r.x - c.x, r.z - c.z) : 0;
      for (const da of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, 3.1]) {
        const d = c.radius + 260;
        at = wayside(P, c.x + Math.sin(a0 + da) * d, c.z + Math.cos(a0 + da) * d, 180);
        if (at) break;
      }
      at ??= wild(P, id, c.x, c.z, c.radius + 200, c.radius + 500, 'open');
    }
  } else if (id === 'lake') {
    // the mere: the nearest lake shore, else the nearest river bank
    let best: { x: number; z: number; d: number } | null = null;
    for (const l of w.lakes) for (const pt of l.outline) { const d = Math.hypot(pt.x - home.x, pt.z - home.z); if (d > 300 && d < 12000 && (!best || d < best.d)) best = { x: pt.x, z: pt.z, d }; }
    at = best ?? bank(P, home, 600, 9000, 6);
  } else if (id === 'fisher') at = bank(P, home, 4000, 9000, 8);
  else if (id === 'bridge' || id === 'ford') at = crossing(P, home, SPOT_RULE[id].min * 0.6, SPOT_RULE[id].max * 2.5, id) ?? bank(P, home, SPOT_RULE[id].min, SPOT_RULE[id].max * 2.5, 3);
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
  const sir = S.flags.crowned ? 'King ' : S.flags.knighted ? 'Sir ' : '';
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
      case 'king': return nameOf(castOf(P, S, 'king'), 'the king');
      case 'court': return sname(placeOf(P, S, 'court'), 'the court');
      case 'dest': return sname(placeOf(P, S, 'dest'), 'the next town');
      case 'town': return sname(placeOf(P, S, 'town'), 'the town');
      case 'city': return sname(placeOf(P, S, 'city'), 'the city');
      case 'drain': return sname(placeOf(P, S, 'drain'), 'the city');
      case 'prize': return sname(placeOf(P, S, 'prize'), 'the city');
      case 'shieldCity': return sname(placeOf(P, S, 'shields'), 'the great city');
      // what a beginner is given to begin with, by his calling
      case 'wood': return P.H.data()?.cls === 'archer' ? 'an old hunting bow with a mended string' : P.H.data()?.cls === 'thief' ? 'a knife of ash wood' : 'a wooden sword';
      // …and what he goes by afterwards
      case 'arm': return ARM[P.H.data()?.cls ?? 'knight'];
      case 'held': return held[0] ?? 'your manor';
      case 'heldList': return held.length ? held.join(', ') : `nothing yet but his ${ARM[P.H.data()?.cls ?? 'knight']}`;
      case 'smith': case 'shepherd': case 'tavern': case 'merchant': case 'herald': case 'lady':
        return nameOf(castOf(P, S, k as Role), k);
      case 'site': { const site = boundSite(P, S); return site?.label ?? 'the place'; }
      default: return k;
    }
  });
}

const ARM: Record<HeroClass, string> = { knight: 'sword', archer: 'bow', thief: 'knife' };

function speaker(P: StoryPorts, S: StorySave, who: string): string {
  if (who === 'narrator') return '';
  if (who === 'you') return fill(P, S, '{Hero}');
  const roles: readonly string[] = ['lord', 'captain', 'priest', 'hermit', 'rival', 'king', 'smith', 'shepherd', 'tavern', 'merchant', 'herald', 'lady'];
  if (roles.includes(who)) {
    const p = castOf(P, S, who as Role);
    if (!p) return who;
    const tag = who === 'lord' ? ', your lord' : who === 'king' ? ', the king' : who === 'captain' ? ', the captain' : '';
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
  return { side: null, ch, steps: stepsFor(ch.steps, callingOf(S)), idx: S.step, at: S.at, key: `m:${ch.id}:${S.step}` };
}
function sideQ(S: StorySave, q: SideQuest): Q | null {
  const st = S.side[q.id];
  if (!st || st.state !== 'active') return null;
  return { side: q, ch: null, steps: stepsFor(q.steps, callingOf(S)), idx: st.step, at: st.at, key: `s:${q.id}:${st.step}` };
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

/** A scene to be read: shown as soon as the hero is not fighting (showPending). */
function queueScene(S: StorySave, id: string | undefined): void {
  if (!id || !sceneOf(id)) return;
  S.scenes.push(id);
  if (S.scenes.length > 12) S.scenes.splice(0, S.scenes.length - 12);
}

/** What was last put before the player (not saved): a scene waits to be read, a choice to be made, and each is opened once. */
let shown = '';
function showPending(P: StoryPorts, S: StorySave): void {
  const ask = S.scenes.length ? undefined : openQuests(S).find((q) => stepOf(q)?.k === 'choice');
  const key = S.scenes.length ? `${S.scenes.length}:${S.scenes[0]}` : ask?.key ?? '';
  if (key === shown) return;
  if (key && P.combat?.isFighting(P.H.me()?.id ?? 0)) return;
  shown = key;
  if (key) P.open();
}

/** The step is done: its scene, the next step (skipping those whose choice was not made), the quest's end. */
function complete(P: StoryPorts, S: StorySave, q: Q): void {
  const st = stepOf(q);
  if (!st) return;
  if (st.k !== 'choice') queueScene(S, resolveScene(S, st.scene)); // a choice has been read: its answer is queued by storyChoose
  if (st.gain) gain(P, S, q, st.gain);
  // the men who stood with him go their way
  const own = S.foes[`${q.key}:a`];
  if (own) { (S.strays ??= []).push(...own); delete S.foes[`${q.key}:a`]; }
  let next = q.idx + 1;
  while (next < q.steps.length && !whenOk(S, q.steps[next])) next++;
  setIdx(S, q, next, P.H.day);
  P.H.touch();
  if (next >= q.steps.length) finish(P, S, q);
  else P.H.notify('quest', fill(P, S, `${titleOf(q)}: ${q.steps[next].text}.`));
}

/** What the step puts into his hands. */
function gain(P: StoryPorts, S: StorySave, q: Q, g: NonNullable<Step['gain']>): void {
  const d = P.H.data(), me = P.H.me();
  if (!d || !me) return;
  const def = g.items?.[d.cls] ?? g.items?.any;
  if (def) P.addItem(def, Math.min(MAX_LEVEL, d.level + 1), fill(P, S, titleOf(q)));
  if (g.side?.[d.cls]) P.addItem(g.side[d.cls]!, Math.max(1, d.level), 'A side arm');
  if (g.highSeat) P.highSeat?.();
  if (g.goods) P.gain?.(g.goods);
  if (g.horse !== undefined) P.horse?.(g.horse);
  if (g.pence) { me.money += g.pence; P.H.sim.state.touch(me); P.H.notify('gain', `${formatMoney(g.pence)}: ${fill(P, S, titleOf(q))}.`); }
}

/** Does he wear what the step asks: something better than the yard's wood in the slot, or a piece made in the place named (for a man
 *  whose hands have no use of a shield, any piece of its work)? */
function wears(P: StoryPorts, S: StorySave, st: Extract<Step, { k: 'wear' }>): boolean {
  const d = P.H.data();
  if (!d) return false;
  const worn = Object.entries(d.equip).map(([slot, uid]) => ({ slot, it: d.bag.find((x) => x.uid === uid) })).filter((x) => x.it);
  if (st.made) {
    const name = P.H.sim.world.settlements[placeOf(P, S, st.made)]?.name;
    return worn.some((x) => x.it!.by?.at === name && (x.slot === st.slot || d.cls !== 'knight'));
  }
  return worn.some((x) => x.slot === st.slot && !x.it!.def.startsWith('start.'));
}

/** The nearest place he could seal something with now, and has not yet. */
function treatyPlace(P: StoryPorts, S: StorySave): number {
  const from = P.at ?? homeXZ(P, S);
  return byDistance(P, from.x, from.z, (s) => TR.treatable(P.H, s.id) && !TR.treatyWith(P.H, s.id) && !TR.atOdds(P.H, s.id))[0] ?? -1;
}

function whenOk(S: StorySave, st: Step): boolean {
  if (!st.when) return true;
  const has = !!S.flags[st.when.flag];
  return st.when.not ? !has : has;
}

function titleOf(q: Q): string { return q.side ? q.side.title : q.ch!.title; }

function finish(P: StoryPorts, S: StorySave, q: Q): void {
  if (q.side) {
    S.side[q.side.id].state = 'done';
    if (S.follow === q.side.id) delete S.follow;
    // a side quest always leaves him something to wear or to fight with; and once in a great while, somebody who will not go home again
    const rw = q.side.reward;
    reward(P, S, rw.loot || rw.items ? rw : { ...rw, loot: 'quest' }, q.side.title);
    P.friend?.();
    for (const [flag, r] of Object.entries(q.side.choiceRewards ?? {})) if (S.flags[flag]) reward(P, S, r, q.side.title);
    queueScene(S, resolveScene(S, q.side.end));
    chronicle(P, S, `Done: ${q.side.title}.`);
    P.H.notify('quest', fill(P, S, `Side quest done: ${q.side.title}.`));
    return;
  }
  const ch = q.ch!;
  reward(P, S, ch.reward, ch.title);
  for (const [flag, r] of Object.entries(ch.choiceRewards ?? {})) if (S.flags[flag]) reward(P, S, r, ch.title);
  queueScene(S, resolveScene(S, ch.end));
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
  if (!whenOk(S, next.steps[0])) complete(P, S, mainQ(S)!);
}

function reward(P: StoryPorts, S: StorySave, r: Reward, why: string): void {
  const d = P.H.data();
  const me = P.H.me();
  if (!d || !me) return;
  why = fill(P, S, why);
  if (r.pence) { me.money = Math.max(0, me.money + r.pence); P.H.sim.state.touch(me); P.H.notify(r.pence > 0 ? 'gain' : 'loss', `${formatMoney(Math.abs(r.pence))}${r.pence > 0 ? '' : ' given'}: ${why}.`); }
  if (r.renown) d.renown += r.renown;
  if (r.points) { d.points += r.points; P.H.notify('gain', `${r.points} skill point${r.points === 1 ? '' : 's'}: ${why}.`); }
  if (r.flag) S.flags[r.flag] = 1;
  if (r.standing) { const sid = placeOf(P, S, r.standing.at); if (sid >= 0) P.standing?.(sid, r.standing.by, r.standing.why); }
  if (r.horse) P.horse?.(1);
  if (r.crown) { S.flags.crowned = 1; P.crown?.(placeOf(P, S, 'court')); }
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
      if (p.flags.tale) return { ...postOf(P, S, st.who, st.at), label: fullName(p), r: 4 };
      const w = P.zone?.whereabouts?.(p.id);
      if (w && (w.x || w.z)) return { x: w.x, z: w.z, label: fullName(p), r: 6, person: p.id };
      const at = place(p.settlement);
      return at ? { ...at, label: fullName(p), person: p.id } : null;
    }
    case 'reach': {
      const places: readonly string[] = ['dest', 'town', 'abbey', 'court', 'rivalSeat', 'city', 'held', 'seat', 'shields', 'drain'];
      if (places.includes(st.at)) return place(placeOf(P, S, st.at as PlaceId));
      const s = spotOf(P, S, st.at as SpotId);
      return { ...s, label: SPOT_LABEL[st.at as SpotId] ?? 'the place', r: 30 };
    }
    case 'taken': return { ...spotOf(P, S, st.at), label: SPOT_LABEL[st.at] ?? 'the place', r: 40 };
    case 'under': {
      if (P.below?.where?.()) return null; // (down there the way is the way)
      const sid = st.at ? placeOf(P, S, st.at) : P.below?.nearest?.() ?? -1, m = sid >= 0 ? P.below?.mouth?.(sid, st.how === 'drain' ? 'sewer' : 'dungeon') : null;
      return m ? { ...m, label: st.how === 'drain' ? 'the grating in the bank' : 'the hatch in the castle yard', r: 4 } : place(sid);
    }
    case 'stroke': { const sid = placeOf(P, S, st.at), at = P.stroke?.spot(sid); return at ? { ...at, r: 4 } : place(sid); }
    case 'favour': { const e = P.houses?.errand(); return e ? { ...e, r: 5 } : null; }
    case 'shoot': {
      const m = S.match?.key === q.key ? S.match : undefined;
      if (m) return m.on ? { ...strawOf(m), label: 'your straw', r: 1 } : { x: m.x, z: m.z, label: 'the mark', r: 2.5 };
      return { ...spotOf(P, S, st.at), label: SPOT_LABEL[st.at] ?? 'the place', r: 40 };
    }
    case 'fight': case 'duel': {
      const him = st.k === 'duel' && st.who ? P.zone?.agent(S.cast[st.who] ?? 0) : null;
      if (him) return { x: him.x, z: him.z, label: nameOf(castOf(P, S, (st as { who: Role }).who), 'him'), r: 4, person: S.cast[(st as { who: Role }).who] };
      const s = spotOf(P, S, st.at); return { ...s, label: SPOT_LABEL[st.at] ?? 'the place', r: 40 }; }
    case 'wear': return st.made ? place(placeOf(P, S, st.made)) : null;
    case 'horse': { const f = P.at ?? homeXZ(P, S); return place(byDistance(P, f.x, f.z, (s) => s.kind === 'town' || s.kind === 'city')[0] ?? -1); }
    case 'treaty': {
      const sid = treatyPlace(P, S), h = sid >= 0 ? P.hall?.(sid) : null, at = place(sid);
      return h && at ? { x: h.x, z: h.z, label: `the hall at ${at.label}`, r: 12 } : at;
    }
    case 'work': { if (st.acts.every((a) => a.startsWith('wilds.'))) return null; const s = fieldOf(P, S); return s ? { ...s, label: 'the lord\'s strips', r: 20 } : place(S.places.seat ?? -1); }
    case 'bring': {
      if (st.hunt) {
        const wood = spotOf(P, S, 'chase'), b = P.at;
        if (!b || Math.hypot(wood.x - b.x, wood.z - b.z) > 150) return { ...wood, label: 'the wood', r: 60 };
        // in the wood: what lies dead first (a beast is soon lost to sight among the trees), else the nearest that is on its feet
        const nearest = (l: ReadonlyArray<{ x: number; z: number }>): { x: number; z: number } | null =>
          l.reduce<{ x: number; z: number } | null>((q, t) => (!q || Math.hypot(t.x - b.x, t.z - b.z) < Math.hypot(q.x - b.x, q.z - b.z) ? t : q), null);
        const dead = nearest((P.H.sim.services.wilds?.carcasses?.() ?? []).filter((t) => Math.hypot(t.x - b.x, t.z - b.z) < 160));
        if (dead) return { x: dead.x, z: dead.z, label: 'the kill', r: 2 };
        const game = nearest((P.zone?.animals() ?? []).filter((a) => a.kind === 'deer').map((a) => ({ x: a.x ?? 0, z: a.z ?? 0 })));
        return game ? { ...game, label: 'deer', r: 14 } : { ...wood, label: 'the wood', r: 60 };
      }
      if (barren(P, st.goods)) return null;
      const near = bushOf(P, S);
      return near ? { ...near, label: 'a bush with berries on it', r: 4 } : null;
    }
    case 'carriage': {
      const c = P.carriage?.get(riding.get(q.key) ?? 0);
      return c ? { x: c.x, z: c.z, label: fill(P, S, st.label), r: 10 } : { ...spotOf(P, S, 'kingsway'), label: 'the road outside the city', r: 60 };
    }
    case 'clear': { const s = boundSite(P, S); return s ? { x: s.x, z: s.z, label: s.label, r: 30 } : null; }
    case 'vigil': {
      const sid = placeOf(P, S, st.at ?? 'seat');
      const b = churchOf(P, sid);
      return b ? { x: b.x, z: b.z, label: 'the church', r: 12 } : place(sid);
    }
    case 'found': return place(placeOf(P, S, 'held'));
    case 'own': {
      if (P.inHost()) return place(S.ownTarget ?? placeOf(P, S, st.target));
      const c = castOf(P, S, 'captain');
      return c ? { ...postOf(P, S, 'captain'), label: fullName(c), r: 4, person: P.zone?.agent(c.id) ? c.id : undefined } : place(placeOf(P, S, st.target));
    }
    case 'march': {
      const t = warTask(P.H.data());
      if (t) return place(t.ref);
      const l = castOf(P, S, 'lord');
      const w = l ? P.zone?.agent(l.id) ?? P.zone?.whereabouts?.(l.id) : null;
      return l && w ? { x: w.x, z: w.z, label: fullName(l), r: 6, person: l.id } : place(S.places.seat ?? -1);
    }
    case 'retinue': {
      // where men are to be had: the nearest alehouse
      const from = P.at ?? homeXZ(P, S), here = P.at ? P.settlementAt(P.at.x, P.at.z) : -1;
      for (const sid of [here, S.places.seat ?? -1]) {
        const ale = (P.H.sim.state.buildingsAt.get(sid) ?? []).filter((b) => ALEHOUSES.has(b.kind))
          .sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z))[0];
        if (ale) return { x: ale.x, z: ale.z, label: 'the alehouse', r: 12 };
      }
      return place(S.places.seat ?? -1);
    }
    default: return null;
  }
}

const SPOT_LABEL: Partial<Record<SpotId, string>> = {
  den: 'the wolves\' den', green: 'the green', chapel: 'the Green Chapel', boar: 'the boar\'s wood', lake: 'the mere', stone: 'the standing stone',
  barrow: 'Wayland\'s Smithy', moor: 'the moor', herne: 'Herne\'s Oak', glen: 'the glen', relic: 'the old quarry', road: 'the pilgrims\' road',
  robin: 'the greenwood', tourney: 'the lists', ambush: 'the road', lane: 'the sunken lane', well: 'the holy well', fisher: 'the Fisher King\'s hall',
  beacon: 'the beacon hill', ford: 'the ford', bridge: 'the bridge', raid: 'the farms', field: 'the field by the river', fountain: 'the spring',
  isle: 'the isle', beast: 'the deep forest', wash: 'the river flats', commons: 'the common', fen: 'the fen', fold: 'the fold', barley: 'the barley',
  chase: 'the wood', ditch: 'the road', lists: 'the king\'s lists', kingswood: 'the king\'s wood', kingsway: 'the road outside the city',
  hostfield: 'the field', crossing: 'the bridge',
};

/** Where a companion (or the captain) is to be found: the green of the seat, or the place the step names. */
const POST: Partial<Record<Role, [number, number]>> = { captain: [0, 0], perrin: [3.4, 2.2], maud: [-3.1, 2.8], cuddy: [1.2, -3.2] };
function postOf(P: StoryPorts, S: StorySave, role: Role, at?: SpotId): { x: number; z: number } {
  const s = spotOf(P, S, at ?? 'green');
  const o = at ? [0, 0] : POST[role] ?? [0, 0];
  return { x: s.x + o[0], z: s.z + o[1] };
}

/** The strip of the lord's land nearest the hero (any strip of the seat when he keeps none in hand). */
function fieldOf(P: StoryPorts, S: StorySave): { x: number; z: number; id: number } | null {
  const seat = S.places.seat ?? -1;
  const st = P.H.sim.state;
  const from = P.at ?? homeXZ(P, S);
  let best: { x: number; z: number; id: number } | null = null, bd = Infinity;
  for (const s of P.H.sim.world.strips) {
    if (s.settlement !== seat) continue;
    let x = 0, z = 0;
    for (const q of s.poly) { x += q.x / s.poly.length; z += q.z / s.poly.length; }
    const d = Math.hypot(x - from.x, z - from.z) + (st.strips.get(s.id)?.holder === 0 ? 0 : 4000);
    if (d < bd) { bd = d; best = { x, z, id: s.id }; }
  }
  return best;
}

/** Winter has no berries: the kitchen does without. */
function barren(P: StoryPorts, goods: readonly string[]): boolean { return goods.includes('berries') && toDate(P.H.day).season === 3; }

let bushAt: { key: string; at: { x: number; z: number } | null } = { key: '', at: null };
function bushOf(P: StoryPorts, S: StorySave): { x: number; z: number } | null {
  const from = P.at ?? homeXZ(P, S);
  const key = `${Math.round(from.x / 12)}|${Math.round(from.z / 12)}|${P.count?.(['berries']) ?? 0}`;
  if (key !== bushAt.key) bushAt = { key, at: P.bush?.(from.x, from.z) ?? null };
  return bushAt.at;
}
/** The carriage each step has put on the road (by step key; the road is empty again after a load). */
const riding = new Map<string, number>();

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

/** The men a step asks for: no more than will follow a man of his level. */
const menWanted = (P: StoryPorts, n: number): number => Math.min(n, C.retinueCap(P.H));

/** Each half-second: the steps that finish by themselves (places reached, foes dead, levels won), the marker. */
export function storyTick(P: StoryPorts): void {
  const d = P.H.data();
  const S = storyOf(d);
  if (!d || !S) return;
  for (const q of openQuests(S)) {
    const st = stepOf(q);
    if (!st) continue;
    if (!whenOk(S, st) || tickStep(P, S, q, st, d)) complete(P, S, q);
  }
  tidyButts(P, S, (key) => openQuests(S).some((q) => q.key === key && stepOf(q)?.k === 'shoot'));
  bandStep(P, S);
  strayStep(P, S);
  keepCast(P, S);
  beatenBack(P, S, d);
  const ch = CHAPTERS[S.ch];
  P.wreck?.(ch?.steps.some((st) => st.k === 'reach' && st.wreck) ? spotOf(P, S, 'ditch') : null);
  showPending(P, S);
}

/** Whoever the tale has cast is kept from dying, or being carried off, till it is told. */
function keepCast(P: StoryPorts, S: StorySave): void {
  const st = P.H.sim.state;
  const over = S.chId === '#done';
  for (const id of Object.values(S.cast)) {
    const p = id ? st.persons.get(id) : undefined;
    if (!p || p.death || p.id === P.H.me()?.id || !!p.flags.needed === !over) continue;
    if (over) delete p.flags.needed; else p.flags.needed = true;
    st.touch(p);
  }
}

/** The war his lord has in hand: a place still to be taken (one that has fallen only wants reporting). */
function warTask(d: HeroSave | null | undefined): HeroSave['tasks'][number] | undefined {
  return d?.tasks.find((x) => x.state === 'active' && x.what === 'conquer' && x.have < x.need);
}

/** The lord's host was beaten off (or never came): the war is dropped, so that he can be asked again. */
let lapsed: { task: number; day: number } | null = null;
function beatenBack(P: StoryPorts, S: StorySave, d: HeroSave): void {
  const q = mainQ(S);
  const t = q && stepOf(q)?.k === 'march' ? warTask(d) : undefined;
  if (!t || P.inHost()) { lapsed = null; return; }
  if (lapsed?.task !== t.id) { lapsed = { task: t.id, day: P.H.day }; return; }
  // (twenty seconds' grace: a host musters before it marches)
  if (P.H.day - lapsed.day < 20 / 1800) return;
  lapsed = null;
  t.state = 'failed';
  P.H.notify('warn', fill(P, S, `The host is beaten back from ${P.H.sim.world.settlements[t.ref]?.name ?? 'the walls'}. Go to {lord} when you are ready to try again.`));
  P.H.touch();
}

function tickStep(P: StoryPorts, S: StorySave, q: Q, st: Step, d: HeroSave): boolean {
  const b = P.at;
  switch (st.k) {
    case 'reach': {
      const t = targetOf(P, S, q);
      if (!t || !b || Math.hypot(t.x - b.x, t.z - b.z) > t.r) return false;
      if (st.inside) {
        const s = P.H.sim.world.settlements[S.places[st.at as PlaceId] ?? -1];
        // within the walls, where it has any: a street before the gate is not the city
        if (s?.walls ? !pointInPolygon(b.x, b.z, s.walls) : Math.hypot(t.x - b.x, t.z - b.z) > (t.r - 60) * 0.72) return false;
      }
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
    case 'taken': return takenTick(P, S, q, st, b);
    case 'escape': return !P.below || P.below.stage() === null;
    case 'under': return underTick(P, S, q, st, b);
    case 'stroke': {
      const sid = placeOf(P, S, st.at);
      if (!P.stroke || sid < 0 || P.stroke.taken(sid)) return true;
      if (!P.stroke.on(sid) && !P.stroke.start(sid)) return true;
      return false;
    }
    case 'favour': {
      // (a city without two houses to quarrel has nothing to ask of him)
      if (!P.houses?.of(placeOf(P, S, st.at))) return true;
      const c = (S.count ??= {}), had = c[q.key];
      if (had === undefined) { c[q.key] = P.houses.served(); P.H.touch(); return false; }
      return P.houses.served() - had >= st.n;
    }
    case 'duel': return duelTick(P, S, q, st, b);
    case 'shoot': return shootTick(P, S, q, st, b);
    case 'clear': { const s = boundSite(P, S); return !s || s.done || s.guards <= 0; }
    case 'march': return (d.conquests ?? 0) >= st.n;
    case 'retinue': return d.level < HIRE_OPENS.levy || menOf(P.H) >= menWanted(P, st.n);
    case 'level': return d.level >= st.n;
    case 'wait': return P.H.day >= q.at + st.days;
    case 'work': return (S.count?.[q.key] ?? 0) >= st.n;
    case 'wear': return wears(P, S, st);
    case 'mount': return P.mounted?.() ?? true;
    case 'post': return st.how === 'send' ? (S.count?.[q.key] ?? 0) > 0 : !d.post || (!d.post.wing.length && d.post.letters.every((l) => l.read));
    case 'horse': return (d.mount ?? -1) >= st.tier;
    case 'treaty': return (d.treaties?.length ?? 0) >= st.n || treatyPlace(P, S) < 0;
    case 'command': return !P.H.sim.services.military || (st.what === 'call' ? d.marshal?.called ?? 0 : d.marshal?.sent ?? 0) >= st.n;
    case 'bring': {
      if (barren(P, st.goods)) return true;
      if (st.hunt) gameIn(P, S, q, b);
      return (P.count?.(st.goods) ?? 0) >= st.n && (!st.hunt || (S.count?.[q.key] ?? 0) > 0);
    }
    case 'carriage': return carriageTick(P, S, q, st, b);
    case 'found': return !!S.flags.house;
    case 'own': return S.ownTarget !== undefined && !!S.flags[`own:${S.ownTarget}`];
    default: return false;
  }
}

// ---------------------------------------------------------------------------------------------
// The companions, the hunt, the carriage
// ---------------------------------------------------------------------------------------------

/** Is this companion still of the company (or, for the captain, still at his post)? */
function present(S: StorySave, role: Role): boolean {
  if (role === 'cuddy') return S.ch < chapterIndex('smoke');
  if (role === 'perrin') return S.ch < chapterIndex('opengate') || !!S.flags['perrinEnd.spare'];
  return true;
}

/** Who goes with the hero now: the step's companions; a talk or a choice that names none keeps those of the step before it. */
function bandOf(S: StorySave, q: Q): readonly Band[] {
  for (let i = Math.min(q.idx, q.steps.length - 1); i >= 0; i--) {
    const st = q.steps[i];
    if (st.band) return st.band;
    if (st.k !== 'talk' && st.k !== 'choice') return [];
  }
  return [];
}

/** What the helpers say when they fall in with him for a task, and when it is done: they are lent, and go back to their own work. */
const LEND: Record<Band, readonly string[]> = {
  perrin: ['Let me lend you a hand with this one.', 'I am coming along. Only this once, mind.', 'You look like a man who needs a spear beside him.', 'The captain says that you may borrow me.'],
  maud: ['I will come with you for this. I have an hour.', 'You take the front. I will lend you my bow.', 'I am lending you a hand. Try not to stand in front of it.', 'Go on, I am behind you. Until it is done.'],
  cuddy: ['I will come as far as this, lad, and then home.', 'Let me lend you an old hand.', 'Two eyes and mine make three. Come on.'],
};
const LEAVE: Record<Band, readonly string[]> = {
  perrin: ['That is me done. I am wanted on the wall.', 'There. You can manage the rest without me.', 'I will see you in the yard.'],
  maud: ['That is done, then. I have shafts to fletch.', 'I am going back. Call if you need a bow.', 'You will do. I will see you at {seat}.'],
  cuddy: ['My bed is calling. Go well, lad.', 'That is enough for one old man.'],
};
const helper = (r: Role): r is Band => BAND.has(r);

/** How each companion was last sent out (not saved): on a horse or not, following or at his post. */
const out = new Map<PersonId, { mounted: boolean; follow: boolean }>();
let lastLevel = 0;

/** The companions keep by the hero on the steps that name them (on horses when he rides), fight on his side, and stand about the green when he has no need of them. */
function bandStep(P: StoryPorts, S: StorySave): void {
  const zone = P.zone, b = P.at, me = P.H.me(), d = P.H.data();
  if (!zone?.summon || !zone.command || !b || !me || !d) return;
  const want = new Set<Role>();
  if (!P.inHost()) {
    const m = mainQ(S);
    if (m) for (const r of bandOf(S, m)) want.add(r);
    for (const sq of SIDE_QUESTS) {
      const q = sideQ(S, sq);
      const names = q ? bandOf(S, q) : [];
      const t = names.length ? targetOf(P, S, q!) : null;
      if (t && Math.hypot(t.x - b.x, t.z - b.z) < 450) for (const r of names) want.add(r);
    }
  }
  const duel = S.duel;
  const robbing = openQuests(S).some((q) => stepOf(q)?.k === 'carriage');
  const mounted = !!P.mounted?.();
  const hour = (((P.H.day % 1) + 1) % 1) * 24;
  const asked = new Set(openQuests(S).map((q) => stepOf(q)).filter((st) => st?.k === 'talk' || st?.k === 'duel' || st?.k === 'shoot' || st?.k === 'own').map((st) => (st!.k === 'own' ? 'captain' : (st as { who?: Role }).who)));
  let i = 0;
  for (const role of ['captain', 'perrin', 'maud', 'cuddy'] as const) {
    i++;
    if (!present(S, role) && !asked.has(role)) { gone(P, S.cast[role]); continue; }
    const p = castOf(P, S, role);
    if (!p?.flags.tale) continue;
    if (role === atMark(P, S)) { out.delete(p.id); continue; } // he is at the butts, or walking off for a bout: his place is his own affair
    if (lastLevel !== d.level || !p.lvl) p.lvl = Math.max(1, d.level + (role === 'captain' ? 2 : 0));
    if (P.combat?.isFighting(p.id)) continue;
    const a = zone.agent(p.id);
    const was = out.get(p.id);
    const look = MADE[role];
    if (want.has(role)) {
      const far = !a || Math.hypot(a.x - b.x, a.z - b.z) > 75;
      if (far || !was?.follow || was.mounted !== mounted) {
        // he comes up from behind, or gets up on his horse where he stands
        const back = (b.yaw ?? 0) + Math.PI + (i - 2.5) * 0.35;
        const x = far ? b.x + Math.sin(back) * 11 : a!.x, z = far ? b.z + Math.cos(back) * 11 : a!.z;
        if (!was?.follow && helper(role)) zone.say?.(p.id, LEND[role][Math.floor(hash01(S.ch, i, 17) * LEND[role].length)], 5);
        zone.summon(p.id, x, z, b.yaw ?? 0, { mounted, coat: i % 4, main: look.hand, off: look.off });
        zone.command(p.id, { kind: 'follow', leader: me.id, distance: (mounted ? 4 : 2.4) + i * 0.9 });
        out.set(p.id, { mounted, follow: true });
      }
      // whoever sets upon the hero has them to reckon with (a bout between two is left to the two). Where he draws on somebody who
      // did him no harm they stand aside, unless it is the carriage they were all sent for
      if (P.combat?.fightOf?.(me.id) && !duel && (robbing || P.combat.reasonOf?.(me.id) !== 'assault')) P.combat.joinAlly?.(p.id, me.id);
      continue;
    }
    // (what he was lent for is done: he says so, and goes back to his work)
    if (was?.follow && helper(role) && a && Math.hypot(a.x - b.x, a.z - b.z) < 40 && !asked.has(role)) {
      zone.say?.(p.id, fill(P, S, LEAVE[role][Math.floor(hash01(S.ch, i, 23) * LEAVE[role].length)]), 5);
      zone.command(p.id, { kind: 'goto', x: b.x - Math.sin(b.yaw ?? 0) * 60, z: b.z - Math.cos(b.yaw ?? 0) * 60 });
      out.set(p.id, { mounted: was.mounted, follow: false });
      continue;
    }
    // at his post: by day, or whenever the tale sends the hero to him
    const st = openQuests(S).map((q) => stepOf(q)).find((x) => x?.k === 'talk' && x.who === role);
    const duels = openQuests(S).map((q) => stepOf(q)).find((x) => x?.k === 'duel' && x.who === role);
    const post = postOf(P, S, role, st?.k === 'talk' ? st.at : duels?.k === 'duel' && duels.at !== 'green' ? duels.at : undefined);
    if (duels?.k === 'duel' && duels.at === 'green') { post.x += 7; post.z += 4; } // clear of the others, with room to swing
    const near = Math.hypot(post.x - b.x, post.z - b.z);
    if (near > 170 || (!asked.has(role) && (hour < 6 || hour >= 21) && near > 40)) { if (a && Math.hypot(a.x - b.x, a.z - b.z) > 45) gone(P, p.id); continue; }
    if (!a) {
      if (near < 140) { zone.summon(p.id, post.x, post.z, Math.atan2(b.x - post.x, b.z - post.z), { main: role === 'perrin' && S.ch === 0 ? YARD_HAND[callingOf(S)] : look.hand, off: look.off }); out.set(p.id, { mounted: false, follow: false }); }
    } else if (was?.follow || Math.hypot(a.x - post.x, a.z - post.z) > 6) {
      if (was?.mounted) zone.summon(p.id, a.x, a.z, 0, { main: look.hand, off: look.off });
      zone.command(p.id, { kind: 'goto', x: post.x, z: post.z });
      out.set(p.id, { mounted: false, follow: false });
    }
  }
  lastLevel = d.level;
}
/** Is this one of the tale's people who is at the hero's heels just now? */
export function atHeel(id: PersonId): boolean { return out.get(id)?.follow === true; }
/** All of them. */
export function heels(): PersonId[] { return [...out].filter(([, v]) => v.follow).map(([id]) => id); }

function gone(P: StoryPorts, id: PersonId | undefined): void {
  if (!id || !P.zone?.agent(id) || P.combat?.isFighting(id)) return;
  P.zone.dismiss?.(id);
  out.delete(id);
}

/** Men the tale raised and is done with: they walk off, and are forgotten once out of sight. */
function strayStep(P: StoryPorts, S: StorySave): void {
  if (!S.strays?.length) return;
  const b = P.at;
  S.strays = S.strays.filter((id) => {
    const p = P.H.sim.state.persons.get(id);
    if (!p || p.death) return false;
    if (P.combat?.isFighting(id)) return true;
    const a = P.zone?.agent(id);
    if (a && b && Math.hypot(a.x - b.x, a.z - b.z) < 55) return true;
    P.zone?.dismiss?.(id);
    P.H.sim.state.forgetPerson(p);
    return false;
  });
  if (!S.strays.length) delete S.strays;
}

/** The hunt: there is game in the wood the marker shows. */
/** What is in the wood on the day of the hunt: kind, which way, how far. */
const GAME: ReadonlyArray<readonly ['deer' | 'hare' | 'boar', number, number]> = [
  ['deer', 0.4, 18], ['deer', 0.62, 23], ['deer', 0.5, 29], ['hare', 2.2, 26], ['deer', 3.5, 36], ['deer', 3.7, 41], ['hare', 4.9, 20], ['boar', 5.5, 46],
];

function gameIn(P: StoryPorts, S: StorySave, q: Q, b: { x: number; z: number } | null): void {
  const at = spotOf(P, S, 'chase');
  if (b) archer(P, S, q, b);
  if (!b || !P.zone?.summonAnimal || Math.hypot(at.x - b.x, at.z - b.z) > 130) return;
  const live = new Set(P.zone.animals().map((x) => x.id));
  const r = (S.beasts[q.key] ??= { ids: [], slain: 0 });
  r.ids = r.ids.filter((id) => live.has(id));
  // two knots of deer among the trees, hares at the edges, a boar at the back of it: more than he needs, and as many again when they are gone
  while (r.ids.length < GAME.length) {
    const i = r.ids.length, [kind, a, far] = GAME[i];
    let x = at.x, z = at.z;
    for (let d = far; d > 6; d -= 6) { x = at.x + Math.cos(a) * d; z = at.z + Math.sin(a) * d; if (dry(P, x, z) && P.H.sim.world.walkCostAt(x, z) < 20) break; }
    r.ids.push(P.zone.summonAnimal(kind, x, z, false));
  }
}

/** Does he stand in the way of an arrow from one point to another, or within an arm's length of where it goes? */
function inWay(a: { x: number; z: number }, to: { x: number; z: number }, he: { x: number; z: number }): boolean {
  const dx = to.x - a.x, dz = to.z - a.z, l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1.1, ((he.x - a.x) * dx + (he.z - a.z) * dz) / l2));
  return Math.hypot(a.x + dx * t - he.x, a.z + dz * t - he.z) < (t < 0.05 ? 0.3 : 2.2);
}

/** Maud shoots when there is game in reach of her bow: the hero has only to find it, and to carry it home. */
let nextShot = 0;
function archer(P: StoryPorts, S: StorySave, q: Q, b: { x: number; z: number }): void {
  const id = bandOf(S, q).includes('maud') ? S.cast.maud : undefined;
  const a = id ? P.zone?.agent(id) : null;
  const now = P.H.day * 1800;
  if (!id || !a || (now < nextShot && nextShot - now < 60) || P.combat?.isFighting(id)) return;
  let best = 0, bd = 46;
  for (const n of P.zone?.animals() ?? []) {
    if (n.kind !== 'deer' && n.kind !== 'boar' && n.kind !== 'hare') continue;
    const d = Math.hypot((n.x ?? 0) - a.x, (n.z ?? 0) - a.z);
    if (d < bd && !inWay(a, { x: n.x ?? 0, z: n.z ?? 0 }, b)) { bd = d; best = n.id; }
  }
  if (!best || !P.combat?.shootBeast?.(id, best)) return;
  nextShot = now + 4.5;
  P.zone?.command?.(id, { kind: 'perform', anim: 'shoot_bow', mainHand: 'longbow', seconds: 0.9 });
  out.delete(id); // and up with him again (bandStep)
}

/** The carriage comes along the road when the hero is out on one; robbed, the step is done. */
function carriageTick(P: StoryPorts, S: StorySave, q: Q, st: Extract<Step, { k: 'carriage' }>, b: { x: number; z: number } | null): boolean {
  if (!P.carriage || !b) return false;
  const c = P.carriage.get(riding.get(q.key) ?? 0);
  if (c?.robbed) { riding.delete(q.key); return true; }
  if (c) return false;
  const road = spotOf(P, S, 'kingsway');
  if (Math.hypot(road.x - b.x, road.z - b.z) > 320 || P.combat?.isFighting(P.H.me()?.id ?? 0)) return false;
  const id = P.carriage.raise(placeOf(P, S, st.from), fill(P, S, st.label));
  if (id) { riding.set(q.key, id); P.H.notify('quest', 'There it is: a carriage on the road, with knights about it.'); }
  return false;
}

/** What his lord writes back while the tale teaches him the birds; null at any other time. */
export function birdLesson(P: StoryPorts): string | null {
  const S = storyOf(P.H.data());
  if (!S || !openQuests(S).some((q) => { const st = stepOf(q); return st?.k === 'post' && st.how === 'send'; })) return null;
  return 'So you can write. Good. Come and see me: there is work on my land.\n\nIf men ever come against this town while you are away, a bird is how you will hear of it. And how you warn us.';
}

/** Something the hero did: a job counts towards a 'work' step, meat taken towards a hunt. */
export function storyAction(P: StoryPorts, id: string): void {
  const S = storyOf(P.H.data());
  if (!S) return;
  for (const q of openQuests(S)) {
    const st = stepOf(q);
    const counts = st?.k === 'post' ? st.how === 'send' && id === 'post.news' : st?.k === 'work' ? id === 'story.work' || st.acts.some((a) => id.startsWith(a)) : st?.k === 'bring' && st.hunt ? id === 'wilds.meat' : false;
    if (!counts) continue;
    const c = (S.count ??= {});
    c[q.key] = (c[q.key] ?? 0) + 1;
    if (st?.k === 'work') P.H.notify('quest', `${titleOf(q)}: ${Math.min(st.n, c[q.key])} of ${st.n} jobs done.`);
    P.H.touch();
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
/** Which step each fight of the tale under way belongs to. */
const fights = new Map<number, string>();

/** The field is the hero's and most of them lie on it: the rest have run, and are not hunted down one by one. */
function routed(P: StoryPorts, S: StorySave, key: string): void {
  const q = openQuests(S).find((x) => x.key === key);
  const st = q ? stepOf(q) : undefined;
  if (!q || st?.k !== 'fight') return;
  const men = S.foes[key] ?? [], left = men.filter((id) => !!alive(P, id));
  const r = S.beasts[key], n = st.beasts?.n ?? 0;
  const total = men.length + n, fell = men.length - left.length + Math.min(n, r?.slain ?? 0);
  if (!total || fell * 2 < total || fell >= total) return;
  if (left.length) { (S.strays ??= []).push(...left); S.foes[key] = men.filter((id) => !left.includes(id)); }
  if (r) { r.slain = n; r.ids = []; }
  P.H.notify('gain', n && !men.length ? 'The rest of them run for the trees. They will not be back tonight.' : 'The rest of them break and run. The ground is yours.');
}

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
  if (st.allies && S.foes[`${q.key}:a`] === undefined) S.foes[`${q.key}:a`] = raiseFoes(P, st.allies, at, Math.max(1, d.level - 1));
  const own = (S.foes[`${q.key}:a`] ?? []).filter((id) => !!alive(P, id));
  if (dist < 130 && P.zone?.summon) own.forEach((id, i) => {
    if (P.zone!.agent(id)) return;
    // in line on the hero's side of the field (nearer, where the line would stand in the water)
    const a = Math.atan2(b.x - at.x, b.z - at.z), s = (i - (own.length - 1) / 2) * 1.9;
    for (const back of [17, 13, 9, 6]) {
      const x = at.x + Math.sin(a) * back + Math.cos(a) * s, z = at.z + Math.cos(a) * back - Math.sin(a) * s;
      if (back > 6 && !dry(P, x, z)) continue;
      P.zone!.summon!(id, x, z, a + Math.PI);
      break;
    }
  });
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
    const band = bandOf(S, q).map((r) => S.cast[r]).filter((id) => !!alive(P, id) && !!P.zone?.agent(id));
    const side = [me.id, ...band, ...own, ...followers(P.H, C.aliveRetinue(P.H)).map((p) => p.id)].filter((id) => id === me.id || !cb.isFighting(id));
    const saddle = P.mounted?.() ? band : [];
    const id = cb.engage([{ faction: 'player', people: side, mounted: saddle }, { faction: st.faction, people: menNow, animals: beastsNow }], { at, reason: 'story' });
    if (id) { fights.set(id, q.key); P.H.notify('danger', fill(P, S, st.warn)); }
  }
  P.H.touch();
  return false;
}

/** Looks of the tale (two a second: the calendar all but stands still in a fight) he is given against them before one comes up behind him. */
const OVERRUN = 38 * 2;
let held = 0;

/**
 * Too many for anybody (docs/INTERIORS.md §Taken): they are fought like any others, and it ends the same way for the good and the
 * bad: beaten, or still on his feet when the one behind him swings, he wakes in a dungeon.
 */
function takenTick(P: StoryPorts, S: StorySave, q: Q, st: Extract<Step, { k: 'taken' }>, b: { x: number; z: number } | null): boolean {
  if (S.flags[`taken:${q.key}`]) return true;
  const d = P.H.data()!, me = P.H.me();
  if (!P.below) return fightTick(P, S, q, { ...st, k: 'fight', faction: 'bandits' }, b);
  // the letter said alone
  if (d.retinue?.length && !d.waiting) { d.waiting = true; P.H.notify('info', 'Your company stays at home: the letter said alone.'); }
  const won = fightTick(P, S, q, { ...st, k: 'fight', faction: 'bandits' }, b);
  held = me && P.combat?.isFighting(me.id) ? held + 1 : Math.max(0, held - 1); // (a moment on his back does not begin it anew)
  const long = held > OVERRUN;
  if (!won && !long) return false;
  return carryOff(P, S, q) || won;
}

function carryOff(P: StoryPorts, S: StorySave, q: Q): boolean {
  if (!P.below?.take(placeOf(P, S, 'rivalSeat'), q.key)) return false;
  S.flags[`taken:${q.key}`] = 1;
  // those who did it ride home, and are not met again in the lane
  for (const id of S.foes[q.key] ?? []) if (alive(P, id)) { P.zone?.dismiss?.(id); (S.strays ??= []).push(id); }
  S.foes[q.key] = [];
  P.H.touch();
  return true;
}

/** Is this where the tale has him taken, once he is down? */
export function storyTakes(P: StoryPorts): boolean { return !!takenHere(P); }
function takenHere(P: StoryPorts): Q | null {
  const S = storyOf(P.H.data());
  for (const q of S ? openQuests(S) : []) {
    const st = stepOf(q);
    if (st?.k !== 'taken' || !S!.foes[q.key] || !P.at) continue;
    const at = spotOf(P, S!, st.at);
    if (Math.hypot(at.x - P.at.x, at.z - P.at.z) < 200) return q;
  }
  return null;
}
/** Struck down: if this is where the tale has him taken, he is (true). */
export function storyFell(P: StoryPorts): boolean {
  const q = takenHere(P);
  return !!q && carryOff(P, storyOf(P.H.data())!, q);
}

/** Down the drain and up on the other side of the wall; or a cell opened that somebody was sitting in. */
function underTick(P: StoryPorts, S: StorySave, q: Q, st: Extract<Step, { k: 'under' }>, b: { x: number; z: number } | null): boolean {
  const U = P.below, sid = st.at ? placeOf(P, S, st.at) : -1;
  if (!U?.where || (st.at && sid < 0)) return true;
  const at = U.where(), c = (S.count ??= {});
  if (st.how === 'free') {
    if (!U.gaol?.(sid)) return true; // nobody keeps a dungeon there
    const n = U.freed?.() ?? 0;
    if (c[q.key] === undefined) { c[q.key] = n; P.H.touch(); return false; }
    return n > c[q.key];
  }
  if (at?.kind === 'sewer' && at.sid === sid) { if (!c[q.key]) { c[q.key] = 1; P.H.touch(); } return false; }
  if (!c[q.key]) return false;
  // up through the castle, or into the street
  if (at?.kind === 'dungeon') return true;
  const s = P.H.sim.world.settlements[sid];
  return !!b && !!s && (s.walls ? pointInPolygon(b.x, b.z, s.walls) : true);
}

/** What Perrin has in his hand in the yard, against each calling: a long stave has no business with a wooden knife. */
const YARD_HAND: Record<HeroClass, HeldItem> = { knight: 'staff', archer: 'longbow', thief: 'dagger' };

/** An archer's bout with somebody he knows begins at bow-shot: where the other walks off to first (not saved). */
let walkOff: { key: string; x: number; z: number; at: number; sent: number } | null = null;
const PACES = 28;
function paces(P: StoryPorts, him: { x: number; z: number }, b: { x: number; z: number }): { x: number; z: number } {
  const a = Math.atan2(him.x - b.x, him.z - b.z);
  for (const far of [PACES, PACES * 0.8]) {
    for (const off of [0, 0.35, -0.35, 0.8, -0.8, 1.4, -1.4, 2.1, -2.1, Math.PI]) {
      const x = b.x + Math.sin(a + off) * far, z = b.z + Math.cos(a + off) * far;
      if (dry(P, x, z) && (P.clear?.(b.x, b.z, x, z) ?? true)) return { x, z };
    }
  }
  return { x: b.x + Math.sin(a) * PACES, z: b.z + Math.cos(a) * PACES };
}

/** The companion who stands at the other mark of a match, or who is walking off for a bout. */
function atMark(P: StoryPorts, S: StorySave): Role | null {
  for (const q of openQuests(S)) {
    const st = stepOf(q);
    if (st?.k === 'shoot' && st.who && S.match?.key === q.key && P.at && Math.hypot(P.at.x - S.match.x, P.at.z - S.match.z) < 160) return st.who;
    if (st?.k === 'duel' && st.who && walkOff?.key === q.key) return st.who;
  }
  return null;
}

/** Whoever shoots against the hero in this step. */
function rivalOf(P: StoryPorts, S: StorySave, q: Q, st: Extract<Step, { k: 'shoot' }>): Person | undefined {
  return st.who ? castOf(P, S, st.who) : alive(P, (S.foes[q.key] ?? []).find((id) => !!alive(P, id)));
}

/** A shooting match: the men are raised, the straw is set up, and the rest is the match's own business (butts.ts). */
function shootTick(P: StoryPorts, S: StorySave, q: Q, st: Extract<Step, { k: 'shoot' }>, b: { x: number; z: number } | null): boolean {
  const flag = `duel:${q.key}`;
  if (S.flags[flag]) return true;
  if (!b) return false;
  const at = spotOf(P, S, st.at), dist = Math.hypot(at.x - b.x, at.z - b.z), ids = S.foes[q.key];
  if (dist > 450) { for (const id of ids ?? []) P.zone?.dismiss?.(id); return false; }
  if (dist > 175) return false;
  if (!st.who && !ids && st.foe) S.foes[q.key] = raiseFoes(P, [st.foe], at, P.H.data()!.level, 4);
  const rival = rivalOf(P, S, q, st);
  if (!rival) return true;
  // one match after another: time to pull the arrows and for the next man to come out
  if (q.idx > 0 && q.steps[q.idx - 1].k === 'shoot' && (P.H.day - q.at) * 1800 < 6) return false;
  const home = P.H.sim.world.nearestSettlement(at.x, at.z);
  const won = matchTick(P, S, {
    // (on the green the captain and the others stand about: a little to one side of them)
    key: q.key, at: st.at === 'green' ? { x: at.x + 11, z: at.z + 6 } : at, off: st.at === 'green' ? { ...at, r: 6 } : undefined, from: { x: home.x, z: home.z }, arrows: st.arrows, dist: st.dist, aim: st.aim, rival: rival.id, name: rival.first,
    warn: fill(P, S, st.warn), since: q.at, teach: S.ch === 0,
  });
  if (won) { S.flags[flag] = 1; leaveGround(P, S, q.key); P.H.touch(); }
  return won;
}
/** An arrow came down near the straw: whose it was, and what it counts. */
export function storyArrow(P: StoryPorts, a: StrawArrow): void {
  const S = storyOf(P.H.data());
  const q = S?.match ? openQuests(S).find((x) => x.key === S.match!.key) : undefined;
  const st = q ? stepOf(q) : undefined;
  if (!S || !q || st?.k !== 'shoot') return;
  const r = rivalOf(P, S, q, st);
  strawArrow(P, S, a, r ? { id: r.id, name: r.first } : null);
}
export const strawProps = buttProps, strawVersion = buttVersion;

/** Beaten, he limps off (a companion stays). */
function leaveGround(P: StoryPorts, S: StorySave, key: string): void {
  for (const f of S.foes[key] ?? []) {
    const p = alive(P, f);
    if (!p || p.flags.tale) continue;
    const a = P.zone?.agent(f), b = P.at;
    if (a && b) { const w = Math.atan2(a.x - b.x, a.z - b.z); P.zone?.command?.(f, { kind: 'goto', x: a.x + Math.sin(w) * 70, z: a.z + Math.cos(w) * 70 }); }
    (S.strays ??= []).push(f);
  }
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
  if (dist > 450) { if (!st.who) for (const id of ids ?? []) if (!P.combat?.isFighting(id)) P.zone?.dismiss?.(id); return false; }
  if (dist > 160) return false;
  if (st.who) {
    const p = castOf(P, S, st.who);
    if (!p) return true;
    // in the yard it is staves, and he is no better than you; at the end he is
    const last = S.ch > chapterIndex('opengate');
    p.lvl = Math.max(1, d.level + (last ? 2 : -1));
    for (const k of ['staff', 'sword', 'shield', 'dagger']) delete p.inventory[k];
    p.inventory[last ? 'sword' : callingOf(S) === 'thief' ? 'dagger' : 'staff'] = 1;
    if (last) p.inventory.shield = 1;
    S.foes[q.key] = [p.id];
  } else if (!ids && st.foe) S.foes[q.key] = raiseFoes(P, [st.foe], at, d.level, 4);
  const champ = (S.foes[q.key] ?? []).find((id) => !!alive(P, id));
  if (!champ) return true;
  const bow = callingOf(S) === 'archer', now = P.H.day * 1800;
  // one bout after another: a moment to get up and for the next man to come out
  if (q.idx > 0 && q.steps[q.idx - 1].k === 'duel' && (P.H.day - q.at) * 1800 < 8) return false;
  if (!st.who && dist < 130 && P.zone?.summon && !P.zone.agent(champ)) {
    // he stands across the ground from the hero
    const a = Math.atan2(at.x - b.x, at.z - b.z);
    // (farther off for an archer, where there is dry ground to stand on)
    const back = bow && dry(P, at.x + Math.sin(a) * 15, at.z + Math.cos(a) * 15) ? 15 : 7;
    P.zone.summon(champ, at.x + Math.sin(a) * back, at.z + Math.cos(a) * back, a + Math.PI);
  }
  if (st.who === 'lord' && P.zone?.summon && dist < 130 && !P.combat?.isFighting(champ)) {
    // the lord comes down from his hall to the green, and waits there
    const a = P.zone.agent(champ), off = a ? Math.hypot(a.x - at.x, a.z - at.z) : Infinity;
    if (off > 40 && (!a || Math.hypot(a.x - b.x, a.z - b.z) > 35)) P.zone.summon(champ, at.x + 3, at.z + 3, Math.atan2(b.x - at.x, b.z - at.z));
    else if (off > 7 && Math.floor(now) % 4 === 0) P.zone.command?.(champ, { kind: 'goto', x: at.x + 3, z: at.z + 3 });
  }
  // a man he knows waits for him to walk up; a champion comes to meet him
  const him = st.who ? P.zone?.agent(champ) : null;
  if (st.who && !him && P.zone?.summon) return false; // he is on his way (bandStep)
  const gap = him ? Math.hypot(him.x - b.x, him.z - b.z) : dist;
  if (him && (P.H.day - q.at) * 1800 < 5) return false; // he is still taking his place
  if (him && bow && !S.duel && !P.combat?.isFighting(me.id)) {
    // nobody asks an archer to begin at arm's length: he walks off his thirty paces, and turns
    if (walkOff?.key !== q.key || walkOff.at > now) {
      if (gap > 40) return false;
      walkOff = { key: q.key, ...paces(P, him, b), at: now, sent: -1e9 };
    }
    if (gap < 21 && now - walkOff.at < 18) {
      if (now - walkOff.sent > 3) { walkOff.sent = now; P.zone?.command?.(champ, { kind: 'goto', x: walkOff.x, z: walkOff.z, run: true }); }
      return false;
    }
  }
  if (gap < (him ? (bow ? 40 : 6) : bow ? 27 : 24) && P.combat && !P.combat.isFighting(me.id) && !S.duel) {
    const id = P.combat.engage([{ faction: 'player', people: [me.id] }, { faction: 'champion', people: [champ] }], { at, reason: st.friendly ? 'bout' : 'duel', yieldAllowed: true });
    if (id) { S.duel = { key: q.key, fight: id, friendly: st.friendly }; walkOff = null; P.H.notify('danger', fill(P, S, st.warn)); }
  } else if (gap < 60 && !S.duel) once(P, `d:${q.key}`, 60, 'info', bow ? 'Go on towards him: it begins at bow-shot.' : 'Walk up to him: the bout begins when you close.');
  P.H.touch();
  return false;
}

/** A fight ended: a duel of the tale won (he yielded or fell) or lost. */
export function storyFightEnded(P: StoryPorts, id: number, winner: string | null): void {
  const S = storyOf(P.H.data());
  if (!S) return;
  // the companions pick themselves up and bind their cuts
  for (const r of ['captain', ...BAND] as Role[]) { const p = alive(P, S.cast[r]); if (p?.flags.tale && !P.combat?.isFighting(p.id)) { P.combat?.mend?.(p.id); out.delete(p.id); } }
  const mine = fights.get(id);
  fights.delete(id);
  if (mine && winner === 'player') routed(P, S, mine);
  if (!S.duel || S.duel.fight !== id) { P.H.touch(); return; }
  const { key, friendly } = S.duel;
  const me = P.H.me();
  delete S.duel;
  if (friendly && me) P.combat?.mend?.(me.id);
  if (winner === 'player') {
    S.flags[`duel:${key}`] = 1;
    leaveGround(P, S, key);
  } else P.H.notify('warn', friendly ? 'You are on your back, and they are laughing. Get up and try again.' : 'You are beaten. Mend, and come back to try again.');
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
/** Is it only a bout, with nothing to lose by being knocked down in it? */
export function inBout(d: HeroSave | null | undefined): boolean { return !!storyOf(d)?.duel?.friendly; }

/** A place fell to a siege: taken by the hero's own host, it is his. */
export function storySiegeFell(P: StoryPorts, sid: number, besieger: number): void {
  const d = P.H.data();
  const S = storyOf(d);
  const me = P.H.me();
  if (!d || !S || !me || !S.flags.house || besieger !== me.house) return;
  const t = C.titleOfPlace(P.H.sim, sid);
  const pol = P.H.sim.services.politics as { bestow?(title: number, to: PersonId, liege: PersonId, why: string): { ok: boolean } } | undefined;
  if (t && pol?.bestow) pol.bestow(t.id, me.id, d.liege === me.id ? 0 : d.liege, 'taken under his own banner');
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

/** What is still wanting of the goods a talk step hands over, or null. */
function lacking(P: StoryPorts, st: Extract<Step, { k: 'talk' }>): string | null {
  if (!st.give || !P.count || barren(P, st.give.goods)) return null;
  const have = P.count(st.give.goods);
  return have >= st.give.n ? null : `You have ${have} of ${st.give.n} ${st.give.goods[0]}.`;
}

/** Talk to someone of the tale (E on him): the scene, and the step is done. */
export function storyTalk(P: StoryPorts, key: string): Result {
  const S = storyOf(P.H.data());
  if (!S) return { ok: false, reason: 'No story' };
  const q = openQuests(S).find((x) => x.key === key);
  const st = q && stepOf(q);
  if (!q || !st || st.k !== 'talk') return { ok: false, reason: 'That is past.' };
  const owed = lacking(P, st);
  if (owed) return { ok: false, reason: owed };
  if (st.give && !barren(P, st.give.goods)) P.take?.(st.give.goods, st.give.n);
  // whoever reports a place taken has his reward for it in the same breath
  if (st.who === 'lord') P.settleWar?.();
  complete(P, S, q);
  showPending(P, S);
  return { ok: true };
}

/** A side quest's tale is told and taken. */
export function storyOffer(P: StoryPorts, id: string): Result {
  const S = storyOf(P.H.data());
  const q = SIDE_BY_ID.get(id);
  if (!S || !q || S.side[id]) return { ok: false, reason: 'Already taken.' };
  S.side[id] = { step: 0, at: P.H.day, state: 'active' };
  S.follow = id; // what was just taken is what the card and the marker show (the Story tab changes it back)
  queueScene(S, q.offer);
  showPending(P, S);
  chronicle(P, S, `Taken: ${q.title}.`);
  P.H.notify('quest', fill(P, S, `Side quest: ${q.title}. ${stepsFor(q.steps, callingOf(S))[0].text}.`));
  P.H.touch();
  return { ok: true, message: fill(P, S, `Side quest: ${q.title}`) };
}

/** The vigil of arms, kept in the church at night. */
export function storyVigil(P: StoryPorts, key: string): Result {
  const S = storyOf(P.H.data());
  if (!S) return { ok: false };
  const q = openQuests(S).find((x) => x.key === key);
  const st = q && stepOf(q);
  if (!q || !st || st.k !== 'vigil') return { ok: false, reason: 'That is past.' };
  if (!hourOk(P.H.day, st.hours)) return { ok: false, reason: `The vigil is kept at night, ${hoursText(st.hours)}.` };
  complete(P, S, q);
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
  queueScene(S, `${st.scene}#${choice}`);
  chronicle(P, S, `${sc.title}: ${sc.choices.find((c) => c.id === choice)!.text}.`);
  complete(P, S, q);
  shown = ''; // the window that asked shows the answer
  return { ok: true };
}

/** Which quest the card and the marker follow: a side quest in hand, or (null) the main tale. */
export function storyFollow(P: StoryPorts, id: string | null): void {
  const S = storyOf(P.H.data());
  if (!S) return;
  if (id && S.side[id]?.state === 'active') S.follow = id; else delete S.follow;
  P.H.touch();
}

/** Ride with the lord's host (a 'march' step): the nearest place he may be urged to take. */
export function storyMarch(P: StoryPorts): Result {
  const S = storyOf(P.H.data());
  const q = S ? mainQ(S) : null;
  if (!S || !q || stepOf(q)?.k !== 'march') return { ok: false, reason: 'Not now.' };
  P.settleWar?.();
  const t = C.targets(P.H, 1)[0];
  if (!t) return { ok: false, reason: 'There is no place within a week\'s ride for him to take.' };
  if (warTask(P.H.data())) return { ok: false, reason: 'The host is already in the field: ride with it (the Tasks tab).' };
  // he calls his men in first: a host of a dozen takes nothing
  const lord = alive(P, P.H.data()!.liege);
  if (lord) C.callIn(P.H.sim, lord.settlement, 34);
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

export interface StoryOption { id: 'story.talk' | 'story.offer' | 'story.vigil' | 'story.march' | 'story.own' | 'story.work' | 'story.meat'; label: string; preview: string; key: string; seconds?: number; enabled: boolean; reason?: string }

/** What the tale offers on a person (E): the step to talk to him, a side quest he tells. */
export function storyPersonOptions(P: StoryPorts, person: PersonId): StoryOption[] {
  const d = P.H.data();
  const S = storyOf(d);
  if (!d || !S) return [];
  const out: StoryOption[] = [];
  for (const q of openQuests(S)) {
    const st = stepOf(q);
    if (st?.k === 'talk' && castOf(P, S, st.who)?.id === person) out.push(talkOption(P, S, q, st));
    // he has eaten, sold or lost what he was given to cook: the keeper cuts him more
    if (cooking(P, st) && castOf(P, S, 'tavern')?.id === person) out.push({ id: 'story.meat', label: 'Story: ask for more raw meat', preview: titleOf(q), key: q.key, enabled: true });
    // the word to march is given face to face (the Story tab has the same buttons)
    if (st?.k === 'march' && !q.side && castOf(P, S, 'lord')?.id === person) { const o = marchOption(P, q, d); if (o) out.push(o); }
    if (st?.k === 'own' && !q.side && castOf(P, S, 'captain')?.id === person && !P.inHost()) {
      const sid = placeOf(P, S, st.target);
      out.push({ id: 'story.own', label: `Story: give the word to march on ${P.H.sim.world.settlements[sid]?.name ?? 'them'}`, preview: titleOf(q), key: q.key, enabled: sid >= 0 });
    }
  }
  for (const q of SIDE_QUESTS) {
    if (S.side[q.id] || !sideOpen(P, S, q)) continue;
    if (castOf(P, S, q.giver)?.id !== person) continue;
    out.push({ id: 'story.offer', label: fill(P, S, `Hear a tale: ${q.title}`), preview: fill(P, S, q.blurb), key: q.id, enabled: true });
  }
  return out;
}

/** Is the step to cook meat, with none in his bag to cook? */
function cooking(P: StoryPorts, st: Step | undefined): boolean {
  return st?.k === 'work' && !!st.acts?.includes('wilds.cook') && !!P.count && P.count(['meat']) < 1;
}
export function storyMeat(P: StoryPorts): Result {
  const S = storyOf(P.H.data());
  if (!S || !openQuests(S).some((q) => cooking(P, stepOf(q)))) return { ok: false, reason: 'You have some.' };
  P.gain?.({ meat: 2, firewood: 1 });
  return { ok: true, message: 'Two more cuts, and a look. "Over the fire this time."' };
}

function talkOption(P: StoryPorts, S: StorySave, q: Q, st: Extract<Step, { k: 'talk' }>): StoryOption {
  const owed = lacking(P, st);
  return { id: 'story.talk', label: `${q.side ? '' : 'Story: '}${fill(P, S, st.label)}`, preview: titleOf(q), key: q.key, enabled: !owed, reason: owed ?? undefined };
}

/** What the tale offers on a strip of the lord's land (E): a job of work, when that is what is wanted. */
export function storyStripOptions(P: StoryPorts, strip: number): StoryOption[] {
  const S = storyOf(P.H.data());
  const q = S ? mainQ(S) : null;
  const st = q ? stepOf(q) : undefined;
  if (!S || !q || st?.k !== 'work') return [];
  const s = P.H.sim.world.strips.find((x) => x.id === strip);
  if (!s || s.settlement !== S.places.seat) return [];
  const n = S.count?.[q.key] ?? 0;
  return [{ id: 'story.work', label: `Story: ${WORK[n % WORK.length]}`, preview: `${titleOf(q)}: ${n + 1} of ${st.n}`, key: q.key, seconds: 7, enabled: true }];
}
const WORK = ['pull the thistles out of the barley', 'clear the stones off the headland', 'turn the dung in', 'mend the furrow'] as const;

/** The word that sends his lord's host out, while no war is in hand. */
function marchOption(P: StoryPorts, q: Q, d: HeroSave | null | undefined): StoryOption | null {
  if (warTask(d)) return null;
  const t = C.targets(P.H, 1)[0];
  return { id: 'story.march', label: t ? `Story: Ride with the host on ${t.name}` : 'Story: Ride with the host', preview: titleOf(q), key: q.key, enabled: !!t, reason: t ? undefined : 'No place within reach' };
}

/** What the tale offers on a building (E): the vigil in a church, and whoever is within when the tale sends the hero to him. */
export function storyBuildingOptions(P: StoryPorts, b: { id?: number; kind: string; settlement: number }): StoryOption[] {
  const S = storyOf(P.H.data());
  if (!S) return [];
  const asks: StoryOption[] = [];
  if (b.id !== undefined) for (const q of openQuests(S)) {
    const st = stepOf(q);
    const who = askFor(st);
    const p = who ? castOf(P, S, who) : null;
    if (!st || !p || p.flags.tale || P.zone?.agent(p.id)) continue;
    const w = P.zone?.whereabouts?.(p.id);
    if (!w || w.building !== b.id) continue;
    const o = st.k === 'talk' ? talkOption(P, S, q, st) : marchOption(P, q, P.H.data());
    if (o) asks.push({ ...o, label: `${o.label} (${p.first} is within)` });
  }
  const q = mainQ(S);
  const st = q && stepOf(q);
  if (!q || st?.k !== 'vigil' || !CHURCHES.has(b.kind) || b.settlement !== placeOf(P, S, st.at ?? 'seat')) return asks;
  const ok = hourOk(P.H.day, st.hours);
  return [...asks, { id: 'story.vigil', label: st.label, preview: 'Kneel before the altar until dawn', key: q.key, seconds: st.seconds, enabled: ok, reason: ok ? undefined : `At night, ${hoursText(st.hours)}` }];
}

function actOf(S: StorySave): number { return CHAPTERS[Math.min(S.ch, CHAPTERS.length - 1)]?.act ?? 7; }

function sideOpen(P: StoryPorts, S: StorySave, q: SideQuest): boolean {
  const d = P.H.data();
  if (!d || d.level < q.gate.level) return false;
  if (q.gate.act && actOf(S) < q.gate.act) return false;
  if (q.gate.flag && !S.flags[q.gate.flag]) return false;
  if (q.gate.until && S.flags[q.gate.until]) return false;
  return true;
}

// ---------------------------------------------------------------------------------------------
// The card in the corner, the marks over heads, the scene
// ---------------------------------------------------------------------------------------------

export interface StoryTarget { kind: 'person' | 'place'; id: number; x: number; z: number; label: string }
/** What the hero is to do now, as the task card and the map's marker show it (objectives/index.ts reads it in a hero run). */
export interface StoryCard {
  key: string;
  title: string;
  why: string;
  steps: Array<{ text: string; hint?: string; done: boolean; progress?: number; goal?: number; target?: StoryTarget }>;
  reward?: string;
}

function rewardLine(r: Reward): string | undefined {
  const bits: string[] = [];
  if (r.pence && r.pence > 0) bits.push(formatMoney(r.pence));
  if (r.xp) bits.push(`${r.xp} experience`);
  if (r.points) bits.push(`${r.points} skill point${r.points === 1 ? '' : 's'}`);
  if (r.horse) bits.push('a horse');
  if (r.items || r.loot) bits.push('a piece of gear');
  return bits.length ? bits.join(', ') : undefined;
}

export function storyTale(P: StoryPorts): StoryCard | null {
  const d = P.H.data();
  const S = storyOf(d);
  if (!d || !S) return null;
  const f = S.follow ? SIDE_BY_ID.get(S.follow) : undefined;
  const q = (f ? sideQ(S, f) : null) ?? mainQ(S) ?? openQuests(S)[0];
  if (!q) return null;
  const steps: StoryCard['steps'] = [];
  q.steps.forEach((st, i) => {
    if (i !== q.idx && !whenOk(S, st)) return;
    const now = i === q.idx;
    const s: StoryCard['steps'][number] = { text: fill(P, S, now ? stepLine(P, S, st, d) : st.text), done: i < q.idx };
    if (now) {
      s.hint = hintOf(P, S, q, st);
      const t = targetOf(P, S, q);
      if (t) s.target = { kind: t.person ? 'person' : 'place', id: t.person ?? -1, x: t.x, z: t.z, label: t.label };
      const n = tally(P, S, q, st, d);
      if (n) { s.progress = n[0]; s.goal = n[1]; }
    }
    steps.push(s);
  });
  return { key: q.key, title: fill(P, S, titleOf(q)), why: fill(P, S, q.side ? q.side.blurb : q.ch!.blurb), steps, reward: rewardLine(q.side ? q.side.reward : q.ch!.reward) };
}

/** How far a counted step has come. */
function tally(P: StoryPorts, S: StorySave, q: Q, st: Step, d: HeroSave): [number, number] | null {
  switch (st.k) {
    case 'work': return [Math.min(st.n, S.count?.[q.key] ?? 0), st.n];
    case 'bring': return [Math.min(st.n, P.count?.(st.goods) ?? 0), st.n];
    case 'retinue': return [Math.min(menWanted(P, st.n), menOf(P.H)), menWanted(P, st.n)];
    case 'treaty': return [Math.min(st.n, d.treaties?.length ?? 0), st.n];
    case 'march': return [Math.min(st.n, d.conquests ?? 0), st.n];
    case 'shoot': return S.match?.key === q.key && S.match.on ? [Math.min(S.match.n, S.match.mine.length), S.match.n] : null;
    case 'fight': {
      const all = (S.foes[q.key]?.length ?? 0) + (S.beasts[q.key] ? st.beasts?.n ?? 0 : 0);
      if (!all) return null;
      const left = (S.foes[q.key] ?? []).filter((id) => !!alive(P, id)).length + Math.max(0, (st.beasts?.n ?? 0) - (S.beasts[q.key]?.slain ?? 0));
      return [all - left, all];
    }
    default: return null;
  }
}

/** How the step is done: the script's own word for it, else what its kind always wants. */
/** Who a step sends the hero to speak with, if anyone (a march is asked of his lord). */
function askFor(st: Step | undefined): Role | null { return st?.k === 'talk' ? st.who : st?.k === 'march' ? 'lord' : null; }

/** How far he has got with leaving a dungeon, and what is next. */
export function escapeHint(s: 'cell' | 'gear' | 'out' | null): string {
  return s === 'cell' ? 'E on the door calls the gaoler: he can be talked to, and tricked. The one in the next cell knows when the watch is thin. Look at the wall behind the straw, too.'
    : s === 'gear' ? 'Your arms are on the bench in the guardroom, where the mark is. Fetch them, or go without: the drain leads out, and they will still be there another night.'
    : 'The stair goes up to the castle yard. Where there is a drain, it goes out under the wall.';
}

function hintOf(P: StoryPorts, S: StorySave, q: Q, st: Step): string | undefined {
  const owed = st.k === 'talk' ? lacking(P, st) : null;
  if (owed) return owed;
  const who = st.k === 'march' && (P.inHost() || warTask(P.H.data())) ? null : askFor(st);
  if (who) {
    const p = castOf(P, S, who);
    const w = p && !p.flags.tale && !P.zone?.agent(p.id) ? P.zone?.whereabouts?.(p.id) : undefined;
    if (p && w?.indoors && w.building >= 0) return `${p.first} is indoors: press E at the door the marker shows, and ask.`;
  }
  if ((st.k === 'fight' || st.k === 'reach' || st.k === 'vigil') && st.hours && !hourOk(P.H.day, st.hours)) return `${st.k === 'fight' ? 'Nothing stirs there now. ' : ''}Come ${hoursText(st.hours)}. Z waits.`;
  if ((st.k === 'march' || st.k === 'own') && P.inHost()) return 'The host storms at first light. Z waits for the dawn; then fight at the front of it.';
  if (st.k === 'taken' && S.foes[q.key]?.length) return 'There are too many of them. Do what you can.';
  if (st.k === 'escape') {
    return escapeHint(P.below?.stage() ?? null);
  }
  if (st.k === 'shoot') return matchHint(S.match, q.key, rivalOf(P, S, q, st)?.first ?? 'The other', P.weapon?.out() ?? true);
  if (st.k === 'stroke') return P.stroke?.hint(placeOf(P, S, st.at));
  if (st.hint) return fill(P, S, st.hint);
  switch (st.k) {
    case 'talk': return 'Press E when you stand before them.';
    case 'choice': return 'U opens your story.';
    case 'duel': return callingOf(S) === 'archer' ? 'It begins at bow-shot. Draw as he comes, and give ground between one arrow and the next.' : 'Walk up to him: the bout begins when you close.';
    case 'wait': return 'Z sleeps.';
    default: return q.idx === 0 && q.side === null && S.ch < 4 ? 'Follow the gold marker. M opens the map.' : undefined;
  }
}

/** Whose head carries a mark: whoever the tale sends the hero to ("?" when he brings something), whoever has a tale to tell ("!"). */
export function storyMarks(P: StoryPorts): Array<{ person: PersonId; kind: 'quest' | 'turnin'; label: string; now?: boolean }> {
  const S = storyOf(P.H.data());
  if (!S) return [];
  const list: Array<{ person: PersonId; kind: 'quest' | 'turnin'; label: string; now?: boolean }> = [];
  for (const q of openQuests(S)) {
    const st = stepOf(q);
    const role = st?.k === 'talk' ? st.who : st?.k === 'march' ? 'lord' : st?.k === 'own' && !P.inHost() ? 'captain' : null;
    const p = role ? castOf(P, S, role) : undefined;
    const talk = st?.k === 'talk' ? st : null;
    if (p) list.push({ person: p.id, kind: q.idx > 0 && !(talk && lacking(P, talk)) ? 'turnin' : 'quest', label: fill(P, S, talk ? talk.label : titleOf(q)), now: true });
  }
  for (const q of SIDE_QUESTS) {
    if (S.side[q.id] || !sideOpen(P, S, q)) continue;
    const p = castOf(P, S, q.giver);
    if (p && !list.some((m) => m.person === p.id)) list.push({ person: p.id, kind: 'quest', label: fill(P, S, `Has a tale to tell: ${q.title}`) });
  }
  return list;
}

export interface StoryScene { key: string; title: string; lines: Array<{ who: string; text: string }>; choices: Array<{ id: string; text: string }> }

/** The scene to read now: those queued, else the choice the current step asks. */
export function storyScene(P: StoryPorts): StoryScene | null {
  const S = storyOf(P.H.data());
  if (!S) return null;
  const render = (key: string, sc: Scene, choices: boolean): StoryScene => ({
    key, title: fill(P, S, sc.title),
    lines: sc.lines.map((l) => ({ who: speaker(P, S, l.who), text: fill(P, S, l.by?.[callingOf(S)] ?? l.text) })),
    choices: choices ? (sc.choices ?? []).map((c) => ({ id: c.id, text: fill(P, S, c.text) })) : [],
  });
  const first = S.scenes[0];
  const sc = first ? sceneOf(first) : undefined;
  if (sc) return render(`ack:${first}`, sc, false);
  for (const q of openQuests(S)) {
    const st = stepOf(q);
    const ask = st?.k === 'choice' ? SCENES.get(st.scene) : undefined;
    if (ask) return render(q.key, ask, true);
  }
  return null;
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
  scene: StoryScene | null;
  /** The side quest the card and the marker follow, if it is not the main tale. */
  follow: string | null;
  side: Array<{ id: string; title: string; blurb: string; source: string; state: 'active' | 'done' | 'open' | 'later'; now?: string; giver?: string; gate?: string }>;
  chapters: Array<{ act: number; title: string; state: 'done' | 'now' | 'later' }>;
  log: Array<{ day: number; text: string }>;
}

export function storyView(P: StoryPorts): StoryView | null {
  const d = P.H.data();
  const S = storyOf(d);
  if (!d || !S) return null;
  const ch = CHAPTERS[S.ch];
  const act = ch?.act ?? 7;
  const q = mainQ(S);
  const objectives: StoryView['objectives'] = [];
  if (ch && q) q.steps.forEach((st, i) => {
    if (i > q.idx && !whenOk(S, st)) return;
    objectives.push({ text: fill(P, S, stepLine(P, S, st, d)), state: i < q.idx ? 'done' : i === q.idx ? 'now' : 'later' });
  });
  const buttons: StoryView['buttons'] = [];
  const cur = q ? stepOf(q) : undefined;
  if (cur?.k === 'march') {
    const t = C.targets(P.H, 1)[0];
    const busy = !!warTask(d);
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
    buttons.push({ id: 'own', label: marching ? `Your host marches on ${name}` : `March under your banner on ${name}`, enabled: !!name && !!S.flags.house && !marching, why: !S.flags.house ? 'Raise your banner first.' : marching ? 'Ride with it: it goes before you.' : undefined });
  }
  const scene = storyScene(P);
  const side: StoryView['side'] = SIDE_QUESTS.map((sq) => {
    const st = S.side[sq.id];
    const open = sideOpen(P, S, sq);
    const giver = castOf(P, S, sq.giver);
    const gPlace = giver ? P.H.sim.world.settlements[giver.settlement]?.name ?? '' : '';
    const where = giver ? (fullName(giver).includes(gPlace) || !gPlace ? fullName(giver) : `${fullName(giver)} of ${gPlace}`) : undefined;
    const now = st?.state === 'active' ? stepsFor(sq.steps, callingOf(S))[st.step] : undefined;
    return {
      id: sq.id, title: fill(P, S, sq.title), blurb: fill(P, S, sq.blurb), source: sq.source,
      state: st ? st.state : open ? 'open' : 'later',
      now: now ? fill(P, S, stepLine(P, S, now, d)) : undefined,
      giver: where,
      gate: !open && !st ? sq.gate.until && S.flags[sq.gate.until] ? 'Its time is past' : `From level ${sq.gate.level}${sq.gate.after ? `, after ${sq.gate.after}` : sq.gate.flag === 'knighted' ? ', once knighted' : ''}${sq.gate.act ? `, in ${ACTS[sq.gate.act].title.split(':')[0]}` : ''}` : undefined,
    };
  });
  return {
    title: STORY_TITLE, act, actTitle: ACTS[act].title, actBlurb: ACTS[act].blurb, done: !ch,
    chapter: ch ? { title: fill(P, S, ch.title), blurb: fill(P, S, ch.blurb), index: S.ch + 1, of: CHAPTERS.length } : null,
    objectives, buttons, scene, side, follow: S.follow ?? null,
    // what is still to come is not given away
    chapters: CHAPTERS.map((c, i) => ({ act: c.act, title: i <= S.ch ? fill(P, S, c.title) : '', state: i < S.ch ? 'done' : i === S.ch ? 'now' : 'later' })),
    log: S.log.slice(-14).reverse(),
  };
}

function stepLine(P: StoryPorts, S: StorySave, st: Step, d: HeroSave): string {
  switch (st.k) {
    case 'level': return `${st.text} (you are level ${d.level})`;
    case 'retinue': return `${st.text} (${menOf(P.H)} of ${menWanted(P, st.n)})`;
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
