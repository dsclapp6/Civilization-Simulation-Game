// The shield slung on the back (assets/characters/human/animator.ts): at a walk, a run and a sprint neither the arms nor the heels go through it.
import { describe, expect, it } from 'vitest';
import { Rng } from '../../../src/core/rng';
import type { AnimState, CharacterDrawItem, HeldItem } from '../../../src/core/view';
import { createAnimState, evaluatePose, poseToBones, type AnimContext } from '../../../src/assets/characters/human/animator';
import { setIdentity } from '../../../src/assets/characters/engine/affine';
import { armLook, generateLook } from '../../../src/assets/characters/looks';
import { HB, HUMAN_BONES, humanDims } from '../../../src/assets/characters/human/skeleton';

const look = (() => { const r = new Rng('fp'); const l = generateLook(r, { tier: 4, sex: 'm', age: 30, culture: 'anglo' }); armLook(r, l, 'knight'); return l; })();
const dims = humanDims(look);

/** How far (m) the limb's bones come nearer to the shield's board than a sleeve or a boot is thick; ≤ 0 = clear. */
export function through(anim: AnimState, speed: number, shield: HeldItem): Record<string, number> {
  const st = createAnimState(7, dims), place = new Float32Array(12); setIdentity(place, 0);
  const item: CharacterDrawItem = { id: 1, x: 0, y: 0, z: 0, yaw: 0, look, lookVersion: 1, mainHand: 'none', offHand: 'none', back: 'shield', backShield: shield, carry: 'none', anim, animTime: 0, moveSpeed: speed, highlight: 0 };
  const ctx: AnimContext = { place, saddle: null, stand: null, horsePhase: 0, horseBob: 0, dt: 1 / 60, time: 0 };
  const bones = new Float32Array(HUMAN_BONES * 12);
  const out: Record<string, number> = {};
  const half = shield === 'shield_kite' ? 0.19 : shield === 'shield_heater' ? 0.21 : 0.3, top = shield === 'shield_round' ? 0.2 : 0.2, low = shield === 'shield_kite' ? -0.48 : shield === 'shield_heater' ? -0.39 : -0.4;
  for (let f = 0; f < 240; f++) {
    item.animTime += 1 / 60; ctx.time += 1 / 60; evaluatePose(st, item, ctx); poseToBones(st, item, ctx, bones, 0);
    if (f < 60) continue;
    const W = st.world, B = HB.back * 12;
    for (const [name, a, b, r] of [['armL', HB.uaL, HB.faL, 0.045], ['armR', HB.uaR, HB.faR, 0.045], ['foreL', HB.faL, HB.handL, 0.035], ['foreR', HB.faR, HB.handR, 0.035], ['legL', HB.shL, HB.ftL, 0.05], ['legR', HB.shR, HB.ftR, 0.05]] as const) {
      for (let k = 0; k <= 4; k++) {
        const p = [3, 7, 11].map((i) => W[a * 12 + i] + (W[b * 12 + i] - W[a * 12 + i]) * (k / 4) - W[B + i]);
        const x = p[0] * W[B] + p[1] * W[B + 4] + p[2] * W[B + 8], y = p[0] * W[B + 1] + p[1] * W[B + 5] + p[2] * W[B + 9], z = p[0] * W[B + 2] + p[1] * W[B + 6] + p[2] * W[B + 10];
        if (Math.abs(x) - r > half || y > top || y < low) continue;
        out[name] = Math.max(out[name] ?? -1, -0.055 - z + r);
      }
    }
  }
  return out;
}

describe('the shield on the back', () => {
  for (const s of ['shield_round', 'shield_heater', 'shield_kite'] as const) for (const [a, v] of [['walk', 1.6], ['run', 4.2], ['sprint', 6.5]] as const) {
    it(`${s} at a ${a}`, () => {
      const t = through(a, v, s);
      for (const k in t) expect(t[k], k).toBeLessThanOrEqual(0.005);
    });
  }
});
