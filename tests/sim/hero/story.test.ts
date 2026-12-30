import { describe, expect, it } from 'vitest';
import { newSim } from '../helpers';
import { itemDef } from '../../../src/sim/hero/catalog';
import { ACTS, CHAPTERS, SCENES, SIDE_QUESTS, type Step } from '../../../src/sim/hero/script';
import * as ST from '../../../src/sim/hero/story';
import type { HeroClass, HeroSave } from '../../../src/sim/hero/types';
import type { StrawButt } from '../../../src/sim/wave3';
import type { Simulation } from '../../../src/sim/sim';
import type { Person, PersonId } from '../../../src/sim/state';

const sceneRefs = (s: Step): string[] => {
  const out: string[] = [];
  if (s.scene) out.push(...(typeof s.scene === 'string' ? [s.scene] : s.scene.map((x) => x.scene)));
  if (s.k === 'choice') out.push(s.scene);
  return out;
};

const PLACES: ReadonlySet<string> = new Set(['dest', 'town', 'abbey', 'court', 'rivalSeat', 'city', 'held', 'seat', 'shields', 'drain', 'prize']);

describe('the script', () => {
  it('seven acts and forty-nine chapters, from a trainee in the yard to the crown', () => {
    expect(CHAPTERS.length).toBe(49);
    expect(CHAPTERS[0].id).toBe('muster');
    expect(CHAPTERS[CHAPTERS.length - 1].id).toBe('yard');
    expect(CHAPTERS[CHAPTERS.length - 1].end).toBe('finale');
    for (let i = 1; i < CHAPTERS.length; i++) expect(CHAPTERS[i].act).toBeGreaterThanOrEqual(CHAPTERS[i - 1].act);
    for (const a of [1, 2, 3, 4, 5, 6, 7]) expect(CHAPTERS.some((c) => c.act === a), `act ${a}`).toBe(true);
    expect(Object.keys(ACTS).length).toBe(7);
    expect(new Set(CHAPTERS.map((c) => c.id)).size).toBe(CHAPTERS.length);
  });

  it('it is one road: the land, the beasts, the highwaymen, the king\'s city, the king\'s errand, the war, the realm', () => {
    const ids = CHAPTERS.map((c) => c.id);
    const order = ['muster', 'armoury', 'hearth', 'acres', 'hunt', 'wolves', 'oath', 'highwaymen', 'seals', 'embassy', 'errand', 'vigil', 'firstblood', 'warhorse', 'company', 'ford', 'lands', 'banner', 'captain', 'blackknight', 'question', 'kingshost', 'walls', 'crown', 'yard'];
    const at = order.map((id) => ids.indexOf(id));
    expect(at.every((i) => i >= 0)).toBe(true);
    for (let i = 1; i < at.length; i++) expect(at[i], order[i]).toBeGreaterThan(at[i - 1]);
    const steps = (id: string): Step[] => CHAPTERS.find((c) => c.id === id)!.steps;
    expect(steps('acres').some((s) => s.k === 'work')).toBe(true);
    expect(steps('wolves').some((s) => s.k === 'fight' && s.beasts?.kind === 'wolf')).toBe(true);
    expect(steps('highwaymen').some((s) => s.k === 'fight' && !!s.foes)).toBe(true);
    expect(steps('embassy').some((s) => s.k === 'reach' && s.at === 'court' && s.inside)).toBe(true);
    expect(steps('errand').some((s) => s.k === 'carriage')).toBe(true);
    expect(steps('walls').some((s) => s.k === 'own' && s.target === 'court')).toBe(true);
    expect(CHAPTERS.find((c) => c.id === 'vigil')!.reward.flag).toBe('knighted');
    expect(CHAPTERS.find((c) => c.id === 'crown')!.reward.crown).toBe(true);
    expect(CHAPTERS.some((c) => c.steps.some((s) => s.k === 'found'))).toBe(true);
  });

  it('the old legends are told as side quests', () => {
    for (const id of ['greenknight', 'twrch', 'lady', 'perilous', 'siege', 'camlann', 'grail', 'avalon', 'hue', 'pas', 'trial']) expect(SIDE_QUESTS.some((q) => q.id === id), id).toBe(true);
  });

  it('every scene a step names is written, every choice step asks a choice', () => {
    for (const q of [...CHAPTERS, ...SIDE_QUESTS]) {
      for (const s of q.steps) {
        for (const id of sceneRefs(s)) expect(SCENES.has(id), `${q.id}: ${id}`).toBe(true);
        if (s.k === 'choice') expect(SCENES.get(s.scene)!.choices?.length, s.scene).toBeGreaterThan(1);
        if (s.when) {
          const [scene, choice] = s.when.flag.split('.');
          expect(SCENES.get(scene)?.choices?.some((c) => c.id === choice), s.when.flag).toBe(true);
        }
      }
      const end = 'end' in q ? q.end : undefined;
      if (end) for (const id of typeof end === 'string' ? [end] : end.map((x) => x.scene)) expect(SCENES.has(id), id).toBe(true);
    }
    for (const q of SIDE_QUESTS) expect(SCENES.has(q.offer), q.offer).toBe(true);
  });

  it('every named piece it gives is in the catalogue', () => {
    for (const q of [...CHAPTERS, ...SIDE_QUESTS]) {
      const rewards = [q.reward, ...Object.values(q.choiceRewards ?? {})];
      for (const r of rewards) for (const def of Object.values(r.items ?? {})) expect(itemDef(def!), `${q.id}: ${def}`).toBeTruthy();
    }
  });

  it('thirty-three side quests, each with a giver, a source and a level', () => {
    expect(SIDE_QUESTS.length).toBe(33);
    for (const id of ['fountain', 'balin', 'questing', 'wash', 'commons', 'plague', 'hereward', 'domesday', 'robin', 'ragnelle']) expect(SIDE_QUESTS.some((q) => q.id === id), id).toBe(true);
    expect(new Set(SIDE_QUESTS.map((q) => q.id)).size).toBe(SIDE_QUESTS.length);
    for (const q of SIDE_QUESTS) {
      expect(q.source.length, q.id).toBeGreaterThan(10);
      expect(q.gate.level).toBeGreaterThan(0);
      expect(q.steps.length).toBeGreaterThan(0);
    }
  });

  it('a scene is short enough to read: no line runs on, and nobody is told to use a page that is gone', () => {
    for (const sc of SCENES.values()) for (const l of sc.lines) expect(l.text.length, `${sc.id}: ${l.text.slice(0, 60)}`).toBeLessThan(520);
    for (const q of [...CHAPTERS, ...SIDE_QUESTS]) for (const st of q.steps) expect(`${st.text} ${st.hint ?? ''}`).not.toMatch(/Story tab|War tab/);
  });
});

// ---- the engine, through fake ports ----

interface Rig {
  sim: Simulation; d: HeroSave; P: ST.StoryPorts; at: { x: number; z: number }; animals: Set<number>; engaged: number; fighting: boolean; xp: number; skip: number;
  about: Map<PersonId, { x: number; z: number }>; goods: Map<string, number>; opened: number; ridden: boolean; carriage: { id: number; robbed: boolean } | null; crowned: number; horses: number;
  lastSides: Array<{ faction: string; people: PersonId[] }>; here: number; following: Set<PersonId>;
  /** How far he has got with leaving the dungeon (null: he is in none), and how often he was put in one. */
  stage: 'cell' | 'gear' | 'out' | null; taken: number;
  under: { kind: 'dungeon' | 'sewer'; sid: number } | null; freed: number; served: number;
  /** What the player was told, the straw that stands, how well his rival shoots, and where the companions were last sent. */
  notes: string[]; straw: StrawButt[]; rivalAt: [number, number] | null; sent: Map<PersonId, { x: number; z: number }>;
}

function rig(seed: string, cls: HeroClass = 'knight'): Rig {
  ST.resetStory();
  const sim = newSim({ seed, start: 'hero' });
  const me = sim.state.persons.get(sim.state.run.playerId)!;
  const home = me.settlement;
  const lord = sim.state.residentsOf(home).filter((p) => p.id !== me.id && !p.death).sort((a, b) => b.rankTier - a.rankTier)[0];
  const d = {
    v: 1, person: me.id, cls, level: 1, xp: 0, points: 0, skills: {}, peak: '', bag: [], equip: {}, nextUid: 1, upgrades: {},
    renown: 0, home, liege: lord.id, tasks: [], sites: [], kills: 0, deaths: 0, cooldowns: {}, donated: 0, foes: [], deserter: false, away: false,
    permitTo: 0, nextTask: 1, lastMission: -1, given: {},
  } as unknown as HeroSave;
  const s = sim.world.settlements[home];
  const R: Rig = {
    sim, d, at: { x: s.x, z: s.z }, animals: new Set(), engaged: 0, fighting: false, xp: 0, skip: 0, about: new Map(), goods: new Map(), opened: 0, ridden: false,
    carriage: null, crowned: -1, horses: 0, lastSides: [], here: -1, following: new Set(), stage: null, under: null, freed: 0, served: 0, taken: 0, notes: [], straw: [], rivalAt: null, sent: new Map(), P: null as unknown as ST.StoryPorts,
  };
  let nextAnimal = 1000, nextCarriage = 1;
  const H = {
    sim, get day() { return sim.absDay + R.skip; }, data: () => d, me: () => me as Person | undefined, notify: (_k: string, t: string) => { R.notes.push(t); }, gainXp: (n: number) => { R.xp += n; }, touch: () => {},
    houseOfPerson: (id: PersonId) => sim.state.persons.get(id)?.house ?? 0, levelAt: () => 1,
    foreignHouseOf: (sid: number) => (sid === home ? 0 : 99),
  };
  R.P = {
    H, zone: {
      agent: (id) => R.about.get(id) ?? null, animals: () => [...R.animals].map((id) => ({ id })),
      summonAnimal: () => { const id = nextAnimal++; R.animals.add(id); return id; },
      summon: (id, x, z) => { R.about.set(id, { x, z }); }, dismiss: (id) => { R.about.delete(id); R.following.delete(id); },
      command: (id, o) => { if (o.kind === 'follow') R.following.add(id); else R.following.delete(id); if (o.kind === 'goto') { R.sent.set(id, o); if (R.about.has(id)) R.about.set(id, { x: o.x, z: o.z }); } },
      whereabouts: (id) => { const p = sim.state.persons.get(id)!; const at = sim.world.settlements[p.settlement]; return { building: 5, indoors: true, x: at.x, z: at.z, label: 'the hall' }; },
    },
    combat: { engage: (sides) => { R.engaged++; R.lastSides = sides; return 7; }, isFighting: () => R.fighting,
      setButts: (list) => { R.straw = [...list]; }, shootButt: (id, butt, u, v) => { R.rivalAt = [u, v]; void id; void butt; return true; }, pullArrows: () => {} },
    gain: (goods, _quiet) => { for (const [g, n] of Object.entries(goods)) R.goods.set(g, (R.goods.get(g) ?? 0) + n); },
    get at() { return R.at; },
    lordOf: (sid) => sim.state.residentsOf(sid).filter((p) => !p.death).sort((a, b) => b.rankTier - a.rankTier)[0]?.id ?? 0,
    addItem: () => 1, giveLoot: () => {}, owned: () => new Set(), recompute: () => {},
    march: () => ({ ok: true }), marchOwn: () => ({ ok: true }), open: () => { R.opened++; },
    settlementAt: () => R.here, realmChanged: () => {}, inHost: () => false,
    mounted: () => R.ridden, count: (goods) => goods.reduce((n, g) => n + (R.goods.get(g) ?? 0), 0),
    take: (goods, n) => { for (const g of goods) { const k = Math.min(n, R.goods.get(g) ?? 0); R.goods.set(g, (R.goods.get(g) ?? 0) - k); n -= k; } },
    bush: (x, z) => ({ x: x + 30, z }),
    carriage: { raise: () => { R.carriage = { id: nextCarriage++, robbed: false }; return R.carriage.id; }, get: (id) => (R.carriage?.id === id ? { x: R.at.x, z: R.at.z, robbed: R.carriage.robbed } : null) },
    below: { take: () => { R.taken++; R.stage = 'cell'; return true; }, stage: () => R.stage,
      where: () => R.under, freed: () => R.freed, drained: (sid) => sid === 1, gaol: () => true, mouth: (sid) => { const q = sim.world.settlements[sid]; return q ? { x: q.x + 60, z: q.z } : null; }, nearest: () => 1 },
    houses: { of: () => true, served: () => R.served, errand: () => null },
    highSeat: () => { const l = sim.state.persons.get(d.liege)!; delete l.flags.needed; sim.state.markDead(l, sim.absDay, 'battle'); d.liege = d.person; d.story!.flags.overthrown = 1; delete d.story!.cast.lord; },
    horse: () => { R.horses++; }, crown: (c) => { R.crowned = c; },
  };
  return R;
}

/** Does what the current step of a quest asks, as a player would; `pick` answers the choices. */
function doStep(R: Rig, q: { key: string; st: Step }, pick: (scene: string, ids: string[]) => string): void {
  const { P, d } = R;
  const S = d.story!;
  const st = q.st;
  const go = (at: { x: number; z: number } | null | undefined): void => { if (at) R.at = { x: at.x, z: at.z }; };
  const night = (h: [number, number] | undefined): void => { if (!h) return; const want = ((h[0] + 1) % 24) / 24, now = ((P.H.day % 1) + 1) % 1; R.skip += ((want - now) % 1 + 1) % 1; };
  switch (st.k) {
    case 'talk': {
      if (st.give) for (const g of st.give.goods) R.goods.set(g, (R.goods.get(g) ?? 0) + st.give.n);
      const who = ST.castOf(P, S, st.who);
      expect(who, `${q.key}: nobody to be ${st.who}`).toBeTruthy();
      const o = ST.storyPersonOptions(P, who!.id).find((x) => x.id === 'story.talk' && x.key === q.key);
      expect(o?.enabled, `${q.key}: ${who!.first} has nothing to say`).toBe(true);
      expect(ST.storyTalk(P, q.key).ok).toBe(true);
      return;
    }
    case 'choice': {
      while (S.scenes.length) ST.storyAck(P);
      const sc = ST.storyScene(P)!;
      expect(sc.choices.length, `${q.key}: no choice`).toBeGreaterThan(1);
      expect(ST.storyChoose(P, q.key, pick(st.scene, sc.choices.map((c) => c.id))).ok).toBe(true);
      return;
    }
    case 'work': for (let i = 0; i < st.n; i++) ST.storyAction(P, i % 2 ? 'story.work' : `${st.acts[0]}x`); break;
    case 'bring': {
      ST.storyTick(P);
      for (const g of st.goods) R.goods.set(g, st.n);
      if (st.hunt) { go(S.spots.chase ?? ST.spotOf(P, S, 'chase')); ST.storyTick(P); expect(R.animals.size).toBeGreaterThan(0); R.animals.clear(); ST.storyAction(P, 'wilds.meat'); }
      break;
    }
    case 'carriage': go(ST.spotOf(P, S, 'kingsway')); ST.storyTick(P); expect(R.carriage).toBeTruthy(); R.carriage!.robbed = true; break;
    case 'reach': {
      night(st.hours);
      const me = P.H.me()!;
      if (st.pay) me.money += st.pay;
      if (PLACES.has(st.at)) { const at = R.sim.world.settlements[ST.placeOf(P, S, st.at as Parameters<typeof ST.placeOf>[2])]; expect(at, `${q.key}: no ${st.at}`).toBeTruthy(); go(at); } else go(ST.spotOf(P, S, st.at as Parameters<typeof ST.spotOf>[2]));
      break;
    }
    case 'fight': {
      night(st.hours);
      go(ST.spotOf(P, S, st.at));
      const n = R.engaged;
      R.skip += 0.01;
      ST.storyTick(P); ST.storyTick(P);
      expect(R.engaged, `${q.key}: no fight began`).toBeGreaterThan(n);
      for (const id of [...R.animals]) { R.animals.delete(id); ST.storyBeastSlain(S, id); }
      for (const id of S.foes[q.key] ?? []) { const p = R.sim.state.persons.get(id); if (p && !p.death) R.sim.state.markDead(p, R.sim.absDay, 'battle'); }
      break;
    }
    case 'taken': {
      go(ST.spotOf(P, S, st.at));
      R.skip += 0.01;
      const n = R.engaged, was = R.taken;
      ST.storyTick(P);
      expect(R.engaged, `${q.key}: nobody came`).toBeGreaterThan(n);
      expect(R.taken).toBe(was);
      expect(ST.storyFell(P)).toBe(true);
      expect(R.taken).toBe(was + 1);
      break;
    }
    case 'escape': {
      const hints = (['cell', 'gear', 'out'] as const).map((x) => { R.stage = x; ST.storyTick(P); return ST.storyTale(P)!.steps.find((s) => !s.done)!.hint; });
      expect(new Set(hints).size).toBe(3);
      R.stage = null;
      break;
    }
    case 'under': {
      ST.storyTick(P);
      if (st.how === 'free') { R.freed++; break; }
      const sid = ST.placeOf(P, S, 'drain');
      R.under = { kind: 'sewer', sid }; ST.storyTick(P);
      R.under = null; go(R.sim.world.settlements[sid]);
      break;
    }
    case 'favour': ST.storyTick(P); R.served += st.n; break;
    case 'duel': {
      go(ST.spotOf(P, S, st.at));
      R.skip += 0.01;
      ST.storyTick(P);
      // (someone of the tale takes his place first; before an archer he walks off to bow-shot)
      for (let i = 0; i < 30 && !S.duel; i++) { const a = st.who ? R.about.get(S.cast[st.who]) : null; if (a && R.d.cls !== 'archer') go(a); R.skip += 1 / 1800; ST.storyTick(P); }
      expect(S.duel?.key, `${q.key}: no bout began`).toBe(q.key);
      ST.storyFightEnded(P, 7, 'player');
      break;
    }
    case 'shoot': {
      go(ST.spotOf(P, S, st.at));
      R.skip += 0.01;
      ST.storyTick(P);
      const m = S.match!;
      expect(m?.key, `${q.key}: no straw is set up`).toBe(q.key);
      expect(R.straw.length).toBe(2);
      go(m);
      for (let i = 0; i < 40 && !m.on; i++) { R.skip += 1 / 1800; ST.storyTick(P); }
      expect(m.on, `${q.key}: the match does not begin`).toBe(true);
      for (let i = 0; i < 60 && !m.done; i++) shootOne(R, 0.02, 0.02);
      expect(m.done, `${q.key}: the match is not won`).toBe(true);
      return;
    }
    case 'clear': d.sites = [{ id: 1, kind: st.site, x: R.at.x, z: R.at.z, label: 'Old camp', done: true, guards: 0 }] as unknown as HeroSave['sites']; break;
    case 'march': d.conquests = st.n; if (st.n >= 3) d.held = [...new Set([...(d.held ?? []), ST.placeOf(P, S, 'held') >= 0 ? ST.placeOf(P, S, 'held') : d.home])]; break;
    case 'retinue': d.retinue = R.sim.state.residentsOf(d.home).filter((p) => !p.death && p.id !== d.person && p.id !== d.liege).slice(0, st.n).map((p) => p.id); break;
    case 'level': d.level = st.n; break;
    case 'wear': {
      const it = { uid: d.nextUid++, def: st.slot === 'off' ? 'knight_heater_shield.3' : 'knight_arming_sword.3', level: 1, ...(st.made ? { by: { at: R.sim.world.settlements[ST.placeOf(P, S, st.made)].name, q: 1.2, f: 1 as const } } : {}) };
      d.bag.push(it); d.equip[st.slot] = it.uid;
      break;
    }
    case 'post': if (st.how === 'send') { expect(ST.birdLesson(P)).toContain('there is work'); ST.storyAction(P, 'post.news'); } break;
    case 'mount': R.ridden = true; ST.storyTick(P); R.ridden = false; return;
    case 'horse': d.mount = st.tier; break;
    case 'treaty': d.treaties = Array.from({ length: st.n }, (_x, i) => ({ sid: 1000 + i, kind: 'passage' as const, since: 0, paid: 0 })); break;
    case 'command': d.marshal = { orders: [], word: [], rest: {}, called: 9, sent: 9 }; break;
    case 'wait': R.skip += st.days + 0.01; break;
    case 'vigil': night(st.hours); expect(ST.storyVigil(P, q.key).ok).toBe(true); return;
    case 'found': S.flags.house = 1; break; // founding a house wants a title: covered by the campaign's tests
    case 'own': {
      S.flags.house = 1;
      const r = ST.storyOwnMarch(P);
      expect(r.ok, `${q.key}: ${r.reason}`).toBe(true);
      S.flags[`own:${S.ownTarget}`] = 1;
      break;
    }
  }
  ST.storyTick(P);
}

const mainStep = (S: NonNullable<HeroSave['story']>, cls: HeroClass = 'knight'): { key: string; st: Step } | null => {
  const c = CHAPTERS[S.ch];
  return c ? { key: `m:${c.id}:${S.step}`, st: ST.stepsFor(c.steps, cls)[S.step] } : null;
};

/** The hero's arrow, so far right of and above the middle (null: into the grass), and his rival's after it. */
function shootOne(R: Rig, u: number | null, v: number | null, from?: { x: number; z: number }): void {
  const { P, d } = R, m = d.story!.match!;
  const at = from ?? { x: m.x, z: m.z };
  ST.storyArrow(P, { shooter: d.person, player: true, butt: u !== null && v !== null && Math.hypot(u, v) < 0.93 ? 1 : 0, u, v, x0: at.x, z0: at.z });
  R.rivalAt = null;
  for (let i = 0; i < 20 && m.on && m.turn === 'him'; i++) {
    R.skip += 0.5 / 1800;
    ST.storyTick(P);
    const hit = R.rivalAt as [number, number] | null;
    if (hit) {
      R.rivalAt = null;
      const st = ST.stepsFor(CHAPTERS.find((c) => m.key.startsWith(`m:${c.id}:`))?.steps ?? SIDE_QUESTS.find((q) => m.key.startsWith(`s:${q.id}:`))!.steps, d.cls)[Number(m.key.split(':')[2])] as Extract<Step, { k: 'shoot' }>;
      const who = st.who ? d.story!.cast[st.who] : d.story!.foes[m.key][0];
      ST.storyArrow(P, { shooter: who, player: false, butt: Math.hypot(...hit) < 0.93 ? 2 : 0, u: hit[0], v: hit[1], x0: at.x, z0: at.z });
    }
  }
  ST.storyTick(P);
}

/** The main line from its first step to its last. */
function playThrough(R: Rig, pick: (scene: string, ids: string[]) => string): string[] {
  const S = ST.ensureStory(R.P)!;
  const read: string[] = [];
  for (let i = 0; i < 400; i++) {
    const q = mainStep(S, R.d.cls);
    if (!q) break;
    const card = ST.storyTale(R.P)!;
    expect(card.key).toBe(q.key);
    expect(card.steps.filter((s) => !s.done).length, q.key).toBeGreaterThan(0);
    for (const s of card.steps) { expect(s.text, q.key).not.toMatch(/\{\w+\}/); expect(s.hint ?? '', q.key).not.toMatch(/\{\w+\}/); }
    doStep(R, q, pick);
    const now = mainStep(S, R.d.cls);
    expect(now?.key, `${q.key} (${q.st.k}) does not end`).not.toBe(q.key);
    while (S.scenes.length) { read.push(S.scenes[0]); const sc = ST.storyScene(R.P)!; for (const l of sc.lines) expect(l.text, sc.title).not.toMatch(/\{\w+\}/); ST.storyAck(R.P); }
  }
  expect(S.ch).toBe(CHAPTERS.length);
  return read;
}

describe('the story engine', () => {
  it('begins in the yard: the captain is on the green, talking to him moves the tale on and opens the scene', () => {
    const R = rig('story-muster');
    const S = ST.ensureStory(R.P)!;
    expect(S.ch).toBe(0);
    R.skip += 0.5 - (((R.P.H.day % 1) + 1) % 1);
    ST.storyTick(R.P);
    const cap = ST.castOf(R.P, S, 'captain')!;
    expect(cap.flags.tale).toBe(true);
    expect(cap.id).not.toBe(R.d.liege);
    expect(R.about.has(cap.id)).toBe(true);
    for (const r of ['perrin', 'maud', 'cuddy'] as const) expect(R.about.has(S.cast[r]!), r).toBe(true);
    expect(ST.storyMarks(R.P)[0].person).toBe(cap.id);
    const talk = ST.storyPersonOptions(R.P, cap.id).find((o) => o.id === 'story.talk');
    expect(talk).toBeTruthy();
    const before = R.opened;
    expect(ST.storyTalk(R.P, talk!.key).ok).toBe(true);
    expect(R.opened).toBe(before + 1);
    expect(S.step).toBe(1);
    expect(S.scenes).toContain('yardFirst');
    for (const l of ST.storyScene(R.P)!.lines) expect(l.text).not.toMatch(/\{\w+\}/);
    ST.storyTick(R.P);
    expect(R.opened).toBe(before + 1); // opened once, not at every tick
    ST.storyAck(R.P);
    expect(S.scenes.length).toBe(0);
  });

  it('a bout with Perrin is only a bout: lost it can be tried again, won he stays in the company', () => {
    const R = rig('story-bout');
    const S = ST.ensureStory(R.P)!;
    ST.storyTalk(R.P, 'm:muster:0');
    R.at = { ...ST.spotOf(R.P, S, 'green') };
    ST.storyTick(R.P); // he takes his place, clear of the others
    R.at = { ...R.about.get(S.cast.perrin!)! };
    R.skip += 0.01;
    ST.storyTick(R.P);
    expect(R.engaged).toBe(1);
    expect(ST.inBout(R.d)).toBe(true);
    ST.storyFightEnded(R.P, 7, 'champion');
    expect(S.step).toBe(1);
    ST.storyTick(R.P);
    expect(R.engaged).toBe(2);
    ST.storyFightEnded(R.P, 7, 'player');
    ST.storyTick(R.P);
    expect(S.ch).toBe(1);
    expect(R.sim.state.persons.get(S.cast.perrin!)!.death).toBeNull();
    expect(ST.storyNeeds(S, S.cast.perrin!)).toBe(true);
  });

  it('works the lord\'s land: jobs are counted, on his strips or anywhere else', () => {
    const R = rig('story-acres');
    const S = ST.ensureStory(R.P)!;
    S.chId = 'acres'; S.ch = ST.chapterIndex('acres'); S.step = 1;
    const strip = R.sim.world.strips.find((s) => s.settlement === R.d.home)!;
    expect(ST.storyStripOptions(R.P, strip.id)[0]?.id).toBe('story.work');
    ST.storyAction(R.P, 'story.work');
    ST.storyAction(R.P, 'talk.chat'); // not a job
    ST.storyAction(R.P, 'farm.weed');
    expect(ST.storyTale(R.P)!.steps.find((s) => !s.done)).toMatchObject({ progress: 2, goal: 3 });
    ST.storyAction(R.P, 'garden.tend');
    ST.storyTick(R.P);
    expect(S.step).toBe(2);
    expect(ST.storyStripOptions(R.P, strip.id)).toEqual([]);
    // and the berries are handed over, not only shown
    R.goods.set('berries', 4);
    ST.storyTick(R.P);
    expect(S.step).toBe(2);
    R.goods.set('berries', 6);
    ST.storyTick(R.P);
    expect(S.step).toBe(3);
    expect(ST.storyTalk(R.P, 'm:acres:3').ok).toBe(true);
    expect(R.goods.get('berries')).toBe(1);
  });

  it('wolves at the den: summoned when you come, the companions fight on your side, the step done when both are dead', () => {
    const R = rig('story-wolves');
    const S = ST.ensureStory(R.P)!;
    S.chId = 'wolves'; S.ch = ST.chapterIndex('wolves'); S.step = 1;
    ST.storyTick(R.P);
    expect(R.animals.size).toBe(0); // far from the den: nothing yet
    expect(R.following.has(S.cast.perrin!) && R.following.has(S.cast.maud!)).toBe(true);
    const den = S.spots.den!;
    const s = R.sim.world.settlements[R.d.home];
    expect(Math.hypot(den.x - s.x, den.z - s.z)).toBeGreaterThan(150);
    R.at = { x: den.x + 5, z: den.z };
    ST.storyTick(R.P); // they come up behind
    expect(R.animals.size).toBe(2);
    R.skip += 0.01;
    ST.storyTick(R.P);
    expect(R.lastSides[0].people).toContain(S.cast.perrin!);
    for (const id of [...R.animals]) { R.animals.delete(id); expect(ST.storyBeastSlain(S, id)).toBe(true); }
    ST.storyTick(R.P);
    expect(S.step).toBe(2); // now to the lord with the pelts
  });

  it('a wolf lost to a reload is summoned again; one killed is not', () => {
    const R = rig('story-reload');
    const S = ST.ensureStory(R.P)!;
    S.chId = 'wolves'; S.ch = ST.chapterIndex('wolves'); S.step = 1;
    ST.storyTick(R.P);
    R.at = { ...S.spots.den! };
    ST.storyTick(R.P);
    const [a, b] = [...R.animals];
    R.animals.delete(a); ST.storyBeastSlain(S, a);
    R.animals.delete(b); // gone with the zone, not killed
    ST.storyTick(R.P);
    expect(R.animals.size).toBe(1);
    expect(S.step).toBe(1);
  });

  it('a pack that breaks is driven off: the last of it need not be run down', () => {
    const R = rig('story-rout');
    const S = ST.ensureStory(R.P)!;
    S.chId = 'nightfold'; S.ch = ST.chapterIndex('nightfold'); S.step = 1;
    R.skip += (((21 / 24 - (((R.P.H.day % 1) + 1) % 1)) % 1) + 1) % 1;
    R.at = { ...ST.spotOf(R.P, S, 'fold') };
    ST.storyTick(R.P);
    const ids = [...R.animals];
    expect(ids.length).toBe(5);
    const kill = (id: number): void => { R.animals.delete(id); ST.storyBeastSlain(S, id); };
    kill(ids[0]); kill(ids[1]);
    ST.storyFightEnded(R.P, 7, 'player'); // two of five: they come again
    ST.storyTick(R.P);
    expect(S.step).toBe(1);
    R.skip += 0.01;
    ST.storyTick(R.P);
    kill(ids[2]);
    ST.storyFightEnded(R.P, 7, 'wolves'); // beaten back: nothing is settled
    ST.storyTick(R.P);
    expect(CHAPTERS[S.ch].id).toBe('nightfold');
    R.skip += 0.01;
    ST.storyTick(R.P);
    ST.storyFightEnded(R.P, 7, 'player');
    ST.storyTick(R.P);
    expect(CHAPTERS[S.ch].id).toBe('oath');
  });

  it('the steward\'s carriage comes down the road when you are out on it, and robbing it is the step', () => {
    const R = rig('story-carriage');
    const S = ST.ensureStory(R.P)!;
    S.chId = 'errand'; S.ch = ST.chapterIndex('errand'); S.step = 1;
    ST.storyTick(R.P);
    expect(R.carriage).toBeNull();
    R.at = { ...ST.spotOf(R.P, S, 'kingsway') };
    ST.storyTick(R.P);
    expect(R.carriage).toBeTruthy();
    const first = R.carriage!.id;
    ST.storyTick(R.P);
    expect(R.carriage!.id).toBe(first); // one, not one a tick
    R.carriage = null; // it got away: another comes
    ST.storyTick(R.P);
    expect(R.carriage).toBeTruthy();
    R.carriage!.robbed = true;
    ST.storyTick(R.P);
    expect(S.step).toBe(2);
  });

  it('the whole tale can be told, from the yard to the crown', () => {
    const R = rig('story-whole');
    const read = playThrough(R, (_s, ids) => ids[0]);
    expect(read).toContain('oath');
    expect(new Set(read).size, 'a scene shown twice').toBe(read.length);
    for (const id of read) expect(SCENES.get(id)?.choices, `${id} read again after it was answered`).toBeFalsy();
    expect(read).toContain('accolade');
    expect(read[read.length - 1]).toBe('finale');
    expect(R.horses).toBe(2); // Old Dapple, and Tom Skerry's
    expect(R.crowned).toBe(ST.placeOf(R.P, R.d.story!, 'court'));
    expect(ST.fill(R.P, R.d.story!, '{Hero}')).toMatch(/^King /);
    expect(R.xp).toBeGreaterThan(25000);
  });

  it('and by the other road at every choice', () => {
    const R = rig('story-other');
    const read = playThrough(R, (_s, ids) => ids[ids.length - 1]);
    expect(read[read.length - 1]).toBe('finale');
    expect(R.d.story!.flags.crowned).toBe(1);
  });

  it('every side quest can be finished, whichever answer is given', () => {
    const R = rig('story-sides');
    const S = ST.ensureStory(R.P)!;
    S.chId = 'truth'; S.ch = ST.chapterIndex('truth'); S.step = 0;
    R.d.level = 25;
    for (const round of [0, 1]) for (const sq of SIDE_QUESTS) {
      S.side[sq.id] = { step: 0, at: R.P.H.day, state: 'active' };
      for (let i = 0; i < 12 && S.side[sq.id].state === 'active'; i++) {
        const idx = S.side[sq.id].step;
        ST.storyTick(R.P);
        if (S.side[sq.id].step !== idx || (S.side[sq.id].state as string) === 'done') continue;
        doStep(R, { key: `s:${sq.id}:${idx}`, st: sq.steps[idx] }, (_s, ids) => ids[round ? ids.length - 1 : 0]);
      }
      expect(S.side[sq.id].state, `${sq.id} (${round}) stopped at step ${S.side[sq.id].step}`).toBe('done');
      S.scenes = [];
      for (const box of [S.foes, S.beasts, S.flags] as Array<Record<string, unknown>>) for (const k of Object.keys(box)) if (k.includes(`s:${sq.id}:`)) delete box[k];
      R.animals.clear();
    }
  });

  it('a choice is remembered and picks the scene that follows', () => {
    const R = rig('story-choice');
    const S = ST.ensureStory(R.P)!;
    S.chId = 'highwaymen'; S.ch = ST.chapterIndex('highwaymen'); S.step = 1;
    const sc = ST.storyScene(R.P)!;
    expect(sc.choices.map((c) => c.id)).toEqual(['spare', 'hang']);
    expect(ST.storyChoose(R.P, sc.key, 'hang').ok).toBe(true);
    expect(S.flags['jankin.hang']).toBe(1);
    while (S.scenes.length) ST.storyAck(R.P);
    ST.storyTalk(R.P, 'm:highwaymen:2');
    expect(S.scenes).toContain('highHanged');
  });

  it('a side quest is heard from its giver, the card follows it, and a step that waits on a choice not made is passed over', () => {
    const R = rig('story-side');
    const S = ST.ensureStory(R.P)!;
    R.d.level = 8;
    const robin = SIDE_QUESTS.find((q) => q.id === 'robin')!;
    const merchant = ST.castOf(R.P, S, 'merchant');
    expect(merchant).toBeTruthy();
    const offer = ST.storyPersonOptions(R.P, merchant!.id).find((o) => o.id === 'story.offer' && o.key === 'robin');
    expect(offer).toBeTruthy();
    expect(ST.storyOffer(R.P, 'robin').ok).toBe(true);
    expect(S.side.robin.state).toBe('active');
    expect(ST.storyTale(R.P)!.title).toBe(robin.title);
    ST.storyFollow(R.P, null);
    expect(ST.storyTale(R.P)!.title).toBe(CHAPTERS[0].title);
    ST.storyFollow(R.P, 'robin');
    // find the archers, spare them: the fight is passed over
    R.at = { ...ST.spotOf(R.P, S, 'robin') };
    ST.storyTick(R.P);
    expect(S.side.robin.step).toBe(1);
    expect(ST.storyChoose(R.P, 's:robin:1', 'spare').ok).toBe(true);
    ST.storyTick(R.P);
    expect(robin.steps[S.side.robin.step].k).toBe('talk');
  });

  it('someone indoors is asked for at the door', () => {
    const R = rig('story-door');
    const S = ST.ensureStory(R.P)!;
    S.chId = 'acres'; S.ch = ST.chapterIndex('acres'); S.step = 0;
    const at = ST.storyBuildingOptions(R.P, { id: 5, kind: 'manor', settlement: R.d.home });
    expect(at.map((o) => o.id)).toEqual(['story.talk']);
    expect(ST.storyTale(R.P)!.steps[0].hint).toMatch(/indoors/);
    expect(ST.storyBuildingOptions(R.P, { id: 6, kind: 'manor', settlement: R.d.home })).toEqual([]);
  });

  it('every line of the tale fills in from the world', () => {
    const R = rig('story-fill');
    const S = ST.ensureStory(R.P)!;
    for (const sc of SCENES.values()) for (const l of sc.lines) expect(ST.fill(R.P, S, l.text), `${sc.id}: ${l.text}`).not.toMatch(/\{\w+\}/);
    for (const c of CHAPTERS) for (const st of c.steps) expect(ST.fill(R.P, S, `${st.text} ${st.hint ?? ''} ${c.title} ${c.blurb}`)).not.toMatch(/\{\w+\}/);
  });

  it('the king\'s city, the rival\'s seat and the town are not the same place, nor the hero\'s home', () => {
    for (const seed of ['story-places-1', 'story-places-2', 'story-places-3']) {
      const R = rig(seed);
      const S = ST.ensureStory(R.P)!;
      const ids = (['seat', 'court', 'rivalSeat', 'dest'] as const).map((p) => ST.placeOf(R.P, S, p));
      expect(ids.every((i) => i >= 0), seed).toBe(true);
      expect(new Set(ids).size, `${seed}: ${ids.join()}`).toBe(ids.length);
      expect(R.sim.world.settlements[ids[1]].kind).toBe('city');
      const king = ST.castOf(R.P, S, 'king')!, rival = ST.castOf(R.P, S, 'rival')!;
      expect(king.id).not.toBe(R.d.liege);
      expect(king.id).not.toBe(rival.id);
    }
  });

  it('a save of the first script goes on from the chapter nearest its own', () => {
    const R = rig('story-migrate');
    const S = ST.ensureStory(R.P)!;
    // the first script kept only a number: 'letter' was third (index 2)
    S.ch = 2; delete S.chId; delete S.tale;
    ST.syncChapter(S);
    expect(CHAPTERS[S.ch].id).toBe('letter');
    expect(S.flags.sworn).toBe(1);
    S.ch = 20; delete S.chId; delete S.tale; ST.syncChapter(S);
    expect(S.ch).toBe(CHAPTERS.length); // a told tale stays told
    expect(ST.CHAPTER_ORDER_V1.length).toBe(20);
  });

  it('a save of the second script too, with the legends it had told counted among the side quests', () => {
    const R = rig('story-migrate-2');
    const S = ST.ensureStory(R.P)!;
    S.ch = 13; S.chId = 'chevauchee'; S.step = 1; delete S.tale;
    S.foes = { 'm:chevauchee:1': [1, 2] }; S.beasts = {}; S.side = {};
    ST.syncChapter(S);
    expect(CHAPTERS[S.ch].id).toBe('chevauchee');
    expect(S.step).toBe(0);
    expect(S.foes['m:chevauchee:1']).toBeUndefined();
    for (const id of ['hue', 'trial', 'pas', 'greenknight']) expect(S.side[id]?.state, id).toBe('done');
    expect(S.side.grail).toBeUndefined();
    expect(S.flags.knighted).toBe(1);
    const ch = S.ch;
    ST.syncChapter(S);
    expect(S.ch).toBe(ch); // once
  });

  it('every side quest\'s steps and scenes fill in, and its wild places are found on dry land', () => {
    const R = rig('story-side-fill');
    const S = ST.ensureStory(R.P)!;
    for (const q of SIDE_QUESTS) {
      for (const st of q.steps) {
        expect(ST.fill(R.P, S, st.text), `${q.id}: ${st.text}`).not.toMatch(/\{\w+\}/);
        if ((st.k === 'fight' || st.k === 'duel' || st.k === 'reach') && !PLACES.has(st.at)) {
          const at = ST.spotOf(R.P, S, st.at as Parameters<typeof ST.spotOf>[2]);
          expect(Number.isFinite(at.x) && Number.isFinite(at.z), `${q.id}: ${st.at}`).toBe(true);
          const w = R.sim.world, ws = w.waterSurfaceAt(at.x, at.z);
          expect(ws === null || ws === undefined || ws < w.heightAt(at.x, at.z), `${q.id}: ${st.at} in the water`).toBe(true);
        }
      }
    }
  });

  // ---- the war of the tale (owner's pass, Dec 2026) ----

  const war = (R: Rig, have: number, need = 1): HeroSave['tasks'][number] =>
    ({ id: 50, what: 'conquer', state: 'active', have, need, giver: R.d.liege, ref: R.sim.world.settlements.find((s) => s.id !== R.d.home)!.id, title: 'Take it', pence: 0, xp: 0 }) as unknown as HeroSave['tasks'][number];
  const toMarch = (R: Rig): NonNullable<HeroSave['story']> => {
    const S = ST.ensureStory(R.P)!;
    const c = CHAPTERS.find((x) => x.steps.some((s) => s.k === 'march'))!;
    S.chId = c.id; S.ch = ST.chapterIndex(c.id); S.step = c.steps.findIndex((s) => s.k === 'march');
    return S;
  };

  it('a war that is won does not stand in the way of the next: it is reported as he speaks', () => {
    const R = rig('war-next');
    toMarch(R);
    const t = war(R, 1);
    R.d.tasks = [t];
    let settled = 0;
    R.P.settleWar = () => { settled++; t.state = 'done'; };
    expect(ST.storyMarch(R.P).ok).toBe(true);
    expect(settled).toBe(1);
    // one that is not won yet does
    R.d.tasks = [war(R, 0)];
    expect(ST.storyMarch(R.P)).toMatchObject({ ok: false });
  });

  it('a host beaten back frees him to ask again', () => {
    const R = rig('war-lost');
    toMarch(R);
    const t = war(R, 0);
    R.d.tasks = [t];
    ST.storyTick(R.P);
    expect(t.state).toBe('active'); // a host musters before it marches
    R.skip += 60 / 1800;
    ST.storyTick(R.P);
    expect(t.state).toBe('failed');
    expect(ST.storyMarch(R.P).ok).toBe(true);
  });

  it('a lord who keeps indoors can be asked to march at his door', () => {
    const R = rig('war-door');
    toMarch(R);
    const at = ST.storyBuildingOptions(R.P, { id: 5, kind: 'manor', settlement: R.d.home });
    expect(at.map((o) => o.id)).toContain('story.march');
    expect(ST.storyTale(R.P)!.steps.find((s) => !s.done)!.hint).toMatch(/indoors/);
  });

  it('the ford and the bridge are real ones, with dry ground to stand on and no house in it', () => {
    for (const seed of ['cross-1', 'cross-2']) {
      const R = rig(seed);
      const S = ST.ensureStory(R.P)!;
      const w = R.sim.world;
      for (const id of ['ford', 'bridge', 'crossing'] as const) {
        const at = ST.spotOf(R.P, S, id);
        const ws = w.waterSurfaceAt(at.x, at.z);
        expect(ws === null || ws === undefined || ws < w.heightAt(at.x, at.z), `${seed}: ${id} in the water`).toBe(true);
        for (const b of R.sim.state.buildings.values()) expect(Math.hypot(b.x - at.x, b.z - at.z), `${seed}: ${id} in the ${b.kind}`).toBeGreaterThan(3);
        const real = id === 'ford' ? w.fords : id === 'bridge' ? w.bridges : [...w.fords, ...w.bridges];
        if (real.length) expect(Math.min(...real.map((c) => Math.hypot(c.x - at.x, c.z - at.z)))).toBeLessThan(6000);
      }
    }
  });

  it('those the tale still needs are marked while it needs them, and let go when it is told', () => {
    const R = rig('need-1');
    const S = ST.ensureStory(R.P)!;
    R.skip += 0.01;
    ST.storyTick(R.P);
    const king = ST.castOf(R.P, S, 'king')!;
    for (let i = 0; i < 8; i++) { R.skip += 0.2; ST.storyTick(R.P); }
    expect(ST.storyNeeds(S, king.id)).toBe(true);
    expect(king.flags.needed).toBe(true);
    S.ch = CHAPTERS.length; S.chId = undefined as unknown as string;
    for (let i = 0; i < 8; i++) { R.skip += 0.2; ST.storyTick(R.P); }
    expect(!!king.flags.needed && ST.storyTold(S)).toBe(false);
  });

  it('what he is told of a reward names the place, not a blank to be filled', () => {
    const R = rig('say-1');
    const said: string[] = [];
    (R.P.H as unknown as { notify: (k: string, t: string) => void }).notify = (_k, text) => { said.push(text); };
    playThrough(R, (_s, ids) => ids[0]);
    expect(said.length).toBeGreaterThan(40);
    for (const t of said) expect(t).not.toMatch(/\{\w+\}/);
  });

  it('a run made without the story has none', () => {
    const R = rig('story-off');
    R.sim.state.run.hero = { cls: 'knight', story: false };
    expect(ST.ensureStory(R.P)).toBeNull();
    expect(ST.storyView(R.P)).toBeNull();
  });
});

describe('by calling', () => {
  const all = [...CHAPTERS, ...SIDE_QUESTS];
  it('a step has the same place in the tale whoever it is told of, and what it says of an archer or a thief is written', () => {
    for (const q of all) for (const cls of ['archer', 'thief'] as const) {
      const own = ST.stepsFor(q.steps, cls);
      expect(own.length).toBe(q.steps.length);
      own.forEach((st, i) => {
        expect(st.text.length, `${q.id}.${i}`).toBeGreaterThan(3);
        expect(st.scene, `${q.id}.${i}`).toEqual(q.steps[i].scene);
        expect(st.when).toEqual(q.steps[i].when);
        if (st.k !== q.steps[i].k) expect([q.steps[i].k, st.k]).toEqual(['duel', 'shoot']);
      });
    }
    for (const sc of SCENES.values()) for (const l of sc.lines) for (const t of Object.values(l.by ?? {})) expect(t.length, sc.id).toBeLessThan(520);
  });

  it('an archer is not asked to cross blades for sport: the yard, Skerry, the lists and the tournament are shot', () => {
    const kinds = (id: string): string[] => ST.stepsFor(all.find((q) => q.id === id)!.steps, 'archer').map((s) => s.k);
    expect(kinds('muster')).toEqual(['talk', 'shoot']);
    for (const id of ['skerry', 'lists', 'tourney']) { expect(kinds(id), id).toContain('shoot'); expect(kinds(id), id).not.toContain('duel'); }
    // and nothing an archer reads of his own contests speaks of blades, lances or staves
    for (const q of all) for (const st of ST.stepsFor(q.steps, 'archer')) if (st.k === 'duel' || st.k === 'shoot') expect(`${st.text} ${st.hint ?? ''}`, q.id).not.toMatch(/blade|joust|stave|lances/i);
    // a match grows no easier as the tale goes on
    const aims = ['muster', 'skerry', 'lists', 'tourney'].flatMap((id) => ST.stepsFor(all.find((q) => q.id === id)!.steps, 'archer')).flatMap((s) => (s.k === 'shoot' ? [s] : []));
    expect(aims.length).toBe(6);
    for (let i = 1; i < aims.length; i++) expect(aims[i].dist, String(i)).toBeGreaterThan(aims[i - 1].dist - 3);
  });

  it('target practice: arrow and arrow about, the arrows are his again, and lost it can be shot again', () => {
    const R = rig('story-straw', 'archer');
    const S = ST.ensureStory(R.P)!;
    ST.storyTalk(R.P, 'm:muster:0');
    expect(ST.storyScene(R.P)!.lines.some((l) => /Five arrows each/.test(l.text))).toBe(true);
    ST.storyAck(R.P);
    R.at = { ...ST.spotOf(R.P, S, 'green') };
    R.skip += 0.01;
    R.goods.set('arrow', 40);
    ST.storyTick(R.P);
    const m = S.match!;
    expect(R.straw.map((b) => b.id)).toEqual([1, 2]);
    expect(ST.storyTale(R.P)!.steps.find((s) => !s.done)!.target).toMatchObject({ label: 'the mark' });
    R.at = { x: m.x, z: m.z };
    for (let i = 0; i < 20 && !m.on; i++) { R.skip += 1 / 1800; ST.storyTick(R.P); }
    expect(m.on).toBe(true);
    expect(R.engaged).toBe(0); // nobody comes at anybody
    // from too near it does not count
    ST.storyArrow(R.P, { shooter: R.d.person, player: true, butt: 1, u: 0, v: 0, x0: m.x + 12, z0: m.z });
    expect(m.mine).toEqual([]);
    for (let i = 0; i < 9 && m.lost === 0; i++) shootOne(R, null, null);
    expect(m.lost).toBe(1);
    expect(S.step).toBe(1);
    expect(m.on).toBe(false);
    expect(R.goods.get('arrow')).toBe(46); // forty, and the six he shot at it
    for (let i = 0; i < 20 && !m.on; i++) { R.skip += 1 / 1800; ST.storyTick(R.P); }
    shootOne(R, 0.01, 0.02);
    expect(m.mine).toEqual([9]);
    expect(m.his.length).toBe(1);
    // he wanders off: it begins again
    R.at = { x: m.x + 40, z: m.z };
    ST.storyTick(R.P);
    expect(m.on).toBe(false);
    expect(m.mine).toEqual([]);
    R.at = { x: m.x, z: m.z };
    for (let i = 0; i < 20 && !m.on; i++) { R.skip += 1 / 1800; ST.storyTick(R.P); }
    for (let i = 0; i < 12 && !m.done; i++) shootOne(R, 0.03, -0.03);
    expect(S.ch).toBe(1);
    expect(S.scenes).toContain('yardBout');
    expect(ST.storyScene(R.P)!.lines[0].text).toMatch(/looks at your straw/);
    expect(R.straw.length).toBe(2); // the straw stands while he is there
    R.at = { x: m.x + 400, z: m.z };
    ST.storyTick(R.P);
    expect(S.match).toBeUndefined();
    expect(R.straw.length).toBe(0);
  });

  it('level after the last arrow, they shoot one more', () => {
    const R = rig('story-level', 'archer');
    const S = ST.ensureStory(R.P)!;
    ST.storyTalk(R.P, 'm:muster:0');
    while (S.scenes.length) ST.storyAck(R.P);
    R.at = { ...ST.spotOf(R.P, S, 'green') };
    R.skip += 0.01;
    ST.storyTick(R.P);
    const m = S.match!;
    R.at = { x: m.x, z: m.z };
    for (let i = 0; i < 20 && !m.on; i++) { R.skip += 1 / 1800; ST.storyTick(R.P); }
    m.mine = [3, 3, 3, 3, 3]; m.his = [5, 5, 5, 0, 0];
    ST.storyTick(R.P);
    expect(m.on).toBe(true);
    expect(m.n).toBe(6);
  });

  it('an archer\'s bout with Perrin at the bridge begins at bow-shot; a knight\'s begins when he walks up', () => {
    for (const cls of ['archer', 'knight'] as const) {
      const R = rig('story-bridge', cls);
      const S = ST.ensureStory(R.P)!;
      S.chId = 'whichever'; S.ch = ST.chapterIndex('whichever'); S.step = 1; S.at = R.P.H.day - 0.01;
      R.at = { ...ST.spotOf(R.P, S, 'crossing') };
      ST.storyTick(R.P);
      const him = S.cast.perrin!;
      R.about.set(him, { x: R.at.x + 2, z: R.at.z });
      const gaps: number[] = [];
      for (let i = 0; i < 30 && !R.engaged; i++) { const a = R.about.get(him)!; gaps.push(Math.hypot(a.x - R.at.x, a.z - R.at.z)); R.skip += 1 / 1800; ST.storyTick(R.P); }
      expect(R.engaged, cls).toBe(1);
      const gap = gaps[gaps.length - 1];
      if (cls === 'archer') expect(gap).toBeGreaterThan(20); else expect(gap).toBeLessThan(6);
    }
  });

  it('in the yard a thief meets a wooden knife with a wooden knife', () => {
    const R = rig('story-knife', 'thief');
    const S = ST.ensureStory(R.P)!;
    ST.storyTalk(R.P, 'm:muster:0');
    R.at = { ...ST.spotOf(R.P, S, 'green') };
    ST.storyTick(R.P);
    R.at = { ...R.about.get(S.cast.perrin!)! };
    R.skip += 0.01;
    ST.storyTick(R.P);
    expect(R.engaged).toBe(1);
    const p = R.sim.state.persons.get(S.cast.perrin!)!;
    expect(p.inventory.dagger).toBe(1);
    expect(p.inventory.staff).toBeUndefined();
    expect(ST.storyTale(R.P)!.steps.find((s) => !s.done)!.hint).toMatch(/behind him/);
  });

  it('the whole tale can be told of an archer and of a thief', () => {
    for (const cls of ['archer', 'thief'] as const) playThrough(rig(`story-all-${cls}`, cls), (_s, ids) => ids[0]);
  });

  it('…and the side quests with a contest in them', () => {
    const R = rig('story-side-archer', 'archer');
    const S = ST.ensureStory(R.P)!;
    for (const id of ['tourney', 'pas', 'trial', 'fountain', 'balin']) {
      const sq = SIDE_QUESTS.find((q) => q.id === id)!;
      S.side[id] = { step: 0, at: R.P.H.day - 0.01, state: 'active' };
      for (let i = 0; i < 12 && S.side[id].state === 'active'; i++) {
        const st = ST.stepsFor(sq.steps, 'archer')[S.side[id].step];
        doStep(R, { key: `s:${id}:${S.side[id].step}`, st }, (_s, ids) => ids[0]);
        while (S.scenes.length) { for (const l of ST.storyScene(R.P)!.lines) expect(l.text).not.toMatch(/\{\w+\}/); ST.storyAck(R.P); }
      }
      expect(S.side[id].state, id).toBe('done');
    }
  });
});
