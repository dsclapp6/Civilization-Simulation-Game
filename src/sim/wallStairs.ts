// Which lengths of a curtain wall have the stairs (docs/INTERIORS.md §Stairs and ladders of the walls). The recipe draws them on the
// segments whose seed falls in bucket 0 (assets/buildings/recipes/defence.ts, agents/nav/walls.ts), one in four. Left to chance some of
// them had their foot under the landing of the next length's stairs, or against a tower or a house: those are given to a neighbour with
// room instead. Pure and the same on every load: it runs when the buildings are made from the world's plots.
import { BUILDINGS, type BuildingKind } from '../content/types';

interface Piece { id: number; kind: BuildingKind; x: number; z: number; rot: number; seed: number; settlement: number }

/** The ground the stairs and their approach take, in the wall's own frame (x along it, z across; the inside is −z). */
const BOX = { x0: -4.3, x1: 3, z0: -5.7, z1: -1.7 };

const bucket = (b: Piece): number => ((b.seed | 0) % 4 + 4) % 4;

/** Does something stand where the stairs of this length would come down? */
function blocked(w: Piece, near: readonly Piece[]): boolean {
  const c = Math.cos(w.rot), s = Math.sin(w.rot);
  for (const o of near) {
    if (o === w) continue;
    const dx = o.x - w.x, dz = o.z - w.z;
    if (dx * dx + dz * dz > 900) continue;
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    if (o.kind === 'wall' && Math.abs(lz) < 1 && Math.abs(Math.sin(o.rot - w.rot)) < 0.2) {
      // the next length in line: only its own stairs are in the way (their landing, at its +x end, or their foot, at its −x end)
      if (Math.abs(lx) < 7.5 && bucket(o) === 0) return true;
      continue;
    }
    const d = BUILDINGS[o.kind];
    if (!d) continue;
    const oc = Math.cos(o.rot), os = Math.sin(o.rot);
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 3; j++) {
      const px = BOX.x0 + ((BOX.x1 - BOX.x0) * i) / 4 - lx, pz = BOX.z0 + ((BOX.z1 - BOX.z0) * j) / 3 - lz;
      // the point in the world's axes about the other's middle, then in its own frame
      const wx = px * c + pz * s, wz = -px * s + pz * c;
      if (Math.abs(wx * oc - wz * os) < d.w / 2 + 0.2 && Math.abs(wx * os + wz * oc) < d.d / 2 + 0.2) return true;
    }
  }
  return false;
}

/** Moves the stairs that have no room to a length that has (writes the seeds). */
export function seatWallStairs(lists: Iterable<readonly Piece[]>): void {
  for (const list of lists) {
    const walls = list.filter((b) => b.kind === 'wall');
    if (!walls.length) continue;
    const homeless: Piece[] = [];
    for (const w of walls) if (bucket(w) === 0 && blocked(w, list)) { w.seed += 1; homeless.push(w); }
    for (const h of homeless) {
      const near = walls.filter((w) => bucket(w) !== 0 && Math.hypot(w.x - h.x, w.z - h.z) < 20).sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z) || a.id - b.id);
      const to = near.find((w) => !blocked(w, list));
      if (to) to.seed += 4 - bucket(to);
    }
  }
}
