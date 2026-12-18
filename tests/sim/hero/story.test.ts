import { describe, expect, it } from 'vitest';
import { newSim } from '../helpers';
import { itemDef } from '../../../src/sim/hero/catalog';
import { ACTS, CHAPTERS, SCENES, SIDE_QUESTS, type Step } from '../../../src/sim/hero/script';
import * as ST from '../../../src/sim/hero/story';
import type { HeroSave } from '../../../src/sim/hero/types';
import type { Simulation } from '../../../src/sim/sim';
import type { Person, PersonId } from '../../../src/sim/state';

const sceneRefs = (s: Step): string[] => {
  const out: string[] = [];
  if (s.scene) out.push(...(typeof s.scene === 'string' ? [s.scene] : s.scene.map((x) => x.scene)));
  if (s.k === 'choice') out.push(s.scene);
  return out;
};

const PLACES: ReadonlySet<string> = new Set(['dest', 'town', 'abbey', 'court', 'rivalSeat', 'city', 'held', 'seat']);

describe('the script', () => {
  it('five acts and twenty-seven chapters, from the muster to the barge to Avalon', () => {
    expect(CHAPTERS.length).toBe(27);
    expect(CHAPTERS[0].id).toBe('muster');
    expect(CHAPTERS[CHAPTERS.length - 1].id).toBe('avalon');
    expect(CHAPTERS[CHAPTERS.length - 1].end).toBe('finale');
    for (let i = 1; i < CHAPTERS.length; i++) expect(CHAPTERS[i].act).toBeGreaterThanOrEqual(CHAPTERS[i - 1].act);
    for (const a of [1, 2, 3, 4, 5]) expect(CHAPTERS.some((c) => c.act === a), `act ${a}`).toBe(true);
    expect(Object.keys(ACTS).length).toBe(5);
    expect(new Set(CHAPTERS.map((c) => c.id)).size).toBe(CHAPTERS.length);
  });

  it('the myths are in it: knighthood, the Green Knight, the Lady of the Lake, the Siege Perilous, a host of your own', () => {
    const ids = CHAPTERS.map((c) => c.id);
    for (const id of ['vigil', 'greenknight', 'twrch', 'lady', 'perilous', 'siege', 'banner', 'blackknight', 'crown',
      'beacon', 'hue', 'pas', 'chevauchee', 'charter', 'camlann', 'grail', 'avalon']) expect(ids).toContain(id);
    expect(CHAPTERS.find((c) => c.id === 'vigil')!.reward.flag).toBe('knighted');
    expect(CHAPTERS.find((c) => c.id === 'siege')!.reward.flag).toBe('roundTable');
    expect(CHAPTERS.some((c) => c.steps.some((s) => s.k === 'own' && s.target === 'city'))).toBe(true);
    expect(CHAPTERS.some((c) => c.steps.some((s) => s.k === 'found'))).toBe(true);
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

  it('twenty side quests, each with a giver, a source and a level', () => {
    expect(SIDE_QUESTS.length).toBe(20);
    for (const id of ['fountain', 'balin', 'questing', 'wash', 'commons', 'plague', 'hereward', 'domesday']) expect(SIDE_QUESTS.some((q) => q.id === id), id).toBe(true);
    expect(new Set(SIDE_QUESTS.map((q) => q.id)).size).toBe(SIDE_QUESTS.length);
    for (const q of SIDE_QUESTS) {
      expect(q.source.length, q.id).toBeGreaterThan(10);
      expect(q.gate.level).toBeGreaterThan(0);
      expect(q.steps.length).toBeGreaterThan(0);
    }
    expect(SIDE_QUESTS.some((q) => q.id === 'robin')).toBe(true);
    expect(SIDE_QUESTS.some((q) => q.id === 'ragnelle')).toBe(true);
  });
});

// ---- the engine, through fake ports ----

interface Rig { sim: Simulation; d: HeroSave; P: ST.StoryPorts; at: { x: number; z: number }; animals: Set<number>; engaged: number; xp: number }

function rig(seed: string): Rig {
  const sim = newSim({ seed, start: 'hero' });
  const me = sim.state.persons.get(sim.state.run.playerId)!;
  const home = me.settlement;
  const lord = sim.state.residentsOf(home).filter((p) => p.id !== me.id && !p.death).sort((a, b) => b.rankTier - a.rankTier)[0];
  const d = {
    v: 1, person: me.id, cls: 'knight', level: 1, xp: 0, points: 0, skills: {}, peak: '', bag: [], equip: {}, nextUid: 1, upgrades: {},
    renown: 0, home, liege: lord.id, tasks: [], sites: [], kills: 0, deaths: 0, cooldowns: {}, donated: 0, foes: [], deserter: false, away: false,
    permitTo: 0, nextTask: 1, lastMission: -1, given: {},
  } as unknown as HeroSave;
  const s = sim.world.settlements[home];
  const R: Rig = { sim, d, at: { x: s.x, z: s.z }, animals: new Set(), engaged: 0, xp: 0, P: null as unknown as ST.StoryPorts };
  let nextAnimal = 1000;
  const H = {
    sim, get day() { return sim.absDay; }, data: () => d, me: () => me as Person | undefined, notify: () => {}, gainXp: (n: number) => { R.xp += n; }, touch: () => {},
    houseOfPerson: (id: PersonId) => sim.state.persons.get(id)?.house ?? 0, levelAt: () => 1,
    foreignHouseOf: (sid: number) => (sid === home ? 0 : 99),
  };
  R.P = {
    H, zone: {
      agent: () => null, animals: () => [...R.animals].map((id) => ({ id })),
      summonAnimal: () => { const id = nextAnimal++; R.animals.add(id); return id; }, summon: () => {}, dismiss: () => {},
    },
    combat: { engage: () => { R.engaged++; return 7; }, isFighting: () => false },
    get at() { return R.at; },
    lordOf: (sid) => sim.state.residentsOf(sid).filter((p) => !p.death).sort((a, b) => b.rankTier - a.rankTier)[0]?.id ?? 0,
    addItem: () => 1, giveLoot: () => {}, owned: () => new Set(), recompute: () => {},
    march: () => ({ ok: true }), marchOwn: () => ({ ok: true }), pin: () => {}, open: () => {},
    settlementAt: () => -1, realmChanged: () => {}, inHost: () => false,
  };
  return R;
}

describe('the story engine', () => {
  it('begins at the muster; talking to the lord moves the tale on and queues the scene', () => {
    const R = rig('story-muster');
    const S = ST.ensureStory(R.P)!;
    expect(S).toBeTruthy();
    expect(S.ch).toBe(0);
    const opts = ST.storyPersonOptions(R.P, R.d.liege);
    const talk = opts.find((o) => o.id === 'story.talk');
    expect(talk).toBeTruthy();
    expect(ST.storyTalk(R.P, talk!.key).ok).toBe(true);
    expect(S.ch).toBe(1);
    expect(S.scenes).toContain('muster');
    expect(R.xp).toBeGreaterThan(0);
    const v = ST.storyView(R.P)!;
    expect(v.scene?.title).toBe('The Muster');
    // the scene's text is filled from the world: no {placeholder} is left
    for (const l of v.scene!.lines) expect(l.text).not.toMatch(/\{\w+\}/);
    ST.storyAck(R.P);
    expect(S.scenes.length).toBe(0);
  });

  it('wolves at the den: summoned when you come, the step done when both are dead', () => {
    const R = rig('story-wolves');
    const S = ST.ensureStory(R.P)!;
    ST.storyTalk(R.P, ST.storyPersonOptions(R.P, R.d.liege).find((o) => o.id === 'story.talk')!.key);
    expect(S.ch).toBe(1);
    ST.storyTick(R.P);
    expect(R.animals.size).toBe(0); // far from the den: nothing yet
    const den = S.spots.den!;
    const s = R.sim.world.settlements[R.d.home];
    const dist = Math.hypot(den.x - s.x, den.z - s.z);
    expect(dist).toBeGreaterThan(150);
    R.at = { x: den.x + 5, z: den.z };
    ST.storyTick(R.P);
    expect(R.animals.size).toBe(2);
    expect(R.engaged).toBe(1);
    for (const id of [...R.animals]) { R.animals.delete(id); expect(ST.storyBeastSlain(S, id)).toBe(true); }
    ST.storyTick(R.P);
    expect(S.step).toBe(1); // now to the lord with the pelts
  });

  it('a wolf lost to a reload is summoned again; one killed is not', () => {
    const R = rig('story-reload');
    const S = ST.ensureStory(R.P)!;
    ST.storyTalk(R.P, ST.storyPersonOptions(R.P, R.d.liege).find((o) => o.id === 'story.talk')!.key);
    ST.storyTick(R.P);
    R.at = { ...S.spots.den! };
    ST.storyTick(R.P);
    const [a, b] = [...R.animals];
    R.animals.delete(a); ST.storyBeastSlain(S, a);
    R.animals.delete(b); // gone with the zone, not killed
    ST.storyTick(R.P);
    expect(R.animals.size).toBe(1);
    expect(S.step).toBe(0);
  });

  it('a choice is remembered and picks the scene that follows', () => {
    const R = rig('story-choice');
    const S = ST.ensureStory(R.P)!;
    S.chId = 'greenknight';
    S.ch = CHAPTERS.findIndex((c) => c.id === 'greenknight');
    S.step = CHAPTERS[S.ch].steps.findIndex((s) => s.k === 'choice');
    const v = ST.storyView(R.P)!;
    expect(v.scene?.choices.map((c) => c.id)).toEqual(['take', 'refuse']);
    expect(ST.storyChoose(R.P, v.scene!.key, 'refuse').ok).toBe(true);
    expect(S.flags['girdle.refuse']).toBe(1);
    expect(CHAPTERS[S.ch].steps[S.step].k).toBe('duel');
  });

  it('a side quest is heard from its giver, and a step that waits on a choice not made is passed over', () => {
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
    // find the archers, spare them: the fight is passed over
    R.at = { ...ST.spotOf(R.P, S, 'robin') };
    ST.storyTick(R.P);
    expect(S.side.robin.step).toBe(1);
    expect(ST.storyChoose(R.P, 's:robin:1', 'spare').ok).toBe(true);
    ST.storyTick(R.P);
    expect(robin.steps[S.side.robin.step].k).toBe('talk');
  });

  it('every line of the tale fills in from the world', () => {
    const R = rig('story-fill');
    const S = ST.ensureStory(R.P)!;
    for (const sc of SCENES.values()) for (const l of sc.lines) expect(ST.fill(R.P, S, l.text), `${sc.id}: ${l.text}`).not.toMatch(/\{\w+\}/);
    for (const c of CHAPTERS) for (const st of c.steps) expect(ST.fill(R.P, S, st.text)).not.toMatch(/\{\w+\}/);
  });

  it('a save from the first script stays on its chapter when chapters are added before it', () => {
    const R = rig('story-migrate');
    const S = ST.ensureStory(R.P)!;
    // the first script had 'letter' third (index 2); the second puts the beacon before it
    S.ch = 2;
    delete S.chId;
    ST.syncChapter(S);
    expect(S.chId).toBe('letter');
    expect(CHAPTERS[S.ch].id).toBe('letter');
    // 'crown' was 19th of 20; a told tale (20) stays told
    S.ch = 18; delete S.chId; ST.syncChapter(S);
    expect(CHAPTERS[S.ch].id).toBe('crown');
    S.ch = 20; delete S.chId; ST.syncChapter(S);
    expect(S.ch).toBe(CHAPTERS.length);
    expect(ST.CHAPTER_ORDER_V1.length).toBe(20);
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

  it('a run made without the story has none', () => {
    const R = rig('story-off');
    R.sim.state.run.hero = { cls: 'knight', story: false };
    expect(ST.ensureStory(R.P)).toBeNull();
    expect(ST.storyView(R.P)).toBeNull();
  });
});
