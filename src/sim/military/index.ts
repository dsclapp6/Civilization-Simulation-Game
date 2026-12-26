// The military (wave 3): forces of every House, levies and recruitment, armies on the map, battles, sieges,
// raids, ransom, and the player's military life. `installMilitary(sim, deps)` registers the macro systems on
// the scheduler, the map-marker wrapper, and `sim.services.military`; everything works headless (no zone,
// player, combat or politics needed — the others are looked up lazily on `sim.services`).
import { dist } from '../../core/math';
import { setRank } from '../succession';
import { NONE, ageYears, type HouseId, type Person, type PersonId } from '../state';
import type { ArmyView } from '../wave3';
import type { Wave3Deps } from '../wave3deps';
import type { Simulation } from '../sim';
import {
  addMan, armiesOf, detailOf, disband, giveOrder, nearestSettlementId, raise, removeMen, settlementPoint, upkeepDay, viewOf,
} from './armies';
import { answers, hopeAgainst, sitsStill } from './answer';
import { battleInfo, checkContacts, defendersOf, onFightEnded, retaskStorm, fallBack, soundRetreat, startBattle, stepBattles, takeUp } from './battle';
import { defaultPlan, planEffect } from './plan';
import { fortBonus } from './siege';
import { dailyCampaign, defendHour, hourlyArmies, queueHour, thinkHour } from './campaign';
import { CareerSystem } from './career';
import { CFG } from './config';
import { ForceCache, armsQuality, levySizeFor, recruitTests } from './forces';
import { AlertSystem } from './alert';
import { battleGroupsOf, orderGroupOf } from './command';
import { captiveOf, captiveView, freeCaptive, holdCaptive, payRansom, ransomValue, tickCaptives, adoptCaptive } from './harm';
import { installMarkers } from './markers';
import { RAZED } from '../happenings/rebuild';
import { RaidSystem } from './raid';
import { launchRaid, raidersDay } from './raiders';
import { freshMen } from './recruits';
import { Realm } from './realm';
import { SiegeSystem } from './siege';
import { Mil } from './store';
import { MusterView } from './musterview';
import { UNIT_CHAR, CHAR_UNIT, type MilitaryRuntime, type UnitKind } from './types';

const contexts = new WeakMap<Simulation, Mil>();
/** Offices that come with a title (politics `officeFor`): the others change nothing about who rules what. */
const TITLE_OFFICES: ReadonlySet<string> = new Set(['lord', 'baron', 'earl', 'king', 'abbot', 'bishop']);
/** The module's internal context (tests, tools and the dev pages). */
export function militaryContext(sim: Simulation): Mil {
  const m = contexts.get(sim);
  if (!m) throw new Error('installMilitary has not run for this simulation');
  return m;
}

export type { MilitaryRuntime } from './types';
export * from './types';

export function installMilitary(sim: Simulation, deps: Wave3Deps): MilitaryRuntime {
  const M = new Mil(sim, deps);
  contexts.set(sim, M);
  M.realm = new Realm(M);
  M.forces = new ForceCache(M);
  M.sieges = new SiegeSystem(M);
  M.raids = new RaidSystem(M);
  M.career = new CareerSystem(M);
  M.alerts = new AlertSystem(M);
  const offs: Array<() => void> = [];
  const muster = new MusterView(M);

  // ---- the combat module installs after us: hook its fight reports on first use ----
  let hooked: unknown = null;
  const ensureHooks = (): void => {
    const c = sim.services.combat;
    if (!c || hooked === c) return;
    hooked = c;
    offs.push(c.onFightEnded((r) => onFightEnded(M, r)));
  };

  // ---- systems ----
  // The day's military work is dealt out over the hours so no frame carries all of it: wars at midnight (military.day),
  // then each part at an hour of its own; armies think and draw their keep in the hour of their number.
  offs.push(sim.registerSystem({
    name: 'military.hour', phase: 'hourly', order: 60, shards: 5,
    run: (_ctx, info, shard = 0) => {
      const h = info.hour;
      // one frame never carries the whole hour: the daily jobs, the armies' movement, their thinking, their keep and contacts are shards
      if (shard === 0) {
        ensureHooks();
        if (h % 3 === 0) M.time('day.answers', () => answers(M));
        else if (h === 5) queueHour(M);
        else if (h === 8) M.career.daily();
        else if (h === 11) defendHour(M);
        else if (h === 14) M.time('day.captives', () => tickCaptives(M));
        else if (h === 17) M.time('day.sieges', () => M.sieges.tick());
        else if (h === 20) M.time('day.repair', () => repairDamage(M));
        else if (h % 6 === 1) M.time('day.raiders', () => raidersDay(M));
        return;
      }
      if (M.data.armies.length === 0 && M.data.battles.length === 0) return;
      if (shard === 1) M.time('hour.armies', () => hourlyArmies(M));
      else if (shard === 2) thinkHour(M, h);
      else if (shard === 3) {
        M.time('day.upkeep', () => {
          for (const a of M.allArmies().slice()) {
            if (a.id % 24 !== h || !M.armyById.has(a.id) || a.reason === 'sally') continue;
            upkeepDay(M, a);
          }
        });
      } else {
        M.time('hour.contacts', () => checkContacts(M));
        M.touch();
      }
    },
  }));
  offs.push(sim.registerSystem({
    name: 'military.day', phase: 'daily', order: 60,
    run: () => {
      ensureHooks();
      // caches are rebuilt at the start of every day, so a loaded game decides exactly as the original
      M.forces.clear();
      M.realm.invalidate();
      M.time('day.campaign', () => dailyCampaign(M));
      void CFG;
    },
  }));
  offs.push(sim.registerSystem({
    name: 'military.step', phase: 'perStep', order: 65,
    run: (_ctx, info) => {
      if (M.data.battles.length > 0) stepBattles(M, info.dt);
      if (M.data.armies.length > 0) { M.career.carry(); muster.step(info.dt); }
    },
  }));

  // ---- the player's world ----
  offs.push(sim.events.on('playerSwitched', () => M.career.reset()));
  // who rules what changes with deaths and oaths
  // only what moves a lordship or a House's head changes the realm (most deaths and offices do not)
  offs.push(sim.events.on('inheritance', () => M.realm.invalidate()));
  offs.push(sim.events.on('death', (e) => { if (e.wasHead || M.state.titlesHeldBy(e.person).size > 0) M.realm.invalidate(); }));
  offs.push(sim.events.on('office', (e) => { if (TITLE_OFFICES.has(e.office)) M.realm.invalidate(); }));
  for (const ev of ['stance', 'war'] as const) offs.push(sim.events.on(ev, () => M.realm.invalidateEnmity()));
  offs.push(sim.events.on('captured', (e) => adoptCaptive(M, e.captive, e.captor, e.ransom)));
  const prevHostile = sim.hostileNear;
  sim.hostileNear = () => M.data.battles.some((b) => b.fight !== 0 && b.result === '') || prevHostile();
  offs.push(installMarkers(M));
  // gates and breaches for the renderer (and anything else that draws): cheap, the list is rebuilt only when it can have changed
  sim.view.setSource('forts', () => M.alerts.forts());
  sim.view.setSource('fortsVersion', () => M.alerts.version());
  offs.push(() => { sim.view.setSource('forts', undefined); sim.view.setSource('fortsVersion', undefined); });

  const toView = (id: number): ArmyView | undefined => { const a = M.army(id); return a ? viewOf(M, a) : undefined; };

  const api: MilitaryRuntime = {
    // ---- the cross-module surface (sim/wave3.ts) ----
    armies: () => M.allArmies().map((a) => viewOf(M, a)),
    raise: (house, reason) => raise(M, house, reason)?.men.length ?? 0,
    armyOf: (person) => M.armyOfPerson.get(person) ?? 0,

    // ---- armies ----
    armyDetail: (id) => { const a = M.army(id); return a ? detailOf(M, a) : null; },
    armiesOf: (house) => armiesOf(M, house),
    roster: (id) => {
      const a = M.army(id);
      return a ? a.men.map((p, i) => ({ person: p, kind: CHAR_UNIT[a.units[i]] ?? 'levy' })) : [];
    },
    raiseArmy: (house, reason, opts) => raise(M, house, reason, opts)?.id ?? 0,
    order: (id, order) => { const a = M.army(id); return a ? giveOrder(M, a, order) : { ok: false, reason: 'No such army' }; },
    disband: (id) => { const a = M.army(id); if (!a) return { ok: false, reason: 'No such army' }; if (a.engaged) return { ok: false, reason: 'The army is in battle' }; disband(M, a); return { ok: true }; },
    raid: (house, settlement, opts) => launchRaid(M, house, settlement, opts?.size ?? 60),
    raidsDue: () => M.data.raidNext ?? -1,
    declareFeud: (a, b, days, cause) => M.declareFeud(a, b, days, cause),
    hostile: (a, b) => M.realm.hostile(a, b),

    // ---- forces ----
    forces: (house) => M.forces.summary(house),
    strength: (house) => M.forces.summary(house).strength,
    standing: (house) => M.forces.standing(house),
    levyPool: (house) => M.forces.summary(house).levyPool,
    levySize: (house, reason) => levySizeFor(M, house, reason),
    lordHouse: (settlement) => M.realm.lordHouse(settlement),
    occupy(settlement, by) {
      M.data.occupied[settlement] = { by, until: M.day + 28 };
      M.touch();
      M.sim.view?.lordsChanged?.();
      M.log('siege', `${M.placeName(settlement)} was taken by ${M.houseName(by)}.`, []);
    },
    holderOf: (settlement) => M.realm.holderOf(settlement),
    holdGate: (building, open) => M.alerts.hold(building, open),
    recruitTests(person) {
      const p = M.person(person);
      if (!p) return [];
      return recruitTests(M, p, false).map((t) => ({ role: t.role, label: t.label, met: t.met, lines: t.lines }));
    },
    hireMercenaries(house, count, kind) {
      return hire(M, house, count, kind);
    },
    retreat(armyId) {
      const a = M.army(armyId);
      return a ? soundRetreat(M, a) : { ok: false, reason: 'No such army' };
    },
    fallBack(armyId, from) {
      const a = M.army(armyId);
      return a ? fallBack(M, a, from) : { ok: false, reason: 'No such army' };
    },
    surrender: (settlement) => M.sieges.yieldTo(settlement),
    onMeet(fn) { M.meet = fn; },
    fieldBattle(armyId, foeId) {
      const a = M.army(armyId), d = M.army(foeId);
      if (!a || !d || a.engaged || d.engaged) return { ok: false, reason: 'There is nobody to fight' };
      startBattle(M, a, d, { fixed: true });
      return { ok: true };
    },
    hopeAgainst(armyId, sid) { const a = M.army(armyId); return !a ? 0 : sitsStill(M, sid) ? 1 : hopeAgainst(M, a, sid); },
    stormNow(armyId, muster) {
      const a = M.army(armyId);
      if (!a) return { ok: false, reason: 'No such army' };
      let rec = M.data.sieges.find((s) => s.army === armyId);
      if (!rec) {
        // just arrived before the walls: the siege begins, and the storm at once
        const sid = a.target?.settlement ?? a.objective ?? nearestSettlementId(M, a.x, a.z);
        if (sid === undefined) return { ok: false, reason: 'There is nothing here to storm' };
        rec = M.sieges.begin(a, sid) ?? undefined;
        if (!rec) return { ok: false, reason: 'The place cannot be besieged' };
      }
      M.muster = muster ?? null;
      try { M.sieges.assault(rec, a); } finally { M.muster = null; }
      return { ok: true };
    },
    takeUp: (armyId) => takeUp(M, armyId),
    assaultPlan(armyId) {
      const a = M.army(armyId);
      if (!a) return null;
      if (!a.plan) a.plan = defaultPlan(M, a);
      const sid = M.data.sieges.find((s) => s.army === armyId)?.settlement ?? a.target?.settlement ?? a.objective ?? nearestSettlementId(M, a.x, a.z);
      if (sid === undefined) return { plan: a.plan, note: '', defenders: 0, walls: 1, target: -1 };
      const def = defendersOf(M, sid, M.realm.holderOf(sid));
      // in the storm the garrison stands as an army of its own in the battle
      const fight = M.data.battles.find((b) => b.siege === sid && b.a === armyId && b.result === '');
      const defenders = Math.max(def.people.length, fight ? M.army(fight.d)?.men.length ?? 0 : 0);
      const walls = fortBonus(M, sid);
      return { plan: a.plan, note: planEffect(a.plan, a, defenders, walls).note, defenders, walls, target: sid };
    },
    setCompanyTask(armyId, company, task) {
      const a = M.army(armyId);
      const c = a?.plan?.companies.find((x) => x.id === company);
      if (!a || !c) return { ok: false, reason: 'No such company' };
      c.task = task; retaskStorm(M, a); M.touch();
      return { ok: true };
    },
    moveMen(armyId, from, to, kind, n) {
      const a = M.army(armyId);
      const f = a?.plan?.companies.find((x) => x.id === from), t = a?.plan?.companies.find((x) => x.id === to);
      if (!a || !f || !t) return { ok: false, reason: 'No such company' };
      const k = Math.min(n, f.men[kind] ?? 0);
      if (k <= 0) return { ok: false, reason: 'None of them there' };
      f.men[kind] = (f.men[kind] ?? 0) - k; t.men[kind] = (t.men[kind] ?? 0) + k; retaskStorm(M, a); M.touch();
      return { ok: true };
    },
    setCaptain(armyId, company, captain) {
      const a = M.army(armyId);
      const c = a?.plan?.companies.find((x) => x.id === company);
      if (!a || !c) return { ok: false, reason: 'No such company' };
      if (captain !== a.commander && !a.men.includes(captain)) return { ok: false, reason: 'He is not with the army' };
      c.captain = captain; retaskStorm(M, a); M.touch();
      return { ok: true };
    },
    reinforce(armyId, counts) {
      const a = M.army(armyId);
      if (!a) return 0;
      let n = 0;
      for (const p of freshMen(M, a.house, a.home, counts)) { addMan(M, a, p.person, p.kind); n++; }
      M.touch();
      return n;
    },
    garrison(sid, counts) {
      const house = M.realm.holderOf(sid);
      if (!house) return 0;
      const n = freshMen(M, house, sid, counts).length;
      M.touch();
      return n;
    },
    armsQuality: (person) => { const p = M.person(person); return p ? armsQuality(M, p) : 0; },

    // ---- battles, sieges, raids, ransom ----
    sieges: () => M.sieges.views(),
    siegeAt: (settlement) => { const r = M.sieges.recOf(settlement); return r ? M.sieges.view(r) : null; },
    battles: () => battleInfo(M),
    captives: () => M.data.captives.map((c) => captiveView(M, c)),
    captiveOf: (person) => { const c = captiveOf(M, person); return c ? captiveView(M, c) : null; },
    payRansom: (captive, payer) => payRansom(M, captive, payer),
    ransomValue: (person) => { const p = M.person(person); return p ? ransomValue(M, p) : 0; },

    // ---- the player's military life ----
    service: () => M.career.service(),
    answerCall: (accept) => M.career.answerCall(accept),
    leaveService: () => M.career.leaveService(),
    discharge: () => M.career.discharge(),
    command: (order) => M.career.command(order),
    commandLevel: (person) => M.career.commandLevel(person),
    joinArmy: (army, person) => M.career.joinArmy(army, person),
    callLevy() {
      const p = M.alive(M.playerId);
      if (!p) return { ok: false, reason: 'Nobody to command' };
      const house = M.state.houses.get(p.house);
      if (!house || house.head !== p.id) return { ok: false, reason: 'Only the head of a House calls its levy' };
      if (p.rankTier < 5 && M.realm.settlementsOf(house.id).length === 0) return { ok: false, reason: 'You hold no manor to raise a levy from' };
      if (M.allArmies().some((a) => a.house === house.id && a.reason !== 'sally')) return { ok: false, reason: 'Your House already has an army in the field' };
      const a = raise(M, house.id, 'war', { commander: p.id, join: p.id });
      if (!a) return { ok: false, reason: 'There are not enough men to raise' };
      M.data.player.last = a.id;
      M.career.joinSelf(a);
      return { ok: true };
    },

    // ---- civilization pass, wave B: alert and forts, captives taken outside battle, troop groups (docs/WAR.md) ----
    alertOf: (settlement) => M.alerts.alertOf(settlement),
    fortState: (building) => M.alerts.fortState(building),
    battleGroups: (side) => battleGroupsOf(M, side),
    orderGroup: (group, order) => orderGroupOf(M, group, order),
    takeCaptive: (captive, captor, opts) => holdCaptive(M, captive, captor, opts),
    release: (captive, reason) => freeCaptive(M, captive, reason),
  };
  void toView; void nearestSettlementId; void ageYears; void setRank; void dist; void UNIT_CHAR;
  // A detail fight cannot resume after a load (it lived in the arena): its battle is settled by the macro model at once, with the
  // player's own place in the line spared as it was in the fight.
  for (const rec of M.data.battles) {
    if (rec.fight === 0) continue;
    rec.fight = 0;
    rec.detailA = rec.detailA.filter((id) => id === M.playerId);
    rec.detailD = rec.detailD.filter((id) => id === M.playerId);
    rec.clock = 0;
    M.touch();
  }
  sim.services.military = api;
  return api;
}

/** Mercenary companies for hire (SPEC §13): free swords taken on at a signing fee and a daily wage. */
function hire(M: Mil, house: HouseId, count: number, kind: 'archer' | 'man_at_arms' | 'crossbow' = 'man_at_arms'): number {
  const h = M.state.houses.get(house);
  if (!h || count <= 0) return 0;
  const seat = M.settlementById.get(h.seat);
  if (!seat) return 0;
  const taken = new Set(Object.keys(M.data.hired).map(Number));
  const cands: Array<{ p: ReturnType<Mil['person']> & object; score: number }> = [];
  for (const s of M.world.settlements) {
    if (dist(s.x, s.z, seat.x, seat.z) > 5500) continue;
    for (const p of M.state.residentsOf(s.id)) {
      if (p.sex !== 'm' || p.estate === 'clergy' || p.flags.captive || taken.has(p.id) || M.armyOfPerson.has(p.id)) continue;
      const age = ageYears(p, M.day);
      if (age < 18 || age > 42 || p.health.hp < 0.8) continue;
      if (p.house === house || p.id === M.playerId) continue;
      const free = p.career === 'labourer' || p.career === 'soldier' || p.career === 'cottar' || p.career === 'none' || p.career === 'outlaw' || p.career === 'archer' || p.career === 'crossbowman' || p.career === 'man_at_arms';
      if (!free) continue;
      const score = p.trained.str + p.trained.end + (kind === 'archer' || kind === 'crossbow' ? (p.skills.archery / 40) : (p.skills.melee / 40)) + (p.career === 'soldier' ? 6 : 0) + (p.id % 7) * 0.01;
      cands.push({ p, score });
    }
  }
  cands.sort((a, b) => b.score - a.score || a.p.id - b.p.id);
  const fee = 12;
  const wage = kind === 'man_at_arms' ? 5 : 3.5;
  let n = 0;
  for (const c of cands) {
    if (n >= count) break;
    if (M.realm.debit(house, fee, 'Mercenaries hired') < fee - 0.01) break;
    c.p.money = Math.round((c.p.money + fee) * 100) / 100;
    M.state.touch(c.p);
    M.data.hired[c.p.id] = { h: house, w: wage, u: M.day + 32, k: kind === 'archer' ? 'a' : kind === 'crossbow' ? 'x' : 'm' };
    n++;
  }
  if (n > 0) {
    // they go straight to a mustering army of the House, if there is one
    const a = M.allArmies().find((x) => x.house === house && (x.task === 'muster' || x.task === 'garrison') && x.reason !== 'sally');
    if (a) {
      for (const c of cands) {
        const rec = M.data.hired[c.p.id];
        if (!rec || rec.h !== house || M.armyOfPerson.has(c.p.id)) continue;
        a.men.push(c.p.id);
        a.units += rec.k === 'a' ? 'a' : rec.k === 'x' ? 'x' : 'c';
        M.armyOfPerson.set(c.p.id, a.id);
      }
    }
    M.touch();
    M.log('muster', `${M.houseName(house)} hired ${n} mercenaries.`);
  }
  return n;
}

/** Buildings damaged by raids and sieges are repaired slowly by the settlement's carpenters and masons (a quarter of the places each day). */
function repairDamage(M: Mil): void {
  const day = Math.floor(M.day);
  const besieged = new Set(M.data.sieges.map((s) => s.settlement));
  for (const s of M.world.settlements) {
    if ((s.id + day) % 4 !== 0 || besieged.has(s.id)) continue;
    for (const b of M.state.buildingsAt.get(s.id) ?? []) {
      // (what is broken down altogether waits for its builders: sim/happenings/rebuild.ts)
      if (b.damage <= 0 || b.onFire || (b.damage >= RAZED && M.sim.services.construction && M.sim.services.happenings)) continue;
      b.damage = Math.max(0, Math.round((b.damage - 0.05) * 1000) / 1000);
      M.state.touchBuilding(b);
    }
  }
}
