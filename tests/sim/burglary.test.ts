// Locks (docs/INTERIORS.md §Locks): the better the lock, the steadier the hand and the greater the skill it asks for.
import { describe, expect, it } from 'vitest';
import { emptyChest, feel, lockGrade, noticeRange, pickSeconds, skillNeeded, yields, type LockGrade } from '../../src/sim/burglary';
import type { Household } from '../../src/sim/state';
import { MiniLogic, miniKindOf } from '../../src/ui/hud/minigame';

const G = [0, 1, 2, 3, 4] as LockGrade[];

describe('locks', () => {
  it('a beginner opens a plain lock with a good hand, and not with an idle one; the great locks want years of practice', () => {
    expect(yields(0, 0, -1, false)).toBe(true);
    expect(yields(1, 0, -1, false)).toBe(false);
    expect(yields(1, 0, 0.75, false)).toBe(true);
    expect(yields(3, 0, 1, false)).toBe(false);
    expect(yields(4, 8, 1, false)).toBe(false);
    expect(yields(4, 12, 0.85, false)).toBe(true);
  });

  it('the skill named as needed is the least that a perfect hand opens it with', () => {
    for (const thief of [false, true]) for (const g of G) {
      const n = skillNeeded(g, thief);
      expect(yields(g, n, 1, thief)).toBe(true);
      if (n > 0) expect(yields(g, n - 1, 1, thief)).toBe(false);
    }
  });

  it('practice makes it quicker, easier to feel, and harder to notice', () => {
    expect(pickSeconds(3, 10)).toBeLessThan(pickSeconds(3, 0));
    expect(feel(3, 10)).toBe(1);
    expect(noticeRange(true, 10, false)).toBeLessThan(noticeRange(true, 0, false));
    expect(noticeRange(false, 0, false)).toBeGreaterThan(noticeRange(true, 0, false));
  });

  it('great houses have the better locks', () => {
    expect(lockGrade({ kind: 'hovel', level: 1 })).toBe(0);
    expect(lockGrade({ kind: 'townhouse', level: 1 })).toBeGreaterThan(lockGrade({ kind: 'cottage', level: 1 }));
    expect(lockGrade({ kind: 'palace', level: 1 })).toBe(4);
  });

  it('what is taken from the chest is gone from the household, and no more than it had', () => {
    const hh = { purse: 40, stores: { candle: 3, wheat: 20, cloth: 1 } } as unknown as Household;
    const got = emptyChest(hh, 1, () => 0.5);
    expect(got.pence).toBeGreaterThan(0);
    expect(hh.purse + got.pence).toBe(40);
    for (const g of got.goods) expect(['candle', 'cloth']).toContain(g.key);
    expect(hh.stores.candle).toBeGreaterThanOrEqual(0);
    expect(emptyChest(undefined, 4, () => 0.5)).toEqual({ pence: 0, goods: [] });
  });

  it('it is played: the pins of a better lock are narrower', () => {
    expect(miniKindOf('door.pick.2', 'work_lift')).toBe('lock');
    const a = new MiniLogic('lock', 3, 1, 0), b = new MiniLogic('lock', 3, 1, 4);
    expect(b.half).toBeLessThan(a.half);
    a.needle = a.band;
    expect(a.press('J')[0]).toEqual({ score: 1, word: 'It sets' });
  });
});
