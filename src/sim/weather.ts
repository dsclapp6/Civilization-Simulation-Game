// Seasonal weather model with day-to-day persistence. Everything except lying snow is a pure
// function of (seed, time): each day is dry or has one spell of rain or snow, with the sky clouding over before it and
// clearing after. Snow cover accumulates and melts hour by hour and is the only weather state saved.
import { clamp, hash01, smoothstep } from '../core/math';
import { hashString } from '../core/rng';
import { DAYS_PER_YEAR } from '../core/time';
import type { WeatherView } from '../core/view';
import type { HourInfo } from './clock';
import type { SimContext } from './context';
import type { Scheduler } from './scheduler';

export interface WeatherSample {
  cloud: number;
  rain: number;
  snow: number;
  fog: number;
  windX: number;
  windZ: number;
  /** °C at sea level. */
  temperature: number;
}

const seedCache = new Map<string, number[]>();
function seedInts(seed: string): number[] {
  let s = seedCache.get(seed);
  if (!s) { s = Array.from(hashString(`weather:${seed}`)).map((v) => v | 0); seedCache.set(seed, s); }
  return s;
}

/** Smooth 1-D value noise in [0, 1]. */
function vnoise(h: number, x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const a = hash01(h, i), b = hash01(h, i + 1);
  const t = f * f * (3 - 2 * f);
  return a + (b - a) * t;
}

/**
 * One spell of wet weather (owner's pass, Dec 2026): a day has one or none. It comes up out of a sky that clouds over for hours beforehand,
 * lasts from a morning to most of a day, and clears slowly; what falls is settled for the whole of it, so that a shower never turns to snow
 * and back. Snow is winter's alone, and a cold spell holds for days together.
 */
export interface Spell { from: number; to: number; strength: number; snow: boolean }

/** How likely a day is to be wet: spring, summer, autumn, winter. */
const WET = [0.36, 0.24, 0.42, 0.44] as const;
const EDGE = 0.1, GATHER = 0.42, CLEAR = 0.46;

export function spellOf(seed: string, day: number): Spell | null {
  const h = seedInts(seed);
  const doy = ((day % DAYS_PER_YEAR) + DAYS_PER_YEAR) % DAYS_PER_YEAR;
  const season = Math.floor(doy / (DAYS_PER_YEAR / 4));
  // wet days keep company: half of the dice is thrown for two days together
  if (hash01(h[1], day) * 0.5 + hash01(h[1], Math.floor(day / 2), 5) * 0.5 >= WET[season] * 0.5 + 0.25 - (1 - WET[season] * 2) * 0.06) return null;
  const from = day + 0.1 + hash01(h[2], day, 7) * 0.35;
  return {
    from, to: from + 0.2 + hash01(h[2], day, 8) * 0.25, strength: 0.4 + hash01(h[2], day, 9) * 0.6,
    // (the first days of winter may still be rain; a cold snap is settled for two days at a time)
    snow: season === 3 && hash01(h[2], Math.floor(day / 2), 10) < 0.72,
  };
}

/** Weather at an absolute time (days). Pure and continuous. */
export function sampleWeather(seed: string, absDay: number, out: WeatherSample = blank()): WeatherSample {
  const h = seedInts(seed);
  const dayOfYear = ((absDay % DAYS_PER_YEAR) + DAYS_PER_YEAR) % DAYS_PER_YEAR;
  const day = Math.floor(absDay);
  const frac = absDay - day;
  const season = Math.cos((2 * Math.PI * (dayOfYear - 6.5)) / DAYS_PER_YEAR); // +1 midsummer, -1 midwinter

  // a dry day's sky: from clear to half clouded, drifting over days
  let cloud = clamp(0.3 - 0.1 * season + (vnoise(h[0], absDay / 2.6) - 0.5) * 0.62, 0.02, 0.62);
  let rain = 0, snow = 0, cold = 0, mild = 0;
  for (let d = day - 1; d <= day + 1; d++) {
    const s = spellOf(seed, d);
    if (!s) continue;
    const over = smoothstep(s.from - GATHER, s.from, absDay) * (1 - smoothstep(s.to, s.to + CLEAR, absDay));
    if (over <= 0) continue;
    cloud = Math.max(cloud, over * (0.72 + 0.26 * s.strength));
    // (it slackens and freshens a little while it lasts, but does not stop)
    const fall = smoothstep(s.from, s.from + EDGE, absDay) * (1 - smoothstep(s.to - EDGE, s.to, absDay)) * s.strength * (0.82 + 0.18 * vnoise(h[1], absDay * 9));
    if (s.snow) { snow = Math.max(snow, fall); cold = Math.max(cold, over); } else { rain = Math.max(rain, fall); mild = Math.max(mild, over); }
  }

  const diurnal = 3.5 * Math.cos(2 * Math.PI * (frac - 0.6));
  let temperature = 10 + 7.5 * season + (vnoise(h[2], absDay / 3) - 0.5) * 9 + diurnal - cloud * 1.5;
  // the air goes with what falls out of it
  if (cold > 0) temperature += (Math.min(temperature, -1.5) - temperature) * cold;
  if (mild > 0) temperature += (Math.max(temperature, 3) - temperature) * mild;

  const dawn = Math.exp(-(((frac - 0.27) / 0.09) ** 2));
  const fogNoise = vnoise(h[3], absDay / 1.3);
  const fog = clamp(smoothstep(0.55, 0.9, fogNoise) * dawn * (1 - cloud * 0.4) * (temperature < 13 ? 1 : 0.4) + rain * 0.15, 0, 1);

  const speed = 1.5 + 8 * vnoise(h[4], absDay / 1.1) * (0.5 + cloud * 0.7);
  const dir = 2 * Math.PI * vnoise(h[5], absDay / 6);

  out.cloud = cloud;
  out.rain = rain;
  out.snow = snow;
  out.fog = fog;
  out.windX = Math.cos(dir) * speed;
  out.windZ = Math.sin(dir) * speed;
  out.temperature = temperature;
  return out;
}

function blank(): WeatherSample {
  return { cloud: 0, rain: 0, snow: 0, fog: 0, windX: 0, windZ: 0, temperature: 10 };
}

/** Temperature lapse with height (°C per metre above sea level). */
export const LAPSE_PER_METRE = 0.0065;

/** Fills a WeatherView for the player's position (mutates and returns `out`). */
export function weatherView(seed: string, absDay: number, snowCover: number, altitude: number, scratch: WeatherSample, out: WeatherView): WeatherView {
  sampleWeather(seed, absDay, scratch);
  out.cloud = scratch.cloud;
  out.rain = scratch.rain;
  out.snow = scratch.snow;
  out.fog = scratch.fog;
  out.windX = scratch.windX;
  out.windZ = scratch.windZ;
  out.temperature = scratch.temperature - Math.max(0, altitude) * LAPSE_PER_METRE;
  out.snowCover = snowCover;
  return out;
}

const scratchSample = blank();

/** Hourly system: snow settles when it snows below freezing and melts when it warms. */
export function registerWeatherSystem(sched: Scheduler): void {
  sched.register({
    name: 'weather.snow', phase: 'hourly', order: 5,
    run: (ctx: SimContext, info: HourInfo) => {
      const w = sampleWeather(ctx.state.seed, info.absDay, scratchSample);
      const wx = ctx.state.weather;
      const melt = Math.max(0, w.temperature) * 0.004 + w.rain * 0.01;
      const next = clamp(wx.snowCover + w.snow * 0.08 - melt, 0, 1);
      const rounded = Math.round(next * 1000) / 1000;
      if (rounded !== wx.snowCover) { wx.snowCover = rounded; ctx.state.dirty.meta = true; }
    },
  });
}
