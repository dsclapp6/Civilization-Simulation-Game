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
  return { sim, zone, player, combat, hero, me, below, s, save, run, opts, act, at };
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
    expect(r.below.meeting()?.key).toBe('wake');
    r.below.answer('up');
    expect(r.below.meeting()).toBeNull();
    expect(r.below.barred(0)).not.toBe('');
    // the one next door
    r.act(29, 'below.next');
    r.below.answer('who'); r.below.answer('way'); r.below.answer('leave');
    expect(d.below!.bound!.told).toEqual({ gaoler: true, way: true });
    for (let k = 0; k < 3; k++) r.act(26, 'below.stone');
    expect(d.below!.bound!.nail).toBe(true);
    for (let k = 0; k < 30 && !d.below!.bound!.loose; k++) r.act(28, 'below.nail');
    expect(d.below!.bound!.loose).toBe(true);
    // he will not go without his arms
    expect(r.opts(22).find((o) => o.id === 'below.leave')!.enabled).toBe(false);
    r.act(21, 'below.gear');
    expect(d.equip).toEqual(arms);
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

describe('ransom or oath', () => {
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
  it('his oath costs nothing on the day: another lord, another home, and the old lord is after him', () => {
    const r = held('below-r1'), S = r.d.story!, old = r.d.liege, oldHome = r.d.home, lord = r.sim.services.territory!.ownerOf!(r.castle.id)!.lord;
    r.take(3); r.call();
    r.below.answer('oath');
    expect(r.below.meeting()!.title).toBe('An oath');
    r.below.answer('swear'); r.run(0.5);
    expect(r.below.inside()).toBeNull();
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
