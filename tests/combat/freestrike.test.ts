// Striking whoever is there (owner's pass, Dec 2026): a swing or an arrow of the player's lands on anyone and on any beast in its path,
// with no fight under way; the unarmed run and those round them take fright, the armed come at him; blows land from the saddle.
import { describe, expect, it } from 'vitest';
import { S } from '../../src/combat/fighter';
import { SIM_DT } from '../../src/core/time';
import { mountUp } from '../player/fakes';
import { adultMen, combatRig, input, setStats } from './helpers';

type Rig = ReturnType<typeof combatRig>;

function armed(r: Rig): { pid: number; b: { x: number; z: number; yaw: number } } {
  const pid = r.sim.state.run.playerId;
  const me = r.sim.state.persons.get(pid)!;
  setStats(me, { str: 14, agi: 12, end: 14 });
  r.combat.arena.setKitOverride(pid, { weapon: 'sword', armour: [] });
  r.player!.setDrawn!(true);
  return { pid, b: r.player!.body()! };
}
/** Clicks (a quick blow) over and over, looking along `yaw`. */
function swing(r: Rig, seconds: number, yaw: number, until: () => boolean, extra: Partial<Parameters<typeof input>[0]> = {}): void {
  for (let i = 0; i < seconds / SIM_DT; i++) {
    if (until()) return;
    r.player!.setInput(input({ ...extra, cameraYaw: yaw, attack: i % 14 < 2 }));
    r.sim.step(SIM_DT);
  }
}

describe('a blow with no fight on', () => {
  it('lands on a peasant in front: they are hurt and run, those about take fright, and the place remembers', () => {
    const r = combatRig({ seed: 'free1', player: true });
    const { b, pid } = armed(r);
    const [victim, by] = adultMen(r.sim, 2);
    for (const p of [victim, by]) { p.career = 'labourer' as never; p.traits = []; }
    r.zone.addAgent(victim.id, b.x, b.z + 1.2);
    r.zone.addAgent(by.id, b.x + 6, b.z + 6);
    expect(r.combat.anyFight!()).toBe(false);
    const before = r.social.opinion(victim.id, pid);
    swing(r, 8, 0, () => r.combat.wounds(victim.id).length > 0 || victim.death !== null);
    expect(r.combat.wounds(victim.id).length > 0 || victim.death !== null).toBe(true);
    expect(r.social.opinion(victim.id, pid)).toBeLessThan(before);
    // the bystander ran or cowered: he was not drawn into the fight
    expect(r.zone.commands.some((c) => c.person === by.id && (c.order.kind === 'flee' || c.order.kind === 'perform'))).toBe(true);
    expect(r.combat.isFighting(by.id)).toBe(false);
  });

  it('a knight who sees it takes the peasant\'s part', () => {
    const r = combatRig({ seed: 'free2', player: true });
    const { b } = armed(r);
    const [victim, knight] = adultMen(r.sim, 2);
    victim.career = 'labourer' as never; victim.traits = [];
    knight.career = 'knight';
    r.zone.addAgent(victim.id, b.x, b.z + 1.2);
    r.zone.addAgent(knight.id, b.x + 12, b.z + 9);
    swing(r, 5, 0, () => r.combat.isFighting(knight.id));
    expect(r.combat.isFighting(knight.id)).toBe(true);
    const k = r.combat.arena.fighterOf(knight.id)!, me = r.combat.arena.player!;
    expect(k.side).not.toBe(me.side);
  });

  it('the tale\'s own people do not take the other side, and a hero who killed is hated there, not outlawed everywhere', () => {
    const r = combatRig({ seed: 'free7', player: true });
    const { b, pid } = armed(r);
    const [victim, friend, knight] = adultMen(r.sim, 3);
    victim.career = 'labourer' as never; victim.traits = [];
    friend.career = 'soldier'; friend.flags.tale = true;
    knight.career = 'knight';
    r.zone.addAgent(victim.id, b.x, b.z + 1.2);
    r.zone.addAgent(friend.id, b.x + 5, b.z + 2);
    r.zone.addAgent(knight.id, b.x + 12, b.z + 9);
    r.sim.state.run.hero = { cls: 'knight' };
    swing(r, 6, 0, () => r.combat.isFighting(knight.id));
    expect(r.combat.reasonOf!(pid)).toBe('assault');
    expect(r.combat.isFighting(friend.id)).toBe(false);
    swing(r, 25, 0, () => victim.death !== null);
    r.combat.disperse!(r.combat.fightOf!(pid));
    for (let i = 0; i < 40; i++) r.sim.step(SIM_DT);
    expect(r.sim.state.persons.get(pid)!.flags.outlaw).toBeFalsy();
  });

  it('kills a sheep, which lies where it fell; a wolf turns on the one who struck it', () => {
    const r = combatRig({ seed: 'free3', player: true });
    const { b, pid } = armed(r);
    const seen: Array<{ kind: string; killer: number; id?: number; x: number; z: number }> = [];
    r.sim.events.on('beast-slain', (e) => seen.push(e));
    r.zone.addAnimal(900, 'sheep', b.x, b.z + 1.1, 0);
    swing(r, 12, 0, () => seen.length > 0);
    expect(seen[0]).toMatchObject({ kind: 'sheep', killer: pid, id: 900 });
    expect(Math.hypot(seen[0].x - b.x, seen[0].z - b.z)).toBeLessThan(6); // its meat is where it fell
    expect(r.combat.arena.beastCorpses.length).toBe(1);
    expect(r.combat.anyFight!()).toBe(false); // a sheep is no fight
    r.combat.takeBeast(900);
    expect(r.combat.arena.beastCorpses.length).toBe(0);
    r.zone.addAnimal(901, 'wolf', b.x, b.z + 1.1, 0);
    swing(r, 5, 0, () => r.combat.anyFight!());
    expect(r.combat.anyFight!()).toBe(true);
  });

  it('never a child', () => {
    const r = combatRig({ seed: 'free4', player: true });
    const { b } = armed(r);
    const kid = [...r.sim.state.persons.values()].find((p) => !p.death && (r.sim.absDay - p.birthDay) / 16 < 10)!;
    r.zone.addAgent(kid.id, b.x, b.z + 1.1);
    swing(r, 4, 0, () => false);
    expect(r.combat.wounds(kid.id).length).toBe(0);
    expect(r.combat.anyFight!()).toBe(false);
  });
});

describe('from the saddle', () => {
  it('the rider strikes to the side he looks, the horse keeps its pace, and the blow is drawn over the riding seat', () => {
    const r = combatRig({ seed: 'free5', player: true });
    const pid = r.sim.state.run.playerId;
    const me = r.sim.state.persons.get(pid)!;
    armed(r);
    const b0 = r.player!.body()!;
    r.zone.addAnimal(500, 'horse', b0.x + 2, b0.z, me.household);
    r.player!.setDrawn!(false);
    for (let i = 0; i < 10; i++) r.sim.step(SIM_DT);
    mountUp(r as unknown as Parameters<typeof mountUp>[0]);
    expect(r.player!.mounted!()).toBe(true);
    for (let i = 0; i < 60; i++) { r.player!.setInput(input({})); r.sim.step(SIM_DT); }
    r.player!.setDrawn!(true);
    const b = r.player!.body()!;
    const yaw = b.yaw;
    const [victim] = adultMen(r.sim, 1);
    victim.career = 'labourer' as never; victim.traits = [];
    // he stands abreast of the horse, a right angle off the way it faces
    r.zone.addAgent(victim.id, b.x + Math.sin(yaw + Math.PI / 2) * 1.8, b.z + Math.cos(yaw + Math.PI / 2) * 1.8);
    const draw = r.zone.attached!.draw;
    let shown = false;
    for (let i = 0; i < 160; i++) {
      r.player!.setInput(input({ cameraYaw: yaw + Math.PI / 2, attack: i % 14 < 2 }));
      r.sim.step(SIM_DT);
      if (draw.anim.startsWith('attack_') && draw.mount) { shown = true; expect(draw.twist ?? 0).toBeGreaterThan(0.8); }
    }
    expect(shown).toBe(true);
    expect(r.combat.wounds(victim.id).length > 0 || victim.death !== null).toBe(true);
    // at a canter the swing does not check the horse
    let slowest = 99;
    for (let i = 0; i < 160; i++) {
      r.player!.setInput(input({ forward: 1, sprint: true, cameraYaw: yaw, attack: i > 60 && i % 14 < 2 }));
      r.sim.step(SIM_DT);
      if (i > 70) slowest = Math.min(slowest, r.player!.hud()!.speed!);
    }
    expect(slowest).toBeGreaterThan(8);
    expect(r.combat.arena.player!.st).not.toBe(S.Dead);
  });
});
