// How good a country is for the wild and lesser things (berries, honey, herbs of the field…): a smooth reading of the place, so that one valley
// is thick with brambles and the next has none, and neighbours agree. Pure: the place and a salt for the thing asked about.
import { hash01 } from '../core/math';

/** Width of a "country" (m): a morning's walk from the good berry land to the bare. */
const COUNTRY = 2600;

/** 0 (none to speak of) … 1 (everywhere you look), smooth over a few kilometres. */
export function plentyAt(x: number, z: number, salt: number): number {
  const u = x / COUNTRY, v = z / COUNTRY, i = Math.floor(u), j = Math.floor(v);
  const fu = u - i, fv = v - j, a = fu * fu * (3 - 2 * fu), b = fv * fv * (3 - 2 * fv);
  const top = hash01(i, j, salt) * (1 - a) + hash01(i + 1, j, salt) * a;
  const bot = hash01(i, j + 1, salt) * (1 - a) + hash01(i + 1, j + 1, salt) * a;
  // (a blend of four throws of the dice huddles about the middle: spread it out again)
  return Math.max(0, Math.min(1, 0.5 + (top * (1 - b) + bot * b - 0.5) * 1.5));
}

export const BERRY_SALT = 811;
