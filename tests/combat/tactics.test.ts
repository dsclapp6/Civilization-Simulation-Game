// How the two generals fight a battle in the open (combat/tactics.ts; docs/WAR.md §In the field).
import { describe, expect, it } from 'vitest';
import type { Fight } from '../../src/combat/arena';
import { FLANKERS, RESERVE, makePlan, riseNear, runPlan, type Look, type SidePlan } from '../../src/combat/tactics';
import { adultMen, combatRig, setStats, stepFor } from './helpers';

function field(seed: string, n = 20, bows = 6, horse = 4, engines = false) {
  const r = combatRig({ seed });
  const per = n + bows + horse, men = adultMen(r.sim, per * 2, 17, 45);
  men.forEach((p) => { setStats(p, { str: 12, agi: 11, end: 12 }); p.needs.hunger = 1; p.needs.rest = 1; p.rankTier = 2; p.traits = []; });
  const side = (list: typeof men) => {
    list.forEach((p, i) => r.combat.arena.setKitOverride(p.id, i < n ? { weapon: i % 2 ? 'sword' : 'spear', shield: i % 2 ? 'shield' : undefined, armour: ['padded_armour'] } : i < n + bows ? { weapon: 'dagger', ranged: 'longbow', armour: [] } : { weapon: 'sword', armour: ['mail_hauberk'] }));
    return { ids: list.map((p) => p.id), mounted: list.slice(n + bows).map((p) => p.id) };
  };
  const A = side(men.slice(0, per)), B = side(men.slice(per));
  const id = r.combat.engage([{ faction: 'house:1', people: A.ids, mounted: A.mounted }, { faction: 'house:2', people: B.ids, mounted: B.mounted }],
    { at: { x: 600, z: 600 }, reason: 'battle', ...(engines ? { engines: [{ side: 0, x: 600, z: 540, kind: 'mangonel' as const }] } : {}) } as never);
  const fight = r.combat.arena.fights.get(id)!;
  fight.cmd!.rebuild();
  return { r, a: r.combat.arena, fight, per };
}
const look = (f: Fight, s: number): Look => {
  const mine = f.sides[s].members, foe = f.sides[1 - s].members, mid = (l: typeof mine) => [l.reduce((t, m) => t + m.x, 0) / l.length, l.reduce((t, m) => t + m.z, 0) / l.length];
  const [cx, cz] = mid(mine), [ex, ez] = mid(foe), d = Math.hypot(ex - cx, ez - cz);
  return { cx, cz, ex, ez, dirX: (ex - cx) / d, dirZ: (ez - cz) / d, d, n: mine.length, theirs: foe.length, ratio: 1, morale: 0.9 };
};
const blank = (over: Partial<SidePlan>): SidePlan => ({ ploys: new Set(), began: 30, high: null, hand: 1, flank: 'none', reserve: 'none', feint: 'none', feintT: 0, locked: 0, off: false, ...over });

describe('the plan', () => {
  it('archers find a rise on their own side of the field, and never one in the water', () => {
    const L: Look = { cx: 0, cz: 0, ex: 0, ez: 80, dirX: 0, dirZ: 1, d: 80, n: 30, theirs: 30, ratio: 1, morale: 1 };
    const hill = (x: number, z: number) => Math.max(0, 8 - Math.hypot(x - 24, z) * 0.3);
    const p = riseNear(hill, () => false, L)!;
    expect(Math.hypot(p.x - 24, p.z)).toBeLessThan(12);
    expect(riseNear(hill, () => true, L)).toBeNull();
    expect(riseNear(() => 3, () => false, L)).toBeNull();
  });

  it('a handful of men have no plan; a host tells off its parties, and nobody is in two of them', () => {
    const { a, fight } = field('tac-plan');
    expect(makePlan(a, fight, 0, { ...look(fight, 0), n: 6 }).ploys.size).toBe(0);
    const seen = new Set<string>();
    for (let i = 0; i < 12; i++) {
      for (const f of fight.sides[0].members) f.layer = 0;
      fight.cmd!.rebuild();
      const p = makePlan(a, fight, 0, look(fight, 0));
      for (const k of p.ploys) seen.add(k);
      const inParty = fight.cmd!.groups.filter((g) => g.side === 0).reduce((n, g) => n + g.members.length, 0);
      expect(inParty).toBe(fight.sides[0].members.filter((f) => f.active).length);
    }
    for (const k of ['flank', 'reserve', 'feint']) expect(seen.has(k)).toBe(true);
  });

  it('the flank party rides wide of the enemy line before it turns in', () => {
    const { a, fight, r } = field('tac-flank');
    for (const f of fight.sides[0].members) f.layer = f.gk === 2 ? FLANKERS : 0;
    fight.plans = [blank({ flank: 'wait' }), blank({})];
    fight.cmd!.rebuild();
    const L0 = look(fight, 0);
    let wide = 0;
    for (let i = 0; i < 40; i++) {
      stepFor(r.sim, 0.5);
      for (const f of fight.sides[0].members) if (f.layer === FLANKERS && f.active) wide = Math.max(wide, Math.abs((f.x - L0.cx) * L0.dirZ - (f.z - L0.cz) * L0.dirX));
    }
    expect(fight.plans[0].flank).not.toBe('wait');
    expect(wide).toBeGreaterThan(20);
    expect(a.fighters.length).toBeGreaterThan(0);
  });

  it('the reserve waits behind the line, and goes in when the line bends', () => {
    const { a, fight } = field('tac-reserve');
    fight.sides[0].members.filter((f) => f.gk === 0).slice(0, 5).forEach((f) => { f.layer = RESERVE; });
    fight.cmd!.rebuild();
    const plan = blank({ reserve: 'wait' }), mine = () => fight.cmd!.groups.filter((g) => g.side === 0 && g.count > 0);
    runPlan(a, fight, 0, plan, look(fight, 0), mine(), 0.5);
    const g = fight.cmd!.find(0, RESERVE, 0)!;
    expect(g.order).toBe('hold');
    for (const m of mine()) if (m.layer === 0) m.morale = 0.3;
    runPlan(a, fight, 0, plan, look(fight, 0), mine(), 0.5);
    expect(plan.reserve).toBe('in');
    expect(g.order).toBe('charge');
  });

  it('the feint gives ground at a run, then turns on whoever ran after it', () => {
    const { a, fight } = field('tac-feint');
    const plan = blank({ feint: 'wait', locked: 8 }), mine = () => fight.cmd!.groups.filter((g) => g.side === 0 && g.count > 0);
    const g = fight.cmd!.find(0, 0, 0)!;
    runPlan(a, fight, 0, plan, look(fight, 0), mine(), 0.5);
    expect(plan.feint).toBe('back'); expect(g.order).toBe('move');
    runPlan(a, fight, 0, plan, look(fight, 0), mine(), 9);
    expect(plan.feint).toBe('done'); expect(g.order).toBe('charge'); expect(g.haste).toBeUndefined();
  });

  it('half of it gone and outnumbered, a side draws off in order', () => {
    const { a, fight } = field('tac-off');
    const plan = blank({}), mine = fight.cmd!.groups.filter((g) => g.side === 0 && g.count > 0);
    runPlan(a, fight, 0, plan, { ...look(fight, 0), n: 12, ratio: 0.4 }, mine, 0.5);
    expect(plan.off).toBe(true);
    for (const g of mine) if (g.gk !== 1) expect(g.order).toBe('retreat');
  });

  it('engines come to the field too: a crew serves them and they throw', () => {
    const { r, fight } = field('tac-engine', 14, 4, 0, true);
    expect(fight.field).toBeTruthy();
    const L = look(fight, 0), w = fight.field!.works[0];
    w.x = L.cx - L.dirX * 26; w.z = L.cz - L.dirZ * 26;
    for (let i = 0; i < 60 && !fight.field!.engines.thrown; i++) stepFor(r.sim, 0.5);
    expect(fight.field!.engines.thrown).toBeGreaterThan(0);
    expect(r.combat.arena.siegeWorkDraws().length).toBe(1);
  });
});
