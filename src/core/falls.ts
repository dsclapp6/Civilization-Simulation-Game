// How a thing comes down (docs/WORKSHOPS.md §What gives way): the same sums for the simulation, which must know where a tree lies when it
// lands and who is under it, and for the renderer, which draws it on the way. A tall thing goes over like a pencil stood on its end:
// hardly at all at first, then all at once.

/** Seconds a thing stands creaking before it goes: time to look up, and to run. */
export const CREAK = { topple: 1.5, crumble: 1.3, wall: 0.7 } as const;

/** The lean at which it is past holding (rad). */
const LEAN0 = 0.035;

const rate = (h: number): number => Math.sqrt(14.7 / Math.max(2.5, h));

/** Seconds from the first creak until something `h` metres tall has leaned to `to` (rad). */
export function toppleTime(h: number, to: number): number {
  return CREAK.topple + Math.acosh(Math.max(1.0001, to / LEAN0)) / rate(h);
}

/** How far over it is (rad) `t` seconds after the first creak; at most `to`, where it lies. */
export function leanAt(t: number, h: number, to: number): number {
  if (t <= 0) return 0;
  if (t < CREAK.topple) return LEAN0 * (t / CREAK.topple);
  return Math.min(to, LEAN0 * Math.cosh(Math.min(12, rate(h) * (t - CREAK.topple))));
}

/** Seconds until the most of a house or a length of wall `h` metres high lies on the ground. */
export function crumbleTime(h: number, how: 'crumble' | 'wall'): number {
  return CREAK[how] + 0.35 + Math.sqrt((2 * Math.max(1, h * 0.7)) / 9.8);
}
