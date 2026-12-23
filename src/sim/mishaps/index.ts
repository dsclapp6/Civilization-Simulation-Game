// Cause and effect in the everyday world (docs/WORKSHOPS.md §What gives way, §Fire, §When it goes wrong): what is cut, burnt or battered through
// comes down, on whoever is under it; a fire brings the neighbours with buckets; somebody hurt brings those near him running. Acted out round
// the player only (the detail zone); far off things go on as the other modules have them. Nothing here is saved: a tree half way down
// is down when the game is loaded.
import { BUILDINGS } from '../../content/types';
import { CHUNKS_PER_SIDE } from '../../world/types';
import type { FallView } from '../../core/view';
import type { ActionOption, ActionProvider } from '../actions';
import type { Simulation } from '../sim';
import type { Person } from '../state';
import type { MishapsApi } from '../wave3';
import type { Wave3Deps } from '../wave3deps';
import { Accidents } from './accidents';
import { Falls, type Why } from './falls';
import { FireFight, bucketsFor } from './firefight';
import { Folk } from './folk';
import { Street } from './street';
import { Woodmen, treeAt } from './woodmen';

export interface MishapsRuntime extends MishapsApi {
  readonly folk: Folk;
  readonly fall: Falls;
  readonly fire: FireFight;
  readonly woodmen: Woodmen;
  readonly accidents: Accidents;
  readonly street: Street;
  dispose(): void;
}

/** How far the well may be for a man to fetch water from it for a fire (m). */
const WELL = 80;
/** The harm one bout with the axe does to a watchtower's legs. */
const HEW = 0.24;

export function installMishaps(sim: Simulation, deps: Pick<Wave3Deps, 'zone' | 'player'>): MishapsRuntime {
  const state = sim.state;
  const folk = new Folk(sim, () => deps.zone, () => deps.player?.body() ?? null);
  const fall = new Falls(folk), street = new Street(folk, fall, () => deps.player?.mounted?.() ?? false), fire = new FireFight(folk, (x, z) => street.watchman(x, z)), woodmen = new Woodmen(folk, fall), accidents = new Accidents(folk);
  let helped = 0;

  const under = (): boolean => !!sim.services.below?.inside?.();
  const offs = [
    sim.registerSystem({
      name: 'mishaps.step', phase: 'perStep', order: 74,
      run: (_c, info) => {
        if (under()) { if (fall.views.length) fall.clear(); return; }
        folk.step(info.dt); fall.step(info.dt); fire.step(info.dt); woodmen.step(info.dt); accidents.step(info.dt); street.step(info.dt);
      },
    }),
    sim.events.on('construction', (e) => {
      const b = e.phase === 'done' ? state.buildings.get(e.building) : undefined, me = folk.body();
      if (b && me && !under() && Math.hypot(b.x - me.x, b.z - me.z) < 90) street.finished(b.x, b.z, Math.max(BUILDINGS[b.kind].w, BUILDINGS[b.kind].d) / 2);
    }),
    sim.events.on('gameOver', () => { fall.clear(); fire.clear(); }),
  ];

  const axeOf = (p: Person): boolean => {
    const has = (bag: Record<string, number>): boolean => Object.keys(bag).some((k) => bag[k] > 0 && /^(axe|war_axe)(#|$)/.test(k));
    const hh = p.household ? state.households.get(p.household) : undefined;
    return has(p.inventory) || (!!hh && has(hh.stores));
  };

  const provider: ActionProvider = {
    id: 'mishaps',
    list(_ctx, actor, target, out): void {
      if (target.kind !== 'building') return;
      const b = state.buildings.get(target.id), p = state.persons.get(actor);
      if (!b || !p) return;
      const def = BUILDINGS[b.kind], range = Math.hypot(def.w, def.d) / 2 + 5;
      if (b.onFire) {
        const lost = state.persons.get(fire.trapped(b.id));
        if (lost) out.push({
          id: 'fire.rescue', provider: 'mishaps', label: `Go in for ${lost.first}`, category: 'work', target, enabled: b.damage < 0.85, reason: b.damage < 0.85 ? undefined : 'The roof is coming in',
          seconds: 5, anim: 'carry_walk', range, priority: 96, preview: 'Through the smoke and out again · you will be burnt',
          steps: [{ share: 0.5, label: 'Feel your way through the smoke', anim: 'walk' }, { share: 0.5, label: `Carry ${lost.first} out`, anim: 'carry_walk' }],
        });
        const w = fire.source(b), far = Math.hypot(w.x - b.x, w.z - b.z), left = Math.max(1, Math.ceil((bucketsFor(b) - fire.water(b.id)) / 3));
        out.push({
          id: 'fire.douse', provider: 'mishaps', label: 'Fetch water and throw it on the fire', category: 'work', target, enabled: far <= WELL, reason: far <= WELL ? undefined : 'No water near enough',
          seconds: Math.min(9, 3.5 + far / 12), anim: 'throw_bucket', mainHand: 'bucket', range, priority: 90, repeat: true, open: true,
          preview: `About ${left} more ${left === 1 ? 'turn' : 'turns'} of three buckets puts it out${b.damage > 0.6 ? ' · it may fall in first' : ''}`,
          steps: [
            { share: 0.35, label: 'Fill the buckets', anim: 'work_lift', mainHand: 'bucket', sfx: 'splash' },
            { share: 0.3, label: 'Run with them', anim: 'carry_walk', mainHand: 'bucket' },
            { share: 0.35, label: 'Throw them on the thatch', anim: 'throw_bucket', mainHand: 'bucket', sfx: 'splash' },
          ],
        });
      }
      if (b.kind === 'watchtower' && b.construction >= 1 && b.damage < 0.9 && !b.onFire) {
        const mine = p.settlement === b.settlement, axe = axeOf(p), n = Math.max(1, Math.ceil((0.9 - b.damage) / HEW));
        out.push({
          id: 'tower.hew', provider: 'mishaps', label: 'Hew through its legs', category: 'combat', target, enabled: axe && !mine, reason: mine ? 'It keeps watch over your own home' : axe ? undefined : 'Needs an axe',
          seconds: 7, anim: 'work_axe', mainHand: 'axe', range, priority: 4, repeat: true, bouts: n,
          preview: `${n} ${n === 1 ? 'bout' : 'bouts'} and it goes over, away from you, with whoever is on it`,
          steps: [{ share: 1, label: 'Hew at the legs', anim: 'work_axe', mainHand: 'axe', sfx: 'chop' }],
        });
      }
    },
    check: (_ctx, _actor, o) => (o.id === 'fire.douse' && o.target.kind === 'building' && !state.buildings.get(o.target.id)?.onFire ? 'The fire is out' : null),
    complete(_ctx, actor, opt) {
      const b = opt.target.kind === 'building' ? state.buildings.get(opt.target.id) : undefined, at = deps.player?.body() ?? null;
      if (!b) return { ok: false, message: 'There is nothing here.' };
      if (opt.id === 'fire.rescue') {
        const id = fire.bringOut(b, actor), who = state.persons.get(id);
        if (!who) return { ok: false, message: 'There is nobody left in there.' };
        sim.services.combat?.harm(actor, 0.2, 'fire and smoke');
        sim.services.standing?.change(b.settlement, 14, `you went into the fire for ${who.first}`, 0.4);
        return { ok: true, message: `You come out with ${who.first} over your shoulder and your sleeves smoking.` };
      }
      if (opt.id === 'fire.douse') {
        if (!b.onFire) return { ok: false, message: 'It is out.' };
        const out = fire.throws(b, 3, at ?? { x: b.x, z: b.z + 1 }, b);
        if (!out) return { ok: true, message: 'The water goes up in steam. It burns lower.' };
        if (sim.absDay - helped > 0.5) { helped = sim.absDay; sim.services.standing?.change(b.settlement, 6, 'you helped to put a fire out'); }
        return { ok: true, message: 'The last of it hisses and goes black. It is out.' };
      }
      b.damage = Math.min(0.95, Math.round((b.damage + HEW) * 100) / 100);
      state.touchBuilding(b);
      const eyes = folk.near(b.x, b.z, 34, 12, 4).filter((a) => state.persons.get(a.personId)?.settlement === b.settlement);
      if (eyes.length) {
        for (const a of eyes.slice(0, 2)) folk.say(a.personId, 'You there! What are you doing to the tower?', 3);
        sim.services.standing?.change(b.settlement, -7, 'you took an axe to their watchtower', 0.5);
      }
      if (b.damage < 0.9) return { ok: true, message: 'The chips fly. The whole tower shivers.' };
      b.damage = 0.95;
      state.touchBuilding(b);
      api.building(b.id, 'hewn', { dir: at ? Math.atan2(b.x - at.x, b.z - at.z) : undefined, by: actor });
      return { ok: true, message: 'It cracks through. Stand back!' };
    },
  };
  offs.push(sim.actions.register(provider));

  const api: MishapsRuntime = {
    folk, fall, fire, woodmen, accidents, street,
    tree(id, by) {
      const x = state.persons.get(by), at = by === state.run.playerId ? folk.body() : deps.zone?.agent(by);
      if (!x || !at) return;
      const it = treeAtId(sim, id);
      if (it) fall.tree(it, by);
    },
    building(id, why, o) { const b = state.buildings.get(id); if (!b) return; if (why === 'fire') fire.fellIn(b); fall.building(b, why as Why, o); },
    falls: () => fall.views as readonly FallView[],
    fought: (id) => fire.fought(id),
    falling: (id) => fall.falling(id),
    strike: (id, k, cause, o) => folk.strike(id, k, cause, o),
    accident: (kind) => accidents.happen(kind),
    fell: (by) => { const at = deps.zone?.agent(by), it = at ? treeAt(folk, at.x, at.z, 6) : null; if (it) woodmen.fell(it, by); return !!it; },
    dispose() { for (const off of offs.splice(0)) off(); fall.clear(); fire.clear(); if (sim.services.mishaps === api) sim.services.mishaps = undefined; sim.view.setSource('falls', undefined); },
  };
  sim.services.mishaps = api;
  sim.view.setSource('falls', () => fall.views);
  return api;
}

/** Scatter ids are chunk × 4096 + index (world/types.ts). */
function treeAtId(sim: Simulation, id: number): ReturnType<Simulation['world']['scatterInChunk']>[number] | null {
  const chunk = Math.floor(id / 4096), per = CHUNKS_PER_SIDE, cx = chunk % per, cz = Math.floor(chunk / per);
  return cz < 0 || cz >= per ? null : sim.world.scatterInChunk(cx, cz).find((s) => s.id === id) ?? null;
}
