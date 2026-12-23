// Dec 2026: a stall on the village green, the chests in people's rooms, and what a whole town has against a man who struck one of them.
import { describe, expect, it } from 'vitest';
import { installAgents } from '../../src/agents';
import { interiorSource } from '../../src/app/interior';
import { installCombat } from '../../src/combat';
import { installPlayer } from '../../src/player';
import { installEconomy } from '../../src/sim/economy';
import { installHero } from '../../src/sim/hero';
import { installSocial } from '../../src/sim/social';
import { installStanding } from '../../src/sim/standing';
import { installWilds } from '../../src/sim/wilds';
import { chestKind } from '../../src/sim/wilds/chests';
import { newSim } from './helpers';

function rig(seed: string) {
  const sim = newSim({ preset: 'small', seed, start: 'hero' });
  const social = installSocial(sim), economy = installEconomy(sim, { social }), zone = installAgents(sim, { economy, social });
  const player = installPlayer(sim, { zone, economy, social });
  installCombat(sim, { economy, social, zone, player });
  const hero = installHero(sim, { economy, social, zone, player });
  const standing = installStanding(sim), wilds = installWilds(sim, { economy, social, zone, player }, standing);
  zone.nav.setInteriorSource(interiorSource(sim.world, () => sim.state.buildings.values()));
  sim.step(0.05);
  const pid = sim.state.run.playerId;
  return { sim, player, hero, standing, wilds, pid, me: sim.state.persons.get(pid)!, zone, economy, social };
}

describe('the stall on the green', () => {
  it('stands in every village, clear of its houses, once, and sells food and plain clothes', () => {
    const { sim, wilds, economy, me } = rig('stall-1');
    const villages = sim.world.settlements.filter((s) => s.kind === 'village' && s.population >= 12);
    let have = 0;
    for (const s of villages) {
      const id = wilds.stalls.ensure(s);
      if (!id) continue;
      have++;
      expect(wilds.stalls.ensure(s)).toBe(id);
      const b = sim.state.buildings.get(id)!;
      expect(Math.hypot(b.x - s.x, b.z - s.z)).toBeLessThan(110);
    }
    expect(have).toBeGreaterThanOrEqual(Math.ceil(villages.length * 0.85));
    const s = villages.find((v) => !v.market && sim.state.buildingsAt.get(v.id)!.some((b) => b.kind === 'market_stall')) ?? villages[0];
    const b = sim.state.buildingsAt.get(s.id)!.find((q) => q.kind === 'market_stall')!;
    const goods = economy.partnerStock({ kind: 'building', id: b.id }, me.id).map((l) => l.good.id);
    for (const g of ['bread', 'meat', 'clothes', 'bandage', 'torch']) expect(goods).toContain(g);
    if (!s.market) expect(goods).not.toContain('sword');
  });
});

describe('chests', () => {
  it('hold most where a lord sleeps', () => {
    expect(chestKind('palace', 'the royal chamber')).toBe('rich');
    expect(chestKind('palace', 'the armoury')).toBe('arms');
    expect(chestKind('guildhall', 'the guild hall')).toBe('good');
    expect(chestKind('cottage', 'the room')).toBe('poor');
  });
  it('can be opened where they stand, once, and being seen at it costs a man his name there', () => {
    const { sim, player, wilds, me, zone, standing } = rig('stall-1');
    const b = [...sim.state.buildings.values()].find((q) => ['palace', 'keep_stone', 'manor_house', 'great_hall'].includes(q.kind) && q.settlement !== me.settlement
      && zone.nav.interiors.placed(q)?.plan.furniture.some((f) => f.kind === 'chest'))!;
    expect(b).toBeTruthy();
    const l = zone.nav.interiors.placed(b)!;
    const i = l.plan.furniture.findIndex((f) => f.kind === 'chest'), f = l.plan.furniture[i];
    const fx = f.x + Math.sin(f.yaw) * 0.7, fz = f.z + Math.cos(f.yaw) * 0.7;
    const at = { x: l.x + fx * l.c + fz * l.s, z: l.z - fx * l.s + fz * l.c, y: l.y + f.y };
    player.placeAt(at.x, at.z, 0);
    zone.nav.prepareInteriors(at.x, at.z);
    Object.assign(player.body()!, { x: at.x, z: at.z, y: at.y });
    const c = wilds.near(at.x, at.z, 1.6).find((t) => t.kind === 'chest')!;
    expect(c, 'the chest is within reach').toBeTruthy();
    const before = me.money, thought = standing.of(b.settlement);
    // somebody of the house stands by
    const eye = sim.state.residentsOf(b.settlement).find((p) => !p.death && p.id !== me.id)!;
    zone.summon(eye.id, at.x + 1.2, at.z, 0, { y: at.y });
    const eyeAgent = zone.agent(eye.id)!;
    Object.assign(eyeAgent, { x: at.x + 1.2, z: at.z, y: at.y, visible: true });
    const r = wilds.chests.open(c.id);
    expect(r.ok).toBe(true);
    expect(me.money).toBeGreaterThan(before);
    expect(wilds.chests.open(c.id).ok).toBe(false);
    expect(standing.of(b.settlement)).toBeLessThan(thought);
  });
});

describe('a town\'s memory', () => {
  it('is where every one of its people starts from', () => {
    const { sim, standing, social, me } = rig('stall-1');
    const s = sim.world.settlements.find((q) => q.id !== me.settlement && sim.state.residentsOf(q.id).length > 12)!;
    const folk = sim.state.residentsOf(s.id).filter((p) => !p.death).slice(0, 10);
    const was = folk.map((p) => social.opinion(p.id, me.id));
    standing.change(s.id, -60, 'you struck a knight of theirs', 0);
    folk.forEach((p, i) => expect(social.opinion(p.id, me.id)).toBeLessThan(was[i] - 15));
  });
});
