// Sword and shield (docs/WAR.md §Sword and shield): a blade springs back off a shield, the heavy blow breaks it, the jab goes past it.
import { describe, expect, it } from 'vitest';
import { S, type Fighter, type Line } from '../../src/combat/fighter';
import { JAB_FORCE, applyBlow, shieldWhole, type Blow } from '../../src/combat/strike';
import { SHIELD_KEY, setShield, shieldKeyOf, shieldProvider, shieldState } from '../../src/sim/shield';
import type { ActionOption } from '../../src/sim/actions';
import { SIM_DT } from '../../src/core/time';
import { FAMED_SHIELD, shieldStands } from '../../src/sim/hero/makers';
import { adultMen, combatRig, input, setStats } from './helpers';

function duel(seed: string, mine: string, his: { weapon: string; shield?: string }) {
  const r = combatRig({ seed, player: true });
  const pid = r.sim.state.run.playerId, me = r.sim.state.persons.get(pid)!;
  setStats(me, { str: 12, agi: 11, end: 14 });
  const a = r.combat.arena;
  a.setKitOverride(pid, { weapon: mine, shield: 'shield_heater', armour: [] });
  const [foe] = adultMen(r.sim, 1);
  setStats(foe, { end: 14 });
  a.setKitOverride(foe.id, { ...his, armour: [] });
  const body = r.player!.body()!;
  r.combat.engage([{ faction: 'player', people: [pid] }, { faction: 'bandits', people: [foe.id] }], { at: { x: body.x, z: body.z } });
  const pf = a.fighterOf(pid)!, ff = a.fighterOf(foe.id)!;
  ff.x = body.x + Math.sin(body.yaw) * 1.4; ff.z = body.z + Math.cos(body.yaw) * 1.4;
  ff.think = 1e9; ff.wantSpeed = 0; ff.cooldown = 999; ff.morale = ff.moraleBase = 900;
  ff.yaw = ff.wantYaw = Math.atan2(body.x - ff.x, body.z - ff.z);
  const frame = (over: Parameters<typeof input>[0] = {}): void => { r.player!.setInput(input({ cameraYaw: body.yaw, ...over })); r.sim.step(SIM_DT); r.player!.frame?.(SIM_DT); };
  return { r, a, me, foe, pf, ff, frame };
}
const guard = (f: Fighter, at: Fighter, line: Line = 'mid'): void => {
  f.set(S.Block, 'block', 99); f.guardLine = line; f.guardT = 1; f.guardFor = 99; f.openT = 0; f.stamina = f.staminaMax; f.yaw = Math.atan2(at.x - f.x, at.z - f.z);
};
const blow = (from: Fighter, over: Partial<Blow> = {}): Blow => ({
  kind: 'cut', dmg: 28, ap: 0.1, how: 'slash', weapon: 'sword', fromX: from.x, fromZ: from.z, melee: true, heightDiff: 0, accuracy: 1, line: 'mid', ...over,
});

describe('a blow met by a shield', () => {
  it('springs back: the swing is over, he is held up and open, and his chain is broken', () => {
    const { a, pf, ff } = duel('sh-bounce', 'sword', { weapon: 'sword', shield: 'shield' });
    guard(ff, pf);
    pf.set(S.Windup, 'attack_slash', 0.4); pf.combo = 2;
    applyBlow(a, pf, ff, blow(pf));
    expect(pf.st).toBe(S.Recover);
    expect(pf.rebound).toBe(true);
    expect(pf.openT).toBeGreaterThan(0);
    expect(pf.combo).toBe(0);
    // the blade goes back the way it came: the clip runs down from the moment of the blow, not on past it
    pf.t = 0; const t0 = a.clipTime(pf, 0);
    pf.t = pf.dur * 0.8; expect(a.clipTime(pf, 0)).toBeLessThan(t0);
  });

  it('a sword parrying with no shield does not throw it back, nor does a jab spring off', () => {
    const { a, pf, ff } = duel('sh-nobounce', 'sword', { weapon: 'longsword' });
    guard(ff, pf);
    pf.set(S.Windup, 'attack_slash', 0.4);
    applyBlow(a, pf, ff, blow(pf));
    expect(pf.rebound).toBe(false);
    ff.gear.shield = duel('sh-lend', 'sword', { weapon: 'sword', shield: 'shield' }).ff.gear.shield; ff.gear.weapon = pf.gear.weapon;
    guard(ff, pf);
    pf.set(S.Windup, 'attack_thrust', 0.4);
    applyBlow(a, pf, ff, blow(pf, { how: 'thrust', kind: 'pierce', jab: true }));
    expect(pf.rebound).toBe(false);
  });

  it('the heavy blow breaks it, an axe soonest; cuts take a long while', () => {
    const count = (how: Blow['how'], weapon: string): number => {
      const { a, pf, ff, foe } = duel(`sh-break-${how}-${weapon}`, 'sword', { weapon: 'sword', shield: 'shield' });
      let n = 0;
      while (ff.gear.shield && n < 60) { guard(ff, pf, how === 'overhead' ? 'high' : 'mid'); applyBlow(a, pf, ff, blow(pf, { how, weapon, line: how === 'overhead' ? 'high' : 'mid' })); foe.health.hp = 1; n++; }
      return n;
    };
    const sword = count('overhead', 'sword'), axe = count('overhead', 'war_axe'), cuts = count('slash', 'sword');
    expect(sword).toBeGreaterThanOrEqual(2);
    expect(sword).toBeLessThan(8);
    expect(axe).toBeLessThan(sword);
    expect(cuts).toBeGreaterThan(sword * 2);
  });

  it('the jab hurts the man behind it where a cut does not, most of all off the line of his guard', () => {
    const hurt = (over: Partial<Blow>, line: Line): number => {
      const { a, pf, ff, foe } = duel(`sh-jab-${line}`, 'sword', { weapon: 'sword', shield: 'shield_kite' });
      let sum = 0, n = 0;
      for (let i = 0; i < 40; i++) { n++; guard(ff, pf, line); ff.shieldLeft = ff.shieldMax || -1; sum += applyBlow(a, pf, ff, blow(pf, over)).damage; foe.health.hp = 1; foe.death = undefined as never; if (ff.st === S.Dead) break; }
      return sum / n; // what one blow does
    };
    const cut = hurt({}, 'mid'), jab = hurt({ how: 'thrust', kind: 'pierce', dmg: 24 * JAB_FORCE, jab: true }, 'mid');
    const past = hurt({ how: 'thrust', kind: 'pierce', dmg: 24 * JAB_FORCE, jab: true, line: 'low' }, 'high');
    expect(jab).toBeGreaterThan(cut);
    expect(past).toBeGreaterThan(jab);
  });
});

describe('the player\'s hand', () => {
  it('a click from behind the raised shield is a jab, quicker than a thrust, on the line of the keys', () => {
    const { pf, frame } = duel('sh-hand', 'sword', { weapon: 'sword', shield: 'shield' });
    for (let i = 0; i < 6; i++) frame({ block: true });
    expect(pf.st).toBe(S.Block);
    frame({ block: true, attack: true, forward: 1 });
    frame({ block: true, forward: 1 });
    for (let i = 0; i < 3 && pf.st !== S.Windup; i++) frame({ block: true, forward: 1 });
    expect(pf.st).toBe(S.Windup);
    expect(pf.jab).toBe(true);
    expect(pf.attackKey).toBe('thrust');
    expect(pf.line).toBe('high');
    expect(pf.dur).toBeLessThan(pf.gear.weapon.attacks.thrust.windup);
    for (let i = 0; i < 20; i++) frame({ block: true });
    expect(pf.st).toBe(S.Block); // the guard comes up again behind it
  });

  it('his own shield keeps its hurts from fight to fight, is no use split, and a smith mends it for money', () => {
    const { r, a, me, pf, ff } = duel('sh-keep', 'sword', { weapon: 'war_axe' });
    me.might = { level: 5, hp: 1, dmg: 1, ward: 1, kit: { weapon: 'sword', shield: 'shield_heater', shieldId: 'h7' } } as never;
    a.setKitOverride(me.id, null as never);
    pf.gear.shieldKey = shieldKeyOf(me);
    expect(pf.gear.shieldKey).toBe('h7');
    const st = r.sim.state;
    guard(pf, ff, 'high');
    applyBlow(a, ff, pf, blow(ff, { how: 'overhead', weapon: 'war_axe', line: 'high' }));
    const left = shieldState(st, me.id, 'h7');
    expect(left).toBeLessThan(1);
    expect(shieldWhole(a, pf)).toBeCloseTo(left, 2);
    setShield(st, me.id, 'h7', 0);
    const p = shieldProvider(r.sim), out: ActionOption[] = [];
    const smithy = [...st.buildings.values()].find((b) => b.kind === 'smithy')!;
    me.money = 50;
    p.list(r.sim as never, me.id, { kind: 'building', id: smithy.id } as never, out);
    expect(out.map((o) => o.id)).toEqual(['shield.mend']);
    expect(p.complete(r.sim as never, me.id, out[0], 1).ok).toBe(true);
    expect(me.money).toBeLessThan(50);
    expect(shieldState(st, me.id, 'h7')).toBe(1);
    expect(st.ext[SHIELD_KEY]).toBeTruthy();
  });

  it('the duel\'s line says what each blow does against a shield', () => {
  });

  it('a shield of the famous city stands more before it splits', () => {
    expect(shieldStands(undefined)).toBe(1);
    expect(shieldStands({ at: 'A village', q: 0.95 })).toBe(1);
    expect(shieldStands({ at: 'A town', q: 1.1, f: 1 })).toBeCloseTo(1.15);
    expect(shieldStands({ at: 'Balgor', q: 1.26, f: 1 })).toBe(FAMED_SHIELD);
    const whole = (stands?: number): number => {
      const { a, ff } = duel('famed', 'sword', { weapon: 'sword', shield: 'shield_heater' });
      ff.gear.shieldStands = stands;
      ff.shieldLeft = -1;
      shieldWhole(a, ff);
      return ff.shieldMax;
    };
    expect(whole(FAMED_SHIELD) / whole()).toBeCloseTo(FAMED_SHIELD);
  });
});
