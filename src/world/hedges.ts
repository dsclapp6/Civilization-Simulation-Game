// Where the hedges of the fields stand open. A hedge here is a string of clumps with room between them, never a wall: every one who lays
// hedges (the country's own bushes, the renderer's thicker rows and the solid lengths along the fields) asks the same question, so
// that their gaps fall in the same places.
import { hash01 } from '../core/math';

/** The length of one clump or one gap, near enough (m). */
const STEP = 6;

/** True where the hedge is broken at (x, z): a little more than half of the way along. */
export function hedgeOpen(x: number, z: number): boolean {
  const i = Math.floor(x / STEP), j = Math.floor(z / STEP);
  // (of every two by two squares two that touch at a corner are open whatever the dice say: so there is a gap in every row and in
  // every column of them, and no hedge along a field runs on for more than some 12 m)
  if (((i ^ j) & 1) === (hash01(i >> 1, j >> 1, 881) < 0.5 ? 0 : 1)) return true;
  return hash01(i, j, 883) < 0.13;
}
