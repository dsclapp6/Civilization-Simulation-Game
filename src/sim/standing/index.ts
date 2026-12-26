// What each place thinks of the player (owner's pass, Dec 2026; docs/ROADS.md). A city, a town, a village remembers what was done to
// its people, good and bad, and the land round it (the county) hears a part of it: rob a carriage of Fenchester and the gates of
// Fenchester are dearer to you, or shut. A pure record kept in `state.ext.standing`; it fades slowly towards nothing.
//   −100 … −55 hated (the gates are barred till amends are made) · −55 … −15 distrusted (double toll) · −15 … 15 unknown ·
//   15 … 50 liked (half toll) · 50 … 100 honoured (no toll)
import { clamp, hash01 } from '../../core/math';
import type { Simulation } from '../sim';
import type { StandingApi } from '../wave3';

const KEY = 'standing';

interface Save {
  v: 1;
  /** By settlement: its own memory. */
  place: Record<number, number>;
  /** By county: what the whole land has heard. */
  land: Record<number, number>;
  /** By settlement: the day its gate toll was last paid. */
  toll: Record<number, number>;
  /** The day a permit for his horse runs to, by place. */
  horse?: Record<number, number>;
}

export const HATED = -55, DISTRUSTED = -15, LIKED = 15, HONOURED = 50;
/** The levy at a great city's gate for a man on foot (pence); half as much at a walled town; a horse doubles it. */
export const CITY_TOLL = 4;
/** Standing lost to time each day, towards nothing. */
const FADE = 1.2;
/** How much of a deed the rest of the land hears when the caller does not say. */
const LAND_SHARE = 0.4;

export function standingWord(v: number): string {
  return v <= HATED ? 'hated' : v <= DISTRUSTED ? 'distrusted' : v < LIKED ? 'unknown' : v < HONOURED ? 'liked' : 'honoured';
}

/** The toll a place asks of one it thinks this much of: pence, or barred. */
export function tollFor(base: number, standing: number, mounted: boolean): { pence: number; barred: boolean } {
  if (standing <= HATED) return { pence: 0, barred: true };
  const k = standing <= DISTRUSTED ? 2 : standing < LIKED ? 1 : standing < HONOURED ? 0.5 : 0;
  return { pence: Math.round(base * k * (mounted ? 2 : 1)), barred: false };
}

/** The price of peace with a place that has barred its gates (pence), by how much it hates. */
export function amendsFor(standing: number): number { return Math.round(40 + Math.max(0, -standing - 40) * 4); }

export interface StandingRuntime extends StandingApi {
  /** Pays the day's toll (the caller takes the money). */
  payToll(settlement: number): void;
  /** Additive: may his horse go in there with him? 'city' = the city lets no strange horse in without a permit; a year's permit is written. */
  horse(settlement: number): { needed: boolean; held: boolean; permit: number; bribe: number };
  permitHorse(settlement: number, days: number): void;
  /** Sets it outright (the story: a city that honours its champion). */
  atLeast(settlement: number, value: number, why: string): void;
  dispose(): void;
}

export function installStanding(sim: Simulation, env: { mounted?: () => boolean } = {}): StandingRuntime {
  const state = sim.state;
  let rev = 1;
  let data: Save | null = null;
  const read = (): Save => {
    const raw = state.ext[KEY] as Save | undefined;
    if (raw && raw === data) return raw;
    data = raw && raw.v === 1 ? raw : { v: 1, place: {}, land: {}, toll: {} };
    data.toll ??= {};
    state.ext[KEY] = data;
    return data;
  };
  const touch = (): void => { rev++; state.touchExt(KEY); };
  const county = (s: number): number => sim.world.settlements[s]?.county ?? -1;
  const of = (s: number): number => {
    const d = read();
    return clamp((d.place[s] ?? 0) + (d.land[county(s)] ?? 0), -100, 100);
  };

  const api: StandingRuntime = {
    of,
    ofLand: (s) => clamp(read().land[county(s)] ?? 0, -100, 100),
    change(s, delta, why, land = LAND_SHARE) {
      const set = sim.world.settlements[s];
      if (!set || !delta) return;
      const d = read();
      const before = standingWord(of(s));
      const share = clamp(land, 0, 1);
      d.land[set.county] = clamp((d.land[set.county] ?? 0) + delta * share, -100, 100);
      d.place[s] = clamp((d.place[s] ?? 0) + delta * (1 - share), -100, 100);
      touch();
      const after = standingWord(of(s));
      const n = Math.max(1, Math.round(Math.abs(delta)));
      const text = `${set.name}: ${delta < 0 ? '−' : '+'}${n} standing${why ? ` (${why})` : ''}.${after !== before ? ` You are ${after === 'unknown' ? 'no longer spoken of' : after} there now.` : ''}`;
      sim.events.emit('notify', { kind: delta < 0 ? 'loss' : 'gain', text });
    },
    atLeast(s, value, why) {
      const have = of(s);
      if (have < value) api.change(s, value - have, why, 0.3);
    },
    word: (s) => standingWord(of(s)),
    toll(s) {
      const set = sim.world.settlements[s];
      if (!set || !set.gates?.length || (set.kind !== 'city' && set.kind !== 'town')) return null;
      const me = state.persons.get(state.run.playerId);
      // one who lives there comes and goes; so does its lord, and a captive led in
      if (!me || me.settlement === s || me.flags.captive) return null;
      if (sim.services.territory?.ownerOf?.(s).lord === me.id) return null;
      const mounted = env.mounted?.() ?? false;
      const t = tollFor(set.kind === 'city' ? CITY_TOLL : CITY_TOLL / 2, of(s), mounted);
      const paid = read().toll[s] === Math.floor(sim.absDay);
      return { pence: t.pence, barred: t.barred, paid: paid || (!t.barred && t.pence === 0) };
    },
    payToll(s) { read().toll[s] = Math.floor(sim.absDay); touch(); },
    horse(s) {
      const set = sim.world.settlements[s], t = api.toll(s), d = read();
      const needed = !!t && !!set && (set.kind === 'city' || hash01(s, 4711) < 0.5);
      const word = of(s), k = word >= 25 ? 0.6 : word <= -15 ? 1.6 : 1, big = set?.kind === 'city' ? 1 : 0.6;
      return { needed, held: !needed || (d.horse?.[s] ?? -1) >= Math.floor(sim.absDay), permit: Math.round(48 * k * big), bribe: Math.round(30 * k * big) };
    },
    permitHorse(s, days) { (read().horse ??= {})[s] = Math.floor(sim.absDay) + days; touch(); },
    version: () => rev,
    dispose() { for (const off of offs.splice(0)) off(); if (sim.services.standing === api) sim.services.standing = undefined; },
  };
  const offs: Array<() => void> = [sim.registerSystem({
    name: 'standing.day', phase: 'daily', order: 80,
    run: () => {
      const d = read();
      let any = false;
      for (const rec of [d.place, d.land]) {
        for (const k of Object.keys(rec)) {
          const key = Number(k);
          const v = rec[key];
          const n = Math.abs(v) <= FADE * 0.5 ? 0 : v - Math.sign(v) * FADE * 0.5;
          if (n === 0) delete rec[key]; else rec[key] = n;
          any = true;
        }
      }
      if (any) touch();
    },
  })];
  sim.services.standing = api;
  return api;
}
