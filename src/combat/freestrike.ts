// Striking whoever is there (owner's pass, Dec 2026). A swing or an arrow of the player's needs no fight to be under way: it lands
// on the person or the beast in its path. What follows depends on who was struck:
//   · a commoner is hurt and runs; the people round about are frightened for a short while (they scatter, cower, then come back);
//   · fighting men near enough to see it (knights, men-at-arms, soldiers, the lord's archers) take the victim's part;
//   · a wolf, a boar or a dog turns on you; any other beast bleeds and bolts, and lies where it falls (its meat is yours to take);
//   · the place they come from hears of it (sim.services.standing).
import { clamp, hash01, hash3, yawTo } from '../core/math';
import type { AnimalKind } from '../core/domain';
import type { CareerId } from '../sim/careers';
import { ageYears, type Person, type PersonId } from '../sim/state';
import type { ZoneAgent, ZoneAnimal } from '../agents/types';
import { BEASTS, BEAST_KEY_BASE, normAngle, type Fighter } from './fighter';
import type { Services } from './services';

/** The fighting trades: they do not run from a drawn sword, they come at it. */
export const ARMED: ReadonlySet<CareerId> = new Set<CareerId>(['knight', 'man_at_arms', 'sergeant', 'soldier', 'archer', 'crossbowman', 'squire'] as CareerId[]);
/** How far the armed see a crime and come (m), how many come at once, and how far the fright carries. */
const HELP_RANGE = 42;
const HELP_MAX = 6;
const FRIGHT_RANGE = 30;

/** What a beast that does not fight can take before it dies. */
export const PREY_HP: Record<AnimalKind, number> = {
  horse: 130, ox: 150, cow: 120, sheep: 34, pig: 55, goat: 34, chicken: 5, goose: 7, cat: 7, deer: 46, fox: 16, hare: 6, dog: 25, wolf: 38, boar: 55,
};
const PREY_RADIUS: Partial<Record<AnimalKind, number>> = { horse: 0.6, ox: 0.6, cow: 0.6, deer: 0.45, sheep: 0.4, pig: 0.4, goat: 0.35 };

const CRIES = ['Help! Murder!', 'He has a blade!', 'Run! Run!', 'Fetch the reeve!', 'God save us!', 'Get the children in!'];
const CALMED = ['Is it over?', 'Saints, my heart…', 'I saw who it was.', 'What was that about?'];

type BeastLike = ZoneAnimal & { claimed?: boolean; flee?: number; fleeFromX?: number; fleeFromZ?: number; owner?: number; dead?: boolean; livery?: number };

export interface FreeStrike {
  /**
   * The player's blow met nobody of his fight: whoever else stands in its path. A fighter to be struck (a fight with them is open now),
   * true when a beast has been struck already, or null.
   */
  strike(f: Fighter, reach: number, yaw: number, arc: number, dmg: number): Fighter | true | null;
  /** An arrow of the player's met a beast. */
  beast(an: ZoneAnimal, dmg: number, f: Fighter | null, fromX: number, fromZ: number): void;
  /** Somebody who was only standing by was hit (an arrow): the same as a blow. */
  provoke(victim: PersonId): void;
  /** People round (x, z) take fright for a short while. */
  alarm(x: number, z: number, except: PersonId, range?: number): number;
  step(dt: number): void;
  /** Armed men who see what is done to `victim` at (x, z). */
  helpers(x: number, z: number, victim: PersonId): PersonId[];
  reset(): void;
}

export function makeFreeStrike(sv: Services): FreeStrike {
  const { sim, arena, zone } = sv;
  const state = sim.state;
  const hurtBeasts = new Map<number, number>();
  const frightened = new Map<PersonId, { until: number; cower: boolean }>();
  let clock = 0;
  let tick = 0;

  const me = (): Person | undefined => state.persons.get(state.run.playerId);
  const mine = (id: PersonId): boolean => !!sim.services.hero?.save()?.retinue?.includes(id) || !!sim.services.hero?.save()?.company?.men.includes(id);
  const riding = (a: ZoneAgent): boolean => a.draw.mount !== undefined;

  function helpers(x: number, z: number, victim: PersonId): PersonId[] {
    const out: Array<{ id: PersonId; d: number }> = [];
    const v = state.persons.get(victim);
    for (const ag of zone?.agents() ?? []) {
      if (ag.personId === victim || !ag.visible || mine(ag.personId) || arena.inFight(ag.personId)) continue;
      const d = Math.hypot(ag.x - x, ag.z - z);
      if (d > HELP_RANGE) continue;
      const q = state.persons.get(ag.personId);
      // the tale's own people never draw on him (his company stands by him, story.ts bandStep)
      if (!q || q.death || q.flags.player || q.flags.captive || q.flags.tale) continue;
      const age = ageYears(q, sim.absDay);
      if (age < 16 || age > 62) continue;
      // outlaws look after their own; nobody else's sword is out for them
      if (v && (v.career === 'outlaw') !== (q.career === 'outlaw')) continue;
      const kin = !!v && q.household === v.household && q.household !== 0;
      const bold = q.traits.includes('brave') || q.traits.includes('hot_tempered');
      if (ARMED.has(q.career) || q.career === 'outlaw' || (kin && bold && d < 14 && q.sex === 'm')) out.push({ id: q.id, d });
    }
    return out.sort((a, b) => a.d - b.d).slice(0, HELP_MAX).map((o) => o.id);
  }

  function alarm(x: number, z: number, except: PersonId, range = FRIGHT_RANGE): number {
    if (!zone) return 0;
    let n = 0;
    const pid = state.run.playerId;
    for (const ag of zone.agents()) {
      if (ag.personId === except || ag.personId === pid || !ag.visible || arena.inFight(ag.personId) || mine(ag.personId)) continue;
      const d = Math.hypot(ag.x - x, ag.z - z);
      if (d > range) continue;
      const q = state.persons.get(ag.personId);
      if (!q || q.death || ARMED.has(q.career) || q.flags.captive || q.flags.tale || ag.control === 'script' && !frightened.has(q.id)) continue;
      const h = hash01(q.id, Math.floor(clock / 5), 3);
      // the nearest run; some farther off only stop and stare, crouched
      const cower = d > 14 && h < 0.45;
      frightened.set(q.id, { until: clock + 10 + h * 10, cower });
      if (cower) zone.command(q.id, { kind: 'perform', anim: 'kneel', seconds: 12 });
      else zone.command(q.id, { kind: 'flee', from: { x, z } });
      if (n < 4 && h < 0.7) zone.say(q.id, CRIES[hash3(q.id, 7) % CRIES.length], 3);
      n++;
    }
    return n;
  }

  function step(dt: number): void {
    clock += dt;
    tick -= dt;
    if (tick > 0 || !zone) return;
    tick = 0.5;
    if (frightened.size === 0) return;
    const b = sv.player?.body();
    let said = false;
    for (const [id, fr] of frightened) {
      if (arena.inFight(id)) { frightened.delete(id); continue; }
      const ag = zone.agent(id);
      if (!ag) { frightened.delete(id); continue; }
      if (clock >= fr.until) {
        frightened.delete(id);
        zone.command(id, { kind: 'resume' });
        if (!said && hash01(id, 11) < 0.35) { said = true; zone.say(id, CALMED[hash3(id, 3) % CALMED.length], 3); }
      } else if (!fr.cower && b && ag.control !== 'script') {
        // the run is done: keep away from the one with the blade while the fright lasts
        if (Math.hypot(ag.x - b.x, ag.z - b.z) < 16) zone.command(id, { kind: 'flee', from: { x: b.x, z: b.z } });
        else zone.command(id, { kind: 'face', target: state.run.playerId });
      }
    }
  }

  /** The beast nearest the line of the blow, or null. */
  function beastIn(f: Fighter, reach: number, yaw: number, arc: number): { an: BeastLike; s: number } | null {
    let best: BeastLike | null = null, bs = Infinity;
    for (const a of zone?.animals() ?? []) {
      const an = a as BeastLike;
      if (an.claimed || an.dead || arena.byKey.has(BEAST_KEY_BASE + an.id)) continue;
      const r = PREY_RADIUS[an.kind] ?? 0.3;
      const raw = Math.hypot(an.x - f.x, an.z - f.z);
      const d = raw - r - f.radius;
      if (d > reach) continue;
      const off = Math.abs(normAngle(yawTo(f.x, f.z, an.x, an.z) - yaw));
      if (off > arc + Math.atan2(r, Math.max(0.3, raw)) + 0.15) continue;
      const s = d + off * 1.3;
      if (s < bs) { bs = s; best = an; }
    }
    return best ? { an: best, s: bs } : null;
  }

  function strike(f: Fighter, reach: number, yaw: number, arc: number, dmg: number): Fighter | true | null {
    if (!zone) return null;
    let best: ZoneAgent | null = null, bs = Infinity;
    for (const ag of zone.agents()) {
      // one who is in a quarrel of his own (a wagon stopped by highwaymen) can be struck too, by a man who is in none
      if (ag.personId === f.personId || !ag.visible || (f.fight !== 0 && arena.inFight(ag.personId))) continue;
      const raw = Math.hypot(ag.x - f.x, ag.z - f.z);
      const d = raw - 0.32 - f.radius;
      if (d > reach) continue;
      const off = Math.abs(normAngle(yawTo(f.x, f.z, ag.x, ag.z) - yaw));
      if (off > arc + Math.atan2(0.32, Math.max(0.3, raw)) + 0.12) continue;
      const q = state.persons.get(ag.personId);
      // never a child, a comrade, or one of the company
      if (!q || q.death || ageYears(q, sim.absDay) < 14 || mine(q.id) || q.flags.captive) continue;
      const s = d + off * 1.3;
      if (s < bs) { bs = s; best = ag; }
    }
    const b = beastIn(f, reach, yaw, arc);
    if (b && b.s < bs) return beast(b.an, dmg, f, f.x, f.z) ?? true;
    if (!best) return null;
    const kept = sim.services.hero?.spares?.(best.personId);
    // the tale's people: his hand is stayed, and in the thick of a fight the swing goes by them without a word
    if (kept) { if (f.fight) return null; arena.env.notify('info', kept, f.personId); return true; }
    return provoke(best.personId);
  }

  /** Opens (or widens) the quarrel with someone who was not in it. */
  function provoke(victim: PersonId): Fighter | null {
    const pid = state.run.playerId;
    const pf = arena.fighterOf(pid);
    const fight = pf && pf.fight ? arena.fights.get(pf.fight) : undefined;
    const vf = arena.fighterOf(victim);
    if (vf && vf.fight && !fight) {
      // into their quarrel, on the side of those he is fighting
      const other = arena.fights.get(vf.fight)?.sides.flatMap((s, i) => (i === vf.side ? [] : s.members)).find((m) => m.personId > 0 && !m.gone);
      if (!other || !arena.joinAlly(pid, other.personId)) return null;
      if (state.persons.get(victim)?.career !== 'outlaw') outcry(victim, false);
      return vf;
    }
    if (pf && fight && !fight.ended) {
      const side = fight.sides.findIndex((s, i) => i !== pf.side && s.members.length > 0);
      if (side < 0) return null;
      const ag = zone?.agent(victim);
      if (!arena.join(victim, fight.id, side, !!ag && riding(ag))) return null;
      outcry(victim, false);
    } else if (!sv.assault(pid, victim).ok) return null;
    return arena.fighterOf(victim) ?? null;
  }

  /** The word goes round: opinion, fright, and what the place thinks. Once per quarrel and victim. */
  const cried = new Map<PersonId, number>();
  function outcry(victim: PersonId, fresh: boolean): void {
    const v = state.persons.get(victim);
    const ag = zone?.agent(victim);
    const pid = state.run.playerId;
    if (!v || !ag || clock < (cried.get(victim) ?? -1)) return;
    cried.set(victim, clock + 60);
    void fresh;
    sv.social?.adjustOpinion(victim, pid, -40, 'struck me');
    alarm(ag.x, ag.z, victim);
  }

  function beast(a: ZoneAnimal, dmg: number, f: Fighter | null, fromX: number, fromZ: number): Fighter | null {
    const an = a as BeastLike;
    const p = me();
    if (!p) return null;
    // a beast with teeth turns on you, and its pack with it
    if (BEASTS[an.kind] && f?.isPlayer && zone) {
      const pack = an.kind === 'wolf' ? zone.animals().filter((o) => o.kind === 'wolf' && o.id !== an.id && Math.hypot(o.x - an.x, o.z - an.z) < 22 && !arena.byKey.has(BEAST_KEY_BASE + o.id)).slice(0, 4).map((o) => o.id) : [];
      const id = f.fight ? (arena.joinBeasts([an.id, ...pack], f.fight, f.side === 0 ? 1 : 0) ? f.fight : 0)
        : arena.engage([{ faction: 'player', people: [f.personId] }, { faction: 'beasts', people: [], animals: [an.id, ...pack] }], { at: { x: an.x, z: an.z }, reason: 'hunt' });
      return id ? arena.byKey.get(BEAST_KEY_BASE + an.id) ?? null : null;
    }
    const full = PREY_HP[an.kind] ?? 30;
    const left = (hurtBeasts.get(an.id) ?? full) - dmg;
    const g = zone?.nav.groundY(an.x, an.z) ?? 0;
    arena.env.fx.add('blood', an.x, g + 0.5, an.z, clamp(dmg / 14, 0.5, 2));
    if (left <= 0) {
      hurtBeasts.delete(an.id);
      // where it fell (laying it out moves the live one off)
      const { x, z } = an;
      arena.layBeast(an);
      sim.events.emit('beast-slain', { kind: an.kind, killer: f?.personId ?? p.id, x, z, id: an.id, owner: an.owner ?? 0, livery: an.livery ?? 0 });
      zone?.slayAnimal?.(an.id);
    } else {
      hurtBeasts.set(an.id, left);
      if (hurtBeasts.size > 60) hurtBeasts.delete(hurtBeasts.keys().next().value as number);
    }
    // it bolts, and what grazes with it
    for (const o of zone?.animals() ?? []) {
      const oo = o as BeastLike;
      if (oo.claimed || oo.hostile || oo.livery) continue;
      const d = Math.hypot(oo.x - an.x, oo.z - an.z);
      if (d > (oo.id === an.id ? 1 : 16)) continue;
      oo.flee = oo.id === an.id ? 9 : 4; oo.fleeFromX = fromX; oo.fleeFromZ = fromZ;
    }
    return null;
  }

  return {
    strike, beast: (an, dmg, f, x, z) => { beast(an, dmg, f, x, z); }, provoke: (v) => { provoke(v); }, alarm, step, helpers,
    reset: () => { hurtBeasts.clear(); frightened.clear(); cried.clear(); },
  };
}
