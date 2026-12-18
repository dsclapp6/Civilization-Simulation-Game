// Politics & rival AI (wave 3, SPEC §15, §16, §7, §20). `installPolitics(sim, deps)` registers
// `sim.services.politics` and the macro systems (daily / seasonal / yearly hooks, time-sliced across
// the Houses). It works headless and without the other wave 3 modules: with no military installed,
// wars are fought on paper; with it, battles and sieges report in through `reportBattle` and the
// `siege` events. See docs/POLITICS.md.
import type { Simulation } from '../sim';
import { setSuccessionHooks } from '../succession';
import { fullName, TITLE_RANK, type HouseId, type PersonId, type TitleId } from '../state';
import type { Wave3Deps } from '../wave3deps';
import type { WarView } from '../wave3';
import { Ai } from './ai';
import { PoliticsCore, YEAR } from './core';
import { Diplomacy } from './diplomacy';
import { Management } from './management';
import { Offices, OFFICE_BUCKETS } from './offices';
import { Realms } from './realm';
import { claimsOfHouse, claimsOnTitle, transferTitle } from './titles';
import { politicsActions, politicsTopics } from './talk';
import type { HouseView, PoliticsRuntime, ProposalKind } from './types';
import { Unrest } from './unrest';
import { Wars } from './wars';

export type { PoliticsRuntime } from './types';
export type * from './types';

const installed = new WeakMap<Simulation, PoliticsRuntime>();

/** The parts behind the API, for tests and tools. Not part of any contract. */
export interface PoliticsInternals {
  core: PoliticsCore; wars: Wars; diplo: Diplomacy; realms: Realms; offices: Offices; unrest: Unrest; manage: Management; ai: Ai;
}
const internals = new WeakMap<Simulation, PoliticsInternals>();
export function politicsInternals(sim: Simulation): PoliticsInternals | undefined { return internals.get(sim); }

/** The runtime installed in a simulation, if any (tests, tools, the UI). */
export function politicsOf(sim: Simulation): PoliticsRuntime | undefined { return installed.get(sim); }

export function installPolitics(sim: Simulation, deps: Pick<Wave3Deps, 'economy' | 'social'>): PoliticsRuntime {
  const existing = installed.get(sim);
  if (existing) return existing;
  const core = new PoliticsCore(sim, deps);
  const wars = new Wars(core);
  const diplo = new Diplomacy(core, wars);
  const realms = new Realms(core, wars, diplo);
  const offices = new Offices(core);
  const unrest = new Unrest(core, offices);
  const manage = new Management(core, offices, wars);
  const ai = new Ai(core, wars, diplo);
  wars.endListeners.push((w) => realms.warEnded(w.id));
  if (!core.save.diffApplied) realms.applyDifficulty();

  // ---- macro systems ----
  const offs: Array<() => void> = [];
  offs.push(sim.registerSystem({
    name: 'politics.daily', phase: 'daily', order: 70,
    run: () => {
      core.invalidate();
      wars.daily();
    },
  }));
  // the rest of the day's politics is dealt out over three hours (even hours are the Houses' thinking, odd the offices)
  offs.push(sim.registerSystem({
    name: 'politics.slices', phase: 'hourly', order: 72,
    run: (_ctx, info) => {
      if (info.hour === 6) unrest.slice(Math.floor(info.absDay));
      else if (info.hour === 10) { core.invalidate(); realms.coalitionsDaily(); }
      else if (info.hour === 14) diplo.expire();
    },
  }));
  // the Houses think and the posts are reviewed a little each hour, so no frame carries the whole day
  offs.push(sim.registerSystem({
    name: 'politics.hourly', phase: 'hourly', order: 70, shards: OFFICE_BUCKETS + 1,
    run: (_ctx, info, shard = 0) => {
      // shard 0 finds who is due (and refreshes the snapshot), the others work through it a stage at a time
      if (shard === 0) { ai.hourlyBegin(info.hourIndex); offices.hourlyBegin(info.hour); return; }
      ai.hourlyStage();
      offices.hourlyStage(shard - 1);
    },
  }));
  offs.push(sim.registerSystem({
    name: 'politics.seasonal', phase: 'seasonal', order: 70, shards: 4,
    run: (_ctx, _info, shard = 0) => {
      if (shard === 0) { core.invalidate(); unrest.bandsSeasonal(); }
      else if (shard === 1) realms.coalitionsSeasonal();
      else if (shard === 2) manage.seasonal();
      else decayTies(core);
    },
  }));
  offs.push(sim.registerSystem({
    name: 'politics.yearly', phase: 'yearly', order: 70,
    run: () => {
      core.invalidate();
      diplo.refreshKin();
      realms.yearly();
    },
  }));

  // ---- events ----
  offs.push(sim.events.on('marriage', (e) => diplo.onMarriage(e)));
  offs.push(sim.events.on('inheritance', (e) => realms.onInheritance(e)));
  offs.push(sim.events.on('siege', (e) => wars.onSiege(e)));
  offs.push(sim.events.on('playerSwitched', (e) => {
    core.invalidate();
    // letters and petitions follow the House and the lordship to the new character
    core.save.inbox = core.save.inbox.filter((p) => p.to === core.playerHouse);
    for (const pt of core.save.petitions) pt.to = e.to;
    core.touch();
  }));

  // the monks vote for their abbot and prior
  setSuccessionHooks(core.state, {
    religiousHead: (_ctx, title, dead) => offices.electMonk(title, dead),
  });

  // ---- conversation topics and the action on "self" ----
  const runtime: PoliticsRuntime = {
    // ---- the contract ----
    stance: (a, b) => core.stance(a, b),
    wars: () => core.save.wars.map(view),
    warsOf: (h) => core.warsOf(h).map(view),
    liegeOf: (h) => core.liegeOf(h),
    strength: (h) => core.strengthOf(h),
    reportBattle: (war, attackerWon, weight) => wars.reportBattle(war, attackerWon, weight),

    // ---- houses and realms ----
    actors: () => core.actors().slice().sort((a, b) => core.strengthOf(b) - core.strengthOf(a) || a - b),
    houseView: (h, from) => houseView(core, h, from),
    realmLeader: (h) => core.realmLeader(h),
    vassalsOf: (h) => core.vassalsOf(h).slice(),
    primaryTitle: (h) => core.primaryTitle(h)?.id ?? 0,
    neighbours: (h) => core.neighbours(h).slice(),
    realmShare: (h) => core.realmShare(h),
    stats: () => ({ ...core.save.stats }),

    // ---- claims ----
    claimsOn: (t) => { const x = core.state.titles.get(t); return x ? claimsOnTitle(core, x) : []; },
    claimsOf: (h) => claimsOfHouse(core, h),

    // ---- diplomacy ----
    tieOf: (a, b) => core.tie(a, b),
    ladderStep: (a, b) => diplo.ladderStep(a, b),
    acceptChance: (a, b, k) => diplo.acceptChance(a, b, k),
    propose: (a, b, k, o) => diplo.propose(a, b, k, o),
    inbox: () => core.save.inbox,
    answer: (id, accept) => diplo.answer(id, accept),
    matchOptions: (a, b) => diplo.matchOptions(a, b),

    // ---- wars ----
    war: (id) => wars.get(id),
    canDeclare: (h, t, c, b) => wars.canDeclare(h, t, c, b === true),
    declareWar: (h, t, o) => wars.declare(h, t, o),
    peaceOptions: (id, side) => { const w = wars.get(id); return w ? wars.peaceOptions(w, side) : []; },
    makePeace: (id, side, terms) => { const w = wars.get(id); return w ? wars.makePeace(w, side, terms) : { ok: false, reason: 'That war is over.' }; },
    history: () => core.save.history,
    coalitions: () => core.save.coalitions,

    // ---- the AI ----
    personality: (h) => core.personality(h),
    mind: (h) => core.save.ai[String(h)],
    think: (h) => ai.think(h),
    setGrowthSource: (fn) => { core.growthSource = fn; },

    // ---- offices ----
    officeSeats: (place) => offices.officeSeats(place),
    holders: (o, p) => offices.holders(o, p),
    elections: () => offices.elections(),
    canStand: (p, o, pl) => offices.canStand(p, o, pl),
    stand: (p, o, pl) => offices.stand(p, o, pl),
    withdraw: (p, o, pl) => offices.withdraw(p, o, pl),
    campaign: (p, o, pl, v) => offices.campaign(p, o, pl, v),
    bribe: (p, o, pl, n) => offices.bribe(p, o, pl, n),
    petitionOffice: (p, o, pl) => offices.petitionOffice(p, o, pl),
    petitionChance: (p, o, pl) => offices.petitionChance(p, o, pl),
    appoint: (pa, o, pl, to) => offices.appoint(pa, o, pl, to),
    holdElection: (o, pl) => offices.holdElection(o, pl),
    forecast: (o, pl) => offices.forecast(o, pl),

    // ---- management ----
    authority: (p) => manage.authority(p),
    manorPolicy: (s) => manage.manorPolicy(s),
    setManorPolicy: (p, s, c) => manage.setManorPolicy(p, s, c),
    realmLaws: (k) => manage.realmLaws(k),
    setRealmLaw: (p, k, c) => manage.setRealmLaw(p, k, c),
    grantTitle: (l, t, to) => manage.grantTitle(l, t, to),
    bestow: (title, to, liege, why) => {
      const t = core.state.titles.get(title);
      const p = core.living(to);
      if (!t || !p) return { ok: false, reason: 'Nobody there.' };
      transferTitle(core, t, p, why);
      const lp = liege ? core.living(liege) : undefined;
      if (lp) {
        const top = [...core.state.titlesHeldBy(lp.id)].sort((a, b) => TITLE_RANK[b.kind] - TITLE_RANK[a.kind] || a.id - b.id)[0];
        if (top && TITLE_RANK[top.kind] > TITLE_RANK[t.kind]) { t.liege = top.id; core.state.touchTitle(t); }
      }
      wars.swearOath(t);
      core.invalidate();
      return { ok: true };
    },
    revokeTitle: (l, t) => manage.revokeTitle(l, t),
    petitions: (p) => manage.petitions(p),
    resolvePetition: (id, c) => manage.resolvePetition(id, c),

    // ---- unrest ----
    unrest: (s) => unrest.get(s),
    revolts: () => core.save.revolts,
    bands: () => core.save.bands,
    startRevolt: (s) => unrest.startRevolt(s),
  };

  const view = (w: { id: number; attackers: HouseId[]; defenders: HouseId[]; goal: TitleId; since: number; score: number }): WarView => ({
    id: w.id, attackers: w.attackers.slice(), defenders: w.defenders.slice(), goal: w.goal, since: w.since, score: Math.round(w.score),
  });

  offs.push(sim.actions.register(politicsActions(core)));
  offs.push(deps.social.registerTopic(politicsTopics(core, runtime, offices)));

  runtime.dispose = () => { for (const off of offs.splice(0)) off(); setSuccessionHooks(core.state, null); delete sim.services.politics; installed.delete(sim); internals.delete(sim); };
  sim.services.politics = runtime;
  installed.set(sim, runtime);
  internals.set(sim, { core, wars, diplo, realms, offices, unrest, manage, ai });
  return runtime;
}

/** Seasonal: grievances fade, truces run out (the world is told). */
function decayTies(core: PoliticsCore): void {
  const day = core.day;
  for (const [key, t] of Object.entries(core.save.ties).sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const [a, b] = key.split(':').map(Number);
    const before: Array<ReturnType<PoliticsCore['stance']>> = [core.stance(a, b), core.stance(b, a)];
    let changed = false;
    if (t.grievance > 0) { t.grievance = Math.max(0, Math.round((t.grievance - 3) * 10) / 10); changed = true; }
    // a truce that runs out was the House's stance until now: say what it has become
    const lapsed = t.truce > 0 && t.truce <= day && !t.alliance && !t.kin && !t.trade;
    if (t.truce > 0 && t.truce <= day) { t.truce = 0; changed = true; }
    if (changed) {
      core.touch();
      core.announceStance(a, b, lapsed ? (['truce', 'truce'] as typeof before) : before);
      core.dropIfEmpty(a, b);
    }
  }
}

function houseView(core: PoliticsCore, h: HouseId, from?: HouseId): HouseView | null {
  const house = core.state.houses.get(h);
  if (!house) return null;
  const head = core.headOf(h);
  const titles = core.titlesOfHouse(h).map((t) => ({ id: t.id, kind: t.kind, name: t.name }));
  const me = from ?? core.playerHouse;
  const tie = me && me !== h ? core.tie(me, h) : undefined;
  const pacts: string[] = [];
  if (tie) {
    if (tie.alliance) pacts.push('alliance');
    if (tie.kin > 0) pacts.push('kin by marriage');
    if (tie.trade) pacts.push('trade');
    if (tie.truce > core.day) pacts.push(`truce for ${Math.max(1, Math.round((tie.truce - core.day) / YEAR))} years`);
    if (tie.grievance >= 35) pacts.push('bitter');
  }
  return {
    house: h, name: house.name, head: head?.id ?? 0, headName: head ? fullName(head) : 'no one', strength: Math.round(core.strengthOf(h)),
    titles, liege: core.liegeOf(h), vassals: core.vassalsOf(h).length, stance: me && me !== h ? core.stance(me, h) : 'alliance',
    pacts, atWar: core.warsOf(h).length > 0, isPlayer: core.isPlayerHouse(h),
  };
}

export type { ProposalKind, PersonId };
