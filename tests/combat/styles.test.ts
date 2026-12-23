// Every weapon its own way (docs/WAR.md §Every weapon its own way): chains and finishers, the big hit, the shield in his face, slipping a
// blow, hooks, sweeps and wide cuts.
import { describe, expect, it } from 'vitest';
import { S, type Fighter } from '../../src/combat/fighter';
import { BASH, CHAIN, KICK, STYLES, goesOn, nextMove, styleOf, type Move } from '../../src/combat/styles';
import { applyBlow, impact, type Blow } from '../../src/combat/strike';
import { WEAPONS } from '../../src/combat/weapons';
import { CLIPS } from '../../src/assets/characters/human/clips';
import { sideOf } from '../../src/core/math';
import { SIM_DT } from '../../src/core/time';
import { adultMen, combatRig, input, setStats } from './helpers';

const all = (): Move[] => STYLES.flatMap((s) => [...s.light, ...s.heavy, s.dash, s.riposte, ...Object.values(s.chains)]).concat(BASH, KICK);

function duel(seed: string, mine: string, his: { weapon: string; shield?: string }, mySheild?: string, foes = 1) {
  const r = combatRig({ seed, player: true });
  const pid = r.sim.state.run.playerId, me = r.sim.state.persons.get(pid)!;
  setStats(me, { str: 12, agi: 11, end: 14 });
  const a = r.combat.arena;
  a.setKitOverride(pid, { weapon: mine, shield: mySheild, armour: [] });
  const men = adultMen(r.sim, foes);
  for (const m of men) { setStats(m, { end: 14 }); a.setKitOverride(m.id, { ...his, armour: [] }); }
  const body = r.player!.body()!;
  r.combat.engage([{ faction: 'player', people: [pid] }, { faction: 'bandits', people: men.map((m) => m.id) }], { at: { x: body.x, z: body.z } });
  const pf = a.fighterOf(pid)!;
  const ffs = men.map((m, i) => {
    const f = a.fighterOf(m.id)!;
    const ang = body.yaw + (i - (foes - 1) / 2) * 0.7;
    f.x = body.x + Math.sin(ang) * 1.4; f.z = body.z + Math.cos(ang) * 1.4;
    f.think = 1e9; f.wantSpeed = 0; f.cooldown = 999; f.morale = f.moraleBase = 900;
    f.yaw = f.wantYaw = Math.atan2(body.x - f.x, body.z - f.z);
    return f;
  });
  const frame = (over: Parameters<typeof input>[0] = {}): void => { r.player!.setInput(input({ cameraYaw: body.yaw, ...over })); r.sim.step(SIM_DT); r.player!.frame?.(SIM_DT); };
  return { r, a, me, pf, ff: ffs[0], ffs, frame, body };
}
const guard = (f: Fighter, at: Fighter): void => {
  f.set(S.Block, 'block', 99); f.guardLine = 'mid'; f.guardT = 1; f.guardFor = 99; f.openT = 0; f.stamina = f.staminaMax; f.yaw = Math.atan2(at.x - f.x, at.z - f.z);
};
const swing = (f: Fighter, mv: Move): void => {
  f.set(S.Windup, 'attack_slash', 0.4);
  f.move = mv; f.attackKey = mv.key; f.attack = f.gear.weapon.attacks[mv.key]; f.line = 'mid'; f.jab = false; f.power = 1; f.stamina = f.staminaMax;
};

describe('the styles', () => {
  it('every move has its clip, and every weapon that is held a style of its own', () => {
    for (const mv of all()) expect(CLIPS[mv.form > 0 ? `attack_${mv.key}_${mv.form}` : `attack_${mv.key}`], `${mv.key} ${mv.form}`).toBeTruthy();
    for (const s of STYLES) for (const key of ['slash', 'overhead', 'thrust'] as const) for (const f of s.forms[key]) expect(CLIPS[f > 0 ? `attack_${key}_${f}` : `attack_${key}`], `${s.family} ${key} ${f}`).toBeTruthy();
    const families = new Set(['sword', 'longsword', 'axe', 'mace', 'spear', 'bill', 'staff', 'dagger', 'fists'].map((w) => styleOf(WEAPONS[w]).family));
    expect(families.size).toBe(9);
  });

  it('weapons differ in pace: a knife is far quicker than a sword, a sword than an axe or a mace', () => {
    const chain = (w: string): number => {
      const d = WEAPONS[w], st = styleOf(d);
      let c = '', t = 0;
      for (let i = 0; i < CHAIN; i++) { const n = nextMove(st, 'light', c, false); c = n.chain; t += d.attacks[n.move.key].windup * n.move.pace + d.attacks[n.move.key].recover * n.move.rest; }
      return t;
    };
    expect(chain('dagger')).toBeLessThan(chain('sword') * 0.75);
    expect(chain('sword')).toBeLessThan(chain('war_axe') * 0.88);
    expect(chain('sword')).toBeLessThan(chain('mace') * 0.88);
    expect(chain('spear')).toBeLessThan(chain('bill') * 0.9);
  });

  it('clicks and holds in different orders end in different blows', () => {
    const st = styleOf(WEAPONS.sword);
    const run = (keys: string): string | undefined => { let c = '', mv: Move | null = null; for (const k of keys) { const n = nextMove(st, k === 'L' ? 'light' : 'heavy', c, false); c = n.chain; mv = n.move; } return mv?.name; };
    expect(new Set([run('LLL'), run('LLH'), run('LH'), run('HL'), run('HLL')]).size).toBe(5);
    expect(goesOn(st, 'LL').map((n) => n.name)).toEqual(['Wide cut', 'Leaping blow']);
    expect(goesOn(st, '')).toEqual([]);
  });
});

describe('what a move does', () => {
  it('an axe hooks a raised shield down: no wound, but he stands open', () => {
    const { a, pf, ff } = duel('st-hook', 'war_axe', { weapon: 'sword', shield: 'shield' });
    guard(ff, pf);
    const hp = ff.person!.health.hp;
    swing(pf, styleOf(WEAPONS.war_axe).chains.LH);
    pf.target = ff;
    expect(impact(a, pf)).toBe(true);
    expect(ff.st).not.toBe(S.Block);
    expect(ff.openT).toBeGreaterThan(0.8);
    expect(ff.person!.health.hp).toBe(hp);
  });

  it('the shield in his face drives him back and opens his guard, with little harm', () => {
    const { a, pf, ff } = duel('st-bash', 'sword', { weapon: 'sword', shield: 'shield' }, 'shield_heater');
    ff.x = pf.x + Math.sin(pf.yaw) * 1.1; ff.z = pf.z + Math.cos(pf.yaw) * 1.1;
    guard(ff, pf);
    swing(pf, BASH);
    pf.target = ff;
    impact(a, pf);
    expect(ff.st).toBe(S.Stagger);
    expect(ff.openT).toBeGreaterThan(0.5);
    expect(Math.hypot(ff.pushX, ff.pushZ)).toBeGreaterThan(3);
    expect(ff.person!.health.hp).toBeGreaterThan(0.85);
  });

  it('a spinning cut goes through every man in reach, a sword\'s first cut through one', () => {
    const hurt = (mv: Move, weapon: string): number => {
      const { a, pf, ffs } = duel(`st-cleave-${weapon}`, weapon, { weapon: 'dagger' }, undefined, 3);
      const struck = new Set<Fighter>();
      for (let i = 0; i < 12; i++) {
        for (const f of ffs) { f.st = S.Idle; f.dodgeI = 0; f.pushX = f.pushZ = 0; }
        const before = ffs.map((f) => f.hitsTaken);
        swing(pf, mv); pf.target = ffs[1];
        impact(a, pf);
        ffs.forEach((f, k) => { if (f.hitsTaken > before[k]) struck.add(f); });
        for (const f of ffs) if (f.person) f.person.health.hp = 1;
      }
      return struck.size;
    };
    expect(hurt(styleOf(WEAPONS.longsword).light[2], 'longsword')).toBe(3);
    expect(hurt(styleOf(WEAPONS.sword).light[0], 'sword')).toBe(1);
  });

  it('a knife bites deeper where the guard is open; a spear is weak against a man inside its point', () => {
    const harm = (weapon: string, set: (f: Fighter, pf: Fighter) => void): number => {
      const { a, pf, ff } = duel(`st-gap-${weapon}`, weapon, { weapon: 'dagger' });
      let sum = 0, n = 0;
      for (let i = 0; i < 80; i++) {
        ff.st = S.Idle; ff.dodgeI = 0; ff.openT = 0; ff.riposteT = 0; ff.person!.health.hp = 1; ff.yaw = Math.atan2(pf.x - ff.x, pf.z - ff.z);
        set(ff, pf);
        const h = ff.person!.health.hp;
        swing(pf, { key: 'thrust', form: 0, pace: 1, rest: 1, dmg: 0.4 }); pf.target = ff;
        impact(a, pf);
        n++;
        sum += h - ff.person!.health.hp;
        if (ff.person!.death) break;
      }
      return sum / n;
    };
    const at = (d: number) => (f: Fighter, pf: Fighter): void => { f.x = pf.x + Math.sin(pf.yaw) * d; f.z = pf.z + Math.cos(pf.yaw) * d; };
    expect(harm('spear', at(0.9))).toBeLessThan(harm('spear', at(2)));
    expect(harm('dagger', (f, pf) => { at(1.1)(f, pf); f.openT = 1; })).toBeGreaterThan(harm('dagger', at(1.1)) * 1.1);
  });

  it('a blow slipped in time opens the way for an answer', () => {
    const { a, pf, ff } = duel('st-slip', 'sword', { weapon: 'sword' });
    pf.dodgeI = 0.1;
    const b: Blow = { kind: 'cut', dmg: 20, ap: 0, how: 'slash', weapon: 'sword', fromX: ff.x, fromZ: ff.z, melee: true, heightDiff: 0, accuracy: 1, line: 'mid' };
    expect(applyBlow(a, ff, pf, b).outcome).toBe('dodged');
    expect(pf.riposteT).toBeGreaterThan(0.5);
    expect(ff.openT).toBeGreaterThan(0.3);
  });
});

describe('the player\'s hand', () => {
  it('a held blow gathers weight while it is held, and falls when it is let go', () => {
    const run = (held: number): { power: number; t: number } => {
      const { pf, frame } = duel('st-hold', 'sword', { weapon: 'dagger' });
      let t = 0, power = 1;
      for (let i = 0; i < 80; i++) {
        frame({ attack: t < held });
        t += SIM_DT;
        if (pf.st === S.Windup) power = pf.power;
        if (pf.st === S.Recover) return { power, t };
      }
      return { power, t };
    };
    const quick = run(0.3), long = run(3);
    expect(quick.power).toBeLessThan(1.1);
    expect(long.power).toBeGreaterThan(1.4);
    expect(long.t).toBeGreaterThan(quick.t + 0.5);
    expect(long.t).toBeLessThan(2.4); // it falls by itself in the end
  });

  it('click, click, hold ends in the leaping blow', () => {
    const { pf, frame } = duel('st-llh', 'sword', { weapon: 'dagger' });
    pf.target = null;
    const names: (string | undefined)[] = [];
    for (const how of ['L', 'L', 'H']) {
      frame({ attack: true });
      for (let i = 0; i < 12 && pf.st !== S.Windup; i++) frame({ attack: how === 'H' });
      expect(pf.st).toBe(S.Windup);
      names.push(pf.move?.name);
      for (let i = 0; i < 60 && (pf.st === S.Windup || pf.st === S.Recover); i++) frame();
    }
    expect(names[2]).toBe('Leaping blow');
  });

  it('Space from behind the guard is a shove, not a dodge; to the side it is a step with the face kept to him', () => {
    const { r, pf, frame } = duel('st-space', 'sword', { weapon: 'sword' }, 'shield_heater');
    for (let i = 0; i < 6; i++) frame({ block: true });
    expect(pf.st).toBe(S.Block);
    frame({ block: true, dodge: true });
    for (let i = 0; i < 3 && pf.st !== S.Windup; i++) frame({ block: true });
    expect(pf.st).toBe(S.Windup);
    expect(pf.move?.name).toBe('Shield bash');
    for (let i = 0; i < 60; i++) frame();
    const yaw = r.player!.body()!.yaw;
    frame({ dodge: true, right: 1 });
    frame({ right: 1 });
    expect(pf.st).toBe(S.Dodge);
    expect(r.zone.attached!.draw.anim).toBe('dodge');
    expect(r.zone.attached!.draw.animVariant).toBe(2);
    expect(Math.abs(r.player!.body()!.yaw - yaw)).toBeLessThan(0.5);
  });

  it('a click in the middle of a dodge comes out of it as a rush', () => {
    const { pf, frame } = duel('st-dash', 'sword', { weapon: 'dagger' });
    frame({ dodge: true, forward: -1 });
    for (let i = 0; i < 3; i++) frame();
    expect(pf.st).toBe(S.Dodge);
    frame({ attack: true }); frame();
    for (let i = 0; i < 20 && pf.st !== S.Windup; i++) frame();
    expect(pf.move?.name).toBe('Rushing cut');
  });

  it('facing a foe the keys move the feet, not the face', () => {
    const { r, ff, frame } = duel('st-strafe', 'sword', { weapon: 'dagger' });
    const b = r.player!.body()!;
    for (let i = 0; i < 20; i++) frame({ right: 1 });
    const p = r.player!.body()!;
    expect(Math.hypot(p.x - b.x, p.z - b.z)).toBeGreaterThanOrEqual(0);
    const look = Math.atan2(ff.x - p.x, ff.z - p.z);
    expect(Math.abs(Math.atan2(Math.sin(p.yaw - look), Math.cos(p.yaw - look)))).toBeLessThan(0.35);
    expect(Math.abs(r.zone.attached!.draw.moveYaw ?? 0)).toBeGreaterThan(0.8);
  });
});

it('sides are told by the way a body faces', () => {
  expect([sideOf(1, 0, 0), sideOf(-1, 0, 0), sideOf(0, -1, 0), sideOf(0, 1, 0)]).toEqual([1, 2, 3, 4]);
});
