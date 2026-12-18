// Places worth finding (docs/HERO.md §The map): chests on the summits, bandit and rebel camps in the wild woods, the ruins
// where the relics of the old kings lie under heavy guard. Made once per run from the world and the hero's home, so the
// same seed gives the same map. Danger grows with the distance from home, and with height.
import { Rng } from '../../core/rng';
import type { WorldModel } from '../../world/types';
import { WORLD_SIZE } from '../../world/types';
import type { HeroSite } from './types';
import { MAX_LEVEL } from './types';

/** Level of the wild at a point: 1–3 near home, ≈ 20 half the map away, 40 at the far edges; mountains add up to 6. */
/** Metres from home where the land reaches level 40. */
export const LEVEL_40_AT = 12000;

export function areaLevel(world: WorldModel, homeX: number, homeZ: number, x: number, z: number, peak = 0): number {
  // gentle near home (levels 1–5 within 2 km), level 40 about 12 km out; high ground adds a little
  const d = Math.hypot(x - homeX, z - homeZ);
  const far = Math.min(1, d / LEVEL_40_AT);
  const h = Math.max(0, world.heightAt(x, z) - peak);
  const lift = Math.min(4, h / 80) * Math.min(1, d / 1500);
  return Math.max(1, Math.min(MAX_LEVEL, Math.round(1 + far ** 1.35 * 39 + lift)));
}

interface Cand { x: number; z: number; h: number; forest: number; nearest: number }

/** Samples the land on a grid: height, woods, distance to the nearest settlement. */
function sample(world: WorldModel, step: number): Cand[] {
  const out: Cand[] = [];
  const pts = world.settlements;
  for (let x = step / 2; x < WORLD_SIZE; x += step) {
    for (let z = step / 2; z < WORLD_SIZE; z += step) {
      if (world.waterSurfaceAt(x, z) !== null) continue;
      const cost = world.walkCostAt(x, z);
      if (!Number.isFinite(cost) || cost > 4) continue;
      let nearest = Infinity;
      for (const s of pts) { const d = Math.hypot(s.x - x, s.z - z) - s.radius; if (d < nearest) nearest = d; }
      out.push({ x, z, h: world.heightAt(x, z), forest: world.forestAt(x, z), nearest });
    }
  }
  return out;
}

/** Climbs from a sample to the highest point near it (the summit itself, where the cross stands). */
function climb(world: WorldModel, x: number, z: number): { x: number; z: number; h: number } {
  let bx = x, bz = z, bh = world.heightAt(x, z);
  for (let r = 60; r >= 8; r *= 0.6) {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const nx = bx + Math.cos(a) * r, nz = bz + Math.sin(a) * r;
      if (nx < 50 || nz < 50 || nx > WORLD_SIZE - 50 || nz > WORLD_SIZE - 50) continue;
      if (!Number.isFinite(world.walkCostAt(nx, nz))) continue;
      const h = world.heightAt(nx, nz);
      if (h > bh) { bh = h; bx = nx; bz = nz; }
    }
  }
  return { x: bx, z: bz, h: bh };
}

function spaced(list: HeroSite[], x: number, z: number, min: number): boolean {
  for (const s of list) if (Math.hypot(s.x - x, s.z - z) < min) return false;
  return true;
}

const CAMP_NAMES = ['Wolf\'s Hollow', 'the Outlaws\' Den', 'Gallows Wood', 'the Charcoal Camp', 'Blackthorn Dell', 'the Poachers\' Hide',
  'Ravens\' Copse', 'the Broken Oak', 'Cutthroat Ford', 'the Hanging Glade', 'Mire End', 'the Old Quarry Camp'];
const REBEL_NAMES = ['the Rebel Camp', 'the Free Men\'s Camp', 'the Hedge-priest\'s Band', 'the Burned Grange', 'the Lollards\' Wood'];
const CACHE_NAMES = ['the Chapel of the Grail', 'the Lady\'s Mere Ruin', 'Merlin\'s Cell', 'the Barrow of the Old King', 'the Ruin at Camlann', 'the Isle Chapel'];

/**
 * The sites of a run: about two dozen summit chests, thirty bandit camps, ten rebel camps and six relic caches.
 * Armouries are not here: they open in the places your lord takes (index.ts).
 */
export function generateSites(world: WorldModel, homeX: number, homeZ: number, seed: string): HeroSite[] {
  const rng = new Rng(`${seed}:hero-sites`);
  const cands = sample(world, 380);
  const sites: HeroSite[] = [];
  let id = 1;
  const peak = cands.reduce((m, c) => Math.min(m, c.h), Infinity);
  const byHeight = cands.filter((c) => c.nearest > 300).sort((a, b) => b.h - a.h);

  // relic caches: on the highest, remotest ground (never within 2.5 km of home)
  for (const c of byHeight) {
    if (sites.length >= 6) break;
    if (Math.hypot(c.x - homeX, c.z - homeZ) < 2500) continue;
    const top = climb(world, c.x, c.z);
    if (!spaced(sites, top.x, top.z, 2200)) continue;
    const lvl = Math.max(22, areaLevel(world, homeX, homeZ, top.x, top.z, peak));
    sites.push({ id: id++, kind: 'cache', x: top.x, z: top.z, level: Math.min(MAX_LEVEL, Math.max(22 + (sites.length % 6) * 3, lvl + 4)), guards: 6 + Math.round(Math.max(22, lvl) / 8), done: false, label: CACHE_NAMES[sites.length % CACHE_NAMES.length], settlement: -1, elite: true });
  }
  // summit chests: the next highest tops, spaced out
  let chests = 0;
  for (const c of byHeight) {
    if (chests >= 24) break;
    const top = climb(world, c.x, c.z);
    if (!spaced(sites, top.x, top.z, 900)) continue;
    const lvl = areaLevel(world, homeX, homeZ, top.x, top.z, peak);
    const guards = lvl < 4 ? 0 : 1 + Math.min(4, Math.floor(lvl / 9));
    sites.push({ id: id++, kind: 'chest', x: top.x, z: top.z, level: lvl, guards, done: false, label: 'a chest on the summit', settlement: -1 });
    chests++;
  }
  // bandit camps in the woods away from villages; a few near home for the first missions
  const wild = cands.filter((c) => c.nearest > 260 && c.nearest < 1600 && c.forest > 0.25);
  rng.shuffle(wild);
  wild.sort((a, b) => Math.hypot(a.x - homeX, a.z - homeZ) - Math.hypot(b.x - homeX, b.z - homeZ));
  const near = wild.slice(0, 40);
  const rest = rng.shuffle(wild.slice(40));
  let camps = 0;
  for (const c of [...near, ...rest]) {
    if (camps >= 30) break;
    if (!spaced(sites, c.x, c.z, 700)) continue;
    const lvl = areaLevel(world, homeX, homeZ, c.x, c.z, peak);
    sites.push({ id: id++, kind: 'camp', x: c.x, z: c.z, level: lvl, guards: 3 + Math.min(5, Math.floor(lvl / 7)) + (rng.chance(0.3) ? 1 : 0), done: false, label: CAMP_NAMES[camps % CAMP_NAMES.length], settlement: -1, elite: lvl >= 15 && rng.chance(0.35) });
    camps++;
  }
  // rebel camps: closer to the villages (they live off them), the abbeys' trouble
  const edge = rng.shuffle(cands.filter((c) => c.nearest > 200 && c.nearest < 700));
  let rebels = 0;
  for (const c of edge) {
    if (rebels >= 10) break;
    if (!spaced(sites, c.x, c.z, 900)) continue;
    const lvl = areaLevel(world, homeX, homeZ, c.x, c.z, peak);
    sites.push({ id: id++, kind: 'rebels', x: c.x, z: c.z, level: lvl, guards: 4 + Math.min(4, Math.floor(lvl / 8)), done: false, label: REBEL_NAMES[rebels % REBEL_NAMES.length], settlement: -1 });
    rebels++;
  }
  return sites;
}

/** The guards' men: outlaws for a camp, rebels for rebels, picked swords for a relic. */
export function bandOf(site: HeroSite): { career: 'outlaw' | 'soldier' | 'man_at_arms'; faction: string } {
  if (site.kind === 'cache') return { career: 'man_at_arms', faction: 'wardens' };
  if (site.kind === 'rebels') return { career: 'soldier', faction: 'rebels' };
  return { career: 'outlaw', faction: 'bandits' };
}

/**
 * The i-th guard's arms: a mixed band, not a row of the same man. Relic wardens are led by a knight with archers behind;
 * rebels bring bowmen; one outlaw in three is a poacher with his bow.
 */
export function guardArms(site: HeroSite, i: number): { career: 'outlaw' | 'soldier' | 'man_at_arms' | 'archer' | 'knight'; bow: boolean; tier: 2 | 3 | 5 } {
  if (site.kind === 'cache') return i === 0 ? { career: 'knight', bow: false, tier: 5 } : i % 3 === 2 ? { career: 'archer', bow: false, tier: 2 } : { career: 'man_at_arms', bow: false, tier: 3 };
  if (site.kind === 'rebels') return i % 3 === 2 ? { career: 'archer', bow: false, tier: 2 } : { career: 'soldier', bow: false, tier: 2 };
  return { career: 'outlaw', bow: i % 3 === 2, tier: 2 };
}
