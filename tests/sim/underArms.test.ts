// The courtesies stop in a storm (docs/WAR.md §No courtesies in a storm).
import { describe, expect, it } from 'vitest';
import { SACKED_DAYS, underArms, warAt } from '../../src/sim/military/underArms';

function world(campaign: object | undefined, over: { fighting?: boolean; alert?: string } = {}) {
  return {
    state: { ext: { campaign }, run: { playerId: 7 }, clock: { absDay: 100 } },
    services: { combat: { isFighting: () => !!over.fighting }, military: { alertOf: () => over.alert ?? 'peace' } },
  } as never;
}

describe('under arms', () => {
  it('a man in a host before a place, or in a fight, is asked nothing', () => {
    expect(underArms(world(undefined))).toBe(false);
    expect(underArms(world({ phase: 'before', target: 3 }))).toBe(true);
    expect(underArms(world({ phase: 'storm', target: 3 }))).toBe(true);
    expect(underArms(world({ phase: 'done', target: 3 }))).toBe(false);
    expect(underArms(world(undefined, { fighting: true }))).toBe(true);
  });

  it('a stormed place takes no levy for some days, and another place does', () => {
    const just = world({ phase: 'done', target: 3, stormDay: 99.5 }), long = world({ phase: 'done', target: 3, stormDay: 100 - SACKED_DAYS - 1 });
    expect(warAt(just, 3)).toBe(true);
    expect(warAt(just, 4)).toBe(false);
    expect(warAt(long, 3)).toBe(false);
    expect(warAt(world(undefined, { alert: 'assault' }), 9)).toBe(true);
    expect(warAt(just, -1)).toBe(false);
  });
});
