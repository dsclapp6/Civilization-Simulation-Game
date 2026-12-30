// Wave 3 COMBAT: one wound model for everyone, melee and archery in the detail zone, an AI for fighters, the
// player's controls and the training yard. `installCombat` registers `sim.services.combat` (src/sim/wave3.ts)
// and chains its corpses, arrows and sparks onto the view.
import { fireNear } from '../sim/flames';
import { dist, yawTo, type P2 } from '../core/math';
import type { ActionOutcome } from '../sim/actions';
import { gainSkill, skillOf } from '../sim/skills';
import type { Simulation } from '../sim/sim';
import { adjustOpinion, ageYears, fullName, type BuildingState, type PersonId } from '../sim/state';
import { BUILDINGS } from '../content/types';
import type { Wave3Deps } from '../sim/wave3deps';
import type { CombatApi, FightResult, FightSide, HarmResult, Wound } from '../sim/wave3';
import type { WarCombatApi, WarEngageOpts } from '../sim/military/war';
import { createCombatProvider, handOf, PROVIDER_ID } from './actions';
import { createWarProvider } from './warActions';
import { createWallWalkProvider } from './wallwalk';
import { Arena, type ArenaEnv, type Fight, type KitOverride } from './arena';
import { S, type Fighter } from './fighter';
import { Dummies, needsOf, suits, type Hand } from './dummies';
import { ARMED, makeFreeStrike, type FreeStrike } from './freestrike';
import { chainAnimals, chainCharacters, chainFx, chainProjectiles, FxQueue } from './fx';
import type { GearEnv } from './gear';
import { Healers, dailyCare, harmPerson } from './macro';
import { PlayerPort } from './playerport';
import { Projectiles, provenPitch } from './projectiles';
import { makeWallFire } from './wallfire';
import type { Services } from './services';
import { maxHpOf, WoundBook } from './wounds';

export interface CombatModule extends WarCombatApi {
  readonly arena: Arena;
  readonly book: WoundBook;
  readonly port: PlayerPort;
  /** Test and dev hooks. */
  debug: CombatDebug;
  /** The carcass of this beast has been taken up (sim/wilds). */
  takeBeast(animal: number): void;
  dispose(): void;
}

export interface CombatDebug {
  /** Starts a fight between the player and `count` outlaws or wolves a few metres ahead; returns the fight id. */
  skirmish(kind: 'bandits' | 'wolves', count: number): number;
  /** Makes the person carry exactly this kit in fights (until the next load). */
  giveKit(person: PersonId, kit: KitOverride): void;
}

const AMBUSH_RADIUS = 85;

/** The building whose walls stand within `margin` of a point (its own ground taken for a rectangle). */
function buildingUnder(sim: Simulation, x: number, z: number, margin: number): BuildingState | null {
  const near = sim.world.nearestSettlement(x, z);
  for (const b of sim.state.buildingsAt.get(near.id) ?? []) {
    const def = BUILDINGS[b.kind], dx = x - b.x, dz = z - b.z;
    if (dx * dx + dz * dz > (def.w + def.d) ** 2) continue;
    const c = Math.cos(b.rot), s = Math.sin(b.rot);
    if (Math.abs(dx * c - dz * s) <= def.w / 2 + margin && Math.abs(dx * s + dz * c) <= def.d / 2 + margin) return b;
  }
  return null;
}

export function installCombat(sim: Simulation, deps: Wave3Deps): CombatModule {
  const { zone, economy, social, player } = deps;
  const book = new WoundBook(sim);
  // a bound wound shows on the body: the appearance cache asks which parts wear linen (assets/characters/human/bandages.ts)
  const BIT: Record<string, number> = { head: 1, torso: 2, arm_l: 4, arm_r: 8, leg_l: 16, leg_r: 32 };
  sim.view.appearance.bandageOf = (id) => {
    let m = 0;
    for (const w of book.wounds(id)) if (w.care >= 1) m |= BIT[w.location] ?? 0;
    return m;
  };
  const fx = new FxQueue();
  const proj = new Projectiles();
  const gearEnv: GearEnv = {
    state: sim.state, appearance: sim.view.appearance, economy, get absDay() { return sim.absDay; },
  };
  const healers = new Healers();
  const notify = (kind: Parameters<ArenaEnv['notify']>[0], text: string, person?: PersonId): void => {
    sim.events.emit('notify', { kind, text, person: person ?? sim.state.run.playerId });
  };

  // ---- the arena ----
  let actionTimeOwned = false;
  const syncFightState = (): void => {
    const want = arena.fightNearPlayer();
    if (want) {
      if (!sim.state.clock.actionTime) sim.dispatch({ type: 'setActionTime', on: true });
      actionTimeOwned = true;
    } else if (actionTimeOwned) {
      actionTimeOwned = false;
      if (!social?.current()) sim.dispatch({ type: 'setActionTime', on: false });
    }
  };
  const env: ArenaEnv = {
    ctx: sim, book, zone, economy, social, gearEnv, fx, proj,
    playerBody: () => (player ? player.body() : null),
    playerMount: () => (player as unknown as { draw?: { mount?: { coat: number; barding?: number; plate?: boolean; mail?: boolean } } } | null)?.draw?.mount ?? null,
    notify,
    wind: () => { const w = sim.view.weather(); return { x: w.windX, z: w.windZ }; },
    fightsChanged: () => syncFightState(),
    onKill: (killer, victim) => onKill(killer, victim),
    fightEnded: (fight, result) => onFightEnd(fight, result),
    struck: (met) => sim.services.hero?.struck?.(met),
    fireNear: (x, z, range) => fireNear(sim, x, z, range),
    burning: () => sim.services.hero?.burning?.() ?? false,
    fireLands: (x, z, by, storm) => {
      // thatch catches one time in three; a wall of timber does not from an arrow; and only the hero's arrows burn what there is no storm for
      const hap = sim.services.happenings, his = by === sim.state.run.playerId;
      if (!hap?.setFire || (!his && !storm)) return;
      const b = buildingUnder(sim, x, z, 1.1);
      if (!b || b.kind === 'palisade' || hap.wouldBurn?.(b.id) || !sim.rng('combat').chance(his ? 0.4 : 0.12)) return;
      if (his) sim.services.hero?.arson?.(b.id, true); else { hap.setFire(b.id); arena.dismay(b.settlement, 5); }
    },
    torchAt: (x, z) => {
      const hap = sim.services.happenings, b = hap?.setFire ? buildingUnder(sim, x, z, 5) : null;
      if (!b || !hap?.setFire?.(b.id)) return false;
      arena.dismay(b.settlement, 5);
      return true;
    },
    playerHit: (f, victim, ranged, killed) => {
      const p = f.person;
      if (!p) return;
      if (ranged) sim.services.hero?.struck?.('flesh');
      gainSkill(sim, p, ranged ? 'archery' : 'melee', killed ? 5 : ranged ? 1.4 : 1.2);
      if (!ranged) { sim.state.touch(p); }
      void victim;
    },
  };
  const arena = new Arena(env);
  /** Striking whoever is there, and the fright of it (freestrike.ts): set up with the services below. */
  let free: FreeStrike | null = null;
  env.strikeFree = (f, reach, yaw, arc, dmg) => free?.strike(f, reach, yaw, arc, dmg) ?? null;
  // the pells, the straw man and the targets (dummies.ts)
  const dummies = new Dummies(() => sim.view.worldProps(), (x, z) => sim.world.heightAt(x, z));
  sim.view.setSource('drainKnocks', () => dummies.drain());
  let toldWrong = '';
  env.strikeThing = (f, reach, yaw, arc) => {
    const k = dummies.strike(f.x, f.y, f.z, yaw, reach, arc, 0.7 + 0.5 * f.power);
    if (!k) {
      // a hedge in the way: a stroke hacks a gap in it (a length of it is gone, and he can walk through)
      if (!f.isPlayer || !zone?.nav.things?.cutHedge(f.x, f.z, yaw, reach + 0.3)) return false;
      env.fx.add('leaves', f.x + Math.sin(yaw) * 1.2, f.y + 0.7, f.z + Math.cos(yaw) * 1.2, 1);
      sim.events.emit('noise', { sfx: 'chop', x: f.x, z: f.z, gain: 0.4, reach: 25 });
      return true;
    }
    env.fx.add(k === 'pell' ? 'chips' : 'dust', f.x + Math.sin(yaw) * 1.1, f.y + 1.2, f.z + Math.cos(yaw) * 1.1, 0.5);
    sim.events.emit('noise', { sfx: 'chop', x: f.x, z: f.z, gain: 0.6, reach: 40 });
    const hand = handOf(f.gear.weapon);
    if (f.person && suits(k, hand)) { gainSkill(sim, f.person, 'melee', 0.5); sim.state.touch(f.person); }
    else if (toldWrong !== k) { toldWrong = k; env.notify('info', `You learn nothing by that: this one is for ${needsOf(k)}.`, f.personId); }
    return true;
  };
  proj.meets = (s, x0, y0, z0) => {
    const m = dummies.arrow(s, x0, y0, z0);
    if (!m) return false;
    const me = sim.state.persons.get(sim.state.run.playerId);
    if (me && m.kind === 'archery_target' && arena.fighterOf(me.id)?.key === s.shooter) {
      const far = Math.hypot(s.x - s.x0, s.z - s.z0);
      if (far > 7) { gainSkill(sim, me, 'archery', (m.off < 0.15 ? 2.4 : m.off < 0.38 ? 1.6 : 1) * Math.min(1.5, far / 20)); sim.state.touch(me); }
      sim.events.emit('notify', { kind: 'info', text: `${m.off < 0.06 ? 'The gold!' : m.off < 0.15 ? 'Red.' : m.off < 0.26 ? 'Blue.' : m.off < 0.38 ? 'Black.' : m.off < 0.5 ? 'White.' : 'The straw.'}` });
    }
    return true;
  };
  env.shotBeast = (an, dmg, f, x, z) => free?.beast(an, dmg, f, x, z);
  env.shotBystander = (id) => free?.provoke(id);
  const port = new PlayerPort(arena);
  book.onDeath = () => { /* the arena notices through Person.death */ };

  // ---- consequences ----
  const assaults = new Map<number, { victim: PersonId; witnessed: boolean }>();

  function onKill(killer: Fighter | null, victim: Fighter): void {
    const state = sim.state;
    const vp = victim.person;
    if (!vp) {
      if (victim.isAnimal && victim.animalKind) sim.events.emit('beast-slain', { kind: victim.animalKind, killer: killer?.person?.id ?? 0, x: victim.x, z: victim.z, id: victim.animalId });
      return;
    }
    const kp = killer?.person ?? null;
    // the dead man's own people do not forget
    if (social) {
      const kin = new Set<PersonId>([vp.spouse, vp.father, vp.mother, ...vp.children]);
      for (const k of kin) {
        if (!k || !kp || k === kp.id) continue;
        const kk = state.persons.get(k);
        if (kk && !kk.death) social.adjustOpinion(k, kp.id, -45, 'killed my kin');
      }
    }
    const playerInvolved = (killer?.isPlayer ?? false) || victim.isPlayer;
    if (playerInvolved || vp.rankTier >= 3 || vp.house === state.run.houseId) {
      const who = kp ? fullName(kp) : 'a beast';
      state.log(sim.absDay, 'combat', `${fullName(vp)} was slain by ${who}.`, kp ? [vp.id, kp.id] : [vp.id]);
    }
    // an innocent killed by the player: the place they come from does not forget, nor does its land
    if (killer?.isPlayer && vp.career !== 'outlaw' && (!vp.flags.camp || vp.flags.road)) {
      const own = arena.fights.get(killer.fight);
      if (own && own.reason === 'assault') {
        // a hired guard knew the risks of the road; a man killed at his own door is another matter
        const k = vp.flags.road && (vp.career === 'knight' || vp.career === 'man_at_arms' || vp.career === 'soldier' || vp.career === 'archer') ? 0.4 : 1;
        sim.services.standing?.change(vp.settlement, Math.round((vp.rankTier >= 5 ? -30 : vp.rankTier >= 3 ? -20 : -14) * k), `you killed ${fullName(vp)}`);
      }
    }
    if (killer?.isPlayer && kp) {
      const fight = arena.fights.get(killer.fight);
      const assault = fight && assaults.has(fight.id);
      kp.rep.valour = Math.max(-100, Math.min(100, kp.rep.valour + (assault ? 0 : 1)));
      if (assault) { kp.rep.cruelty = Math.min(100, kp.rep.cruelty + 8); kp.rep.honour = Math.max(-100, kp.rep.honour - 12); }
      state.touch(kp);
    }
    if (victim.isPlayer) notify('danger', 'You have been slain.', vp.id);
    sim.events.emit('slain', { victim: vp.id, killer: kp?.id ?? 0, elite: false, x: victim.x, z: victim.z });
  }

  function onFightEnd(fight: Fight, result: FightResult): void {
    const state = sim.state;
    const pid = state.run.playerId;
    const duel = duels.get(fight.id);
    if (duel) {
      duels.delete(fight.id);
      const a = state.persons.get(duel.a), b = state.persons.get(duel.b);
      const down = (id: PersonId): boolean => result.wounded.includes(id) && (book.isHurt(id) || !!state.persons.get(id)?.death);
      const aLost = !a || a.death || (down(duel.a) && !down(duel.b));
      const bLost = !b || b.death || (down(duel.b) && !down(duel.a));
      const winner = aLost && !bLost ? b : bLost && !aLost ? a : undefined;
      const loser = winner === a ? b : winner === b ? a : undefined;
      if (winner && loser) {
        winner.rep.valour = Math.min(100, winner.rep.valour + 3);
        winner.prestige += 2;
        state.touch(winner);
        social?.adjustOpinion(loser.id, winner.id, 4, 'beat me fairly');
        state.log(sim.absDay, 'combat', `${fullName(winner)} bested ${fullName(loser)} in single combat.`, [winner.id, loser.id]);
        notify(winner.id === pid ? 'gain' : 'warn', winner.id === pid ? `${loser.first} yields. The duel is yours.` : `You yield to ${winner.first}.`, pid);
      }
    }
    const a = assaults.get(fight.id);
    if (a) {
      assaults.delete(fight.id);
      const victim = state.persons.get(a.victim);
      const me = state.persons.get(pid);
      // a blow is forgiven in time (the place's opinion carries it); a killing, or a hand raised against a noble, is outlawry
      const killed = !!victim?.death || result.dead.some((id) => id !== pid && (!state.persons.get(id)?.flags.camp || !!state.persons.get(id)?.flags.road) && state.persons.get(id)?.career !== 'outlaw');
      const grave = killed || (!!victim && victim.rankTier >= 5 && result.wounded.includes(a.victim));
      // (a hero is never outlawed the whole realm over, which no day undoes: what the place and its land think of him carries it)
      if (me && victim && a.witnessed && grave && victim.career !== 'outlaw' && !me.flags.outlaw && !state.run.hero) {
        me.flags.outlaw = true;
        state.touch(me);
        state.log(sim.absDay, 'crime', `${fullName(me)} was seen attacking ${fullName(victim)} and is named an outlaw.`, [me.id, victim.id]);
        notify('danger', 'It was seen. You are named an outlaw: the watch will come for you.', pid);
      }
    }
    if (fight.playerIn && fight.reason !== 'hunt' && fight.reason !== 'assault' && !result.dead.includes(pid)) {
      const me = state.persons.get(pid);
      if (me && result.winner === 'player') {
        me.rep.valour = Math.max(-100, Math.min(100, me.rep.valour + 1));
        me.prestige += 1;
        state.touch(me);
      }
    }
    if (fight.playerIn && fight.reason !== 'hunt') sim.requestSave('fight ended');
  }

  // ---- peaceful people struck by the player ----
  function assault(actor: PersonId, victimId: PersonId): ActionOutcome {
    const state = sim.state;
    const me = state.persons.get(actor);
    const victim = state.persons.get(victimId);
    if (!me || !victim || victim.death) return { ok: false, message: 'They are not there.' };
    if (arena.inFight(victimId)) return { ok: false, message: 'They are already fighting.' };
    // those who take their part: fighting men who see it (knights, soldiers, the watch), and bold kin close by
    const where = zone?.agent(victimId);
    const defenders: PersonId[] = [victimId, ...(where && free ? free.helpers(where.x, where.z, victimId) : [])];
    const witnesses: PersonId[] = [];
    if (zone && where) {
      for (const ag of zone.agents()) {
        if (ag.personId === victimId || ag.personId === actor) continue;
        const d = dist(ag.x, ag.z, where.x, where.z);
        if (d > 30) continue;
        const q = state.persons.get(ag.personId);
        if (!q || q.death) continue;
        if (ageYears(q, sim.absDay) < 14 || q.flags.player || defenders.includes(q.id)) continue;
        witnesses.push(q.id);
      }
    }
    const at: P2 = where ? { x: where.x, z: where.z } : (player?.body() ?? { x: 0, z: 0 });
    const id = arena.engage(
      [{ faction: 'player', people: [actor] }, { faction: 'defenders', people: defenders, mounted: defenders.filter((d) => !!zone?.agent(d)?.draw.mount) }],
      { at, yieldAllowed: false, reason: 'assault' },
    );
    if (id === 0) return { ok: false, message: 'Nothing comes of it.' };
    // an unarmed man or woman does not stand against a blade: they run for it (a bold one may strike back)
    const vf = arena.fighterOf(victimId);
    const bold = ARMED.has(victim.career) || victim.career === 'outlaw' || victim.traits.includes('brave') || victim.traits.includes('hot_tempered');
    if (vf && !bold) { vf.moraleBase = Math.min(vf.moraleBase, 8); vf.morale = Math.min(vf.morale, 12); }
    for (const w of witnesses) social?.adjustOpinion(w, actor, -10, 'saw you attack someone');
    if (victim.career !== 'outlaw') {
      // everyone round about takes fright for a while, and the place hears of it
      if (where) free?.alarm(where.x, where.z, victimId);
      sim.services.standing?.change(victim.settlement, victim.rankTier >= 5 ? -12 : victim.rankTier >= 3 ? -8 : -5, `you struck ${fullName(victim)}`);
    }
    social?.adjustOpinion(victimId, actor, -50, 'attacked me');
    if (defenders.length > 1) { const d = defenders[1]; zone?.say(d, 'Lay down that blade!', 3); notify('danger', `${defenders.length - 1} armed ${defenders.length === 2 ? 'man comes' : 'men come'} at you!`, actor); }
    assaults.set(id, { victim: victimId, witnessed: witnesses.length > 0 || defenders.length > 1 });
    zone?.say(victimId, bold ? 'You dog!' : 'Mercy! Help me!', 2.5);
    return { ok: true, message: `You strike at ${victim.first}!` };
  }

  /** A challenge to single combat, to yielding: honourable, no crime, nobody else joins in. The challenged man
   *  accepts unless he is hurt, or holds the challenger in contempt and is the weaker. */
  const duels = new Map<number, { a: PersonId; b: PersonId }>();
  function challenge(actor: PersonId, otherId: PersonId): ActionOutcome {
    const state = sim.state;
    const me = state.persons.get(actor);
    const other = state.persons.get(otherId);
    if (!me || !other || other.death) return { ok: false, message: 'They are not there.' };
    if (arena.inFight(otherId)) return { ok: false, message: 'They are already fighting.' };
    if (book.isHurt(otherId)) { zone?.say(otherId, 'Not while I bleed.', 2.5); return { ok: false, message: `${other.first} is hurt and will not fight.` }; }
    armForFight(actor);
    const where = zone?.agent(otherId);
    const at: P2 = where ? { x: where.x, z: where.z } : (player?.body() ?? { x: 0, z: 0 });
    const id = arena.engage([{ faction: 'player', people: [actor] }, { faction: 'challenged', people: [otherId] }], { at, yieldAllowed: true, reason: 'duel' });
    if (id === 0) return { ok: false, message: 'Nothing comes of it.' };
    duels.set(id, { a: actor, b: otherId });
    zone?.say(otherId, other.career === 'knight' ? 'So be it. Guard yourself!' : 'Have at you, then!', 2.5);
    return { ok: true, message: `You challenge ${other.first}. To the yield!` };
  }

  /** A fighting man the player controls carries his arms for real: a knight, a man-at-arms, a sergeant or a squire
   *  with nothing in his hand is given (once) the kit of his station, and it is put on. */
  const STATION_KIT: Record<string, ReadonlyArray<readonly [string, 'main' | 'off' | 'armour' | 'helmet']>> = {
    knight: [['sword', 'main'], ['shield', 'off'], ['mail_hauberk', 'armour'], ['kettle_hat', 'helmet']],
    man_at_arms: [['sword', 'main'], ['shield', 'off'], ['padded_armour', 'armour'], ['cap_helmet', 'helmet']],
    sergeant: [['sword', 'main'], ['shield', 'off'], ['padded_armour', 'armour'], ['cap_helmet', 'helmet']],
    squire: [['sword', 'main'], ['shield', 'off']],
  };
  function armForFight(person: PersonId): void {
    const p = sim.state.persons.get(person);
    if (!p || !economy) return;
    const kit = STATION_KIT[p.career];
    if (!kit || economy.inventory(person).equipment.main) return;
    for (const [good, slot] of kit) {
      if (economy.inventory(person).equipment[slot]) continue;
      if ((p.inventory[good] ?? 0) < 1) p.inventory[good] = (p.inventory[good] ?? 0) + 1;
      economy.equip(person, slot, good);
    }
    sim.state.touch(p);
  }

  const services: Services = { sim, arena, book, economy, social, zone, player, assault, challenge };
  free = makeFreeStrike(services);
  services.free = free;
  services.dummies = dummies;
  // the couched lance at someone not yet fighting: an attack on them, as the wheel's *Attack* would be
  port.rideDown = (victim) => assault(sim.state.run.playerId, victim).ok;
  sim.actions.register(createCombatProvider(services));
  sim.actions.register(createWarProvider(services));
  sim.actions.register(createWallWalkProvider(services));

  // ---- the API ----
  const listeners = arena.endListeners;
  const api: CombatModule = {
    tap: (x, z, yaw, ahead) => dummies.tap(x, z, yaw, ahead, 0.6),
    arena, book, port,
    engage: (sides: FightSide[], opts?: WarEngageOpts) => arena.engage(sides, opts),
    groups: (side) => arena.groups(side),
    orderGroup: (group, order) => arena.orderGroup(group, order),
    siegeStatus: () => arena.siegeStatus(),
    ladderSide: (side) => arena.ladderSide(side),
    dismay: (settlement, by) => arena.dismay(settlement, by),
    retask: (fight, tasks, companies) => arena.retask(fight, tasks, companies),
    sideOf: (person) => arena.fighterOf(person)?.side ?? -1,
    isFighting: (person) => arena.inFight(person),
    mustering: () => arena.mustering(),
    knock: (person, seconds) => { const f = arena.fighterOf(person); if (f?.active) arena.knockDown(f, seconds); },
    harm: (person, intensity, cause): HarmResult => {
      const p = sim.state.persons.get(person);
      if (!p) return 'dead';
      return harmPerson(gearEnv, book, sim.rng('combat'), p, intensity, cause);
    },
    hurt: (person, points, cause) => {
      const p = sim.state.persons.get(person);
      if (!p || p.death || points <= 0) return;
      p.health.hp = Math.max(0, p.health.hp - points / maxHpOf(p));
      sim.state.touch(p);
      const at = person === sim.state.run.playerId ? deps.player?.body() : null;
      if (at) arena.show(at.x, at.y + 1.9, at.z, Math.round(points), 'hurt');
      if (p.health.hp <= 0) book.kill(p, 'accident');
      void cause;
    },
    show: (x, y, z, n, tone) => arena.show(x, y, z, n, tone),
    wounds: (person): readonly Wound[] => book.wounds(person),
    onFightEnded: (fn) => {
      listeners.push(fn);
      return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); };
    },
    fightOf: (person) => arena.fighterOf(person)?.fight ?? 0,
    reasonOf: (person) => arena.fights.get(arena.fighterOf(person)?.fight ?? 0)?.reason ?? '',
    fallen: (person) => book.downBy(person),
    against: (person) => {
      const me = arena.fighterOf(person), f = me ? arena.fights.get(me.fight) : undefined;
      if (!me || !f) return null;
      const sides = f.sides.filter((_, i) => i !== me.side);
      const up = (s: { members: Fighter[] }): number => s.members.filter((m) => m !== me && m.active && !m.gone).length;
      return {
        factions: sides.map((s) => s.faction), people: sides.flatMap((s) => s.members.map((m) => m.personId).filter((id) => id > 0)),
        beside: f.sides[me.side] ? up(f.sides[me.side]) : 0, facing: sides.reduce((n, s) => n + up(s), 0),
      };
    },
    joinAlly: (person, ally) => arena.joinAlly(person, ally),
    disperse: (id) => { const f = arena.fights.get(id); if (f) arena.endFight(f, 'dispersed'); },
    anyFight: () => arena.anyFight(),
    blood: (person) => book.rec(person)?.blood ?? 1,
    bleeding: (person) => !!book.rec(person)?.wounds.some((w) => w.rate > 0),
    shootBeast: (person, animal) => {
      const a = zone?.agent(person);
      const an = zone?.animals().find((x) => x.id === animal);
      if (!a || !an || !zone) return false;
      const d = Math.hypot(an.x - a.x, an.z - a.z);
      if (d > 60) return false;
      // where it will be, and how high to hold for the fall of the arrow
      const v = 52, t = d / v;
      const y0 = zone.nav.groundY(a.x, a.z) + 1.45, y1 = zone.nav.groundY(an.x, an.z) + 0.9;
      const yaw = yawTo(a.x, a.z, an.x, an.z) + (arena.rng.next() - 0.5) * 0.035;
      const pitch = Math.atan2(y1 - y0 + 4.905 * t * t, d);
      const cp = Math.cos(pitch);
      arena.env.proj.launch({
        kind: 'arrow', x: a.x + Math.sin(yaw) * 0.5, y: y0, z: a.z + Math.cos(yaw) * 0.5, vx: Math.sin(yaw) * cp * v, vy: Math.sin(pitch) * v, vz: Math.cos(yaw) * cp * v,
        shooter: person, side: 0, fight: 0, dmg: 34, ap: 0, weapon: 'longbow', range: 120, hunt: true,
      });
      return true;
    },
    setButts: (list, heard) => {
      proj.setButts(list);
      proj.onStraw = heard && list.length ? (s) => {
        const player = s.shooter === sim.state.run.playerId;
        if (!player && !s.straw) return;
        if (s.butt) arena.env.fx.add('chips', s.x, s.y, s.z, 0.35);
        heard({ shooter: s.shooter, player, butt: s.butt ?? 0, u: s.butt_u ?? null, v: s.butt_v ?? null, x0: s.x0, z0: s.z0 });
      } : null;
    },
    pullArrows: () => proj.pull(),
    shootButt: (person, butt, u, v) => {
      const a = zone?.agent(person), b = proj.butts.find((q) => q.id === butt);
      if (!a || !b || !zone) return false;
      // the point of the face he means (right as he sees it is the target's own left)
      const tx = b.x + Math.cos(b.yaw) * u, tz = b.z - Math.sin(b.yaw) * u, ty = b.y + v;
      const speed = 46, yaw = yawTo(a.x, a.z, tx, tz);
      const ox = a.x + Math.sin(yaw) * 0.4, oz = a.z + Math.cos(yaw) * 0.4, oy = zone.nav.groundY(a.x, a.z) + 1.45;
      const pitch = provenPitch(Math.hypot(tx - ox, tz - oz), ty - oy, speed), cp = Math.cos(pitch);
      proj.launch({
        kind: 'arrow', x: ox, y: oy, z: oz, vx: Math.sin(yaw) * cp * speed, vy: Math.sin(pitch) * speed, vz: Math.cos(yaw) * cp * speed,
        shooter: person, side: 0, fight: 0, dmg: 0, ap: 0, weapon: 'longbow', range: 120, straw: true,
      });
      return true;
    },
    mend: (person) => { const p = sim.state.persons.get(person); if (p && !p.death) book.mend(p); },
    close: (patient, n) => { const q = sim.state.persons.get(patient); return q ? book.close(q, n) : 0; },
    tend: (healer, patient) => {
      const h = sim.state.persons.get(healer);
      const q = sim.state.persons.get(patient);
      if (!h || !q) return { ok: false, message: 'No one to tend.' };
      const r = book.tend(q, skillOf(h, 'medicine'), sim.rng('combat'));
      return { ok: r.tended > 0, message: r.message };
    },
    player: port,
    takeBeast: (animal) => arena.takeBeast(animal),
    debug: {
      skirmish: (kind, count) => debugSkirmish(kind, count),
      giveKit: () => { /* replaced below */ },
    },
    dispose: () => { for (const off of offs.splice(0)) off(); },
  };
  sim.services.combat = api;
  // a game saved in the middle of a fight loads with the fight gone: its action time must not stay on
  if (sim.state.clock.actionTime) sim.dispatch({ type: 'setActionTime', on: false });
  // a game saved in the tactical view's slow motion comes back at normal speed
  if (sim.state.clock.speed < 1) sim.dispatch({ type: 'setSpeed', speed: 1 });

  // ---- systems ----
  const offs: Array<() => void> = [];
  // hero pass: the walls of a hostile place shoot at the player and at a host before them (wallfire.ts)
  const wallFire = makeWallFire(sim, arena);
  offs.push(sim.registerSystem({
    name: 'combat.step', phase: 'perStep', order: 65,
    run: (_c, info) => {
      try {
        arena.step(info.dt);
        free?.step(info.dt);
        ambush(info.dt);
        wallFire.step(info.dt);
      } catch (err) {
        // a fight must never take the simulation down with it: break everything off and carry on
        console.error('[combat] step failed, fights dispersed', err);
        arena.reset();
      }
      checkT -= info.dt;
      if (checkT <= 0) { checkT = 1; if (arena.fightNearPlayer() !== actionTimeOwned) syncFightState(); }
    },
  }));
  let checkT = 1;
  offs.push(sim.registerSystem({
    name: 'combat.hour', phase: 'hourly', order: 40,
    run: () => { book.hour((id) => arena.byKey.has(id)); },
  }));
  offs.push(sim.registerSystem({
    name: 'combat.day', phase: 'daily', order: 40,
    run: (_c, info) => {
      dailyCare(sim.state, book, healers, sim.rng('combat'), info.absDay);
      book.day(info.absDay, (id) => { const p = sim.state.persons.get(id); return p ? healers.skillIn(sim.state, p.settlement, info.absDay) : 0; });
    },
  }));

  // ---- the view ----
  chainCharacters(sim.view, () => arena.corpseDraws());
  chainAnimals(sim.view, () => arena.beastCorpseDraws());
  chainFx(sim.view, (into) => fx.drain(into));
  chainProjectiles(sim.view, () => proj.view());
  // the siege works of a storm (rams, ladders, engines) and the stones that fall on the walls
  sim.view.setSource('siegeWorks', () => arena.siegeWorkDraws());
  sim.view.setSource('drainNumbers', () => arena.drainNumbers());
  proj.onFire = (s) => arena.env.fireLands?.(s.x, s.z, s.shooter, !!arena.fights.get(s.fight)?.scene);
  proj.onLand = (s) => { const f = arena.fights.get(s.fight); if (f?.scene) f.scene.stoneLanded(s); else f?.field?.landed(s); };
  offs.push(() => { sim.view.setSource('siegeWorks', undefined); sim.view.setSource('drainNumbers', undefined); sim.view.setSource('drainKnocks', undefined); proj.onLand = null; proj.onFire = null; });

  // ---- the world around the fights ----
  const prevHostile = sim.hostileNear;
  sim.hostileNear = () => arena.fightNearPlayer() || prevHostile();

  const ev = sim.events;
  offs.push(
    ev.on('playerSwitched', (e) => { port.reset(); armForFight(e.to); }),
    ev.on('playerDied', () => { arena.dropPlayer(); }),
    ev.on('gameOver', () => { arena.reset(); free?.reset(); }),
    ev.on('death', (e) => { book.forget(e.person); arena.onDeath(e.person); }),
  );
  // the lord (or whoever the run is played as) carries the arms of his station from the first morning
  armForFight(sim.state.run.playerId);

  // ---- wolves close in on a lone traveller ----
  let circled = 0;
  let ambushAt = 30;
  let ambushClock = 0;
  function ambush(dt: number): void {
    ambushClock += dt;
    if (ambushClock < 1 || !zone) return;
    const span = ambushClock;
    ambushClock = 0;
    const pid = sim.state.run.playerId;
    const body = player?.body();
    // (nor through the poles of a cage: they smell the fire, and the men about it)
    if (!body || arena.fighterOf(pid)?.fight || sim.services.hero?.caged?.()) { circled = 0; return; }
    const wolves = zone.animals().filter((an) => an.kind === 'wolf' && an.hostile && !arena.byKey.has(1_000_000_000 + an.id) && dist(an.x, an.z, body.x, body.z) < AMBUSH_RADIUS);
    if (wolves.length === 0) { circled = Math.max(0, circled - span * 2); return; }
    const s = sim.world.nearestSettlement(body.x, body.z);
    if (dist(s.x, s.z, body.x, body.z) - s.radius < 45) { circled = 0; return; }
    circled += span;
    if (circled === span) ambushAt = 6 + sim.rng('combat').next() * 7;
    // (they spring when the ring is drawn in, or at once on one who walks into them)
    const close = wolves.some((an) => dist(an.x, an.z, body.x, body.z) < 9);
    if (circled < ambushAt && !close) return;
    circled = 0;
    const picked = wolves.sort((x, y) => dist(x.x, x.z, body.x, body.z) - dist(y.x, y.z, body.x, body.z)).slice(0, 4).map((an) => an.id);
    const id = arena.engage([{ faction: 'player', people: [pid] }, { faction: 'wolves', people: [], animals: picked }], { at: body, reason: 'wolves' });
    if (id) notify('danger', 'The wolves are closing in!', pid);
  }

  // ---- dev hooks ----
  function debugSkirmish(kind: 'bandits' | 'wolves', count: number): number {
    const body = player?.body();
    const pid = sim.state.run.playerId;
    if (!body) return 0;
    const ahead = (r: number, spread: number): P2 => ({ x: body.x + Math.sin(body.yaw + spread) * r, z: body.z + Math.cos(body.yaw + spread) * r });
    // what the scene summoned goes when the fight is over
    const tidy = (fightId: number, people: PersonId[], animals: number[]): number => {
      if (fightId === 0) { for (const id of people) zone?.dismiss?.(id); for (const id of animals) zone?.dismissAnimal?.(id); return 0; }
      const off = api.onFightEnded((r) => {
        if (r.id !== fightId) return;
        off();
        for (const id of people) zone?.dismiss?.(id);
        for (const id of animals) zone?.dismissAnimal?.(id);
      });
      return fightId;
    };
    if (kind === 'wolves' && zone?.summonAnimal) {
      const ids: number[] = [];
      for (let i = 0; i < count; i++) { const at = ahead(14 + i * 1.2, (i - (count - 1) / 2) * 0.5); ids.push(zone.summonAnimal('wolf', at.x, at.z, true)); }
      return tidy(arena.engage([{ faction: 'player', people: [pid] }, { faction: 'wolves', people: [], animals: ids }], { at: body, reason: 'wolves' }), [], ids);
    }
    const people: PersonId[] = [];
    const me = sim.state.persons.get(pid);
    if (!me) return 0;
    for (const r of sim.state.residentsOf(me.settlement)) {
      if (people.length >= count) break;
      if (r.id === pid || r.sex !== 'm' || r.household === me.household || ageYears(r, sim.absDay) < 16 || ageYears(r, sim.absDay) > 45 || arena.inFight(r.id)) continue;
      if (zone?.summon) { const at = ahead(11 + people.length * 0.8, (people.length - (count - 1) / 2) * 0.55); zone.summon(r.id, at.x, at.z, body.yaw + Math.PI); }
      people.push(r.id);
    }
    return tidy(arena.engage([{ faction: 'player', people: [pid] }, { faction: 'bandits', people }], { at: body, reason: 'bandits' }), people, []);
  }
  api.debug.giveKit = (person, kit) => arena.setKitOverride(person, kit);

  void PROVIDER_ID;
  return api;
}
void adjustOpinion; void S;
