// The storming of the castle, ready to play (docs/WAR.md): the game it sets up, a storm left in the middle and gone on with, and the save
// that stands beside the player's own.
import { describe, expect, it } from 'vitest';
import { AppHost } from '../../src/app/host';
import { assaultGame, assaultWords, type AssaultClass } from '../../src/app/assault';
import { CampaignMode } from '../../src/app/campaign';
import { castlePairs } from '../../src/app/scenarios';
import { ageYears } from '../../src/sim/state';
import { installHero } from '../../src/sim/hero';
import type { HeroRuntime } from '../../src/sim/hero';
import { newProfile } from '../../src/sim/legacy';
import { militaryContext } from '../../src/sim/military';
import { MemorySaveStore } from '../../src/sim/save-memory';
import { SideSaveStore } from '../../src/sim/save-side';
import { fakeCombat, milSim } from '../sim/military/helpers';

function rig(seed: string, cls: AssaultClass) {
  const ctx = milSim({ seed, body: true, start: 'hero', heroClass: cls, story: false } as Parameters<typeof milSim>[0]);
  const { sim } = ctx;
  const zone = { nav: { walkable: () => true, nearestWalkable: () => false }, agent: () => null, agents: () => [], command: () => undefined, summon: () => undefined, dismiss: () => undefined, say: () => undefined, animals: () => [] } as never;
  const player = { body: () => ({ x: ctx.body.x, y: 0, z: ctx.body.z, yaw: 0 }), placeAt: (x: number, z: number) => { ctx.body.x = x; ctx.body.z = z; } } as never;
  const hero = installHero(sim, { economy: ctx.eco, social: ctx.social, zone, player }) as HeroRuntime;
  const campaign = new CampaignMode(sim, zone, player);
  return { ...ctx, zone, player, hero, campaign, M: militaryContext(sim), me: sim.state.persons.get(sim.state.run.playerId)! };
}

function run(t: ReturnType<typeof rig>, seconds: number, done: () => boolean): void {
  for (let i = 0; i < seconds * 4 && !done(); i++) { t.sim.step(0.25); t.campaign.update(0.25); }
}

describe('the castle to storm', () => {
  it('castles are paired with a rival line\'s, never one\'s own, stone before timber and the near before the far', () => {
    const t = rig('ca-pairs', 'knight');
    const all = castlePairs(t.sim);
    expect(all.length).toBeGreaterThan(0);
    for (const p of all) {
      const head = t.sim.state.persons.get(p.lord)!;
      expect(ageYears(head, t.sim.absDay)).toBeGreaterThanOrEqual(20);
      expect(t.M.realm.holderOf(p.from)).toBe(head.house);
      expect(t.M.realm.root(t.M.realm.holderOf(p.target))).not.toBe(t.M.realm.root(head.house));
    }
    for (let i = 1; i < all.length; i++) {
      const a = all[i - 1], b = all[i];
      expect(Number(a.stone) > Number(b.stone) || (a.stone === b.stone && a.d <= b.d)).toBe(true);
    }
  });

  for (const cls of ['knight', 'archer'] as const) {
    it(`a seasoned ${cls} stands in another man's host before the walls, armed for it, an hour before the sun; at first light the storm goes in`, () => {
      const t = rig(`ca-${cls}`, cls);
      const r = assaultGame({ sim: t.sim, campaign: t.campaign }, cls);
      expect(r).toMatchObject({ ok: true });
      const A = t.M.army(t.campaign.army)!, d = t.hero.save()!;
      // he is one of them, not their captain
      expect(A.men).toContain(t.me.id);
      expect(A.commander).not.toBe(t.me.id);
      expect(d.liege).toBe(castlePairs(t.sim)[0].lord);
      expect(A.men.length).toBeGreaterThanOrEqual(300);
      expect(t.mil.assaultPlan!(A.id)!.defenders).toBeGreaterThanOrEqual(150);
      // armed for it
      expect(d.level).toBe(12);
      for (const slot of ['main', 'body', 'head'] as const) expect(d.equip[slot]).toBeTruthy();
      const n = (k: string): number => Object.entries(t.me.inventory).filter(([id]) => id.startsWith(k)).reduce((s, [, v]) => s + v, 0);
      expect(n('bandage')).toBeGreaterThanOrEqual(6);
      expect(n('torch')).toBeGreaterThanOrEqual(4);
      if (cls === 'archer') expect(n('arrow')).toBeGreaterThanOrEqual(120);
      const words = assaultWords(t.sim, r.target!, cls);
      expect(words.title).toContain(t.sim.world.settlements[r.target!].name);
      expect(words.text).not.toMatch(/undefined|NaN/);
      expect(t.campaign.phase).toBe('before');
      run(t, 400, () => t.campaign.phase === 'storm');
      expect(t.campaign.phase).toBe('storm');
    });
  }

  it('left in the middle of the storm, it is taken up again before the walls, and those who are left go at them once more', () => {
    const t = rig('ca-again', 'knight');
    fakeCombat(t.sim).isFighting = () => true;
    expect(assaultGame({ sim: t.sim, campaign: t.campaign }, 'knight').ok).toBe(true);
    run(t, 400, () => t.campaign.phase === 'storm');
    run(t, 6, () => false);
    const army = t.campaign.army;
    expect(t.campaign.phase).toBe('storm');
    expect(t.M.data.battles.some((b) => b.a === army && b.fight !== 0)).toBe(true);
    // the game is loaded: the fight itself is gone (sim/military/index.ts), and there is a new campaign over the same state
    for (const b of t.M.data.battles) b.fight = 0;
    const said: string[] = [];
    t.sim.events.on('notify', (e) => said.push((e as { text: string }).text));
    const next = new CampaignMode(t.sim, t.zone, t.player);
    expect(next.phase).toBe('before');
    expect(next.army).toBe(army);
    for (let i = 0; i < 60 && next.phase !== 'storm'; i++) { t.sim.step(0.25); next.update(0.25); }
    expect(next.phase).toBe('storm');
    expect(said.some((s) => s.includes('go at the walls again'))).toBe(true);
  });
});

describe('a save beside one\'s own', () => {
  it('its run never touches the player\'s, and the profile is the one profile', async () => {
    const main = new MemorySaveStore(), own = new MemorySaveStore(), side = new SideSaveStore(main, own);
    await main.commitRun({ puts: { meta: 'mine' }, deletes: [] });
    expect(await side.runExists()).toBe(false);
    await side.commitRun({ puts: { meta: 'theirs' }, deletes: [] });
    await side.saveProfile('{"gold":3}');
    expect((await main.loadRun())!.meta).toBe('mine');
    expect((await side.loadRun())!.meta).toBe('theirs');
    expect(await main.loadProfile()).toBe('{"gold":3}');
    await side.clearRun();
    expect(await side.runExists()).toBe(false);
    expect((await main.loadRun())!.meta).toBe('mine');
  });

  it('the page of saved games: the assault always, one\'s own only when there is one', async () => {
    const store = new MemorySaveStore();
    const h = new AppHost({ store, profile: newProfile(), params: new URLSearchParams(), viewport: {} as HTMLElement });
    let list = await h.loadGames();
    expect(list.map((e) => e.id)).toEqual(['assault']);
    expect(list[0].saved).toBe(false);
    expect(list[0].starts.map((s) => s.id)).toEqual(['knight', 'archer']);
    await store.commitRun({ puts: { meta: '{}' }, deletes: [] });
    list = await h.loadGames();
    expect(list.map((e) => e.id)).toEqual(['own', 'assault']);
  });
});
