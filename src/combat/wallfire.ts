// Hero pass (docs/HERO.md): a hostile place's walls shoot. Within bowshot of the walls and towers of a place held against
// you (its House at war or feud with yours or your lord's, besieged by your side, or a lord whose service you broke), the
// garrison looses at you from the wall-walk and the towers, and at the men of a host camped before the walls. The arrows are
// real shots: a raised shield turns them, armour blunts them, and moving targets are harder to hit. A storm has its own wall
// archers (scene.ts): no volleys while the player fights.
import { isDark } from '../sim/calendar';
import type { Simulation } from '../sim/sim';
import { militaryContext } from '../sim/military';
import type { BuildingState, PersonId } from '../sim/state';
import type { Arena } from './arena';
import { RANGED } from './weapons';

/** Where the garrison shoots from, and how high the archer stands. */
const POSTS: Readonly<Record<string, number>> = { wall: 6.5, tower: 10, gatehouse: 9, keep_stone: 14, palisade: 3.2 };
const SPEED = 50;
const GRAVITY = 9.81;
/** Bowshot from the walls (m): a little short of a longbow's range. */
const REACH = 85;

export interface WallFire {
  step(dt: number): void;
}

/** The low angle that carries an arrow at `v` over `d` metres rising `dy`; null if it cannot reach. */
export function loftAngle(d: number, dy: number, v = SPEED): number | null {
  const v2 = v * v;
  const disc = v2 * v2 - GRAVITY * (GRAVITY * d * d + 2 * dy * v2);
  if (disc < 0 || d < 1e-3) return null;
  return Math.atan((v2 - Math.sqrt(disc)) / (GRAVITY * d));
}

export function makeWallFire(sim: Simulation, arena: Arena): WallFire {
  const env = arena.env;
  let clock = 0;
  let volleyT = 2;
  let warnedAt = -1;
  const rng = sim.rng('wallfire');

  /** The House the player's side fights under: his lord's for a hero, else his own. */
  const sideHouse = (): number => {
    const st = sim.state;
    const p = st.persons.get(st.run.playerId);
    if (!p) return 0;
    const hero = sim.services.hero?.save();
    if (hero?.liege) return st.persons.get(hero.liege)?.house ?? p.house;
    return p.house;
  };

  const hostilePlace = (sid: number): { hostile: boolean; siege: boolean } => {
    let M: ReturnType<typeof militaryContext>;
    try { M = militaryContext(sim); } catch { return { hostile: false, siege: false }; }
    const mine = sideHouse();
    const theirs = M.realm.holderOf(sid);
    const siege = M.data.sieges.some((s) => s.settlement === sid);
    if (!theirs || theirs === mine) return { hostile: false, siege };
    if (mine && M.realm.hostile(mine, theirs)) return { hostile: true, siege };
    if (M.data.sieges.some((s) => s.settlement === sid && s.house === mine)) return { hostile: true, siege };
    const hero = sim.services.hero?.save();
    const lord = sim.services.territory?.ownerOf?.(sid)?.lord ?? 0;
    if (hero && lord && hero.foes.includes(lord)) return { hostile: true, siege };
    return { hostile: false, siege };
  };

  const shoot = (from: { x: number; y: number; z: number }, tx: number, ty: number, tz: number, spread: number): void => {
    const dx = tx - from.x, dz = tz - from.z;
    const d = Math.hypot(dx, dz);
    const pitch = loftAngle(d, ty - from.y);
    if (pitch === null) return;
    const bow = RANGED.longbow;
    const yaw = Math.atan2(dx, dz) + rng.gauss(0, spread);
    const p = pitch + rng.gauss(0, spread * 0.6);
    const cp = Math.cos(p);
    env.proj.launch({
      kind: 'arrow', x: from.x, y: from.y, z: from.z,
      vx: Math.sin(yaw) * cp * SPEED, vy: Math.sin(p) * SPEED, vz: Math.cos(yaw) * cp * SPEED,
      shooter: 0, side: -1, fight: 0, dmg: (bow?.dmg ?? 30) * 0.8, ap: bow?.ap ?? 0.4, weapon: 'longbow', range: bow?.range ?? 90,
      // (after dark there are fires on every wall)
      fire: isDark(sim.absDay) && rng.chance(0.35),
    });
  };

  return {
    step(dt: number): void {
      clock += dt;
      if (clock < 0.5) return;
      const span = clock;
      clock = 0;
      const st = sim.state;
      const pid = st.run.playerId;
      const me = st.persons.get(pid);
      const body = env.playerBody();
      if (!me || me.death || !body || st.run.phase !== 'alive' || me.flags.captive) return;
      if (arena.fighterOf(pid)?.fight) return;
      const s = sim.world.nearestSettlement(body.x, body.z);
      if (!s || Math.hypot(s.x - body.x, s.z - body.z) > s.radius + REACH + 60) return;
      // the posts within bowshot (outside the line: under the wall or within it, they cannot bear)
      const posts: Array<{ b: BuildingState; d: number; h: number }> = [];
      for (const b of st.buildingsAt.get(s.id) ?? []) {
        const h = POSTS[b.kind];
        if (h === undefined || b.construction < 1 || b.damage > 0.85) continue;
        const d = Math.hypot(b.x - body.x, b.z - body.z);
        if (d > REACH || d < 9) continue;
        posts.push({ b, d, h });
      }
      if (!posts.length) return;
      // inside the ring of walls nobody shoots down at you
      const inside = Math.hypot(s.x - body.x, s.z - body.z) < Math.min(...posts.map((p) => Math.hypot(p.b.x - s.x, p.b.z - s.z))) - 6;
      if (inside) return;
      const place = hostilePlace(s.id);
      if (!place.hostile) return;
      if (warnedAt < 0 || sim.absDay - warnedAt > 0.2) {
        warnedAt = sim.absDay;
        env.notify('danger', `Arrows from the walls of ${s.name}! Keep moving, raise your shield, or get out of bowshot (${REACH} m).`, pid);
      }
      volleyT -= span;
      if (volleyT > 0) return;
      volleyT = 3 + rng.next() * 2.5;
      // the arrows must be able to find him outside a fight: his body's fighter follows him
      arena.ensurePlayer(pid);
      posts.sort((a, b) => a.d - b.d);
      const n = Math.min(posts.length, 1 + (place.siege ? 2 : 1));
      for (let i = 0; i < n; i++) {
        const p = posts[i];
        const gy = arena.groundY(p.b.x, p.b.z);
        const from = { x: p.b.x, y: gy + p.h, z: p.b.z };
        shoot(from, body.x, body.y + 1.25, body.z, 0.03 + p.d / 2600);
      }
      // and at the host before the walls: men of the besieging House the zone has on its feet
      if (place.siege && env.zone) {
        let M: ReturnType<typeof militaryContext> | null = null;
        try { M = militaryContext(sim); } catch { M = null; }
        const rec = M?.data.sieges.find((x) => x.settlement === s.id);
        const army = rec ? M?.army(rec.army) : undefined;
        if (army) {
          const ours = new Set<PersonId>(army.men);
          const marks = env.zone.agents().filter((a) => a.visible && a.personId !== pid && ours.has(a.personId)
            && posts.some((p) => Math.hypot(p.b.x - a.x, p.b.z - a.z) < REACH && Math.hypot(p.b.x - a.x, p.b.z - a.z) > 9));
          for (let k = 0; k < Math.min(2, marks.length); k++) {
            const a = marks[Math.floor(rng.next() * marks.length)];
            const p = posts[Math.floor(rng.next() * posts.length)];
            const gy = arena.groundY(p.b.x, p.b.z);
            shoot({ x: p.b.x, y: gy + p.h, z: p.b.z }, a.x, a.y + 1.2, a.z, 0.04);
          }
        }
      }
    },
  };
}
