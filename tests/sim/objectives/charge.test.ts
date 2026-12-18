// Matters in your charge (charge.ts): the week's fields, the noon meal, the blade, new land and its petitions, and what
// neglect does to the crop, the hands and the blade.
import { describe, expect, it } from 'vitest';
import { dayOfWeek } from '../../../src/sim/calendar';
import { EDGE_DEFAULT, edgeOf, setEdge } from '../../../src/sim/edge';
import { farmOf, peekExtra } from '../../../src/sim/farming';
import { installRealm } from '../../../src/sim/realm';
import { DEAD_YIELD, NEGLECT_YIELD, NOON_CARE_LOSS, chargeHour, openMatter, reeveOf } from '../../../src/sim/objectives/charge';
import type { Obj } from '../../../src/sim/objectives/core';
import type { Household, Person, StripState } from '../../../src/sim/state';
import { active, doAction, install, objSim, playerOf, recOf, runTo, type ObjSim } from './helpers';

/** A lord's run (a lord seated in a village with demesne strips), on the first working day of a week, at five in the morning. */
function lordRun(seed: string): { o: ObjSim; O: Obj; me: Person } {
  let o = objSim({ seed, preset: 'small', start: 'lord', install: false });
  for (let i = 1; i < 12; i++) {
    const me0 = playerOf(o.sim);
    const s = o.sim.world.settlements.find((x) => x.id === me0.settlement);
    if (s && s.strips.some((id) => o.sim.state.strips.get(id)?.holder === 0)) break;
    o = objSim({ seed: `${seed}-${i}`, preset: 'small', start: 'lord', install: false });
  }
  installRealm(o.sim, o.deps);
  install(o);
  let d = Math.floor(o.sim.absDay) + 1;
  while (dayOfWeek(d) !== 1) d++;
  runTo(o, d, 5);
  const me = playerOf(o.sim);
  me.money = 60;
  return { o, O: o.obj.obj, me };
}

/** Puts the demesne (or a household's strips) of a place in crop. */
function sow(O: Obj, sid: number, holder: number): StripState[] {
  const s = O.settlementById.get(sid)!;
  const out: StripState[] = [];
  for (const id of s.strips) {
    const st = O.state.strips.get(id)!;
    if (st.holder !== holder) continue;
    st.crop = 'wheat'; st.state = 'growing'; st.growth = 0.3;
    out.push(st);
  }
  return out;
}

const weekKey = (O: Obj, k: string): string => `${k}:${Math.floor(O.dayNo / 4)}`;

describe('the week\'s fields', () => {
  it('a lord orders the boon-work through the reeve, who has a "!" until it is done', () => {
    const { o, O, me } = lordRun('charge-lord');
    const sid = me.settlement;
    expect(sow(O, sid, 0).length).toBeGreaterThan(0);
    delete O.save.seen[weekKey(O, 'fields')];
    chargeHour(O, 9);
    const m = active(o, 'charge').find((x) => /demesne/i.test(x.title));
    expect(m, 'the demesne matter').toBeTruthy();
    const reeve = reeveOf(O, sid)!;
    expect(recOf(o, m!.id).giver).toBe(reeve.id);
    o.obj.poll(true);
    expect(o.obj.marks!().some((x) => x.person === reeve.id && x.kind === 'quest')).toBe(true);
    const money = me.money;
    const r = doAction(o, { kind: 'person', id: reeve.id }, /^charge\.fields$/);
    expect(r.ok, r.message).toBe(true);
    expect(recOf(o, m!.id).state).toBe('done');
    expect(me.money).toBeLessThan(money);
    o.obj.poll(true);
    expect(o.obj.marks!().some((x) => x.person === reeve.id && x.objective === m!.id)).toBe(false);
  });

  it('left alone, the weeds take half the crop, and a second week kills it', () => {
    const { o, O, me } = lordRun('charge-neglect');
    const strips = sow(O, me.settlement, 0);
    const notes: string[] = [];
    o.sim.events.on('notify', (e) => { if (e.kind === 'danger') notes.push(e.text); });
    // a fresh start: last week's lapse (while the test ran up to this week) would make this the second week of neglect
    delete O.save.seen[`neglect:fields:${me.settlement}`];
    delete O.save.seen[weekKey(O, 'fields')];
    chargeHour(O, 9);
    let m = openMatter(O, 'fields')!;
    const farm = farmOf(O.state);
    const was = strips.map((st) => peekExtra(farm, st.id)?.y ?? 1);
    O.finish(m, 'expired');
    strips.forEach((st, i) => expect(peekExtra(farm, st.id)?.y).toBeCloseTo(Math.round(was[i] * NEGLECT_YIELD * 1000) / 1000, 3));
    expect(notes.some((t) => /choking/.test(t))).toBe(true);
    delete O.save.seen[weekKey(O, 'fields')];
    chargeHour(O, 9);
    m = openMatter(O, 'fields')!;
    O.finish(m, 'expired');
    for (const st of strips) expect(peekExtra(farm, st.id)?.y).toBeCloseTo(DEAD_YIELD, 3);
    expect(notes.some((t) => /dead in the ground/.test(t))).toBe(true);
  });

  it('the head of a household weeds the strips himself (three bouts count) or sends a grown son', () => {
    let o = objSim({ seed: 'charge-head', preset: 'small' });
    for (let i = 1; i < 16 && !o.sim.world.settlements.find((x) => x.id === playerOf(o.sim).settlement)?.strips.length; i++) o = objSim({ seed: `charge-head-${i}`, preset: 'small' });
    const me = playerOf(o.sim);
    const O = o.obj.obj;
    const hh = O.state.households.get(me.household) as Household;
    // the player has grown up and heads the house
    me.birthDay = o.sim.absDay - 16 * 30;
    hh.head = me.id;
    const strips: StripState[] = [];
    for (const id of O.settlementById.get(hh.settlement)!.strips) {
      const st = O.state.strips.get(id)!;
      if (st.holder === hh.id) { st.crop = 'barley'; st.state = 'growing'; st.growth = 0.3; strips.push(st); }
    }
    if (!strips.length) { const st = O.state.strips.get(O.settlementById.get(hh.settlement)!.strips[0])!; st.holder = hh.id; st.crop = 'barley'; st.state = 'growing'; strips.push(st); }
    delete O.save.seen[weekKey(O, 'fields')];
    chargeHour(O, 9);
    const m = openMatter(O, 'fields');
    expect(m, 'the household\'s fields matter').toBeTruthy();
    const step = O.current(m!)!;
    expect(step.m).toMatchObject({ k: 'act', need: 3 });
    expect((step.m as { ids: string[] }).ids).toContain('farm.*');
    const son = m!.giver;
    if (son) {
      const r = doAction(o, { kind: 'person', id: son }, /^charge\.fields$/);
      expect(r.ok, r.message).toBe(true);
      expect(m!.state).toBe('done');
    }
  });
});

describe('the noon meal', () => {
  it('goes out from the larder through the cook; an empty larder cannot feed the hands', () => {
    const { o, O, me } = lordRun('charge-noon');
    sow(O, me.settlement, 0);
    const hh = O.state.households.get(me.household) as Household;
    for (const k of Object.keys(hh.stores)) if (/bread|cheese|pottage|porridge|wheat|rye|barley|oats|peas|beans|ale/.test(k)) delete hh.stores[k];
    delete O.save.seen[`noon:${O.dayNo}`];
    chargeHour(O, 10);
    const m = openMatter(O, 'noon');
    expect(m, 'the noon matter').toBeTruthy();
    const cook = m!.giver!;
    const list = () => o.sim.actions.list(me.id, { kind: 'person', id: cook }).filter((x) => x.id === 'charge.noon');
    expect(list()[0].enabled).toBe(false);
    expect(list()[0].reason).toMatch(/larder/);
    hh.stores.bread = 20; hh.stores.ale = 10;
    expect(list()[0].enabled).toBe(true);
    const r = doAction(o, { kind: 'person', id: cook }, /^charge\.noon$/);
    expect(r.ok, r.message).toBe(true);
    expect(m!.state).toBe('done');
    expect(hh.stores.bread).toBeLessThan(20);
    expect(hh.stores.ale ?? 0).toBeLessThan(10);
  });

  it('missed, the hands think less of you and the crop is worse cared for', () => {
    const { o, O, me } = lordRun('charge-noon-miss');
    const strips = sow(O, me.settlement, 0);
    delete O.save.seen[`noon:${O.dayNo}`];
    chargeHour(O, 10);
    const m = openMatter(O, 'noon')!;
    expect(m).toBeTruthy();
    const before = o.social.opinion(m.giver!, me.id);
    const farm = farmOf(O.state);
    const care = strips.map((st) => peekExtra(farm, st.id)?.c ?? 0.6);
    O.finish(m, 'expired');
    expect(o.social.opinion(m.giver!, me.id)).toBeLessThan(before);
    strips.forEach((st, i) => expect(peekExtra(farm, st.id)?.c).toBeCloseTo(Math.max(0, care[i] - NOON_CARE_LOSS), 3));
  });
});

describe('the blade', () => {
  it('rusts a little each week; a dull blade is a matter, and the smith or the whetstone puts it right', () => {
    const { o, O, me } = lordRun('charge-arms');
    setEdge(O.state, me.id, 0.7);
    runTo(o, Math.floor(o.sim.absDay) + 1, 9);
    const m = openMatter(O, 'arms');
    expect(m, 'the arms matter').toBeTruthy();
    expect(edgeOf(O.state, me.id)).toBeLessThan(0.7);
    const r = doAction(o, { kind: 'self' }, /^edge\.hone$/);
    expect(r.ok, r.message).toBe(true);
    expect(edgeOf(O.state, me.id)).toBeGreaterThan(0.6);
    o.obj.poll(true);
    expect(m!.state).toBe('done');
  });

  it('left past the holy day, it goes blunt', () => {
    const { O, me } = lordRun('charge-arms2');
    setEdge(O.state, me.id, 0.6);
    delete O.save.seen[`arms:${Math.floor(O.dayNo / 4)}`];
    // the matter is made from the second day of the week
    O.sim.state.clock.absDay = Math.floor(O.day) + 1 + 0.4;
    chargeHour(O, 10);
    const m = openMatter(O, 'arms')!;
    expect(m).toBeTruthy();
    const e = edgeOf(O.state, me.id);
    O.finish(m, 'expired');
    expect(edgeOf(O.state, me.id)).toBeLessThan(e);
    expect(EDGE_DEFAULT).toBeGreaterThan(e);
  });
});

describe('new land', () => {
  it('puts a "!" over its reeve and two tenants with petitions; granting costs and pleases, refusing displeases', () => {
    const { o, O, me } = lordRun('charge-seisin');
    chargeHour(O, 9); // the first look: what the lord started with is no news
    expect(active(o, 'charge').filter((x) => /possession/i.test(x.title))).toHaveLength(0);
    const mine = new Set(O.state.titlesHeldBy(me.id));
    const title = [...O.state.titles.values()].find((t) => t.kind === 'manor' && !mine.has(t) && t.place !== me.settlement && reeveOf(O, t.place));
    expect(title, 'another manor').toBeTruthy();
    O.state.setTitleHolder(title!, me.id);
    chargeHour(O, 10);
    const seisin = active(o, 'charge').find((x) => /possession/i.test(x.title));
    expect(seisin, 'take possession').toBeTruthy();
    const petitions = active(o, 'charge').filter((x) => recOf(o, x.id).data?.kind === 'petition');
    expect(petitions.length).toBe(2);
    o.obj.poll(true);
    const marked = new Set(o.obj.marks!().map((x) => x.person));
    expect(marked.has(recOf(o, seisin!.id).giver!)).toBe(true);
    for (const p of petitions) expect(marked.has(recOf(o, p.id).giver!)).toBe(true);
    // grant one, refuse the other
    const [a, b] = petitions.map((p) => recOf(o, p.id).giver!);
    const oa = o.social.opinion(a, me.id), ob = o.social.opinion(b, me.id);
    me.money = 60;
    expect(doAction(o, { kind: 'person', id: a }, /^charge\.petition$/).ok).toBe(true);
    expect(doAction(o, { kind: 'person', id: b }, /^charge\.refuse$/).ok).toBe(true);
    expect(me.money).toBeLessThan(60);
    expect(o.social.opinion(a, me.id)).toBeGreaterThan(oa);
    expect(o.social.opinion(b, me.id)).toBeLessThan(ob);
    expect(doAction(o, { kind: 'person', id: recOf(o, seisin!.id).giver! }, /^charge\.seisin$/).ok).toBe(true);
    expect(active(o, 'charge').filter((x) => /possession|petition/i.test(x.title) || recOf(o, x.id).data?.kind === 'petition')).toHaveLength(0);
  });
});
