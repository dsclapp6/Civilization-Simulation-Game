// What the strokes of work throw up (working world pass, docs/WORKSHOPS.md): sparks as the hammer meets the bar, chips off the log,
// stone dust, steam from the slack tub, the glare of poured metal. Told from the phase of the animation the person is playing, so a
// spark flies when the hammer is down. Only near the player; feeds the view's effects like the player's own work does
// (player/steps.ts), and says what is heard (the `noise` event; the UI plays it at its distance). No state of the game is touched.
import type { AnimState, FxEvent } from '../core/view';
import { StepFxQueue } from '../player/steps';
import type { YardFx } from '../sim/workyards';
import type { Agent } from './agent';

/** Effects are made for people this near the focus (m), and sounds for those nearer still. */
const FX_RANGE = 48;
const SOUND_RANGE = 30;

/** When in each clip the tool lands: the clip's length and the moment of contact (assets/characters/human/clips.ts), s. */
const STROKE: Partial<Record<AnimState, readonly [number, number]>> = {
  work_hammer: [0.85, 0.3], work_sledge: [1.7, 0.45], work_axe: [1.4, 0.45], work_saw: [0.9, 0.2], work_pick: [1.5, 0.42], work_hoe: [1.5, 0.45], work_dig: [2.2, 0.5],
  work_rake: [1.7, 0.5], work_pour: [0.42, 0.1], work_grind: [0.3, 0.1], work_bellows: [1.8, 0.7], work_stir: [1.2, 0.3], work_knead: [1.2, 0.5],
  attack_slash: [1.1, 0.46], attack_overhead: [1.1, 0.48], attack_thrust: [0.9, 0.4],
};

export type StrokeSound = 'clank' | 'chop' | 'saw' | 'pick' | 'quench' | 'grind' | 'bellows' | 'thud' | 'dig' | 'fire';

export class WorkFx {
  readonly queue = new StepFxQueue();
  /** The post gives to the blow (combat/dummies.ts). */
  onKnock: ((x: number, z: number, yaw: number, ahead: number) => void) | null = null;

  constructor(private readonly heard: (sfx: StrokeSound, x: number, z: number, gain: number, reach: number) => void) {}

  private sound(a: Agent, sfx: StrokeSound, gain: number): void {
    if (a.distFocus > SOUND_RANGE) return;
    this.heard(sfx, a.x, a.z, gain, SOUND_RANGE);
  }

  private puff(a: Agent, kind: FxEvent['kind'], ahead: number, up: number, intensity: number): void {
    this.queue.add(kind, a.x + Math.sin(a.yaw) * ahead, a.y + up, a.z + Math.cos(a.yaw) * ahead, intensity);
  }

  /** The step of one person at work: did the tool land since the last one? `dt` in animation seconds. */
  at(a: Agent, fx: YardFx | undefined, dt: number): void {
    if (a.distFocus > FX_RANGE) return;
    const d = a.draw;
    const st = STROKE[d.anim];
    if (!st) return;
    const now = d.animTime - st[1], before = now - dt;
    if (Math.floor(now / st[0]) === Math.floor(before / st[0]) || now < 0) return;
    switch (fx) {
      case 'forge': this.puff(a, 'sparks', 0.58, 0.88, d.anim === 'work_sledge' ? 1 : 0.7); this.sound(a, 'clank', d.anim === 'work_sledge' ? 0.9 : 0.7); break;
      case 'cold': this.puff(a, 'sparks', 0.56, 0.75, 0.25); this.sound(a, 'clank', 0.5); break;
      case 'quench': this.puff(a, 'steam', 0.7, 0.75, 0.9); if (d.animTime < 1.6) this.sound(a, 'quench', 0.9); break;
      case 'pour': this.puff(a, 'sparks', 0.66, 0.5, 0.35); if (Math.floor(d.animTime * 2) % 3 === 0) this.puff(a, 'steam', 0.66, 0.55, 0.35); if (d.animTime < 0.6) this.sound(a, 'fire', 0.6); break;
      case 'grind': this.puff(a, 'sparks', 0.5, 1.15, 0.45); if (Math.floor(d.animTime / 0.9) !== Math.floor((d.animTime - 0.3) / 0.9)) this.sound(a, 'grind', 0.5); break;
      case 'coals': this.puff(a, 'sparks', 0.9, 0.9, 0.35); if (d.anim === 'work_bellows') { this.puff(a, 'smoke', 0.9, 1.1, 0.3); this.sound(a, 'bellows', 0.5); } break;
      case 'chips': this.puff(a, 'chips', 0.6, d.anim === 'work_axe' ? 0.5 : 0.8, 0.55); this.sound(a, d.anim === 'work_axe' ? 'chop' : 'saw', d.anim === 'work_axe' ? 0.7 : 0.35); break;
      case 'stone': this.puff(a, 'chips', 0.56, 0.85, 0.45); this.sound(a, 'pick', 0.5); break;
      case 'straw': this.puff(a, 'chaff', 1.1, 0.2, 0.5); break;
      default:
        if (d.anim === 'work_axe') { this.puff(a, 'chips', 0.7, 0.4, 0.5); this.sound(a, 'chop', 0.6); }
        else if (d.anim === 'work_dig' || d.anim === 'work_hoe' || d.anim === 'work_pick') { this.puff(a, 'dust', 0.8, 0.1, 0.35); if (d.anim === 'work_pick') this.sound(a, 'pick', 0.5); }
        else if (d.anim === 'work_rake') this.puff(a, 'chaff', 1.0, 0.1, 0.3);
        else if (d.anim === 'work_hammer') this.sound(a, 'thud', 0.45);
    }
  }

  /** The share goes through the ground: earth thrown out to the right of the plough, the scrape of it and the creak of the wheels. */
  turned(x: number, y: number, z: number, yaw: number, dist: number, roll: number): void {
    if (dist > FX_RANGE) return;
    const rx = -Math.cos(yaw), rz = Math.sin(yaw), fx = Math.sin(yaw), fz = Math.cos(yaw);
    const n = Math.floor(roll * 9);
    this.queue.add('clods', x + rx * 0.5 - fx * (0.5 + (n % 3) * 0.3), y + 0.12, z + rz * 0.5 - fz * (0.5 + (n % 3) * 0.3), 0.8);
    if (dist < SOUND_RANGE && n % 4 === 0) this.heard('dig', x, z, 0.35, SOUND_RANGE);
  }

  /** A practice blow landing on a pell or a shield. */
  knock(a: Agent, dt: number, ahead: number): void {
    if (a.distFocus > FX_RANGE) return;
    const st = STROKE[a.draw.anim];
    if (!st) return;
    const t = a.draw.animTime;
    if (!(t >= st[1] && t - dt < st[1])) return;
    this.puff(a, 'chips', ahead, 1.25, 0.35);
    this.sound(a, 'chop', 0.45);
    this.onKnock?.(a.x, a.z, a.draw.yaw, ahead);
  }
}
