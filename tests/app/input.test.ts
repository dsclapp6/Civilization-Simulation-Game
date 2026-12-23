// The input layer's pure parts that the civilization pass added (docs/CIV.md §9): F mounts, X whistles for the horse.
import { describe, expect, it } from 'vitest';
import { InputMapper } from '../../src/app/inputLogic';
import { KEYMAP } from '../../src/player/types';

const keys = (down: string[] = [], pressed: string[] = [], released: string[] = []) => ({
  down: new Set(down), pressed: new Set(pressed), released: new Set(released),
});
const ctx = (riding = false) => ({ cameraYaw: 0, attack: false, block: false, riding });
const F = KEYMAP.input.mount, X = KEYMAP.input.whistle;

describe('the horse: F to mount, X to whistle', () => {
  it('F mounts on the frame it is pressed, and holding it calls nothing', () => {
    const m = new InputMapper();
    expect(m.map(keys([F], [F]), ctx(), 0.016).input.mount).toBe(true);
    for (let i = 0; i < 100; i++) {
      const out = m.map(keys([F]), ctx(), 0.02);
      expect(out.input.mount).toBe(false);
      expect(out.callHorse).toBe(false);
    }
  });

  it('X calls the horse once a press, not while it stays down', () => {
    const m = new InputMapper();
    let n = 0;
    for (let i = 0; i < 40; i++) if (m.map(keys([X], i === 0 ? [X] : []), ctx(), 0.02).callHorse) n++;
    expect(n).toBe(1);
    m.map(keys([], [], [X]), ctx(), 0.02);
    expect(m.map(keys([X], [X]), ctx(), 0.02).callHorse).toBe(true);
    m.clear();
    expect(m.map(keys([X]), ctx(), 0.02).callHorse).toBe(false);
  });
});

describe('first person facing', () => {
  it('passes the first-person flag through to the player input, and clears it', () => {
    const m = new InputMapper();
    expect(m.map(keys(), { ...ctx(), faceCamera: true }, 0.016).input.faceCamera).toBe(true);
    expect(m.map(keys(), ctx(), 0.016).input.faceCamera).toBe(false);
  });
});
