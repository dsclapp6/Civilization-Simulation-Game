// A day's work goes wrong now and then (docs/WORKSHOPS.md §When it goes wrong). The kinds are those of the coroners' rolls: falls from
// scaffolds and ladders, vicious pigs, a stone from the hoist, an axe that glances, a horse that kicks, hot iron, a scythe carelessly swung. Rare:
// one near the player in several days, and seldom worse than a week in bed.
import { hash01, hash3 } from '../../core/math';
import type { ZoneAgent } from '../../agents/types';
import { Prio, type Folk } from './folk';

interface Kind { id: string; ok: (ag: ZoneAgent, label: string) => boolean; weight: number; harm: number; cause: string; sfx: string; fx?: 'dust' | 'chips' | 'sparks' | 'steam'; drop?: number }

const on = (...anims: string[]) => (ag: ZoneAgent): boolean => anims.includes(ag.draw.anim);
const KINDS: readonly Kind[] = [
  { id: 'scaffold', ok: (ag, l) => on('work_hammer', 'work_saw', 'work_lift')(ag) && /frame|roof|wall|scaffold|floor|thatch/i.test(l), weight: 4, harm: 0.34, cause: 'a scaffold board that gave way', sfx: 'creak', fx: 'dust', drop: 2.4 },
  { id: 'stone', ok: (ag, l) => /stone|wall|mason|tower/i.test(l) && on('work_pick', 'work_lift', 'work_hammer')(ag), weight: 2, harm: 0.36, cause: 'a stone that slipped from the hoist', sfx: 'thud', fx: 'dust' },
  { id: 'axe', ok: on('work_axe'), weight: 2.5, harm: 0.26, cause: 'an axe that glanced off the wood', sfx: 'chop', fx: 'chips' },
  { id: 'kick', ok: (_ag, l) => /horse|groom|stable|mare/i.test(l), weight: 2.5, harm: 0.32, cause: 'the kick of a horse', sfx: 'thud', fx: 'dust' },
  { id: 'iron', ok: (ag, l) => on('work_hammer', 'work_pour', 'work_sledge')(ag) && /anvil|forg|smith|pour|cast|iron|hearth/i.test(l), weight: 1.5, harm: 0.16, cause: 'hot iron (a fire burn)', sfx: 'quench', fx: 'sparks' },
  { id: 'blade', ok: on('work_scythe', 'work_sickle'), weight: 1.5, harm: 0.22, cause: 'a blade swung too close in the reaping', sfx: 'swish' },
  { id: 'sow', ok: (_ag, l) => /pig|swine|sow|pannage/i.test(l), weight: 2, harm: 0.24, cause: 'the bite of a sow', sfx: 'thud' },
  { id: 'cart', ok: (ag, l) => ag.draw.anim === 'work_lift' && /cart|haul|load|sack/i.test(l), weight: 1.5, harm: 0.3, cause: 'a load that slid off the cart', sfx: 'crash', fx: 'dust' },
];

/** Seconds between looks, and the chance at each that something happens: about once in twenty minutes of work close by. */
const LOOK = 45, CHANCE = 0.045;

export class Accidents {
  private t = LOOK * 2;
  private n = 0;

  constructor(private readonly folk: Folk) {}

  step(dt: number): void {
    if ((this.t -= dt) > 0) return;
    this.t = LOOK;
    if (hash01(++this.n, Math.floor(this.folk.sim.absDay * 100), 17) < CHANCE) this.happen();
  }

  /** One of them, to somebody at work in sight of the player; the kind, or '' when nobody is at anything dangerous. */
  happen(want?: string): string {
    const folk = this.folk, zone = folk.zone, me = folk.body();
    if (!me || !zone || folk.sim.services.combat?.anyFight?.()) return '';
    const pool: Array<{ ag: ZoneAgent; k: Kind }> = [];
    for (const ag of folk.near(me.x, me.z, 60, 80, Prio.Hurt, (a) => folk.grown(a) && a.speed < 0.1)) {
      if (Math.hypot(ag.x - me.x, ag.z - me.z) < 5) continue;
      const label = zone.whereabouts(ag.personId).label;
      for (const k of KINDS) if ((!want || k.id === want) && k.ok(ag, label)) pool.push({ ag, k });
    }
    const all = pool.reduce((s, q) => s + q.k.weight, 0);
    let r = (hash3(this.n, Math.floor(folk.clock), 5) / 4294967296) * all;
    for (const { ag, k } of pool) {
      if ((r -= k.weight) > 0) continue;
      folk.noise(k.sfx, ag.x, ag.z, 0.8, 50);
      const fx = (zone as { work?: { queue: { add(kind: string, x: number, y: number, z: number, i: number): void } } }).work?.queue;
      if (k.fx) for (let i = 0; i < 3; i++) fx?.add(k.fx, ag.x, ag.y + 0.4 + i * 0.6, ag.z, 0.9);
      folk.strike(ag.personId, k.harm, k.cause, { drop: k.drop });
      return k.id;
    }
    return '';
  }
}
