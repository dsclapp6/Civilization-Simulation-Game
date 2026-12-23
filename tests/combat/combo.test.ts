// The chain of blows (hero pass, docs/HERO.md §Combos): a blow thrown as the last one ends follows on, with its own form
// (forehand, backhand, finisher; a knife's low stab, rising stab, straight thrust), and the third of the player's chain is the finisher.
import { describe, expect, it } from 'vitest';
import { BLOW_FORMS, COMBO_FINISHER, COMBO_FLOW, COMBO_WINDOW, blowForm } from '../../src/combat/arena';
import { S } from '../../src/combat/fighter';
import { SIM_DT } from '../../src/core/time';
import { CLIPS } from '../../src/assets/characters/human/clips';
import { adultMen, combatRig, input, setStats } from './helpers';

describe('the forms of a blow', () => {
  it('every form named has its clip, with the plain one\'s length', () => {
    for (const [key, n] of Object.entries(BLOW_FORMS)) {
      const plain = CLIPS[`attack_${key}`];
      expect(plain).toBeTruthy();
      for (let v = 1; v < n; v++) {
        const c = CLIPS[`attack_${key}_${v}`];
        expect(c, `attack_${key}_${v}`).toBeTruthy();
        expect(c.def.dur).toBe(plain.def.dur);
      }
    }
    expect(CLIPS.guard_stance).toBeTruthy();
    expect(CLIPS.guard_knife).toBeTruthy();
  });

  it('a chain of cuts runs forehand, backhand, finisher', () => {
    expect([1, 2, 3].map((c) => blowForm('sword', 'slash', c, 0))).toEqual([0, 1, 2]);
    expect([1, 2, 3].map((c) => blowForm('mace', 'overhead', c, 0))).toEqual([0, 1, 0]);
  });

  it('a knife goes in low first, then rising, then straight', () => {
    expect([1, 2, 3].map((c) => blowForm('dagger', 'thrust', c, 0))).toEqual([1, 2, 0]);
  });

  it('forms stay within the clips there are', () => {
    for (const key of ['slash', 'overhead', 'thrust'] as const) {
      for (let c = 1; c <= 3; c++) for (let s = 0; s < 8; s++) {
        const v = blowForm('sword', key, c, s);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThan(BLOW_FORMS[key]);
      }
    }
  });
});

describe('the player\'s chain', () => {
  function rig(seed: string, weapon = 'sword') {
    const r = combatRig({ seed, player: true });
    const pid = r.sim.state.run.playerId;
    const me = r.sim.state.persons.get(pid)!;
    setStats(me, { str: 12, agi: 11, end: 12 });
    r.combat.arena.setKitOverride(pid, { weapon, armour: [] });
    const [foe] = adultMen(r.sim, 1);
    r.combat.arena.setKitOverride(foe.id, { weapon: 'dagger', armour: [] });
    const body = r.player!.body()!;
    r.combat.engage([{ faction: 'player', people: [pid] }, { faction: 'bandits', people: [foe.id] }], { at: { x: body.x, z: body.z } });
    const pf = r.combat.arena.fighterOf(pid)!;
    const ff = r.combat.arena.fighterOf(foe.id)!;
    ff.x = body.x + Math.sin(body.yaw) * 1.5; ff.z = body.z + Math.cos(body.yaw) * 1.5;
    ff.think = 1e9; ff.wantSpeed = 0; ff.aggression = 0.01; ff.cooldown = 999; ff.morale = ff.moraleBase = 500;
    return { r, pf, yaw: body.yaw };
  }
  const step = (r: ReturnType<typeof rig>['r'], over: Parameters<typeof input>[0] = {}): void => {
    r.player!.setInput(input(over));
    r.sim.step(SIM_DT);
    r.player!.frame?.(SIM_DT);
  };

  it('clicks as each blow ends chain three blows, each in its own form, the later ones quicker', () => {
    const { r, pf, yaw } = rig('combo-chain');
    const forms: number[] = [];
    const places: number[] = [];
    const windups: number[] = [];
    for (let blow = 0; blow < 3; blow++) {
      // click, then wait for the swing to start
      step(r, { attack: true, cameraYaw: yaw });
      step(r, { attack: false, cameraYaw: yaw });
      for (let i = 0; i < 10 && pf.st !== S.Windup; i++) step(r, { cameraYaw: yaw });
      expect(pf.st).toBe(S.Windup);
      forms.push(pf.variant); places.push(pf.combo); windups.push(pf.dur);
      // let the blow land and recover, then the next click comes inside the window
      for (let i = 0; i < 60 && (pf.st === S.Windup || pf.st === S.Recover); i++) step(r, { cameraYaw: yaw });
      expect(pf.comboT).toBeGreaterThan(0);
    }
    expect(places).toEqual([1, 2, 3]);
    expect(forms).toEqual([3, 4, 5]); // the sword's own: across, back, and the wide cut (styles.ts)
    expect(windups[1]).toBeLessThan(windups[0]);
    expect(windups[1] / windups[0]).toBeCloseTo(COMBO_FLOW, 1);
    expect(COMBO_FINISHER).toBeGreaterThan(1);
  });

  it('a click let go early in the recovery is kept, and chains the next blow', () => {
    const { r, pf, yaw } = rig('combo-early');
    step(r, { attack: true, cameraYaw: yaw });
    step(r, { attack: false, cameraYaw: yaw });
    for (let i = 0; i < 60 && pf.st !== S.Recover; i++) step(r, { cameraYaw: yaw });
    expect(pf.st).toBe(S.Recover);
    // click and let go at once, well before the recovery's last half
    step(r, { attack: true, cameraYaw: yaw });
    step(r, { attack: false, cameraYaw: yaw });
    expect(pf.st).toBe(S.Recover);
    for (let i = 0; i < 40 && pf.st !== S.Windup; i++) step(r, { cameraYaw: yaw });
    expect(pf.st).toBe(S.Windup);
    expect(pf.combo).toBe(2);
    expect(pf.variant).toBe(4);
  });

  it('a pause longer than the window starts a new chain', () => {
    const { r, pf, yaw } = rig('combo-break');
    step(r, { attack: true, cameraYaw: yaw });
    step(r, { attack: false, cameraYaw: yaw });
    for (let i = 0; i < 80 && pf.st !== S.Idle; i++) step(r, { cameraYaw: yaw });
    for (let i = 0; i < Math.ceil((COMBO_WINDOW + 0.3) / SIM_DT); i++) step(r, { cameraYaw: yaw });
    expect(pf.combo).toBe(0);
    step(r, { attack: true, cameraYaw: yaw });
    step(r, { attack: false, cameraYaw: yaw });
    for (let i = 0; i < 10 && pf.st !== S.Windup; i++) step(r, { cameraYaw: yaw });
    expect(pf.combo).toBe(1);
  });

  it('the body shows the form of the blow and holds a guard between blows', () => {
    const { r, pf, yaw } = rig('combo-draw');
    const d = () => r.zone.attached!.draw;
    let sawVariant = false, sawGuard = false;
    for (let blow = 0; blow < 2; blow++) {
      step(r, { attack: true, cameraYaw: yaw });
      step(r, { attack: false, cameraYaw: yaw });
      for (let i = 0; i < 60; i++) {
        step(r, { cameraYaw: yaw });
        if (d().anim.startsWith('attack_') && (d().animVariant ?? 0) > 0) sawVariant = true;
        if (pf.st === S.Idle && d().fightStance) sawGuard = true;
        if (pf.st === S.Idle && blow === 0) break;
      }
    }
    expect(sawVariant).toBe(true);
    expect(sawGuard).toBe(true);
  });

  it('a knife stabs', () => {
    const { r, pf, yaw } = rig('combo-knife', 'dagger');
    step(r, { attack: true, cameraYaw: yaw });
    step(r, { attack: false, cameraYaw: yaw });
    for (let i = 0; i < 10 && pf.st !== S.Windup; i++) step(r, { cameraYaw: yaw });
    expect(pf.attackKey).toBe('thrust');
    expect(pf.variant).toBe(1);
  });
});
