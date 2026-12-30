// Dec 29 2026: food and drink as two meters that must be kept up, the torch in his hand, and the keys 1 to 6 (docs/HERO.md).
import { describe, expect, it } from 'vitest';
import { installAgents } from '../../../src/agents';
import { installCombat } from '../../../src/combat';
import { installPlayer } from '../../../src/player';
import { installEconomy } from '../../../src/sim/economy';
import { DRAUGHT, FAINT, HERO_FOOD, HUNGRY, meterAfter, vigour } from '../../../src/sim/economy/needs';
import { GOODS } from '../../../src/sim/economy/data';
import { installHero } from '../../../src/sim/hero';
import { installSocial } from '../../../src/sim/social';
import { newSim } from '../helpers';

function rig(seed: string) {
  const sim = newSim({ preset: 'small', seed, start: 'hero' });
  const social = installSocial(sim), economy = installEconomy(sim, { social }), zone = installAgents(sim, { economy, social });
  const player = installPlayer(sim, { zone, economy, social });
  installCombat(sim, { economy, social, zone, player });
  const hero = installHero(sim, { economy, social, zone, player });
  sim.step(0.05);
  const pid = sim.state.run.playerId;
  return { sim, player, hero, pid, me: sim.state.persons.get(pid)!, economy };
}

describe('food and drink', () => {
  it('eight hours make him hungry, twelve weak; one meal fills eight hours, one and a half fill sixteen', () => {
    expect(meterAfter(1, 8)).toBeCloseTo(HUNGRY);
    expect(meterAfter(1, 12)).toBeCloseTo(FAINT);
    const missing = (h: number): number => (1 - meterAfter(1, h)) / DRAUGHT;
    expect(missing(8)).toBeCloseTo(1);
    expect(missing(16)).toBeCloseTo(1.5);
    // hour by hour comes to the same
    let v = 1;
    for (let i = 0; i < 16; i++) v = meterAfter(v, 1);
    expect(v).toBeCloseTo(meterAfter(1, 16));
    // a loaf is a meal
    expect(GOODS.bread.food! * HERO_FOOD).toBeCloseTo(0.5);
  });

  it('a day and a half without drink kills, and four days without food; not sooner, and the strength goes first', () => {
    for (const [without, hours] of [['drink', 36], ['food', 96]] as const) {
      const { sim, me } = rig(`dry-${without}`);
      me.needs.hunger = me.needs.thirst = 1; me.health.hp = 1; me.might!.thrift = 1;
      let died = 0;
      for (let h = 1; h <= hours + 6 && !died; h++) {
        if (without === 'drink') me.needs.hunger = 1; else me.needs.thirst = 1;
        me.needs.warmth = me.needs.rest = 1; me.might!.thrift = 1;
        sim.advanceHours(1);
        if (h === 12) expect(vigour(me)).toBeCloseTo(0.7, 1);
        if (me.death) died = h;
      }
      expect(died).toBeGreaterThanOrEqual(hours - 3);
      expect(died).toBeLessThanOrEqual(hours + 1);
    }
  });

  it('the skin holds twelve drinks, and nobody eats or drinks for him', () => {
    const { sim, hero, me, player } = rig('skin');
    const at = (id: string) => hero.barChoices!().find((q) => q.id === id)!;
    const still = (): void => { for (let i = 0; i < 60; i++) { sim.step(0.05); player.frame?.(0.05); } };
    expect(at('drink:skin')).toMatchObject({ n: 12 });
    me.needs.thirst = 0.25;
    expect(hero.useQuick!('drink:skin').ok).toBe(true);
    expect(me.needs.thirst).toBeCloseTo(0.75);
    expect(at('drink:skin')).toMatchObject({ n: 11 });
    still();
    // at a well it is filled again, thirsty or not
    expect(hero.skinShort!()).toBe(true);
    expect(hero.fillSkin!()).toBe(true);
    expect(at('drink:skin')).toMatchObject({ n: 12 });
    me.needs.hunger = 0.4; me.inventory.bread = 5;
    sim.advanceHours(2);
    expect(me.needs.hunger).toBeLessThan(0.4);
    expect(me.inventory.bread).toBe(5);
  });
});

describe('the torch', () => {
  it('is taken in hand and put away without being thrown away; the shield goes on his back meanwhile', () => {
    const { sim, hero, me, player } = rig('torch');
    me.inventory.torch = 2;
    const hands = () => (player as unknown as { draw: { mainHand: string; offHand: string } }).draw;
    const torch = () => hero.barChoices!().find((q) => q.id === 'fire:torch')!;
    expect(torch()).toMatchObject({ icon: 'torch', n: 2, on: false });
    expect(hero.useQuick!('fire:torch').ok).toBe(true);
    expect(hero.torchLit!()).toBe(true);
    // (it comes out of the pack, and is lit: two seconds and a little)
    player.frame?.(0.05); sim.step(0.05); player.frame?.(0.05);
    expect(hands().mainHand).toBe('none');
    for (let i = 0; i < 52; i++) { sim.step(0.05); player.frame?.(0.05); }
    expect(hands().mainHand).toBe('torch');
    player.setDrawn!(true);
    for (let i = 0; i < 40; i++) { sim.step(0.05); player.frame?.(0.05); }
    const d = hands();
    expect(d.mainHand).not.toBe('torch');
    expect(d.offHand).toBe('torch');
    hero.useQuick!('fire:torch');
    expect(hero.torchLit!()).toBe(false);
    expect(torch()).toMatchObject({ n: 2 });
    hero.useQuick!('fire:torch');
    expect(me.inventory.torch).toBe(1);
  });
});

describe('the keys 1 to 6', () => {
  it('take anything: food, the torch, a cloak, the whistle; moving one swaps the two', () => {
    const { hero } = rig('keys');
    const ids = () => hero.bar!().map((b) => b?.id ?? '');
    const before = ids();
    expect(hero.setBar!(0, 'do:horse').ok).toBe(true);
    expect(ids()[0]).toBe('do:horse');
    const five = ids()[4], six = ids()[5];
    hero.setBar!(4, six);
    expect(ids()[4]).toBe(six);
    expect(ids()[5]).toBe(five);
    hero.setBar!(0, null);
    expect(ids()[0]).toBe(before[0]);
    const worn = hero.barChoices!().find((q) => q.id.startsWith('wear:'));
    if (worn) { hero.setBar!(2, worn.id); expect(hero.useQuick!(worn.id).ok).toBe(true); expect(hero.bar!()[2]!.on).toBe(!worn.on); }
  });
});
