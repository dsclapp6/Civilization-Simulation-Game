// People carried off by raiders and getting them back (src/sim/raids), the rescue matter in the journal (objectives/rescue.ts),
// and goods and folk sent for from afar (src/sim/imports).
import { describe, expect, it } from 'vitest';
import { installImports, type ImportsRuntime } from '../../../src/sim/imports';
import { installLaw } from '../../../src/sim/law';
import { xpForLevel } from '../../../src/sim/people';
import { HIRE_DAYS, SELL_DAYS, installRaids, takeCount, type RaidsData, type RaidsRuntime } from '../../../src/sim/raids';
import { installRealm } from '../../../src/sim/realm';
import { rescueHour } from '../../../src/sim/objectives/rescue';
import { BUILDINGS } from '../../../src/content/types';
import type { PlayerApi } from '../../../src/player/types';
import type { Person } from '../../../src/sim/state';
import { active, doAction, install, objSim, playerOf, recOf, runTo, type ObjSim } from '../objectives/helpers';

interface Run { o: ObjSim; raids: RaidsRuntime; imports: ImportsRuntime; me: Person }

/** A lord's run with the raids and imports installed; the pretend body stands where `o.at` says. */
function lordRun(seed: string, opts: { law?: boolean; difficulty?: 'squire' | 'knight' | 'lord' | 'king' } = {}): Run {
  // a seed where the player heads the household and rules a place (the 'lord' start is sometimes a lord's younger kin)
  let o = objSim({ seed, preset: 'small', start: 'lord', install: false, difficulty: opts.difficulty });
  for (let i = 1; i < 16; i++) {
    const realm = installRealm(o.sim, o.deps);
    const me0 = playerOf(o.sim);
    const hh0 = o.sim.state.households.get(me0.household);
    if (hh0?.head === me0.id && (realm.view(me0.id)?.settlements.length ?? 0) > 0) break;
    o = objSim({ seed: `${seed}-${i}`, preset: 'small', start: 'lord', install: false, difficulty: opts.difficulty });
  }
  if (!o.sim.services.realm) installRealm(o.sim, o.deps);
  const body = { body: () => ({ x: o.at.x, y: 0, z: o.at.z, yaw: 0 }) } as unknown as PlayerApi;
  const deps = { ...o.deps, player: body };
  if (opts.law) installLaw(o.sim, deps);
  const raids = installRaids(o.sim, deps);
  const imports = installImports(o.sim, deps);
  install(o);
  const me = playerOf(o.sim);
  me.money = 2000;
  return { o, raids, imports, me };
}

const data = (o: ObjSim): RaidsData => o.sim.state.ext.raids as RaidsData;

/** Carries off one of the lord's own village (retrying the pick until someone is taken). */
function carry(r: Run, count = 1): Person[] {
  const ids = r.raids.carryOff(r.me.settlement, count, "Black Wat's band");
  return ids.map((id) => r.o.sim.state.persons.get(id) as Person);
}

describe('raiders carry folk off', () => {
  it('takes them to a gaol in a place that is not the player\'s, for a ransom, until the day of the sale', () => {
    const r = lordRun('raids-take');
    const before = r.o.sim.absDay;
    const taken = carry(r, 2);
    expect(taken.length).toBe(2);
    for (const p of taken) {
      expect(p.flags.captive).toBe(true);
      const v = r.raids.takenOf(p.id)!;
      expect(v.kind).toBe('raid');
      expect(v.mine).toBe(true);
      expect(v.ransom).toBeGreaterThan(20);
      expect(v.sellDay - before).toBeGreaterThan(SELL_DAYS.knight - 1);
      expect(v.held).not.toBe(r.me.settlement);
      expect(p.settlement).toBe(v.held);
      expect(r.raids.heldAt(p.id)).toEqual({ settlement: v.held, building: v.building });
      expect(v.place).toMatch(/gaol|keep|cell|guardroom|lock-up|barn|store|hut/);
    }
    expect(r.raids.taken().length).toBe(2);
  });

  it('the bandits take none on the gentlest difficulty and one to three on the hardest', () => {
    for (let u = 0; u < 1; u += 0.07) {
      expect(takeCount('squire', u)).toBe(0);
      const k = takeCount('king', u);
      expect(k).toBeGreaterThanOrEqual(1);
      expect(k).toBeLessThanOrEqual(3);
    }
  });

  it('opens a rescue in the journal that points at the gaol, and closes it when the ransom is paid', () => {
    const r = lordRun('raids-ransom');
    const [p] = carry(r);
    rescueHour(r.o.obj.obj);
    const m = active(r.o, 'charge').find((x) => x.title === `Free ${p.first}`);
    expect(m, 'the rescue matter').toBeTruthy();
    expect(m!.steps[0].target?.kind === 'building' || m!.steps[0].target?.kind === 'place').toBe(true);
    const home = r.o.sim.state.households.get(p.household)!.settlement;
    const money = r.me.money;
    const res = r.raids.payRansom(r.me.id, p.id);
    expect(res.ok, res.reason).toBe(true);
    expect(r.me.money).toBeLessThan(money);
    expect(p.flags.captive).toBeFalsy();
    expect(p.settlement).toBe(home);
    expect(r.raids.takenOf(p.id)).toBeNull();
    rescueHour(r.o.obj.obj);
    expect(recOf(r.o, m!.id).state).toBe('done');
  });

  it('left unransomed, they are sold to slavers on the day and lost', () => {
    const r = lordRun('raids-sold');
    const [p] = carry(r);
    rescueHour(r.o.obj.obj);
    const m = active(r.o, 'charge').find((x) => x.title === `Free ${p.first}`)!;
    const notes: string[] = [];
    r.o.sim.events.on('notify', (e) => notes.push(e.text));
    const sell = r.raids.takenOf(p.id)!.sellDay;
    runTo(r.o, Math.ceil(sell) + 1, 2);
    expect(p.death).toBeTruthy();
    expect(r.raids.takenOf(p.id)).toBeNull();
    expect(notes.some((t) => /sold to slavers/.test(t))).toBe(true);
    expect(notes.some((t) => /two days/.test(t))).toBe(true);
    expect(['failed', 'expired']).toContain(recOf(r.o, m.id).state);
  });
});

describe('getting them back', () => {
  it('smugglers hired from afar try after two days: caught, the gaol is warier and the price higher', () => {
    const r = lordRun('raids-hire');
    const [a, b] = carry(r, 2);
    expect(r.raids.hireSmugglers(r.me.id, a.id).ok).toBe(true);
    expect(r.raids.hireSmugglers(r.me.id, b.id).ok).toBe(true);
    expect(r.raids.hireOffer(r.me.id, a.id).ok).toBe(false); // on their way already
    const recs = data(r.o).taken;
    recs.find((x) => x.p === a.id)!.hire![2] = 1; // a sure thing
    const rb = recs.find((x) => x.p === b.id)!;
    rb.hire![2] = 0; // a lost cause
    const ransom = rb.ransom;
    runTo(r.o, Math.floor(r.o.sim.absDay) + HIRE_DAYS + 1, 1);
    expect(a.flags.captive).toBeFalsy();
    expect(r.raids.takenOf(a.id)).toBeNull();
    const vb = r.raids.takenOf(b.id)!;
    expect(vb.alarm).toBeGreaterThan(0);
    expect(vb.ransom).toBeGreaterThan(ransom);
    expect(vb.hired).toBeNull();
  });

  it('in person: only at the gaol, and smuggling only after dark', () => {
    const r = lordRun('raids-person');
    const [p] = carry(r);
    const v = r.raids.takenOf(p.id)!;
    expect(r.raids.smuggleOffer(r.me.id, p.id).reason).toMatch(/Only at/);
    expect(r.raids.bribeOffer(r.me.id, p.id).reason).toMatch(/Only at/);
    const gaol = r.o.sim.state.buildings.get(v.building)!;
    r.o.at.x = gaol.x; r.o.at.z = gaol.z;
    runTo(r.o, Math.floor(r.o.sim.absDay) + 1, 12);
    expect(r.raids.smuggleOffer(r.me.id, p.id).reason).toMatch(/after dark/);
    expect(r.raids.bribeOffer(r.me.id, p.id).ok).toBe(true);
    runTo(r.o, Math.floor(r.o.sim.absDay), 23);
    expect(r.raids.smuggleOffer(r.me.id, p.id).ok).toBe(true);
    const opts = r.o.sim.actions.list(r.me.id, { kind: 'building', id: gaol.id }).map((x) => x.id);
    expect(opts).toEqual(expect.arrayContaining(['raids.smuggle', 'raids.bribe', 'raids.ransom']));
  });

  it('a stealthy hand at night gets them out at the gaol door, and the rescue is done', () => {
    const r = lordRun('raids-smuggle');
    r.me.skills.stealth = xpForLevel(12);
    r.me.trained.agi = 16;
    const taken = carry(r, 3);
    rescueHour(r.o.obj.obj);
    for (const t of data(r.o).taken) { t.guards = 0; t.alarm = 0; }
    const v = r.raids.takenOf(taken[0].id)!;
    const gaol = r.o.sim.state.buildings.get(v.building)!;
    r.o.at.x = gaol.x; r.o.at.z = gaol.z;
    runTo(r.o, Math.floor(r.o.sim.absDay) + 1, 23);
    let freed: Person | undefined;
    for (const p of taken) {
      const res = doAction(r.o, { kind: 'person', id: p.id }, /^raids\.smuggle$/);
      if (res.ok) { freed = p; break; }
    }
    expect(freed, 'one of three got out').toBeTruthy();
    expect(freed!.flags.captive).toBeFalsy();
    rescueHour(r.o.obj.obj);
    const m = r.o.obj.obj.save.list.find((x) => x.title === `Free ${freed!.first}`)!;
    expect(m.state).toBe('done');
  });

  it('caught at it, you are taken by the law of the place, and the watch is doubled', () => {
    const r = lordRun('raids-caught', { law: true });
    r.me.skills.stealth = 0;
    r.me.trained.agi = 4;
    const [p] = carry(r);
    const rec = data(r.o).taken[0];
    rec.guards = 8; rec.alarm = 1;
    const gaol = r.o.sim.state.buildings.get(rec.b)!;
    r.o.at.x = gaol.x; r.o.at.z = gaol.z;
    runTo(r.o, Math.floor(r.o.sim.absDay) + 1, 23);
    const res = doAction(r.o, { kind: 'building', id: gaol.id }, /^raids\.smuggle$/);
    expect(res.ok).toBe(false);
    expect(r.o.sim.services.law?.captivity(r.me.id), 'the player is held').toBeTruthy();
    expect(r.raids.takenOf(p.id)!.guards).toBe(8);
    expect(p.flags.captive).toBe(true);
  });
});

describe('sending for goods and folk', () => {
  it('a carter brings goods to the household\'s stores after the days on the road', () => {
    const r = lordRun('imports-goods');
    const hh = r.o.sim.state.households.get(r.me.household)!;
    const had = hh.stores.planks ?? 0;
    const res = r.imports.sendForGoods(r.me.id, 'planks', 12);
    expect(res.ok, res.reason).toBe(true);
    expect(r.imports.coming(r.me.id).some((a) => a.kind === 'goods')).toBe(true);
    runTo(r.o, Math.floor(r.o.sim.absDay) + 8, 6);
    expect((hh.stores.planks ?? 0) - had).toBeGreaterThan(5);
    expect(r.imports.coming(r.me.id).some((a) => a.kind === 'goods')).toBe(false);
  });

  it('folk need an empty cottage each; they come and set up households of their own', () => {
    const r = lordRun('imports-folk');
    const st = r.o.sim.state;
    // the place of the lord's with the most empty cottages
    const empties = (sid: number): number => (st.buildingsAt.get(sid) ?? []).filter((b) => BUILDINGS[b.kind]?.cat === 'home' && b.construction >= 1 && !b.household && b.damage < 0.6).length;
    const sid = r.imports.places(r.me.id).slice().sort((a, b) => empties(b) - empties(a))[0];
    if (empties(sid) === 0) {
      // a full village: one household moves in with its neighbours, and a cottage stands empty
      const homes = (st.buildingsAt.get(sid) ?? []).filter((b) => BUILDINGS[b.kind]?.cat === 'home' && b.construction >= 1 && b.household);
      const mover = st.householdList(sid).find((h) => h.id !== r.me.household && h.home >= 0 && homes.some((b) => b.id !== h.home));
      expect(mover, 'a household to move').toBeTruthy();
      st.setHome(mover!, homes.find((b) => b.id !== mover!.home && b.household !== r.me.household)!.id);
    }
    const free = empties(sid);
    expect(free, 'an empty cottage to fill').toBeGreaterThan(0);
    const before = new Set(st.householdList(sid).map((h) => h.id));
    const sent: string[] = [];
    for (const id of ['settlers', 'smith', 'carpenter', 'mason']) {
      if (sent.length >= free) break;
      const res = r.imports.sendForPeople(r.me.id, id, sid);
      expect(res.ok, res.reason).toBe(true);
      sent.push(id);
    }
    // every empty cottage is spoken for now
    const refused = r.imports.peopleOffer(r.me.id, sid).find((x) => x.id === 'weaver')!;
    expect(refused.ok).toBe(false);
    expect(refused.reason).toMatch(/No empty cottage/);
    expect(r.imports.coming(r.me.id).filter((a) => a.kind === 'people').length).toBe(sent.length);
    runTo(r.o, Math.floor(r.o.sim.absDay) + 8, 6);
    const fresh = st.householdList(sid).filter((h) => !before.has(h.id) && h.members.some((id) => ['cottar', 'smith', 'carpenter', 'mason'].includes(st.persons.get(id)?.career ?? '')));
    expect(fresh.length).toBe(sent.length);
    for (const h of fresh) {
      expect(h.members.length).toBeGreaterThanOrEqual(2);
      expect(h.home).toBeGreaterThanOrEqual(0);
    }
    if (sent.includes('settlers')) expect(fresh.some((h) => h.members.length >= 3)).toBe(true);
  });

  it('a hired hand joins the household', () => {
    const r = lordRun('imports-hand');
    const hh = r.o.sim.state.households.get(r.me.household)!;
    const was = new Set(hh.members);
    const res = r.imports.sendForPeople(r.me.id, 'hand');
    expect(res.ok, res.reason).toBe(true);
    runTo(r.o, Math.floor(r.o.sim.absDay) + 4, 6);
    // folk come and go from a household in four days (a child fostered, a servant wed): the newcomer is the hand
    const fresh = hh.members.filter((id) => !was.has(id)).map((id) => r.o.sim.state.persons.get(id)!);
    expect(fresh.some((p) => p.career === 'labourer')).toBe(true);
  });
});
