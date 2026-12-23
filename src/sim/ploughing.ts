// The way a plough team goes over a strip, and when (docs/WORKSHOPS.md §The plough team). A strip is ploughed in "lands": the first furrow is
// cut up the left of the middle line and the second down the right of it, so the mouldboard, which always throws to the right, lays the two
// slices against each other; the team turns right at each end and works outwards, and the middle rises into a ridge. The team cannot turn
// on the spot, so a headland is left unploughed at both ends (hedges stand close behind most of them); a turn narrower than the beasts can
// make swings out to the left first. Pure geometry and time: nothing here reads or writes the state of the game.
import { clamp } from '../core/math';
import { daylight, toDate, type Season } from '../core/time';
import type { Strip } from '../world/types';
import { isHolyDay } from './calendar';

/** Tightest circle the middle of the yoke walks (m). */
const TURN_R = 1.9;
/** Headland left at each end of the strip (m): room for the beasts, two abreast, to come round inside the hedge. */
export const HEADLAND = 5.6;
/** The hour of rest at noon, in the field (day fraction): the beasts stand in the yoke, the men eat beside them. */
export const NOON: readonly [number, number] = [0.487, 0.535];

/** The furrows of one strip and the team's way along them. */
export interface PloughLand {
  strip: number;
  settlement: number;
  /** Middle of the strip's first short edge (the one through poly[0], where work begins: render/fields.ts). */
  x: number; z: number;
  /** Along the strip, away from that edge; `yaw` is its heading. */
  dx: number; dz: number; yaw: number;
  /** To the right of one going that way. */
  rx: number; rz: number;
  length: number; width: number;
  /** Furrows (even: up on the left of the middle, down on the right) and how wide a slice each turns (m). */
  passes: number; slice: number;
  /** Metres cut in a furrow; how far it is from the start to the end of the last one, the turns included. */
  cut: number; way: number;
  /** The furrows in the order they are cut (0 1 2 …; the player's team may leave some out, `leaveOut`), and where each starts along the way. */
  order: number[];
  starts: number[];
  /** +1 when the across coordinate of the drawn strip (from poly[0]) runs to the right, −1 when to the left. */
  hand: 1 | -1;
}

export interface LandSpot { x: number; z: number; yaw: number; /** Which furrow of the order it is, and whether it is on the turn after it. */ pass: number; turning: boolean }

/** How a turn of `d` metres across is made: the angle first swung out, and its length. */
function turn(d: number): { out: number; len: number } {
  if (d >= 2 * TURN_R) return { out: 0, len: Math.PI * TURN_R + (d - 2 * TURN_R) };
  const out = Math.acos((d / (2 * TURN_R) + 1) / 2);
  return { out, len: TURN_R * (Math.PI + 4 * out) };
}

/** As many furrows as a team walks in a day at an ox's pace (some 900 m of them): twelve or so, each the width of two or three real ones. */
export function furrowCount(length: number, _width: number): number { return clamp(2 * Math.round(430 / Math.max(1, length)), 8, 16); }

export function ploughLand(s: Strip): PloughLand {
  const [a, b, c, d] = s.poly;
  const e0 = Math.hypot(b.x - a.x, b.z - a.z), e1 = Math.hypot(d.x - a.x, d.z - a.z);
  const v = e1 >= e0; // (as render/fields.ts reads the strip: along poly[0]→poly[3], else poly[0]→poly[1])
  const near = v ? b : d, far = v ? d : b;
  const length = Math.max(e0, e1), width = Math.min(e0, e1);
  const dx = (far.x - a.x) / length, dz = (far.z - a.z) / length;
  const rx = -dz, rz = dx; // (right of a heading (sin yaw, cos yaw) with y up)
  void c;
  const passes = furrowCount(length, width);
  const slice = width / passes, cut = Math.max(8, length - 2 * HEADLAND);
  const L: PloughLand = {
    strip: s.id, settlement: s.settlement, x: (a.x + near.x) / 2, z: (a.z + near.z) / 2, dx, dz, yaw: Math.atan2(dx, dz), rx, rz, length, width, passes, slice, cut,
    way: 0, order: Array.from({ length: passes }, (_, k) => k), starts: [], hand: (near.x - a.x) * rx + (near.z - a.z) * rz >= 0 ? 1 : -1,
  };
  measure(L);
  return L;
}

/** How far it is across from one furrow of the order to the next. */
function across(L: PloughLand, i: number): number { return Math.abs(furrowAt(L, L.order[i + 1]) - furrowAt(L, L.order[i])); }

function measure(L: PloughLand): void {
  L.starts.length = 0;
  let s = 0;
  for (let i = 0; i < L.order.length; i++) { L.starts.push(s); s += L.cut + (i + 1 < L.order.length ? turn(across(L, i)).len : 0); }
  L.way = s;
}

/** The furrows between the one at place `i` of the order and furrow `to` are left out: from the one he goes straight on to the other. */
export function leaveOut(L: PloughLand, i: number, to: number): void {
  const at = L.order.indexOf(to);
  // (up and down by turns: the next one must start where this one ends)
  if (at <= i + 1 || (to - L.order[i]) % 2 === 0) return;
  L.order.splice(i + 1, at - i - 1);
  measure(L);
}

/** How far right of the middle line furrow `k` runs (m; negative = left). */
export function furrowAt(L: PloughLand, k: number): number { return (k % 2 ? 1 : -1) * ((k >> 1) + 0.5) * L.slice; }

/**
 * The place `s` metres along the way, `side` metres to the right of it: before the first furrow and past the last one the way runs straight on
 * (the beasts are ahead of the share, the ploughman behind it).
 */
export function landSpot(L: PloughLand, s: number, side: number, out: LandSpot): LandSpot {
  const i = placeAt(L, s), k = L.order[i];
  const up = k % 2 === 0, h = up ? 1 : -1;
  let along = s - L.starts[i];
  // in the frame of this furrow: ahead of its start, right of its line, and how far the heading has turned to the right
  let fwd = along, right = 0, phi = 0;
  const last = i === L.order.length - 1;
  const turning = along > L.cut && !last;
  if (turning) {
    along -= L.cut;
    const w = across(L, i), t = turn(w), R = TURN_R;
    fwd = L.cut;
    const arc = (len: number, sense: 1 | -1): boolean => {
      const go = Math.min(along, len), p1 = phi + (sense * go) / R;
      fwd += sense * R * (Math.sin(p1) - Math.sin(phi));
      right += sense * R * (Math.cos(phi) - Math.cos(p1));
      phi = p1; along -= go;
      return along > 1e-9;
    };
    if (t.out > 0) { if (arc(R * t.out, -1) && arc(R * (Math.PI + 2 * t.out), 1)) arc(R * t.out, -1); }
    else if (arc((R * Math.PI) / 2, 1)) {
      const go = Math.min(along, w - 2 * R);
      right += go; along -= go;
      if (along > 1e-9) arc((R * Math.PI) / 2, 1);
    }
  }
  // the side is taken across the heading
  const ff = fwd - side * Math.sin(phi), rr = right + side * Math.cos(phi);
  const v = up ? HEADLAND + ff : HEADLAND + L.cut - ff, r = furrowAt(L, k) + h * rr;
  out.x = L.x + L.dx * v + L.rx * r; out.z = L.z + L.dz * v + L.rz * r;
  out.yaw = L.yaw + (up ? 0 : Math.PI) - phi;
  out.pass = i; out.turning = turning;
  return out;
}

/** How much is turned with the share `s` metres along the way: whole furrows and the part of the one being cut (what the strip shows). */
export function furrowsCut(L: PloughLand, s: number): number {
  if (s <= 0) return 0;
  const i = placeAt(L, s);
  return L.order[i] + clamp((s - L.starts[i]) / L.cut, 0, 1);
}

/** The place in the order of the furrow (or the turn after it) `s` metres along the way. */
function placeAt(L: PloughLand, s: number): number {
  let i = 0;
  while (i + 1 < L.starts.length && s >= L.starts[i + 1]) i++;
  return i;
}

/** The place along the way nearest to a point, in furrow `from` or what is left of it (a ploughman who starts where he stands; a whole way). */
export function nearestWay(L: PloughLand, x: number, z: number, from: number): number {
  const v = (x - L.x) * L.dx + (z - L.z) * L.dz, k = clamp(Math.floor(from + 1e-6), 0, L.passes - 1);
  const along = clamp(k % 2 ? HEADLAND + L.cut - v : v - HEADLAND, 0, L.cut - 1);
  return L.starts[k] + Math.max(along, (from - k) * L.cut);
}

// ---------------------------------------------------------------------------------------------
// The day's work
// ---------------------------------------------------------------------------------------------

/** The hours a team is out on `day`: from a little after sunrise to well before the evening, with the rest at noon taken out. */
export function ploughHours(day: number): Array<[number, number]> {
  if (isHolyDay(day)) return [];
  const { sunrise, sunset } = daylight(toDate(day + 0.5).season as Season);
  const a = day + sunrise + 0.05, b = day + sunset - 0.09;
  return [[a, day + NOON[0]], [day + NOON[1], b]];
}

/**
 * When a strip that the farm lands as ploughed at `flip` (economy/farm.ts) is seen being ploughed: the working hours of the day before that
 * moment, so it takes a whole day's work wherever in the day it lands; [] when those hours are holy. Absolute days.
 */
export function ploughSpans(flip: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let day = Math.floor(flip) - 1; day <= Math.floor(flip); day++) {
    for (const [a, b] of ploughHours(day)) {
      const p = Math.max(a, flip - 1), q = Math.min(b, flip);
      // (nobody puts the beasts back in the yoke after dinner for the last few steps)
      if (q - p > 0.02) out.push([p, q]);
    }
  }
  const all = out.reduce((n, [a, b]) => n + b - a, 0);
  return all < 0.12 ? [] : out;
}

/** 0..1 of the work of those spans done at `now`. */
export function spanProgress(spans: ReadonlyArray<readonly [number, number]>, now: number): number {
  let done = 0, all = 0;
  for (const [a, b] of spans) { all += b - a; done += clamp(now - a, 0, b - a); }
  return all > 0 ? done / all : 0;
}
