// The camera under the ground (docs/INTERIORS.md §Below): how far a line goes from a point before it meets a wall, the vault or the rock.
// The plans are small and made of boxes, so the line is walked in short steps; nothing is asked of the meshes. Pure: no three here.
import type { InteriorPlan } from '../../assets/interiors/types';

export interface Placed { x: number; y: number; z: number; rot: number }
interface V { x: number; y: number; z: number }

/** The step along the line, and how far under a vault the camera keeps (m). */
const STEP = 0.1, UNDER_VAULT = 0.28;

/** Rock, wall or vault at a point of the plan (bars and furniture are looked past). */
export function solidBelow(plan: InteriorPlan, x: number, y: number, z: number): boolean {
  for (const w of plan.partitions) if (x > w.x0 && x < w.x1 && z > w.z0 && z < w.z1 && y > w.y0 && y < w.y1) return true;
  let ceil = -1e9, any = false;
  for (const r of plan.rooms) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) { any = true; if (r.ceil > ceil) ceil = r.ceil; }
  if (any) {
    // the vault comes down towards the walls: the room it can be sure of is a little less than the crown
    if (y > ceil - UNDER_VAULT) return true;
  } else if (!plan.floors.some((f) => x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1)) return true;
  // and never under what is walked on
  let floor = -1e9;
  for (const f of plan.floors) if (x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1 && f.y > floor && f.y <= y + 0.6) floor = f.y;
  return floor > -1e8 && y < floor + 0.12;
}

/** The distance to the first solid thing along a line of the world, or null when there is none within `max` (or it begins in one). */
export function reachBelow(plan: InteriorPlan, at: Placed, o: V, d: V, max: number): number | null {
  const c = Math.cos(at.rot), s = Math.sin(at.rot);
  const px = o.x - at.x, pz = o.z - at.z;
  const lx = px * c - pz * s, lz = px * s + pz * c, ly = o.y - at.y;
  const dx = d.x * c - d.z * s, dz = d.x * s + d.z * c;
  if (solidBelow(plan, lx, ly, lz)) return null;
  for (let t = STEP; t <= max; t += STEP) if (solidBelow(plan, lx + dx * t, ly + d.y * t, lz + dz * t)) return t - STEP;
  return null;
}
