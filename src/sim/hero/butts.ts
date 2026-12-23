// The straw: the shooting matches of the tale (docs/STORY.md §By calling). Where a knight crosses blades in the yard, at the king's lists or
// in a tournament, an archer shoots: two straw targets, a mark to stand at, arrow and arrow about, and the better count wins.
//
// This file owns the match: where the straw stands, what an arrow is worth, whose turn it is, and the man on the other mark. The arrows
// themselves are real ones (combat/projectiles.ts): the hero's fly as he aimed them, his rival's as well as he can shoot.
import { clamp } from '../../core/math';
import type { WorldPropView } from '../../core/view';
import type { PersonId } from '../state';
import type { StrawArrow, StrawButt } from '../wave3';
import type { StoryPorts } from './story';
import type { MatchSave, StorySave } from './types';

/** How much bigger than the model the straw of a match is, and with it the radius of its face and of its rings (m). */
const SCALE = 1.5;
const FACE = 0.62 * SCALE;
/** The rings from the middle outwards: radius, what an arrow in them counts, and what they are called. */
const RINGS: ReadonlyArray<readonly [number, number, string]> = [
  [0.075 * SCALE, 9, 'The gold'], [0.16 * SCALE, 7, 'Red'], [0.27 * SCALE, 5, 'Blue'], [0.39 * SCALE, 3, 'Black'], [0.51 * SCALE, 1, 'White'],
];
const MINE = 1, HIS = 2;
/** How far to the left of the hero's own the other mark and the other straw are (m). */
const BESIDE = 2.6, STRAW_BESIDE = 3.6;
/** How near the mark he has to stand to begin, how far off an arrow of his may leave it and count, and how far he may walk before the match is broken off. */
const AT_MARK = 3, FROM_MARK = 4.5, WALKED = 24;
/** World-prop ids of the two targets. */
const PROP = 3_960_000_000;

/** What an arrow that struck so far from the middle is worth, and the ring's name. */
export function ringOf(u: number, v: number): { points: number; ring: string } {
  const d = Math.hypot(u, v);
  for (const [r, points, ring] of RINGS) if (d <= r) return { points, ring };
  return { points: 0, ring: 'The straw' };
}

/** Which way an arrow went astray, in words ('' = it did not). */
export function astray(u: number, v: number): string {
  const up = v > 0.13 ? 'high' : v < -0.13 ? 'low' : '', side = u > 0.13 ? 'right' : u < -0.13 ? 'left' : '';
  return up && side ? `${up} and to the ${side}` : up || (side ? `to the ${side}` : '');
}

/** What a place is asked about, to find room to shoot in. */
export interface Ground {
  walkable(x: number, z: number): boolean;
  groundY(x: number, z: number): number;
  lineClear?(x0: number, z0: number, x1: number, z1: number): boolean;
}
export interface Lane { x: number; z: number; yaw: number; dist: number }

/**
 * Room to shoot in near a point: `dist` metres of open, level ground wide enough for two, with nothing between the mark and the straw. The
 * nearest there is, and of those as near the one that shoots away from `from` (the houses), and clear of the people at `off`. Closer to the straw
 * where there is not so much room.
 */
export function findLane(ground: Ground, at: { x: number; z: number }, dist: number, from?: { x: number; z: number }, off?: { x: number; z: number; r: number }): Lane {
  const g: Ground = !off ? ground : {
    walkable: (x, z) => Math.hypot(x - off.x, z - off.z) > off.r && ground.walkable(x, z),
    groundY: (x, z) => ground.groundY(x, z), lineClear: ground.lineClear ? (a, b, c, d) => ground.lineClear!(a, b, c, d) : undefined,
  };
  for (const len of [dist, dist * 0.8, dist * 0.62]) {
    for (const ring of [0, 7, 14, 22, 32, 44]) {
      let best: Lane | null = null, bc = Infinity;
      const n = ring ? 8 : 1;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + ring * 0.21;
        const x = at.x + Math.sin(a) * ring, z = at.z + Math.cos(a) * ring;
        if (!g.walkable(x, z)) continue;
        for (let k = 0; k < 16; k++) {
          const yaw = (k / 16) * Math.PI * 2, c = laneCost(g, x, z, yaw, len);
          if (c === Infinity) continue;
          const away = from ? Math.hypot(x + Math.sin(yaw) * len - from.x, z + Math.cos(yaw) * len - from.z) : 0;
          const cost = c - away * 0.05;
          if (cost < bc) { bc = cost; best = { x, z, yaw, dist: len }; }
        }
      }
      if (best) return best;
    }
  }
  return { x: at.x, z: at.z, yaw: 0, dist };
}

/** How ill the ground suits (0: level as a table), or Infinity when it will not do. */
function laneCost(g: Ground, x: number, z: number, yaw: number, len: number): number {
  const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;
  const y0 = g.groundY(x, z), y1 = g.groundY(x + fx * len, z + fz * len);
  if (Math.abs(y1 - y0) > 2.6) return Infinity;
  let rough = Math.abs(y1 - y0);
  for (const side of [0, -STRAW_BESIDE, -STRAW_BESIDE - 1.2, 1.3]) {
    for (let d = 0; d <= len + 3; d += 2.5) {
      const px = x + fx * d + rx * side, pz = z + fz * d + rz * side;
      if (!g.walkable(px, pz)) return Infinity;
      // no swell of the ground may hide the straw
      const over = g.groundY(px, pz) - (y0 + (y1 - y0) * Math.min(1, d / len));
      if (over > 0.7) return Infinity;
      rough = Math.max(rough, Math.abs(over));
    }
    if (g.lineClear && !g.lineClear(x + rx * side, z + rz * side, x + fx * (len + 1) + rx * side, z + fz * (len + 1) + rz * side)) return Infinity;
  }
  return rough;
}

// ---------------------------------------------------------------------------------------------
// The match
// ---------------------------------------------------------------------------------------------

/** What the tale says about a match (script.ts, the step 'shoot'). */
export interface MatchTerms {
  key: string;
  /** Where it is held, and what lies there that the arrows had better fly away from. */
  at: { x: number; z: number };
  from?: { x: number; z: number };
  /** Where people stand about who had better not be shot at. */
  off?: { x: number; z: number; r: number };
  arrows: number;
  dist: number;
  /** How far from the middle his arrows go, by and large (m: one standard deviation). */
  aim: number;
  rival: PersonId;
  name: string;
  warn: string;
  /** The day the step began. */
  since: number;
  /** His first: he is told how a bow is shot. */
  teach?: boolean;
}

export function sum(a: readonly number[]): number { return a.reduce((n, x) => n + x, 0); }

/** A point of the match: `side` to the right of the hero's line, so far down it. */
function spot(m: MatchSave, side: number, down: number): { x: number; z: number } {
  const fx = Math.sin(m.yaw), fz = Math.cos(m.yaw);
  return { x: m.x + fx * down - fz * side, z: m.z + fz * down + fx * side };
}
export function rivalMark(m: MatchSave): { x: number; z: number } { return spot(m, -BESIDE, 0); }
/** Where the hero's own straw stands. */
export function strawOf(m: MatchSave): { x: number; z: number } { return spot(m, 0, m.dist); }

// not saved: what stands in the world now, and where the other man has got to with his arrow
let standing = '';
let props: WorldPropView[] = [];
let version = 0;
let hand: { stage: 0 | 1 | 2; at: number } = { stage: 0, at: 0 };
let kept = -1e9;
const told = new Set<string>();

export function resetButts(): void { standing = ''; props = []; version++; hand = { stage: 0, at: 0 }; kept = -1e9; told.clear(); }
/** The two targets, for the eye (sim/wilds adds them to the world's props). */
export function buttProps(): readonly WorldPropView[] { return props; }
export function buttVersion(): number { return version; }

function sayOnce(P: StoryPorts, key: string, kind: 'info' | 'warn', text: string): void {
  if (told.has(key)) return;
  told.add(key);
  P.H.notify(kind, text);
}

/** Puts the straw where the match says, or takes it away. */
function setUp(P: StoryPorts, m: MatchSave | undefined): void {
  const key = m ? `${m.key}:${m.x.toFixed(1)}:${m.z.toFixed(1)}:${m.dist.toFixed(1)}` : '';
  if (key === standing) return;
  standing = key; version++; props = [];
  const list: StrawButt[] = [];
  if (m) {
    const yaw = m.yaw + Math.PI;
    for (const [id, side] of [[MINE, 0], [HIS, -STRAW_BESIDE]] as const) {
      const at = spot(m, side, m.dist), y = P.groundY?.(at.x, at.z) ?? 0;
      props.push({ id: PROP + id, kind: 'archery_target', x: at.x, z: at.z, rot: yaw, scale: SCALE });
      // the middle of the face: it stands a little before the trestle and leans back
      list.push({ id, x: at.x + Math.sin(yaw) * 0.13 * SCALE, y: y + 1.0 * SCALE, z: at.z + Math.cos(yaw) * 0.13 * SCALE, yaw, r: FACE });
    }
  }
  P.combat?.setButts?.(list, P.straw);
}

/** A match that is over leaves its straw standing till the hero has gone; one that has been dropped does not. */
export function tidyButts(P: StoryPorts, S: StorySave, wanted: (key: string) => boolean): void {
  const m = S.match;
  if (!m) { setUp(P, undefined); return; }
  const far = !P.at || Math.hypot(P.at.x - m.x, P.at.z - m.z) > 130;
  if ((m.done || !wanted(m.key)) && far) { delete S.match; setUp(P, undefined); P.H.touch(); return; }
  if (m.done) setUp(P, m);
}

/** One look at a match in hand: true when the hero has won it. */
export function matchTick(P: StoryPorts, S: StorySave, t: MatchTerms): boolean {
  const b = P.at, me = P.H.me();
  if (!b || !me) return false;
  let m = S.match?.key === t.key ? S.match : undefined;
  if (m?.done) return true;
  const now = P.H.day * 1800;
  if (!m) {
    if (Math.hypot(t.at.x - b.x, t.at.z - b.z) > 150) return false;
    const lane = P.lane?.(t.at, t.dist, t.from, t.off) ?? { x: t.at.x, z: t.at.z, yaw: 0, dist: t.dist };
    m = S.match = { key: t.key, x: lane.x, z: lane.z, yaw: lane.yaw, dist: lane.dist, n: t.arrows, mine: [], his: [], turn: 'me', on: false, lost: 0, used: 0 };
    told.clear();
    P.H.touch();
  }
  const off = Math.hypot(m.x - b.x, m.z - b.z);
  if (off > 170) return false;
  setUp(P, m);
  const ready = takePlace(P, m, t, now);
  if (!m.on) {
    if (off > AT_MARK || !ready || (P.H.day - t.since) * 1800 < 3 || P.combat?.isFighting(me.id)) return false;
    if (P.mounted?.()) { sayOnce(P, 'horse', 'info', 'Nobody shoots a match from the saddle. Get down first.'); return false; }
    if (P.bowed && !P.bowed()) { sayOnce(P, 'bow', 'info', 'Take your bow in hand first: Tab changes weapons.'); return false; }
    begin(P, m, t, now);
    return false;
  }
  if (off > WALKED) {
    giveBack(P, m);
    m.on = false; m.mine = []; m.his = []; m.turn = 'me'; m.n = t.arrows;
    P.combat?.pullArrows?.();
    P.H.notify('info', 'You have walked off the mark. The match begins again when you come back to it.');
    P.H.touch();
    return false;
  }
  if (m.turn === 'him') { hisArrow(P, m, t, now); return false; }
  if (m.mine.length < m.n || m.his.length < m.n) return false;
  return settle(P, m, t);
}

function begin(P: StoryPorts, m: MatchSave, t: MatchTerms, now: number): void {
  m.on = true; m.turn = 'me'; m.mine = []; m.his = []; m.n = t.arrows; m.used = 0;
  hand = { stage: 0, at: now };
  told.delete('low');
  const kind = P.bowed?.() ?? 'arrow', have = P.count?.([kind]) ?? 0;
  if (have < m.n + 3) P.gain?.({ [kind]: m.n + 3 - have });
  P.weapon?.draw(true);
  if (t.teach) sayOnce(P, 'how', 'info', HOW);
  P.H.notify('quest', `${t.warn} ${m.lost ? 'You shoot first again' : `${COUNT[t.arrows] ?? t.arrows} arrows each, and you shoot first`}.`);
  P.H.touch();
}
const HOW = 'Hold the right button to draw, wait for the ring to close, and click the left button to loose.';
const COUNT: Record<number, string> = { 3: 'Three', 4: 'Four', 5: 'Five', 6: 'Six' };

/** The other man goes to his mark, and stands there with his bow: true when he is there. */
function takePlace(P: StoryPorts, m: MatchSave, t: MatchTerms, now: number): boolean {
  const z = P.zone;
  if (!z?.summon) return true;
  const at = rivalMark(m), a = z.agent(t.rival);
  if (!a) { z.summon(t.rival, at.x, at.z, m.yaw, { main: 'longbow' }); kept = -1e9; return false; }
  if (P.combat?.isFighting(t.rival)) return false;
  if (Math.hypot(a.x - at.x, a.z - at.z) > 1.3) {
    if (now - kept > 2.5 || kept > now) { kept = now; z.command?.(t.rival, { kind: 'goto', x: at.x, z: at.z }); }
    return false;
  }
  // he waits his turn, looking down the range
  if (hand.stage === 0 && (now - kept > 5 || kept > now)) { kept = now; z.command?.(t.rival, { kind: 'perform', anim: 'idle', mainHand: 'longbow', seconds: 9, yaw: m.yaw }); }
  return true;
}

/** His turn: he draws, he looses, and what the arrow finds is told by `strawArrow`. */
function hisArrow(P: StoryPorts, m: MatchSave, t: MatchTerms, now: number): void {
  if (hand.at > now) hand.at = now;
  const spent = now - hand.at;
  if (hand.stage === 0 && spent >= 0.9) {
    P.zone?.command?.(t.rival, { kind: 'perform', anim: 'draw_bow', mainHand: 'longbow', seconds: 4, yaw: m.yaw });
    hand = { stage: 1, at: now };
  } else if (hand.stage === 1 && spent >= 1.3) {
    // each time he has beaten the hero he takes a little less care with the next match
    const rng = P.H.sim.rng('hero.story'), s = t.aim * (1 + 0.16 * Math.min(4, m.lost));
    const u = clamp(rng.gauss(0, s), -FACE - 0.5, FACE + 0.5), v = clamp(rng.gauss(0, s * 0.85), -FACE - 0.2, FACE + 0.5);
    P.zone?.command?.(t.rival, { kind: 'perform', anim: 'shoot_bow', mainHand: 'longbow', seconds: 0.8, yaw: m.yaw });
    hand = { stage: 2, at: now };
    kept = now;
    if (!P.combat?.shootButt?.(t.rival, HIS, u, v)) hisCount(P, m, t.name, u, v);
  } else if (hand.stage === 2 && spent >= 5) hisCount(P, m, t.name, null, null); // it never came down
}

function hisCount(P: StoryPorts, m: MatchSave, name: string, u: number | null, v: number | null): void {
  const r = u === null || v === null || Math.hypot(u, v) > FACE ? null : ringOf(u, v);
  m.his.push(r?.points ?? 0);
  m.turn = 'me';
  hand = { stage: 0, at: P.H.day * 1800 };
  P.H.notify('info', `${name}: ${r ? (r.points ? `${r.ring.toLowerCase()}, ${r.points}` : 'the edge of the straw, nothing') : 'wide of the straw'}. ${score(m, name)}`);
  P.H.touch();
}

function score(m: MatchSave, name: string): string { return `You ${sum(m.mine)}, ${name} ${sum(m.his)}.`; }

/** An arrow has come down while the straw stood (combat tells it: index.ts). */
export function strawArrow(P: StoryPorts, S: StorySave | null, a: StrawArrow, rival: { id: PersonId; name: string } | null): void {
  const m = S?.match;
  if (!m?.on || m.done || !rival) return;
  if (!a.player) {
    if (a.shooter === rival.id && m.turn === 'him' && hand.stage === 2) hisCount(P, m, rival.name, a.butt === HIS ? a.u : null, a.v);
    return;
  }
  m.used++;
  if (m.turn !== 'me' || m.mine.length >= m.n) { sayOnce(P, `turn${m.his.length}`, 'info', `Wait your turn: ${rival.name} has the next arrow.`); return; }
  if (Math.hypot(a.x0 - m.x, a.z0 - m.z) > FROM_MARK) { P.H.notify('warn', 'That one does not count: shoot from the mark.'); return; }
  const inIt = a.butt === MINE && a.u !== null && a.v !== null;
  const r = inIt ? ringOf(a.u!, a.v!) : null, way = a.u === null || a.v === null ? 'short' : astray(a.u, a.v);
  m.mine.push(r?.points ?? 0);
  const what = a.butt === HIS ? `That is ${rival.name}'s straw, and counts for nothing`
    : r ? r.points === 9 ? 'The gold! 9' : `${r.ring}: ${r.points || 'nothing'}${way ? `, a little ${way}` : ''}` : `Wide of the straw${way ? `, ${way}` : ''}`;
  P.H.notify(r?.points ? 'gain' : 'info', `${what}. ${score(m, rival.name)}`);
  if (a.butt !== HIS && (a.v === null || a.v < -0.3)) sayOnce(P, 'low', 'info', 'An arrow falls as it flies: hold higher than you mean to hit.');
  m.turn = 'him';
  hand = { stage: 0, at: P.H.day * 1800 };
  P.H.touch();
}

/** All the arrows are shot. */
function settle(P: StoryPorts, m: MatchSave, t: MatchTerms): boolean {
  const mine = sum(m.mine), his = sum(m.his);
  if (mine === his) {
    m.n++;
    P.H.notify('quest', `${mine} each. One more arrow apiece.`);
    P.H.touch();
    return false;
  }
  giveBack(P, m);
  if (mine > his) {
    m.done = true; m.on = false;
    P.weapon?.draw(false);
    P.H.notify('quest', `You have it, ${mine} to ${his}.`);
    P.H.touch();
    return true;
  }
  m.lost++;
  m.on = false; m.mine = []; m.his = []; m.n = t.arrows; m.turn = 'me';
  P.combat?.pullArrows?.();
  P.H.notify('warn', `${t.name} has it, ${his} to ${mine}. The arrows are pulled out of the straw, and you shoot again.`);
  P.H.touch();
  return false;
}

/** The arrows he shot at the straw are his again. */
function giveBack(P: StoryPorts, m: MatchSave): void {
  if (m.used > 0) P.gain?.({ [P.bowed?.() ?? 'arrow']: m.used }, true);
  m.used = 0;
}

/** How it stands, and what to do about it, for the task card. */
export function matchHint(m: MatchSave | undefined, key: string, name: string, drawn = true): string {
  const how = !drawn && m?.on ? 'G takes the bow in hand.' : HOW;
  if (!m || m.key !== key || !m.on) return `Stand at the mark with your bow in hand. ${how}`;
  if (m.turn === 'him') return `${score(m, name)} ${name} takes his arrow.`;
  return `${score(m, name)} Your arrow. ${m.mine.length < 2 ? how : 'It falls as it flies: hold a little over the middle.'}`;
}
