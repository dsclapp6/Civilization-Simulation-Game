// What each district has plenty of and what is hard to come by there (owner's request, Dec 2026; docs/ECONOMY.md §Regions). Fish and salt are
// cheap by the sea and dear inland; wool, cheese and stone come from the high country, timber, honey and hides from the woods, corn from the
// open fields, iron from near the seams, and every place makes the one thing it is known for (world/crafts.ts). A good's plenty at a place moves
// its price (the staples a little, so that nobody starves of geography; goods of trade a great deal) and how much of it the stalls have. Pure:
// the land, the deposits and the seed; nothing here is saved.
import { Biome } from '../../world/types';
import type { Settlement } from '../../world/types';
import { craftOf, type Craft } from '../../world/crafts';
import { BERRY_SALT, plentyAt } from '../../world/plenty';
import type { Econ } from './core';
import { GOODS, GOOD_LIST } from './data';

type Feature = 'sea' | 'fresh' | 'wood' | 'high' | 'field' | 'iron' | 'stone' | 'clay' | 'salt' | 'silver' | 'gold';
const FEATURES: readonly Feature[] = ['sea', 'fresh', 'wood', 'high', 'field', 'iron', 'stone', 'clay', 'salt', 'silver', 'gold'];

/** What each good lives on: how much a district's sea, woods, hills, fields and seams add to its plenty (in spreads above or below the usual place). */
const FROM: Readonly<Record<string, Partial<Record<Feature, number>>>> = {
  wheat: { field: 0.6, high: -0.5 }, rye: { field: 0.3 }, barley: { field: 0.5, high: -0.2 }, oats: { high: 0.4, field: 0.2 }, peas: { field: 0.4 }, beans: { field: 0.4 },
  seed_corn: { field: 0.6 }, flour: { field: 0.5 }, bread: { field: 0.4 }, malt: { field: 0.4 }, ale: { field: 0.3 }, vegetables: { field: 0.4, high: -0.3 }, straw: { field: 0.7 }, hay: { field: 0.4, fresh: 0.3 },
  berries: { wood: 0.4 }, honey: { wood: 0.3, high: 0.4 }, cheese: { high: 0.6, field: 0.1 }, milk: { high: 0.4, field: 0.2 }, eggs: { field: 0.4 },
  meat: { wood: 0.3, high: 0.3 }, salt_meat: { salt: 0.4, high: 0.2, wood: 0.2 }, fish: { sea: 1.1, fresh: 0.55 }, salt: { salt: 0.8, sea: 0.6 },
  wool: { high: 0.9 }, yarn: { high: 0.7 }, cloth: { high: 0.5 }, cloak: { high: 0.4 }, clothes: { high: 0.3, field: 0.2 }, linen: { field: 0.5, fresh: 0.3 }, flax: { field: 0.5, fresh: 0.4 },
  hide: { wood: 0.4, high: 0.4 }, leather: { wood: 0.3, high: 0.4 }, vellum: { high: 0.4 },
  timber: { wood: 1 }, planks: { wood: 0.9 }, firewood: { wood: 0.9 }, charcoal: { wood: 0.8 }, torch: { wood: 0.4 }, barrel: { wood: 0.5 }, cart: { wood: 0.4 }, bucket: { wood: 0.5 }, basket: { fresh: 0.4, wood: 0.3 },
  stone: { stone: 0.8, high: 0.5 }, brick: { clay: 0.9 }, clay: { clay: 0.9 }, pot: { clay: 0.7 },
  iron: { iron: 0.9 }, iron_ore: { iron: 1 }, nails: { iron: 0.8 }, silver_ore: { silver: 1 }, gold_ore: { gold: 1 },
  candle: { high: 0.3 }, tallow: { high: 0.4 }, salve: { wood: 0.3 }, bandage: { field: 0.2 },
  ox: { field: 0.5 }, cow: { field: 0.4, fresh: 0.3 }, horse: { field: 0.4 }, sheep: { high: 0.8 }, goat: { high: 0.6 }, pig: { wood: 0.7 }, chicken: { field: 0.4 },
  longbow: { wood: 0.4 }, shortbow: { wood: 0.4 }, arrow: { wood: 0.4 },
};
/** Tools and arms follow the iron, less closely: the work costs more than the bar. */
const IRONWARE = 0.45;

/** What the thing a place is known for puts on its stalls. */
const CRAFT_GOODS: Readonly<Record<Craft, readonly string[]>> = {
  shields: ['shield'], blades: ['sword'], plate: ['coat_of_plates'], mail: ['mail_hauberk'], helms: ['cap_helmet', 'kettle_hat'], hammers: ['mace', 'war_axe', 'hammer', 'axe', 'pick'],
  polearms: ['spear', 'lance', 'bill'], bows: ['shortbow', 'longbow', 'arrow'], knives: ['dagger', 'needle', 'shears'], crossbows: ['crossbow', 'bolt'],
  leather: ['leather', 'hide'], cloaks: ['cloak', 'cloth', 'clothes'], jewels: ['silver_ore'],
};

/** How far plenty and want move the price of a kind of good: e^(−k·plenty). */
function pull(good: string): number {
  const g = GOODS[good];
  if (!g) return 0;
  if (good === 'timber' || good === 'planks' || good === 'firewood') return 0.14; // (the woods already set these: market.ts buildLocal)
  if (g.supply) return 0.3;
  if (g.macro) return good === 'fish' || good === 'cheese' ? 0.24 : 0.12;
  if (g.category === 'tool' || g.category === 'weapon' || g.category === 'armour' || g.category === 'livestock') return 0.2;
  if (g.category === 'clothing') return 0.26;
  return 0.46;
}

interface Regions { by: Map<number, Float64Array>; index: Map<string, number> }
const cache = new WeakMap<object, Regions>();

function readLand(E: Econ, s: Settlement): Record<Feature, number> {
  const w = E.world;
  const f: Record<Feature, number> = { sea: s.port ? 0.35 : 0, fresh: 0, wood: 0, high: 0, field: 0, iron: 0, stone: 0, clay: 0, salt: 0, silver: 0, gold: 0 };
  let n = 0;
  for (const r of [500, 1100, 1900]) for (let k = 0; k < 12; k++) {
    const a = (k + (r % 3) / 3) * (Math.PI / 6), x = s.x + Math.sin(a) * r, z = s.z + Math.cos(a) * r;
    n++;
    const b = w.biomeAt(x, z);
    if (b === Biome.Sea || b === Biome.Beach) f.sea += b === Biome.Sea ? 1 / 24 : 1 / 48;
    else if (b === Biome.Lake || b === Biome.River || b === Biome.Marsh) f.fresh += 1 / 36;
    else if (b === Biome.Upland || b === Biome.Moor || b === Biome.Mountain || b === Biome.Snow || b === Biome.Heath) f.high += 1 / 36;
    const wood = w.forestAt(x, z);
    f.wood += wood / 36;
    if (b === Biome.Meadow) f.field += (1 - wood) / 36;
  }
  void n;
  for (const d of w.deposits ?? []) {
    const far = Math.hypot(d.x - s.x, d.z - s.z);
    if (far > 4200) continue;
    const kind = d.kind as Feature;
    if (kind in f) f[kind] = Math.max(f[kind], (0.4 + 0.6 * d.richness) * (1 - far / 5200));
  }
  return f;
}

function regions(E: Econ): Regions {
  const hit = cache.get(E.world);
  if (hit) return hit;
  const list = E.world.settlements;
  const lands = list.map((s) => readLand(E, s));
  // against the usual place of this land: a realm of islands is not all "by the sea"
  const mean = {} as Record<Feature, number>, dev = {} as Record<Feature, number>;
  for (const k of FEATURES) {
    let m = 0, v = 0;
    for (const f of lands) m += f[k] / Math.max(1, lands.length);
    for (const f of lands) v += (f[k] - m) ** 2 / Math.max(1, lands.length);
    mean[k] = m; dev[k] = Math.max(0.04, Math.sqrt(v));
  }
  const index = new Map(GOOD_LIST.map((g, i) => [g.id, i]));
  const by = new Map<number, Float64Array>();
  list.forEach((s, at) => {
    const z = {} as Record<Feature, number>;
    for (const k of FEATURES) z[k] = Math.max(-1.6, Math.min(2.2, (lands[at][k] - mean[k]) / dev[k]));
    const arr = new Float64Array(GOOD_LIST.length);
    const craft = craftOf(E.world, s.id);
    const known = craft ? CRAFT_GOODS[craft.craft] : [];
    GOOD_LIST.forEach((g, i) => {
      let v = 0;
      const from = FROM[g.id];
      if (from) for (const k in from) v += (from[k as Feature] ?? 0) * z[k as Feature];
      else if (g.category === 'tool' || g.category === 'weapon' || g.category === 'armour') v += IRONWARE * z.iron;
      if (g.id === 'berries') v += (plentyAt(s.x, s.z, BERRY_SALT) - 0.5) * 2.4;
      else v += (plentyAt(s.x, s.z, 820 + i) - 0.5) * 0.9;
      if (known.includes(g.id)) v += craft?.tier === 'city' ? 1.4 : craft?.tier === 'town' ? 1 : 0.6;
      arr[i] = Math.round(Math.tanh(v * 0.85) * 100) / 100;
    });
    by.set(s.id, arr);
  });
  const made = { by, index };
  cache.set(E.world, made);
  return made;
}

/** How plentiful a good is at a place: −1 (all but unknown there) … 0 (as anywhere) … 1 (everyone has it). */
export function plentyOf(E: Econ, sid: number, good: string): number {
  const r = regions(E), i = r.index.get(good);
  return i === undefined ? 0 : r.by.get(sid)?.[i] ?? 0;
}

/** Price factor of the district: below 1 where the good is plentiful, above where it is rare. */
export function regionFactor(E: Econ, sid: number, good: string): number { return Math.exp(-pull(good) * plentyOf(E, sid, good)); }

/** How full the stalls are of it, against the usual. */
export function regionStock(E: Econ, sid: number, good: string): number {
  const a = plentyOf(E, sid, good);
  return a >= 0 ? 1 + 0.9 * a : 1 + 0.75 * a;
}

/** Words for a plenty: "Common here", "Rare here", or none worth saying. */
export const PLENTY_WORD = 0.42;

/** The goods people talk of: raw goods and wares that are carried from one country to another. */
const TALKED: readonly string[] = [
  'fish', 'salt', 'wool', 'cheese', 'honey', 'timber', 'iron', 'stone', 'pot', 'hide', 'leather', 'cloth', 'linen', 'wheat', 'barley', 'berries', 'charcoal', 'candle', 'meat', 'nails', 'vellum', 'silver_ore', 'ale', 'sheep', 'pig',
];

/** What a place has plenty of and what is hard to come by there, the plainest first. */
export function districtOf(E: Econ, sid: number, n = 4): { plenty: string[]; scarce: string[] } {
  const all = TALKED.map((g) => ({ g, a: plentyOf(E, sid, g) })).sort((x, y) => y.a - x.a || (x.g < y.g ? -1 : 1));
  return {
    plenty: all.filter((q) => q.a >= PLENTY_WORD).slice(0, n).map((q) => q.g),
    scarce: all.filter((q) => q.a <= -PLENTY_WORD).reverse().slice(0, n).map((q) => q.g),
  };
}
