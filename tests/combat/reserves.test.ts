// The rest of both hosts (docs/WAR.md §Fresh men): they come up file by file as men fall, the place is not taken while there are more to come,
// a storm that is spent is beaten off, and a man with a wall before him goes round by the way in.
import { describe, expect, it } from 'vitest';
import { holdStatus } from '../../src/combat/hold';
import { waitingOf } from '../../src/combat/reserves';
import type { SiegeSetup } from '../../src/sim/military/war';
import { adultMen, combatRig, setStats, stepFor } from './helpers';
import { fortify } from './stormHelpers';

const SPEAR = { weapon: 'spear', shield: null, armour: [] as string[] };

function big(seed: string, field: [number, number], behind: [number, number]) {
  const r = combatRig({ seed, preset: 'small' });
  const fort = fortify(r, 'wall');
  const men = adultMen(r.sim, field[0] + field[1] + behind[0] + behind[1], 17, 50);
  men.forEach((p) => { setStats(p, { str: 12, agi: 11, end: 12 }); p.rankTier = 2; p.traits = []; r.combat.arena.setKitOverride(p.id, SPEAR); });
  const ids = men.map((p) => p.id);
  const A = ids.splice(0, field[0]), D = ids.splice(0, field[1]), RA = ids.splice(0, behind[0]), RD = ids.splice(0, behind[1]);
  const camp = { x: fort.cx, z: fort.cz + fort.half + 70 };
  const siege: SiegeSetup = { settlement: fort.sid, attackers: 0, defenders: 1, rams: 1, ladders: 2, engines: 0, camp };
  const came: Array<[number, number]> = [];
  const id = r.combat.engage([{ faction: 'house:1', people: A }, { faction: 'house:2', people: D }],
    { at: camp, reason: 'storm', siege, yieldAllowed: true, reserves: [RA, RD], fielded: (p, side) => { came.push([p, side]); } });
  const arena = r.combat.arena, fight = arena.fights.get(id)!;
  const fell = (side: number, n: number): void => { for (const f of fight.sides[side].members.filter((m) => m.active).slice(0, n)) { arena.env.book.kill(f.person!, 'battle'); arena.markDead(f, null); } };
  return { ...r, fort, A, D, RA, RD, came, id, arena, fight, fell };
}

describe('fresh men', () => {
  it('come up when there is room, on their own side, and are told of; nobody comes while the line is full', () => {
    const t = big('fresh-1', [12, 12], [10, 10]);
    stepFor(t.sim, 9);
    const early = t.came.length;
    expect(early).toBeLessThanOrEqual(8);
    t.fell(1, 9);
    stepFor(t.sim, 12);
    const mine = t.came.filter(([, side]) => side === 1).map(([p]) => p);
    expect(mine.length).toBeGreaterThanOrEqual(5);
    for (const p of mine) expect(t.RD).toContain(p);
    expect(waitingOf(t.fight, 1)).toBe(10 - mine.length);
    for (const p of mine) expect(t.fight.sides[1].members.some((m) => m.personId === p)).toBe(true);
  });

  it('count for the garrison: a place with men still within is not taken when those on the walls are down', () => {
    const t = big('fresh-2', [12, 10], [0, 12]);
    stepFor(t.sim, 1);
    expect(holdStatus(t.fight)!.theirs).toBe(22);
    t.fell(1, 10);
    expect(holdStatus(t.fight)!.down).toBeCloseTo(10 / 22, 2);
    stepFor(t.sim, 1);
    expect(t.fight.ended).toBe(false);
  });

  it('a storm whose men are spent, with nobody behind them, is beaten off', () => {
    const t = big('fresh-3', [16, 14], [8, 4]);
    const out: Array<{ winner: string | null }> = [];
    t.sim.events.on('fightEnded', (e) => { out.push(e as { winner: string | null }); });
    for (let i = 0; i < 40 && !out.length; i++) { t.fell(0, 5); stepFor(t.sim, 2); }
    expect(out[0]?.winner).toBe('house:2');
  });
});
