// The lords' flags, liveries and the village watch (docs/OUTFITS.md §Flags and livery): sim/heraldry, sim/banners, sim/wilds/watch.
import { describe, expect, it } from 'vitest';
import { BUILDINGS } from '../../src/content/types';
import { AppearanceCache, buildLook } from '../../src/sim/appearance';
import { bannerSpots } from '../../src/sim/banners';
import { armsOfPlace, liveryOf } from '../../src/sim/heraldry';
import { installStanding } from '../../src/sim/standing';
import { resolveOwner, titleOfSettlement } from '../../src/sim/territory/owners';
import { installWilds } from '../../src/sim/wilds';
import { Ground } from '../../src/world/types';
import { combatRig } from '../combat/helpers';
import { newSim } from './helpers';

const sim = newSim({ seed: 'banners', preset: 'large' });
const { state: st, world } = sim;
const same = (a: { field: number; charge: number; pattern: number } | undefined, b: { field: number; charge: number; pattern: number } | undefined): boolean =>
  !!a && !!b && a.field === b.field && a.charge === b.charge && a.pattern === b.pattern;

describe('whose arms a place flies', () => {
  it('every place has arms: those of the House that holds it, or of the lord above', () => {
    for (const s of world.settlements) {
      const a = armsOfPlace(st, world, s, sim.absDay);
      expect(a.pattern, s.name).toBeGreaterThanOrEqual(0);
      const t = titleOfSettlement(st, world, s), h = t && st.houses.get(resolveOwner(st, t, sim.absDay).house)?.heraldry;
      if (h) expect(same(a, h), s.name).toBe(true);
    }
  });

  it('they change with the lord, on the poles and on the buildings', () => {
    const houseOf = (x: (typeof world.settlements)[number]): number => { const q = titleOfSettlement(st, world, x); return q ? resolveOwner(st, q, sim.absDay).house : 0; };
    const s = world.settlements.find((x) => x.kind === 'village' && st.houses.get(houseOf(x))?.heraldry)!, t = titleOfSettlement(st, world, s)!, house = houseOf(s);
    const other = [...st.houses.values()].find((h) => h.heraldry && h.id !== house && !same(h.heraldry, st.houses.get(house)!.heraldry) && h.head && st.persons.get(h.head))!;
    const was = sim.view.armsAt(s.id);
    t.holder = other.head!;
    expect(same(armsOfPlace(st, world, s, sim.absDay), other.heraldry)).toBe(true);
    // the view looks again within the hour
    expect(sim.view.armsAt(s.id)).toBe(was);
    sim.dispatch({ type: 'setSpeed', speed: 3 });
    for (let i = 0; i < 4000 && sim.view.armsAt(s.id) === was; i++) sim.step(0.1);
    expect(same(sim.view.armsAt(s.id), other.heraldry)).toBe(true);
  }, 60_000);
});

describe('where the flags stand', () => {
  it('every village and hamlet has a standard and banners by its roads, clear of ways, water and walls, the same every time', () => {
    for (const s of world.settlements) {
      const list = st.buildingsAt.get(s.id) ?? [];
      const spots = bannerSpots(world, s, list);
      expect(bannerSpots(world, s, list), s.name).toEqual(spots);
      expect(spots.filter((b) => b.form === 'standard').length, `${s.name} standard`).toBe(1);
      if (s.kind === 'village' || s.kind === 'hamlet') expect(spots.length, s.name).toBeGreaterThan(1);
      for (const b of spots) {
        expect([Ground.Road, Ground.Path, Ground.Field]).not.toContain(world.groundAt(b.x, b.z));
        expect(world.waterSurfaceAt(b.x, b.z)).toBeNull();
        for (const h of list) {
          const def = BUILDINGS[h.kind], dx = b.x - h.x, dz = b.z - h.z, c = Math.cos(h.rot), n = Math.sin(h.rot);
          expect(Math.abs(dx * c - dz * n) < def.w / 2 && Math.abs(dx * n + dz * c) < def.d / 2, `${s.name}: a pole in a ${h.kind}`).toBe(false);
        }
      }
    }
  });

  it('the view lists those near the focus and keeps its list until something changes', () => {
    const v = sim.view.bannersVersion(), list = sim.view.banners();
    expect(list.length).toBeGreaterThan(0);
    expect(sim.view.bannersVersion()).toBe(v);
    expect(sim.view.banners()).toBe(list);
  });
});

describe('livery', () => {
  const arms = { field: 0x24439b, charge: 0xe8d44a, pattern: 5 };
  // (the mock world keeps no garrisons: a grown man of no arms takes the spear)
  const soldier = () => { const p = [...st.persons.values()].find((x) => !x.death && x.sex === 'm' && !x.flags.player && !st.houses.get(x.house)?.heraldry && (sim.absDay - x.birthDay) / 16 > 20 && (sim.absDay - x.birthDay) / 16 < 50)!; p.career = 'soldier'; return p; };
  it('a man who bears arms for a lord wears his colours; his armour is what it was', () => {
    const p = soldier();
    expect(liveryOf(st, p, () => arms)).toEqual(arms);
    const plain = buildLook(st, p, sim.absDay), look = buildLook(st, p, sim.absDay, undefined, arms);
    expect(look.livery).toBe(true);
    expect(look.heraldry).toEqual(arms);
    expect(look.clothing.tunic).toBe(arms.field);
    expect([look.armour, look.helmet]).toEqual([plain.armour, plain.helmet]);
    // and the cache sees the lord change
    const cache = new AppearanceCache();
    let now = arms;
    cache.armsAt = () => now;
    const v = cache.get(st, p, sim.absDay).version;
    expect(cache.get(st, p, sim.absDay).version).toBe(v);
    now = { ...arms, field: 0x8a1f1f };
    expect(cache.get(st, p, sim.absDay).version).toBe(v + 1);
  });

  it('the player, outlaws, strangers from no place and plain folk wear none', () => {
    const p = soldier();
    const was = { ...p.flags };
    const own = st.houses.get(p.house)?.heraldry;
    for (const f of ['player', 'outlaw', 'captive'] as const) { p.flags = { ...was, [f]: true }; expect(liveryOf(st, p, () => arms), f).toBeUndefined(); }
    if (!own) { p.flags = { ...was, camp: true }; expect(liveryOf(st, p, () => arms)).toBeUndefined(); p.flags = { ...was, camp: true, road: true }; expect(liveryOf(st, p, () => arms)).toEqual(arms); }
    p.flags = was;
    const farmer = [...st.persons.values()].find((x) => !x.death && ['farmer', 'labourer', 'cottar'].includes(x.career))!;
    expect(liveryOf(st, farmer, () => arms)).toBeUndefined();
  });
});

describe('the village watch', () => {
  it('two of the lord\'s men stand by the standard while somebody is near, and nobody is left over after', () => {
    const r = combatRig({ seed: 'watch', player: true, preset: 'small' });
    const summon = r.zone.summon!;
    r.zone.summon = (id, x, z, yaw, o) => { summon(id, x, z, yaw, o); if (!r.zone.agent(id)) r.zone.addAgent(id, x, z); };
    const wilds = installWilds(r.sim, { economy: r.economy, social: r.social, zone: r.zone, player: r.player }, installStanding(r.sim));
    const s = r.sim.world.settlements.find((x) => x.kind === 'village')!;
    const pole = r.sim.view.bannersOf(s.id).find((b) => b.form === 'standard')!;
    const before = r.sim.state.persons.size;
    r.player!.placeAt(pole.x + 20, pole.z);
    for (let i = 0; i < 30; i++) wilds.watch.step(0.1);
    const men = [...wilds.watch.menOf(s.id)];
    expect(men.length).toBe(2);
    for (const m of men) {
      const a = r.zone.agent(m)!;
      expect(Math.hypot(a.x - pole.x, a.z - pole.z)).toBeLessThan(6);
      expect(liveryOf(r.sim.state, r.sim.state.persons.get(m)!, (id) => r.sim.view.armsAt(id))).toEqual(r.sim.view.armsAt(s.id));
    }
    r.player!.placeAt(pole.x + 400, pole.z);
    for (let i = 0; i < 30; i++) wilds.watch.step(0.1);
    expect(wilds.watch.menOf(s.id)).toEqual([]);
    for (const m of men) expect(r.sim.state.persons.has(m)).toBe(false);
    expect(r.sim.state.persons.size).toBeLessThanOrEqual(before);
  });
});
