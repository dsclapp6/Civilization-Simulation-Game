// Under the castles (docs/INTERIORS.md §Below, §Taken): down the stair, past the keepers, the keys, the people in the cells who become
// his men; and the other side of the bars: his arms gone, the ways of getting the door open, the chest, and up into the air again.
import { describe, expect, it } from 'vitest';
import { installAgents } from '../../../src/agents';
import { dungeonPlan, sewerPlan } from '../../../src/assets/interiors/below';
import { findPath } from '../../../src/agents/indoorPath';
import { installCombat } from '../../../src/combat';
import { installPlayer } from '../../../src/player';
import { installEconomy } from '../../../src/sim/economy';
import { installHero } from '../../../src/sim/hero';
import * as TC from '../../../src/sim/hero/turncoat';
import { CHAPTERS } from '../../../src/sim/hero/script';
import { lean, turnAt, type TurnKind } from '../../../src/sim/hero/turns';
import { installSocial } from '../../../src/sim/social';
import { installPolitics } from '../../../src/sim/politics';
import { installTerritory } from '../../../src/sim/territory';
import type { ActionOption } from '../../../src/sim/actions';
import { newSim } from '../helpers';

const BASE = 32_000_000_000;

function rig(seed = 'below-1', lords = false) {
  const sim = newSim({ preset: 'small', seed, start: 'hero' });
  const social = installSocial(sim);
  const economy = installEconomy(sim, { social });
  if (lords) { installPolitics(sim, { economy, social }); installTerritory(sim, { economy, social }); }
  const zone = installAgents(sim, { economy, social });
  const player = installPlayer(sim, { zone, economy, social });
  const combat = installCombat(sim, { economy, social, zone, player });
  const hero = installHero(sim, { economy, social, zone, player });
  sim.step(0.05);
  const me = sim.state.run.playerId, below = sim.services.below!;
  const s = sim.world.settlements.find((q) => (sim.state.buildingsAt.get(q.id) ?? []).some((b) => b.kind === 'palace' || b.kind === 'keep_stone'))!;
  const save = () => hero.save()!;
  const run = (seconds: number, stop?: () => boolean): void => { for (let t = 0; t < seconds && !stop?.(); t += 0.05) sim.step(0.05); };
  const opts = (code: number): ActionOption[] => sim.actions.list(me, { kind: 'item', id: BASE + code });
  /** Does a thing at once, as if he stood by it. */
  const act = (code: number, id: string) => {
    const o = opts(code).find((x) => x.id === id);
    expect(o, `${id} on ${code}`).toBeTruthy();
    expect(o!.enabled, o!.reason).toBe(true);
    const r = sim.actions.start(me, o!);
    run(o!.seconds + 0.2);
    return r;
  };
  const at = (mark: string): void => {
    const l = zone.below!, m = l.plan.marks![mark], w = zone.nav.interiors.toWorld(l, m.x, m.z, { x: 0, z: 0 });
    player.placeAt(w.x, w.z, m.yaw + l.rot, l.y + m.y);
    sim.step(0.05);
  };
  /** The calendar put on to the start of a turn of the watch of this kind under a building. */
  const turn = (bid: number, kind: TurnKind): void => { let d = sim.absDay; for (let k = 0; k < 400; k++) { const t = turnAt(bid, d); if (t.kind === kind) { sim.state.clock.absDay = t.from + 0.002; return; } d = t.until + 1e-4; } throw new Error(`no ${kind}`); };
  return { sim, zone, player, combat, hero, me, below, s, save, run, opts, act, at, turn };
}

describe('the plans under the ground', () => {
  it('every named place of a dungeon and of the sewer can be walked to from its way in', () => {
    for (const [plan, from] of [[dungeonPlan(true), 'up'], [dungeonPlan(false), 'up'], [sewerPlan(), 'mouth']] as const) {
      const a = plan.marks![from];
      for (const [name, m] of Object.entries(plan.marks!)) {
        if (name.startsWith('bed')) continue; // (one lies down on it)
        const way = findPath(plan, a, m);
        expect(way, `${plan.key}: ${from} → ${name}`).toBeTruthy();
        const end = way![way!.length - 1];
        expect(Math.hypot(end.x - m.x, end.z - m.z), `${plan.key}: ${name}`).toBeLessThan(0.7);
      }
    }
  });
});

describe('down in a dungeon', () => {
  it('he stands on its stair, the country above is still, its keepers and prisoners are there; and up again', () => {
    const r = rig();
    expect(r.s, 'a castle').toBeTruthy();
    expect(r.below.enter('dungeon', r.s.id)).toEqual({ ok: true });
    r.run(0.5);
    const l = r.zone.below!, b = r.player.body()!;
    expect(l).toBeTruthy();
    expect(b.y - l.y).toBeGreaterThan(2.5);
    const g = Object.values(r.save().below!.gaols)[0];
    expect(g.men.length).toBeGreaterThanOrEqual(2);
    for (const id of g.men) expect(r.zone.agent(id), 'a keeper').toBeTruthy();
    expect(g.held.filter((id) => id).length).toBeGreaterThanOrEqual(2);
    for (const id of g.held) if (id) expect(r.zone.agent(id), 'a prisoner').toBeTruthy();
    // nobody else is there, and he does not fall through the floor
    expect(r.zone.agents().length).toBe(g.men.length + g.held.filter((id) => id).length);
    expect(r.below.leave()).toBe(true);
    r.run(0.5);
    expect(r.zone.below).toBeNull();
    expect(Math.abs(r.player.body()!.y - r.sim.world.heightAt(r.player.body()!.x, r.player.body()!.z))).toBeLessThan(2.5);
  });

  it('the bars hold until there is a key; the one behind them follows whoever opens', () => {
    const r = rig();
    r.below.enter('dungeon', r.s.id);
    r.run(0.2);
    const g = Object.values(r.save().below!.gaols)[0];
    const i = g.held.findIndex((id) => id > 0), who = g.held[i];
    expect(r.below.barred(i)).not.toBe('');
    expect(r.below.barred(r.zone.below!.plan.main)).not.toBe('');
    g.roused = true;
    r.sim.services.combat!.engage = () => 0; // nobody minds him in this test
    r.act(20, 'below.keys');
    expect(g.keys).toBe(true);
    const before = r.save().retinue?.length ?? 0;
    r.act(i, 'below.free');
    expect(r.save().retinue).toContain(who);
    expect(r.save().retinue!.length).toBe(before + 1);
    expect(r.below.barred(i)).toBe('');
    // he comes along behind
    r.at('beat1');
    r.run(18);
    const a = r.zone.agent(who)!, b = r.player.body()!;
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(6);
    // the vault: a weapon of a kind he had not
    const bag = r.save().bag.length;
    r.act(24, 'below.arms');
    expect(r.save().bag.length).toBeGreaterThan(bag);
    // and up, with him
    r.at('up');
    r.act(22, 'below.leave');
    r.run(0.5);
    expect(r.zone.agent(who), 'he came up too').toBeTruthy();
  });

  it('keepers who see him come at him, round corners and all, and the gaoler\'s keys are won with the fight', () => {
    const r = rig('below-2');
    r.below.enter('dungeon', r.s.id);
    const g = Object.values(r.save().below!.gaols)[0];
    g.roused = true;
    // (a match for them: the first blow is not to be the last)
    r.hero.debug.xp(60_000);
    for (const id of g.men) { const q = r.sim.state.persons.get(id)!; q.lvl = 1; q.skills.melee = 100; }
    r.at('beat1');
    r.run(20, () => r.combat.isFighting(r.me));
    expect(r.combat.isFighting(r.me)).toBe(true);
    // the rest hear it, and get to him from the guardroom
    const near = (id: number): number => { const f = r.combat.arena.fighterOf(id), b = r.player.body()!; return f ? Math.hypot(f.x - b.x, f.z - b.z) : 99; };
    const p = r.sim.state.persons.get(r.me)!;
    r.run(16, () => { p.health.hp = 1; r.combat.mend?.(r.me); return g.men.every((id) => near(id) < 4.5); });
    for (const id of g.men) expect(near(id), 'a keeper by his side').toBeLessThan(4.5);
  });
});

describe('taken', () => {
  it('he wakes behind the bars with nothing; the nail, the lock, the chest, and the stair', () => {
    const r = rig('below-3');
    const d = r.save(), arms = { ...d.equip }, bag = d.bag.length, me = r.sim.state.persons.get(r.me)!;
    me.money = 200;
    expect(Object.keys(arms).length).toBeGreaterThan(0);
    expect(r.hero.debug.capture(r.s.id)).toBe(true);
    r.run(0.3);
    expect(d.bag).toHaveLength(0);
    expect(me.money).toBe(0);
    expect(me.might!.kit!.weapon).toBe('fists');
    // where they lie is marked from the first moment
    expect(r.below.gear?.()).toMatchObject({ label: 'Your gear', here: true });
    expect(r.below.meeting()?.key).toBe('wake');
    r.below.answer('up');
    expect(r.below.meeting()).toBeNull();
    expect(r.below.barred(0)).not.toBe('');
    // the one next door
    r.act(29, 'below.next');
    r.below.answer('who'); r.below.answer('way'); r.below.answer('leave');
    expect(d.below!.bound!.told).toEqual({ gaoler: true, way: true });
    for (let k = 0; k < 30 && !d.below!.bound!.nail; k++) r.act(26, 'below.stone');
    expect(d.below!.bound!.nail).toBe(true);
    for (let k = 0; k < 30 && !d.below!.bound!.loose; k++) r.act(28, 'below.nail');
    expect(d.below!.bound!.loose).toBe(true);
    // he will not go without his arms
    expect(r.opts(22).find((o) => o.id === 'below.leave')!.enabled).toBe(false);
    r.act(21, 'below.gear');
    expect(d.equip).toEqual(arms);
    expect(r.below.gear?.()).toBeNull();
    expect(r.sim.state.persons.get(r.me)!.flags.cell).toBeUndefined();
    expect(d.bag).toHaveLength(bag);
    expect(me.money).toBe(200);
    const f = r.combat.fightOf?.(r.me);
    if (f) r.combat.disperse?.(f);
    expect(r.below.leave()).toBe(true);
    expect(d.below!.bound).toBeUndefined();
    expect(d.below!.escapes).toBe(1);
  });

  it('the gaoler comes when he is called, and may be talked into the cell, or to sleep', () => {
    const got = new Set<string>();
    for (let k = 0; k < 6 && got.size < 3; k++) {
      const r = rig(`below-g${k}`);
      r.hero.debug.capture(r.s.id);
      r.run(0.3);
      r.below.answer('up');
      const b = r.save().below!.bound!, g = r.save().below!.gaols[b.bid];
      b.told = { gaoler: true };
      r.save().renown = 160;
      const trick = (['fever', 'dice', 'gold'] as const)[k % 3];
      r.turn(b.bid, 'full'); b.fed = Math.floor(r.sim.absDay) * 2 + ((r.sim.absDay % 1) >= 0.5 ? 1 : 0);
      r.run(0.5);
      r.act(28, 'below.call');
      r.run(14, () => r.below.meeting() !== null);
      expect(r.below.meeting()?.title).toBe('The gaoler');
      const a = r.below.answer(trick);
      if (!a.ok) { expect(b.tries[trick]).toBe(1); expect(g.open & 1).toBe(0); continue; }
      got.add(trick);
      if (trick === 'gold') { expect(g.open & 1).toBe(1); expect(b.owes).toBeGreaterThan(0); }
      if (trick === 'dice') { r.act(27, 'below.belt'); expect(g.keys).toBe(true); r.act(28, 'below.turn'); expect(b.loose).toBe(true); }
      if (trick === 'fever') {
        const jump = (): ActionOption | undefined => r.sim.actions.list(r.me, { kind: 'person', id: g.men[0] }).find((o) => o.id === 'below.jump');
        r.run(12, () => !!jump());
        expect(jump(), 'he bends over the sick man').toBeTruthy();
        const ga = r.zone.agent(g.men[0])!, cell = r.zone.below!.plan.marks!.cell0;
        const w = r.zone.nav.interiors.toWorld(r.zone.below!, cell.x, cell.z, { x: 0, z: 0 });
        expect(Math.hypot(ga.x - w.x, ga.z - w.z), 'he came in').toBeLessThan(2);
        r.sim.actions.start(r.me, jump()!);
        r.run(1);
        expect(r.combat.isFighting(r.me)).toBe(true);
      }
    }
    expect(got.size).toBeGreaterThan(0);
  });

  it('beaten on the way out he is put back, and nothing is lost', () => {
    const r = rig('below-4'), d = r.save(), bag = d.bag.length, arms = { ...d.equip };
    r.hero.debug.capture(r.s.id);
    r.run(0.3);
    r.below.answer('up');
    const b = d.below!.bound!, g = d.below!.gaols[b.bid];
    g.open |= 1; b.loose = true; g.keys = true;
    r.act(21, 'below.gear');
    r.hero.debug.fall();
    r.run(0.3);
    expect(d.below!.bound!.loose).toBe(false);
    expect(d.below!.bound!.got).toBe(false);
    expect(d.bag).toHaveLength(0);
    expect(d.below!.bound!.kept.bag).toHaveLength(bag);
    expect(d.below!.bound!.kept.equip).toEqual(arms);
    expect(r.sim.state.persons.get(r.me)!.flags.cell).toBe(true);
    expect(r.below.barred(0)).not.toBe('');
  });
});

describe('the watch and its gaps', () => {
  it('no two days are alike, there is always a gap before long, and the gaps are of every kind', () => {
    const seen = new Set<string>();
    for (let place = 1; place < 6; place++) {
      let run = 0;
      for (let n = 0; n < 200; n++) { const t = turnAt(place, n / 8 + 0.01); expect(t.n).toBe(n); seen.add(t.kind); run = lean(t.kind) ? 0 : run + 1; expect(run).toBeLessThan(4); }
    }
    expect(seen.size).toBe(6);
  });

  const caged = (seed: string) => {
    const r = rig(seed), d = r.save();
    r.hero.debug.capture(r.s.id); r.run(0.3); r.below.answer('up');
    const b = d.below!.bound!, g = d.below!.gaols[b.bid];
    b.fed = 1e9;
    return { ...r, d, b, g };
  };

  it('each turn puts them where it says: gone up, over their dice, asleep, asleep against his bars', () => {
    const r = caged('below-t1'), here = () => r.g.men.filter((id) => r.zone.agent(id)).length;
    r.turn(r.b.bid, 'full'); r.run(1);
    expect(here()).toBe(r.g.men.length);
    r.turn(r.b.bid, 'thin'); r.run(1);
    expect(here()).toBeLessThan(r.g.men.length);
    r.turn(r.b.bid, 'near'); r.run(1);
    expect(r.opts(27).some((o) => o.id === 'below.belt')).toBe(true);
    r.act(27, 'below.belt');
    expect(r.g.keys).toBe(true);
    // he wakes when it is over, and wants them back
    r.turn(r.b.bid, 'full'); r.run(1);
    expect(r.g.keys).toBe(false);
    expect(here()).toBe(r.g.men.length);
  });

  it('asleep on his straw he wakes for a gap in the watch, and otherwise when he said', () => {
    const r = caged('below-t2');
    r.turn(r.b.bid, 'full'); r.run(0.5);
    const next = turnAt(r.b.bid, turnAt(r.b.bid, r.sim.absDay).until + 0.001);
    r.b.told = { quiet: lean(next.kind) ? next.n : undefined };
    const from = r.sim.absDay;
    r.act(35, 'below.bed');
    expect(r.below.meeting()?.key).toBe('sleep');
    r.below.answer('h8');
    expect(r.sim.clock.skip?.kind).toBe('sleep');
    for (let k = 0; k < 400 && r.sim.clock.skip; k++) r.sim.step(0.05);
    const h = (r.sim.absDay - from) * 24;
    if (lean(next.kind)) expect(h).toBeLessThan(4.2);
    r.turn(r.b.bid, 'thin'); r.run(0.5);
    const f2 = r.sim.absDay;
    r.act(35, 'below.bed'); r.below.answer('h1');
    for (let k = 0; k < 400 && r.sim.clock.skip; k++) r.sim.step(0.05);
    expect((r.sim.absDay - f2) * 24).toBeCloseTo(1, 1);
  });

  it('what is said through the wall changes, and what is told of the watch is true', () => {
    const r = caged('below-t3');
    const heard = new Set<string>(), lines = new Set<string>();
    for (let k = 0; k < 5; k++) {
      r.act(29, 'below.next');
      heard.add(r.below.meeting()!.line);
      for (const q of ['who', 'way', 'why', 'news']) { r.below.answer(q); lines.add(r.below.meeting()!.line); }
      r.below.answer('leave');
    }
    expect(heard.size).toBeGreaterThanOrEqual(4);
    expect(lines.size).toBeGreaterThanOrEqual(14);
    for (const l of [...heard, ...lines]) expect(l).not.toMatch(/[{}]/);
    r.turn(r.b.bid, 'full'); r.run(0.5);
    r.act(29, 'below.next'); r.below.answer('when');
    expect(r.b.told!.quiet).toBeGreaterThan(r.sim.absDay * 8 - 1);
    expect(lean(turnAt(r.b.bid, r.b.told!.quiet! / 8 + 0.01).kind)).toBe(true);
  });
});

describe('through the loose stone', () => {
  const out = (seed: string) => {
    const r = rig(seed), d = r.save();
    const me = r.sim.state.persons.get(r.me)!, arms = { ...d.equip }, bag = d.bag.length;
    me.money = 150;
    r.hero.debug.capture(r.s.id); r.run(0.3); r.below.answer('up');
    const b = d.below!.bound!, g = d.below!.gaols[b.bid];
    b.fed = 1e9;
    r.turn(b.bid, 'thin'); r.run(0.5);
    r.at('stone');
    for (let k = 0; k < 40 && !g.hole; k++) r.act(26, 'below.stone');
    expect(r.below.holed!()).toBe(true);
    r.act(26, 'below.crawl');
    r.run(0.2);
    return { ...r, d, me2: me, b, g, arms, bag };
  };

  it('he is behind the cells, with the door still locked; along it to the ditch, in his shirt, and later back for his arms', () => {
    const r = out('below-h1');
    expect(r.g.open & 1).toBe(0);
    expect(r.b.loose).toBe(true);
    expect(r.zone.nav.walkable(r.player.body()!.x, r.player.body()!.z)).toBe(true);
    // back through it: he never left
    r.act(36, 'below.crawl'); r.run(0.3);
    expect(r.b.loose).toBe(false);
    r.act(26, 'below.crawl'); r.run(0.2);
    r.at('ditch');
    expect(r.below.near(r.player.body()!.x, r.player.body()!.z, 2).map((t) => t.label)).toContain('Daylight, and nettles');
    r.act(38, 'below.leave'); r.run(0.6);
    expect(r.below.inside()).toBeNull();
    expect(r.d.below!.bound).toBeUndefined();
    expect(r.d.equip).toEqual({});
    expect(r.me2.money).toBe(0);
    expect(r.d.below!.stash![r.b.bid].kept.bag).toHaveLength(r.bag);
    // the mark stands at the way down to them
    expect(r.below.gear?.()).toMatchObject({ here: false, label: 'Your gear, down in the guardroom' });
    // the way he came is there, and leads back
    const w = r.below.near(r.player.body()!.x, r.player.body()!.z, 6).find((t) => t.label === 'The old drain you came out by')!;
    expect(w).toBeTruthy();
    const o = r.sim.actions.list(r.me, { kind: 'item', id: w.id }).find((x) => x.id === 'below.down')!;
    r.sim.actions.start(r.me, o); r.run(o.seconds + 0.3);
    expect(r.below.inside()?.kind).toBe('dungeon');
    r.act(21, 'below.mine');
    expect(r.d.equip).toEqual(r.arms);
    expect(r.d.bag).toHaveLength(r.bag);
    expect(r.me2.money).toBe(150);
    expect(r.d.below!.stash).toBeUndefined();
  });

  it('or by the grating into the gallery', () => {
    const r = out('below-h2');
    r.at('gap');
    expect(r.below.barred(r.zone.below!.plan.doors.length - 2)).not.toBe('');
    r.act(37, 'below.gap');
    expect(r.below.barred(r.zone.below!.plan.doors.length - 2)).toBe('');
    r.run(1);
    const m = r.zone.below!.plan.marks!.gapIn, w = r.zone.nav.interiors.toWorld(r.zone.below!, m.x, m.z, { x: 0, z: 0 }), b = r.player.body()!;
    const q = r.zone.nav.move(b.x, b.z, w.x - b.x, w.z - b.z, 0.3, { x: 0, z: 0, blocked: false, wading: false } as never);
    expect(Math.hypot(q.x - w.x, q.z - w.z)).toBeLessThan(0.4);
  });

  it('at home they find him something to stand up in', () => {
    const r = out('below-h3');
    r.at('ditch'); r.act(38, 'below.leave'); r.run(0.6);
    const h = r.sim.world.settlements[r.d.home];
    r.player.placeAt(h.x + 6, h.z + 6, 0);
    r.run(2.5);
    expect(r.d.equip.main).toBeDefined();
    expect(r.me2.flags.cell).toBeUndefined();
  });
});

describe('the sewer', () => {
  const city = (r: ReturnType<typeof rig>) => r.sim.world.settlements.find((q) => q.kind === 'city' && q.walls?.length)!;

  it('its gratings lie one outside the wall and one within; the toll paid, the bars open and the street is over his head', () => {
    const r = rig('below-5'), c = city(r);
    expect(c, 'a walled city').toBeTruthy();
    r.player.placeAt(c.x, c.z, 0);
    r.sim.step(0.05);
    expect(r.below.enter('sewer', c.id)).toEqual({ ok: true });
    r.run(0.3);
    const me = r.sim.state.persons.get(r.me)!;
    me.money = 5000;
    r.at('camp0');
    r.run(0.6);
    expect(r.below.meeting()?.key).toMatch(/^rats/);
    expect(r.below.answer('pay').ok).toBe(true);
    expect(me.money).toBeLessThan(5000);
    expect(Object.values(r.save().below!.sewers)[0]).toMatchObject({ paid: true, grate: true });
    r.at('up');
    r.act(31, 'below.leave');
    r.run(0.3);
    expect(r.zone.below).toBeNull();
    const b = r.player.body()!, d = (x: number, z: number): number => Math.hypot(x - c.x, z - c.z);
    // inside the ring
    const wall = Math.max(...c.walls!.map((q) => d(q.x, q.z)));
    expect(d(b.x, b.z)).toBeLessThan(wall);
    expect(r.zone.nav.walkable(b.x, b.z)).toBe(true);
  });

  it('they may be fought instead', () => {
    const r = rig('below-6'), c = city(r);
    r.player.placeAt(c.x, c.z, 0);
    r.sim.step(0.05);
    r.below.enter('sewer', c.id);
    r.run(0.3);
    r.at('camp0');
    r.run(0.6);
    r.below.answer('fight');
    r.run(1);
    expect(r.combat.isFighting(r.me)).toBe(true);
  });
});

describe('the sunken lane', () => {
  it('however well he fights he is carried off, and the tale goes on when he is out with his arms', () => {
    const r = rig('below-8'), d = r.save();
    r.hero.debug.xp(200_000);
    const S = d.story!;
    S.scenes.length = 0;
    S.ch = CHAPTERS.findIndex((c) => c.id === 'taken'); S.chId = 'taken'; S.step = 1;
    const me = r.sim.state.persons.get(r.me)!;
    r.hero.view();
    r.run(1.2);
    const at = S.spots.lane;
    expect(at, 'the lane is on the map').toBeTruthy();
    r.player.placeAt(at.x + 12, at.z, 0);
    r.run(6, () => r.combat.isFighting(r.me));
    expect(r.combat.isFighting(r.me)).toBe(true);
    expect(r.combat.arena.fights.values().next().value).toBeTruthy();
    // he holds out: they have him all the same
    r.run(70, () => { if (!d.below?.bound) { me.health.hp = 1; r.combat.mend?.(r.me); } return !!d.below?.bound; });
    expect(d.below?.bound?.why).toBe('ambush');
    expect(r.zone.below).toBeTruthy();
    r.run(1.5);
    expect(S.step).toBe(2);
    r.below.answer('up');
    // out, with everything
    const b = d.below!.bound!;
    b.loose = true; r.below.leave();
    r.run(1.5);
    expect(d.below!.bound).toBeUndefined();
    expect(S.step).toBe(3);
    expect(S.scenes).toContain('laneOut');
  });
});

describe('kept with the game', () => {
  it('a save made in the cell is woken from in the cell', () => {
    const r = rig('below-7');
    r.hero.debug.capture(r.s.id);
    r.run(0.3);
    r.below.answer('up');
    const kept = JSON.parse(JSON.stringify(r.save().below)) as { bound: { kept: { bag: unknown[] } }; at: { kind: string } };
    expect(kept.at.kind).toBe('dungeon');
    // the world is laid out anew round him, as when a game is loaded: he is still where he was
    r.zone.comeUp();
    r.sim.step(0.05); r.run(0.6);
    expect(r.zone.below).toBeTruthy();
    expect(r.below.barred(0)).not.toBe('');
    expect(kept.bound.kept.bag.length).toBeGreaterThan(0);
  });
});

const held = (seed: string) => {
  const r = rig(seed, true), d = r.save(), me = r.sim.state.persons.get(r.me)!;
  // a castle, and he sworn to another lord than the one who holds it
  const s = r.s, holder = r.sim.services.territory!.ownerOf!(s.id)!.lord;
  const other = [...r.sim.state.titles.values()].map((t) => r.sim.state.persons.get(t.holder)).find((p) => p && !p.death && p.id !== holder && p.id !== r.me && p.settlement !== s.id)!;
  expect(other, 'another lord').toBeTruthy();
  d.liege = other.id; d.home = other.settlement; d.story!.places.seat = other.settlement;
  const take = (money: number) => { me.money = money; expect(r.hero.debug.capture(s.id)).toBe(true); r.run(0.6); r.below.answer('up'); };
  const call = () => { r.act(28, 'below.call'); r.run(14, () => r.below.meeting()?.title === 'The gaoler'); r.below.answer('terms'); return r.below.meeting()!; };
  return { ...r, d, m: me, castle: s, take, call };
};
/** Sworn out of the cell, and into irons. */
const bonded = (gift: number) => {
  const r = held('below-r1');
  r.take(3); const arms = { ...r.d.below!.bound!.kept.equip };
  r.call();
  r.below.answer('oath');
  expect(r.below.meeting()!.title).toBe('An oath');
  r.below.answer('swear'); r.run(0.5);
  expect(r.below.inside()).toBeNull();
  const bond = r.d.bond!; bond.gift = gift;
  const BOND = 900_000_000;
  /** One whole task, walked to and worked. */
  const task = (): void => {
    const n = bond.done;
    r.run(0.4);
    const title = `task ${n + 1}`;
    for (let k = 0; k < 8 && bond.done === n; k++) {
      const s = bond.job!.spots[bond.job!.step];
      r.player.placeAt(s.x, s.z, s.yaw); r.run(0.2);
      const id = 30_000_000_000 + BOND + bond.job!.step, o = r.sim.actions.list(r.me, { kind: 'item', id }).find((q) => q.id === 'bond.work');
      expect(o, `${title}: step ${bond.job!.step}`).toBeTruthy();
      expect(r.below.near(s.x, s.z, 3).some((q) => q.id === id)).toBe(true);
      r.sim.actions.start(r.me, o!); r.run(o!.seconds + 0.2);
    }
    expect(bond.done).toBe(n + 1);
  };
  return { ...r, arms, bond, task };
};

describe('ransom or oath', () => {
  it('a purse that is long enough buys him out by the front door; a short one does not', () => {
    const r = held('below-r1');
    r.take(5000);
    const arms = { ...r.d.below!.bound!.kept.equip }, q = r.call();
    expect(q.title).toBe('What you are worth');
    expect(q.options[0].enabled).toBe(true);
    const liege = r.d.liege;
    r.below.answer('pay'); r.run(0.5);
    expect(r.d.below!.bound).toBeUndefined();
    expect(r.below.inside()).toBeNull();
    expect(r.m.money).toBeLessThan(5000); expect(r.m.money).toBeGreaterThan(0);
    expect(r.d.equip).toEqual(arms);
    expect(r.d.liege).toBe(liege);
    expect(r.d.below!.escapes ?? 0).toBe(0);
    const p = held('below-r1'); p.take(3);
    expect(p.call().options[0].enabled).toBe(false);
  });
  it('his oath is worked for first: in rags and irons, ten different tasks, a man at his back; then his arms, another lord, another home', () => {
    const r = bonded(0), S = r.d.story!, old = r.d.liege, oldHome = r.d.home, lord = r.sim.services.territory!.ownerOf!(r.castle.id)!.lord;
    expect(r.d.liege).not.toBe(lord);
    expect(r.m.flags.chained).toBe(true); expect(r.m.flags.cell).toBe(true);
    expect(Object.keys(r.d.equip)).toHaveLength(0);
    r.run(0.5);
    expect(r.zone.agent(r.bond.guard), 'the man at his back').toBeTruthy();
    expect(new Set(r.bond.order).size).toBe(10);
    for (let i = 0; i < 10; i++) r.task();
    r.run(3);
    expect(r.below.meeting()!.title).toBe('Ten');
    r.below.answer('rise'); r.run(0.5);
    expect(r.d.bond).toBeUndefined();
    expect(r.m.flags.chained).toBeUndefined(); expect(r.m.flags.cell).toBeUndefined();
    expect(r.d.equip).toEqual(r.arms);
    expect(r.d.liege).toBe(lord);
    expect(r.d.home).toBe(r.sim.state.persons.get(lord)!.settlement);
    expect(r.d.foes).toContain(old);
    expect(r.d.nemesis).toMatchObject({ lord: old, sid: oldHome });
    expect(r.d.tide!.foes.some((f) => f.lord === old)).toBe(true);
    // the tale is told in the new lord's hall, and the old lord is the rival in it
    expect(S.places.seat).toBe(r.d.home);
    if (S.places.rivalSeat === oldHome) expect(S.cast.rival).toBe(old);
    // and it lasts until he is dead
    r.sim.state.persons.get(old)!.death = { day: r.sim.absDay, cause: 'battle' } as never;
    TC.nemesisTick({ data: () => r.d, sim: r.sim, notify: () => undefined, touch: () => undefined } as never);
    expect(r.d.nemesis).toBeUndefined();
    expect(r.d.tide!.foes.some((f) => f.lord === old)).toBe(false);
  });
});

describe('in irons', () => {
  it('who strays is told three times, and then it is the cell again, with what he had done remembered', () => {
    const r = bonded(0);
    for (let i = 0; i < 3; i++) r.task();
    r.run(0.5);
    const s = r.bond.job!.spots[0], n = r.bond.done;
    r.player.placeAt(s.x, s.z, 0); r.run(0.3);
    r.player.placeAt(s.x + 160, s.z, 0);
    r.run(60, () => !!r.d.below?.bound);
    expect(r.d.bond).toBeUndefined();
    expect(r.d.below!.bound!.why).toBe('ran');
    expect(r.d.below!.bound!.kept.equip).toEqual(r.arms);
    expect(r.d.bonded!.done).toBe(n - 1);
    expect(r.m.flags.chained).toBeUndefined();
    // and sworn once more he goes on from there
    r.run(0.6); r.below.answer('up'); r.call(); r.below.answer('oath'); r.below.answer('swear'); r.run(0.5);
    expect(r.d.bond!.done).toBe(n - 1);
    expect(r.d.bond!.order).toEqual(r.bond.order);
  });
  it('the man at his back can be got the better of: free, in rags, and his arms still under the castle', () => {
    const r = bonded(0), lord = r.bond.lord, bid = r.bond.bid;
    r.run(0.5);
    const g = r.bond.guard, b = r.zone.agent(g)!;
    r.player.placeAt(b.x + 1, b.z, 0);
    const o = r.sim.actions.list(r.me, { kind: 'person', id: g }).find((q) => q.id === 'bond.fight')!;
    expect(o).toBeTruthy();
    r.sim.actions.start(r.me, o); r.run(0.3);
    expect(r.combat.isFighting(g)).toBe(true);
    r.combat.disperse?.(r.combat.fightOf!(r.me));
    r.sim.state.persons.get(g)!.health.hp = 0.05;
    r.run(1.5);
    expect(r.d.bond).toBeUndefined();
    expect(r.d.foes).toContain(lord);
    expect(r.d.below!.stash![bid].kept.equip).toEqual(r.arms);
  });
  it('now and then he is made a present of: a carriage, a city, a sword, another lord', () => {
    const r = bonded(2);
    expect(r.bond.to, 'a city to send him to').toBeGreaterThanOrEqual(0);
    const to = r.sim.world.settlements[r.bond.to!], lord = r.sim.services.territory!.ownerOf!(to.id)!.lord;
    r.task(); r.task();
    r.run(4);
    expect(r.below.meeting()!.title).toBe('A present');
    r.below.answer('go');
    r.run(90, () => r.d.bond?.stage === 'given');
    expect(r.d.bond!.stage).toBe('given');
    const b = r.player.body()!;
    expect(Math.hypot(b.x - to.x, b.z - to.z)).toBeLessThan(to.radius + 220);
    r.run(2);
    expect(r.below.meeting()!.title).toContain(to.name);
    r.below.answer('kneel'); r.run(0.5);
    expect(r.d.bond).toBeUndefined();
    expect(r.d.liege).toBe(lord);
    expect(r.d.equip.main).toBeDefined();
    expect(r.m.flags.chained).toBeUndefined(); expect(r.m.flags.cell).toBeUndefined();
    expect(Object.keys(r.d.below!.stash!)).toHaveLength(1);
  });
});

describe('from under the floor', () => {
  it('the tale sets the errand going when its turn comes, and goes on when the city is taken', () => {
    const r = rig('stroke-a', true), d = r.save(), S = d.story!;
    r.hero.debug.xp(60_000);
    S.scenes.length = 0;
    S.ch = CHAPTERS.findIndex((c) => c.id === 'floorboards'); S.chId = 'floorboards'; S.step = 1;
    r.run(1.5);
    const prize = S.places.prize ?? -1;
    if (prize < 0) { expect(S.step).toBe(2); return; } // (no such city in this land: passed over)
    const t = d.tasks.find((q) => q.ms?.under)!;
    expect(t?.ms?.sid).toBe(prize);
    expect(S.step).toBe(1);
    d.firstCity = prize; t.state = 'done';
    r.run(1.5);
    expect(S.step).toBe(2);
  });
});
