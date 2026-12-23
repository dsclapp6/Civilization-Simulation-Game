// Slip or guard (docs/WAR.md): a dodge begun in time gets a man out of the way of a sword every time; a spear follows him who jumps too
// soon and straight back, but his shield stops it; a sword comes in under a shield; an arrow that meets the boards stays in them.
import { describe, expect, it } from 'vitest';
import { S } from '../../src/combat/fighter';
import { SIM_DT } from '../../src/core/time';
import { applyBlow } from '../../src/combat/strike';
import { adultMen, combatRig, input, setStats, type CombatRig } from './helpers';

function frame(r: CombatRig, over: Parameters<typeof input>[0] = {}): void {
  r.player!.setInput(input(over)); r.sim.step(SIM_DT); r.player!.frame?.(SIM_DT);
}

function rig(seed: string, foeWeapon: string, shield = false) {
  const r = combatRig({ seed, player: true });
  const pid = r.sim.state.run.playerId, me = r.sim.state.persons.get(pid)!;
  setStats(me, { str: 12, agi: 12, end: 14 });
  r.combat.arena.setKitOverride(pid, { weapon: 'sword', shield: shield ? 'shield' : null, armour: [] });
  const [foe] = adultMen(r.sim, 1);
  r.combat.arena.setKitOverride(foe.id, { weapon: foeWeapon, shield: null, armour: [] });
  const body = r.player!.body()!;
  r.combat.engage([{ faction: 'player', people: [pid] }, { faction: 'bandits', people: [foe.id] }], { at: { x: body.x, z: body.z } });
  const pf = r.combat.arena.fighterOf(pid)!, ff = r.combat.arena.fighterOf(foe.id)!;
  ff.think = 1e9; ff.wantSpeed = 0; ff.cooldown = 999; ff.morale = ff.moraleBase = 900;
  return { r, me, pf, ff, a: r.combat.arena };
}

/** `n` blows at a man who answers `react` seconds after he sees each begin; how many hurt him. */
function trial(weapon: string, key: 'slash' | 'thrust', how: 'back' | 'side' | 'guard' | 'stand', react: number, shield = false, n = 24): number {
  const { r, me, pf, ff, a } = rig(`slip-${weapon}-${how}-${react}`, weapon, shield);
  let hurt = 0;
  for (let k = 0; k < n; k++) {
    // breath back, wounds closed, face to face at the weapon's length
    for (let i = 0; i < 16; i++) frame(r, { block: how === 'guard' });
    r.combat.arena.env.book.mend(me); me.health.hp = 1;
    const b = r.player!.body()!;
    const yaw = b.yaw, d = Math.max(1.1, a.gearFor(ff.person!).weapon.reach * 0.8);
    ff.st = S.Idle; ff.attack = null; ff.stamina = ff.staminaMax; pf.stamina = pf.staminaMax; ff.openT = 0; pf.openT = 0;
    ff.x = b.x + Math.sin(yaw) * d; ff.z = b.z + Math.cos(yaw) * d; ff.yaw = ff.wantYaw = yaw + Math.PI; ff.target = pf;
    if (!a.startAttack(ff, key)) continue;
    const whole = ff.dur;
    const at = react < 0 ? Math.max(0, whole + react) : react;
    let done = false;
    for (let t = 0; t < whole + 0.25; t += SIM_DT) {
      const go = !done && t >= at && (how === 'back' || how === 'side');
      if (go) done = true;
      frame(r, { block: how === 'guard', dodge: go, forward: go && how === 'back' ? -1 : 0, right: go && how === 'side' ? 1 : 0, cameraYaw: yaw });
    }
    if (me.health.hp < 0.985) hurt++;
  }
  return hurt / n;
}

describe('slip or guard', () => {
  it('a dodge in time slips a sword every time; standing there does not', () => {
    const stand = trial('sword', 'slash', 'stand', 0);
    const eye = trial('sword', 'slash', 'back', 0.2), late = trial('sword', 'slash', 'side', -0.1);
    console.log('sword: stand', stand, 'dodge at 0.2 s', eye, 'at the last', late);
    expect(stand).toBeGreaterThan(0.5);
    expect(eye).toBeLessThanOrEqual(0.05);
    expect(late).toBeLessThanOrEqual(0.05);
  });

  it('a spear follows a man who jumps back too soon, not one who slips aside at the last; a shield stops it', () => {
    const early = trial('spear', 'thrust', 'back', 0.2), late = trial('spear', 'thrust', 'side', -0.1), guard = trial('spear', 'thrust', 'guard', 0, true);
    console.log('spear: back too soon', early, 'aside at the last', late, 'shield', guard);
    expect(late).toBeLessThanOrEqual(0.05);
    expect(guard).toBeLessThanOrEqual(0.15);
    expect(early).toBeGreaterThan(late);
  });

  it('an arrow stays in a shield held to it, and flies past a man who slips it', () => {
    const { r, pf, a } = rig('slip-arrow', 'dagger', true);
    const b = r.player!.body()!, yaw = b.yaw;
    const arrow = { kind: 'arrow' as const, dmg: 40, ap: 0.2, how: 'arrow' as const, location: 'torso' as const, weapon: 'longbow', fromX: b.x + Math.sin(yaw) * 9, fromZ: b.z + Math.cos(yaw) * 9, melee: false, heightDiff: 0, accuracy: 1 };
    for (let i = 0; i < 8; i++) frame(r, { block: true, cameraYaw: yaw });
    expect(pf.st).toBe(S.Block);
    expect(applyBlow(a, null, pf, arrow).outcome).toBe('blocked');
    // not from behind
    expect(applyBlow(a, null, pf, { ...arrow, fromX: b.x - Math.sin(yaw) * 9, fromZ: b.z - Math.cos(yaw) * 9 }).outcome).toBe('hit');
    r.combat.arena.env.book.mend(pf.person!);
    for (let i = 0; i < 40; i++) frame(r, { cameraYaw: yaw });
    frame(r, { dodge: true, right: 1, cameraYaw: yaw }); frame(r, { cameraYaw: yaw });
    expect(applyBlow(a, null, pf, arrow).outcome).toBe('dodged');
  });

  it('a man just struck can still throw himself aside, and a key pressed a moment early is not lost', () => {
    const { r, pf, a } = rig('slip-hit', 'dagger');
    const yaw = r.player!.body()!.yaw;
    pf.set(S.Hit, 'hit', 0.5); void a;
    frame(r, { dodge: true, forward: -1, cameraYaw: yaw });
    let slipped = false;
    for (let i = 0; i < 6; i++) { frame(r, { forward: -1, cameraYaw: yaw }); slipped ||= pf.st === S.Dodge; }
    expect(slipped).toBe(true);
  });
});
