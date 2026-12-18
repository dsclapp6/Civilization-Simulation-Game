// Getting up on a horse is played (civilization pass): left foot in the stirrup, a hand on the pommel, and the swing up has
// to be timed. The mount key puts the foot in the stirrup and starts the swing: a needle runs along a bar, and the key again
// while it is in the gold band throws the leg over. Too soon and you heave against a horse that has not settled; too late and
// you hang off the saddle and drop back. A miss costs breath and the horse shifts: the next try is a little harder until you
// steady her (a pause of a few seconds). Riding skill widens the band; a practised rider barely has to think about it.
// Pure: the controller keeps one `MountTry` and the HUD draws it.

/** Seconds the swing takes from stirrup to the moment it is too late (real seconds at any game speed). */
export const MOUNT_TRY_SECONDS = 1.5;
/** Breath a missed swing costs. */
export const MOUNT_MISS_STAMINA = 12;

export interface MountTry {
  animal: number;
  /** Seconds into the swing. */
  t: number;
  dur: number;
  /** The gold band, as shares of the swing (0..1). */
  lo: number;
  hi: number;
}

export type MountJudgement = 'early' | 'good' | 'late';

/** The band for a rider of `riding` skill (0..10+) after `misses` recent misses, its place set by `roll` (0..1). */
export function newMountTry(animal: number, riding: number, misses: number, roll: number): MountTry {
  const width = Math.max(0.08, Math.min(0.42, 0.15 + 0.03 * riding - 0.03 * Math.min(3, misses)));
  const centre = 0.55 + 0.25 * Math.max(0, Math.min(1, roll));
  const lo = Math.max(0.2, centre - width / 2);
  return { animal, t: 0, dur: MOUNT_TRY_SECONDS, lo, hi: Math.min(0.97, lo + width) };
}

/** How far the swing is (0..1). */
export function mountProgress(m: MountTry): number { return Math.max(0, Math.min(1, m.t / m.dur)); }

/** The key pressed now: early, good or late. */
export function judgeMount(m: MountTry): MountJudgement {
  const f = mountProgress(m);
  return f < m.lo ? 'early' : f <= m.hi ? 'good' : 'late';
}

/** Advances the swing; true when it ran out (a late miss). */
export function stepMountTry(m: MountTry, dt: number): boolean {
  m.t += dt;
  return m.t >= m.dur;
}

export function mountMissText(j: MountJudgement): string {
  return j === 'early' ? 'You heave too soon: the horse sidesteps and your foot slips from the stirrup.' : 'You hang off the saddle a moment too long and drop back to the ground.';
}
