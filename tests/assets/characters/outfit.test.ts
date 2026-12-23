// The outfits: imported clothes and helmets and the game's own painted ones (docs/OUTFITS.md).
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CharacterLook } from '../../../src/core/view';
import { outfitOf, wearsTabard } from '../../../src/assets/characters/outfit/choose';
import { WEAR_H, WEAR_RECTS, WEAR_W } from '../../../src/assets/characters/outfit/layout';
import { registerSheet, resetWardrobe, wearLayer, type WardrobeSheet } from '../../../src/assets/characters/outfit/wardrobe';
import { buildHumanBody } from '../../../src/assets/characters/human/body';
import { humanDims } from '../../../src/assets/characters/human/skeleton';
import { ownSheet } from '../../../tools/outfits/paint';
import { decodePng } from '../../../tools/outfits/png';

const read = (n: string): WardrobeSheet & { rects: Record<string, number[]> } => JSON.parse(readFileSync(`public/outfits/${n}.json`, 'utf8'));
const CULTURES: CharacterLook['culture'][] = ['anglo', 'norse', 'gael', 'cymric', 'franc', 'teuton'];
const base: CharacterLook = {
  sex: 'm', age: 30, height: 1.74, build: 0.5, skin: 0xe0b48c, hair: 0x5a3a22, hairStyle: 1, beard: 2, culture: 'anglo',
  clothing: { tunic: 0x7a3b2a, tunicStyle: 'short', legs: 0x4a3d2f, headwear: 'none', shoes: 'boots' }, armour: 'none', helmet: 'none',
};
const body = (look: CharacterLook, lod: 0 | 1) => buildHumanBody(look, humanDims(look), lod);
const arms = { field: 0x24439b, charge: 0xe8d44a, pattern: 5 };

describe('the outfit sheets', () => {
  it('share one layout, and the shipped sheet is what the recipes paint', () => {
    for (const n of ['own', 'imported']) {
      const s = read(n);
      expect([s.width, s.height]).toEqual([WEAR_W, WEAR_H]);
      for (const [k, r] of Object.entries(WEAR_RECTS)) expect(s.rects[k], `${n} ${k}`).toEqual([r.x, r.y, r.w, r.h]);
      const png = decodePng(readFileSync(`public/outfits/${n}_colour.png`));
      expect(png.w).toBe(s.columns * WEAR_W);
      expect(png.h).toBe(Math.ceil(s.layers.length / s.columns) * WEAR_H);
    }
    const own = ownSheet(), png = decodePng(readFileSync('public/outfits/own_colour.png')), mask = decodePng(readFileSync('public/outfits/own_mask.png'));
    expect(Buffer.compare(Buffer.from(own.colour), Buffer.from(png.rgb))).toBe(0);
    expect(Buffer.compare(Buffer.from(own.mask), Buffer.from(mask.rgb))).toBe(0);
  }, 60_000);

  it('credit their makers', () => {
    const c = readFileSync('public/outfits/CREDITS.md', 'utf8');
    for (const s of ['Wildfire Games', 'The Council of Modders', 'Fallen Empire Studio', 'Scion Development', 'creativecommons.org/licenses/by-sa/3.0', 'wildfiregames.com']) expect(c).toContain(s);
  });
});

describe('who wears what', () => {
  it('without a wardrobe the plain garments stay', () => {
    resetWardrobe();
    expect(outfitOf(base)).toBeNull();
    expect(body({ ...base, armour: 'mail', heraldry: arms, livery: true }, 0).vertexCount).toBeGreaterThan(500);
  });

  describe('with it', () => {
    beforeAll(() => { resetWardrobe(); registerSheet(read('own')); registerSheet(read('imported')); });
    afterAll(() => resetWardrobe());

    it('every look finds pictures that exist, and every wearing vertex lies inside its picture', () => {
      let n = 0;
      for (const culture of CULTURES) for (const armour of ['none', 'padded', 'mail', 'coat_of_plates', 'plate'] as const) for (const [i, tunicStyle] of (['short', 'long', 'surcoat', 'habit', 'rags'] as const).entries()) {
        const sex = i % 2 && armour === 'none' ? 'f' : 'm';
        const look: CharacterLook = {
          ...base, culture, sex, armour, age: i === 3 ? 10 : 30, helmet: (['none', 'cap', 'kettle', 'nasal', 'bascinet'] as const)[i],
          clothing: { ...base.clothing, tunicStyle, cloak: i % 2 ? 0x334455 : undefined }, heraldry: tunicStyle === 'surcoat' || i === 0 ? arms : undefined, livery: i === 0 || undefined,
        };
        const o = outfitOf(look)!;
        for (const k of [o.body, o.arm, o.leg, o.plate, o.over, o.cloak]) if (k) expect(wearLayer(k), `${culture} ${armour} ${tunicStyle}: ${k}`).toBeGreaterThan(0);
        for (const lod of [0, 1] as const) {
          const g = body(look, lod);
          expect(g.outfit!.length).toBe(g.vertexCount * 4);
          let worn = 0;
          for (let v = 0; v < g.vertexCount; v++) if (g.outfit![v * 4 + 3] > 0) worn++;
          expect(worn / g.vertexCount).toBeGreaterThan(0.2);
        }
        n++;
      }
      expect(n).toBe(150);
    }, 60_000);

    it('a lord\'s men wear his arms: a dyed coat, or a tabard over mail; a knight keeps his own surcoat', () => {
      const spear = { ...base, armour: 'padded', helmet: 'cap', heraldry: arms, livery: true } as CharacterLook;
      expect(wearsTabard(spear)).toBe(false);
      expect(outfitOf(spear)!.body).toBe('gambeson_livery');
      const maa = { ...spear, armour: 'mail', helmet: 'kettle' } as CharacterLook;
      expect(wearsTabard(maa)).toBe(true);
      expect(outfitOf(maa)!.over).toBe(`surcoat_${arms.pattern}`);
      const knight = { ...maa, livery: undefined, clothing: { ...base.clothing, tunicStyle: 'surcoat' } } as CharacterLook;
      expect(wearsTabard(knight)).toBe(false);
      expect(outfitOf(knight)!.over).toBe(`surcoat_${arms.pattern}`);
    });
  });
});
