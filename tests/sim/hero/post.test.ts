// The birds, the price on a head, the raid on his town (src/sim/hero/post.ts), and the high seat (src/sim/hero/usurp.ts).
import { describe, expect, it } from 'vitest';
import type { HeroCore } from '../../../src/sim/hero/campaign';
import { Post, birdHouse, postOf, type PostPorts } from '../../../src/sim/hero/post';
import { compose, verdict, type Neighbour } from '../../../src/sim/hero/digest';
import * as US from '../../../src/sim/hero/usurp';
import type { HeroSave } from '../../../src/sim/hero/types';
import { militaryContext } from '../../../src/sim/military';
import { installPolitics } from '../../../src/sim/politics';
import { milSim } from '../military/helpers';

function rig(seed = 'post-a') {
  const { sim, eco, social } = milSim({ seed });
  installPolitics(sim, { economy: eco, social } as never);
  const M = militaryContext(sim), me = sim.state.persons.get(sim.state.run.playerId)!;
  const home = sim.world.settlements.find((s) => birdHouse({ sim } as never, s.id) && s.id !== me.settlement) ?? sim.world.settlements[me.settlement];
  const lord = sim.state.persons.get(sim.state.houses.get(M.realm.holderOf(home.id))?.head ?? 0) ?? sim.state.residentsOf(home.id)[0];
  const d = { v: 1, person: me.id, cls: 'knight', level: 6, home: home.id, liege: lord.id, foes: [], tasks: [], sites: [], renown: 10, retinue: [], held: [], conquests: 0 } as unknown as HeroSave;
  const told: string[] = [], xp: number[] = [], hunted: number[] = [], stood: Array<[number, number]> = [];
  let skip = 0;
  const mine = M.realm.root(M.realm.holderOf(home.id));
  const H = {
    sim, get day() { return sim.absDay + skip; }, data: () => d, me: () => me, notify: (_k: string, t: string) => { told.push(t); }, gainXp: (n: number) => { xp.push(n); }, touch: () => {},
    houseOfPerson: (id: number) => sim.state.persons.get(id)?.house ?? 0, levelAt: () => 4, foreignHouseOf: (sid: number) => (sid === home.id ? 0 : M.realm.root(M.realm.holderOf(sid)) !== mine ? M.realm.holderOf(sid) : 0),
  } as unknown as HeroCore;
  const at = { x: home.x + 4000, y: 0, z: home.z, yaw: 0 }, st = { shut: false, fighting: false, begun: true, done: null as null | ((h: boolean, t: boolean) => void) };
  const people: Array<{ personId: number; x: number; z: number }> = [];
  const P: PostPorts = {
    at: () => at, shut: () => st.shut, fighting: () => st.fighting, begun: () => st.begun, people: () => people, standing: (s, by) => { stood.push([s, by]); },
    hunt: (s) => { hunted.push(s); return true; }, assault: (_h, _f, _g, done) => { st.done = done; return true; }, lord: () => 'your lord',
  };
  me.money = 500;
  const post = new Post(H, P);
  const run = (sec: number): void => { for (let i = 0; i < sec * 2; i++) post.step(0.5); };
  return { sim, M, me, home, lord, d, H, P, post, at, st, people, told, xp, hunted, stood, run, skip: (days: number) => { skip += days; } };
}

describe('the morning letter', () => {
  const N = (o: Partial<Neighbour> = {}): Neighbour => ({ name: 'Erikson', seat: 'Dromore', off: 2400, wind: 'north', stance: 'neutral', rel: 2, built: 2, recruited: 18, techs: 0, ...o });
  it('says who they are, what they did, whether it is a trouble and why', () => {
    const c = compose([{ house: 1, text: 'Erikson has raised a wall at Dromore', threat: 0.6, settlement: 3 }], () => N())!;
    expect(c).toBe('House Erikson of Dromore, 2.4 km north: a problem. They have raised a wall at Dromore. There is no quarrel between us, but they are far the stronger, and they are arming. Nobody arms for nothing. This year: 18 men under arms and 2 new buildings.');
    expect(verdict(N({ stance: 'war' })).word).toBe('a danger');
    expect(verdict(N({ stance: 'war', rel: 0.3 })).word).toBe('worth watching');
    expect(verdict(N({ stance: 'alliance' })).word).toBe('good news');
    expect(compose([], () => N())).toBeNull();
  });
  it('is one bird a day, after dawn, with the whole of it', () => {
    const r = rig('post-dawn');
    const rows = r.sim.services.realm;
    r.sim.services.realm = { rivals: () => [{ house: 77, name: 'Erikson', distance: 2400, strength: 50, built: 1, techs: 0, recruited: 9, stance: 'neutral', threat: 0.6, seat: r.home.id }] } as never;
    r.st.begun = false; // (no raid on the town meanwhile)
    for (const t of ['one', 'two', 'one']) r.post.heard({ house: 77, text: t, threat: 0.6, settlement: r.home.id });
    r.post.heard({ house: 77, text: 'a barn', threat: 0.1, settlement: r.home.id });
    expect(postOf(r.H)!.tidings!.map((t) => t.text)).toEqual(['one', 'two']);
    r.post.hourly();
    expect(postOf(r.H)!.wing).toHaveLength(0);
    r.st.begun = true;
    postOf(r.H)!.raidNext = r.H.day + 90;
    const h = (r.H.day % 1) * 24;
    r.skip((h < 8 ? 8 - h : 32 - h) / 24);
    r.post.hourly();
    expect(postOf(r.H)!.wing).toHaveLength(1);
    r.post.heard({ house: 77, text: 'three', threat: 0.7, settlement: r.home.id });
    r.post.hourly();
    expect(postOf(r.H)!.wing).toHaveLength(1); // the next goes with tomorrow's
    r.skip(1); r.post.hourly();
    expect(postOf(r.H)!.wing).toHaveLength(2);
    r.sim.services.realm = rows;
  });
});

describe('the birds', () => {
  it('a letter flies down to him, is told, and stays to be read; none comes in under a roof', () => {
    const r = rig();
    r.st.begun = false;
    r.post.send('a friend', 'Come home.', 'news', 0);
    r.st.shut = true; r.run(8);
    expect(postOf(r.H)!.letters).toHaveLength(0);
    r.st.shut = false; r.run(2);
    expect(r.post.flyers().some((f) => f.letter)).toBe(true);
    r.run(6);
    expect(postOf(r.H)!.letters.map((l) => l.text)).toEqual(['Come home.']);
    expect(postOf(r.H)!.wing).toHaveLength(0);
    // nothing is read out to him: it lies unread under U, and the bird sits on his shoulder with folded wings
    expect(r.told).toEqual([]);
    const sat = r.post.flyers().find((f) => f.sit)!;
    expect(Math.hypot(sat.x - r.at.x, sat.z - r.at.z)).toBeLessThan(0.5);
    r.at.x += 9;
    expect(r.post.flyers().find((f) => f.sit)!.x - sat.x).toBeCloseTo(9);
    expect(r.post.view().unread).toBe(1);
    r.post.read();
    expect(r.post.view().unread).toBe(0);
  });

  it('a bird goes out of the cage anywhere, and there are as many as he likes at a bird house', () => {
    const r = rig();
    postOf(r.H)!.cage = 1;
    expect(r.post.write('news').ok).toBe(true);
    expect(postOf(r.H)!.cage).toBe(0);
    expect(r.post.write('news').ok).toBe(false);
    const b = birdHouse(r.H, r.home.id)!;
    r.at.x = b.x + 5; r.at.z = b.z;
    expect(r.post.house()?.id).toBe(b.id);
    expect(r.post.write('news').ok).toBe(true);
    for (let i = 0; i < 3; i++) expect(r.post.buy().ok).toBe(true);
    expect(r.post.buy().ok).toBe(false);
    expect(postOf(r.H)!.cage).toBe(3);
  });

  it('whoever gets away from a brawl puts a price on his head: a letter says so, men come for it, and it can be paid', () => {
    const r = rig();
    r.st.begun = false;
    const sid = r.sim.world.settlements.find((s) => s.id !== r.home.id && r.sim.state.residentsOf(s.id).length > 6)!.id, foes = r.sim.state.residentsOf(sid).slice(0, 3);
    const fight = { reasonOf: () => 'assault', fightOf: () => 9, against: () => ({ factions: ['x'], people: foes.map((p) => p.id) }) };
    (r.sim.services as { combat?: unknown }).combat = fight;
    r.run(1);
    r.sim.state.markDead(foes[0], r.sim.absDay, 'battle');
    r.post.ended(9, 'player', [foes[0].id]);
    const s = postOf(r.H)!;
    expect(s.prices).toHaveLength(1);
    expect(s.prices[0].pence).toBeGreaterThan(20);
    expect(r.stood[0][0]).toBe(sid);
    r.skip(0.2); fight.fightOf = () => 0; r.run(8);
    expect(s.letters[0].kind).toBe('price');
    r.skip(2.5); r.post.hourly();
    expect(r.hunted).toEqual([sid]);
    const had = r.me.money, owed = s.prices[0].pence;
    s.cage = 1;
    expect(r.post.write('pay', sid).ok).toBe(true);
    expect(r.me.money).toBe(had - owed);
    expect(s.prices).toHaveLength(0);
  });

  it('with nobody left to tell of it there is no price', () => {
    const r = rig();
    const sid = r.sim.world.settlements.find((s) => s.id !== r.home.id && r.sim.state.residentsOf(s.id).length > 6)!.id, foe = r.sim.state.residentsOf(sid)[0];
    (r.sim.services as { combat?: unknown }).combat = { reasonOf: () => 'assault', fightOf: () => 4, against: () => ({ factions: [], people: [foe.id] }) };
    r.run(1);
    r.sim.state.markDead(foe, r.sim.absDay, 'battle');
    r.post.ended(4, 'player', [foe.id]);
    expect(postOf(r.H)!.prices).toHaveLength(0);
    expect(r.told).toContain('Nobody got away to tell of it.');
  });
});

describe('a raid on his town', () => {
  it('is never before his first work is done; then a letter warns him, and he fights it at the gate', () => {
    const r = rig();
    r.st.begun = false; r.run(2); r.skip(9); r.run(2);
    expect(postOf(r.H)!.raid).toBeUndefined();
    r.st.begun = true; r.run(1);
    const s = postOf(r.H)!;
    expect(s.raidNext).toBeGreaterThan(r.H.day);
    r.skip(4); r.run(1);
    expect(s.raid).toBeTruthy();
    r.skip(0.02); r.run(6);
    expect(s.letters[0].kind).toBe('danger');
    expect(s.letters[0].text).toContain(r.home.name);
    r.at.x = r.home.x; r.at.z = r.home.z;
    r.skip(1);
    const g = r.post.gate(r.home, r.sim.world.settlements[s.raid!.foe]);
    r.at.x = g.x; r.at.z = g.z; r.run(1);
    expect(r.told.some((t) => t.startsWith('The horn!'))).toBe(true);
    expect(r.st.done).toBeTruthy();
    r.st.done!(true, true);
    expect(s.raid).toBeUndefined();
    expect(r.xp.length).toBe(1);
    expect(s.raids).toBe(1);
  });

  it('goes on without him when he does not come, and word of it follows him', () => {
    const r = rig();
    expect(r.post.threaten(0.3)).toBe(true);
    postOf(r.H)!.cage = 1;
    expect(r.post.write('ready').ok).toBe(true);
    r.skip(0.6); r.run(1);
    expect(postOf(r.H)!.raid).toBeUndefined();
    r.skip(0.1); r.run(20);
    expect(postOf(r.H)!.letters.some((l) => /without you|where you were/.test(l.text))).toBe(true);
  });
});

describe('the high seat', () => {
  it('nobody follows a man who has won nothing', () => {
    const r = rig();
    expect(US.seatWhy(r.H)).toMatch(/0 of 3 places/);
    r.d.conquests = 3;
    expect(US.seatWhy(r.H)).toMatch(/renown/);
    r.d.renown = 99;
    expect(US.seatWhy(r.H)).toMatch(/men of your own/);
    r.d.retinue = r.sim.state.residentsOf(r.home.id).filter((p) => p.id !== r.me.id && p.id !== r.lord.id && !p.death).slice(0, 4).map((p) => p.id);
    expect(US.seatWhy(r.H)).toBeNull();
  });

  it('the lord dead, his lands are the hero\'s, and he serves nobody', () => {
    const r = rig();
    const titles = [...r.sim.state.titlesHeldBy(r.lord.id)].map((t) => t.id);
    expect(titles.length).toBeGreaterThan(0);
    // he died in the fight, and the parchment went to his heir the same moment: what he held is the hero's all the same
    US.noteLands(r.H);
    const heir = r.sim.state.residentsOf(r.home.id).find((p) => p.id !== r.me.id && p.id !== r.lord.id && !p.death)!;
    r.sim.state.setTitleHolder(r.sim.state.titles.get(titles[0])!, heir.id);
    r.lord.flags.needed = true;
    r.sim.state.markDead(r.lord, r.sim.absDay, 'battle');
    const out = US.takeSeat(r.H, r.lord);
    expect(out.ok).toBe(true);
    expect(r.lord.death).toBeTruthy();
    expect(US.ownLord(r.H)).toBe(true);
    for (const id of titles) expect(r.sim.state.titles.get(id)!.holder).toBe(r.me.id);
    expect(r.sim.state.houses.get(r.me.house)?.head).toBe(r.me.id);
    expect(r.sim.state.houses.get(r.me.house)?.heraldry).toBeTruthy();
    r.M.realm.invalidate();
    expect(r.d.held!.length).toBeGreaterThan(0);
  });
});
