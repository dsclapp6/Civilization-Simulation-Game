# Outfits, armour, flags and livery (December 2026)

What people wear used to be plain colour on the body's own shapes. Now there is a painted picture for every kind of garment and
armour, wrapped round whatever body is under it, dyed in the wearer's own colours. Half of the pictures are painted by this
repository from recipes; the rest are re-cut from two open games. The lord's colours run through all of it: his flags, his men's
coats, their shields.

## How a picture gets onto a body

| part | where | what it does |
|---|---|---|
| The layout | `src/assets/characters/outfit/layout.ts` | One outfit is a 128 × 256 picture cut into five rectangles: **body** (once round the trunk, the front in the middle; row 0 the neck, row 64 the belt, the last row the hem however long the skirt is), **leg**, **arm**, **boot** (half way round and mirrored) and **shoe**. |
| The dressing | `outfit/dress.ts` | Every vertex of a body knows what it is part of (`WEAR`). `dressBody` turns that into a place in the picture and a layer number, so a child, a stout smith and a tall knight wear the same outfit. |
| The choice | `outfit/choose.ts` (`outfitOf`) | From the person's look (dress, armour, culture, rank, colours, arms) to the outfit of each part, the two dyes and an imported helmet. |
| The wardrobe | `outfit/wardrobe.ts` | Loads the sheets in `public/outfits` into one texture array, so a whole crowd is still one draw call. Until both pictures of a sheet are in, or in a test with no browser, `wearLayer` knows no outfit and people wear the plain garments. |

**Two dyes.** Each sheet has a colour picture and a mask picture. In the mask, red takes the first dye (the tunic's colour), green the
second (trim, lining, the other half of a parti-coloured coat), blue is metal. Dyed cloth is painted grey around a fixed brightness
(`DYE_MEAN`); the shader divides that out and multiplies by the dye. One picture therefore serves every colour there is.

## What there is

**Painted here** (`own.*`, 37 pictures, all original: `tools/outfits/recipes.ts`):

- Work and town: linen work tunic, patched rags, buttoned cote, halved livery coat, apron.
- Padded and plated: channel-quilted gambeson, a lord's dyed gambeson, studded jack, brigandine, coat of plates.
- Mail and plate: knight's hauberk, soldier's coif, white harness, gilt harness, plain helmet steel.
- The great and the Church: brocade robe, damask robe, monk's habit, bishop's vestments, kirtle, lady's cotehardie.
- Cloaks and fur: plain, plaid, royal mantle, ermine.
- Twelve surcoats, one for each pattern of arms the game knows.

**Imported** (`imported.*`, 32 pictures and 12 helmets, CC-BY-SA 3.0): the older and more eastern dress and armour (scale, lamellar, quilted
mail, tablet-woven tunics, Norse and Frankish gowns and cloaks) and helmets (spangenhelm, huscarl, Coppergate, Sutton Hoo and others),
from Millennium A.D. and 0 A.D. **They keep their own licence**: read `public/outfits/CREDITS.md` before passing them on.

## How each kind is painted

`tools/outfits/painter.ts` is a small painter with no canvas and no packages. A recipe is a chain of calls on it:

| call | what it paints |
|---|---|
| `cloth`, `folds`, `sleeve`, `hose`, `neckline`, `band` | A weave (linen, wool, silk, velvet), the folds below the belt and across the chest, cuffs, the neck opening, a woven border |
| `quilt` | Padding in channels or diamonds, dark in the stitching and light on the swell |
| `mail` | Rows of rings, every other row turned |
| `plate`, `lap`, `stud`, `strap` | A sheet of steel with its own light, the lower edge of a plate over the next, rivets, buckled straps |
| `applique` | A shape cut from other cloth and sewn on: badges, the charges of a coat of arms |
| `lay`, `light` | Anything else, by a rule of where and how bright |

## Adding an outfit

1. Add a recipe `{ name, about, paint: (p) => … }` to `RECIPES` in `tools/outfits/recipes.ts`.
2. Look at it: `npx tsx tools/outfits/paint.ts --look out.png --only my_coat --scale 3 --a 8a3a2a --b d9b84a` (the two dyes are `--a`, `--b`).
3. Write the sheet the game loads: `npx tsx tools/outfits/paint.ts`. A recipe's grain comes from its name, so the others do not change.
4. Let somebody wear it: name it in `outfitOf` (`outfit/choose.ts`).
5. `npx vitest run tests/assets/characters/outfit.test.ts`. The gallery shows every outfit on somebody (`src/gallery/characters/scenes.ts`).

To bring in others from the sources, `python tools/outfits/import_outfits.py <folder with the sources>` (the header says which files).
The sources are not in the repository.

## Flags and livery

Every place flies the arms of the lord who holds it, and his men wear them.

- **Whose arms** (`src/sim/heraldry.ts`): the House that holds the place, else the one it is held from, and so on up to the crown.
  The flags, the banners on the keep and the men's coats all ask here, so they change together when the place is taken.
- **The flags** (`src/sim/banners.ts`): his standard on a tall pole at the green; two hanging banners before his hall; a pair where
  each road comes in; more along the street. A hamlet has a few, a city up to eighteen in its streets. They stand on open ground, off the
  roads and clear of the houses. Drawn by `src/render/vegetation/villageFlags.ts`.
- **The coats** (`liveryOf`): soldiers, archers, crossbowmen, men-at-arms, sergeants and squires. A padded coat is dyed in the lord's
  field and edged in his charge; over mail they wear a tabard of his arms; their shields carry them.
- **The watch** (`src/sim/wilds/watch.ts`): two such men stand by the standard of a village, one in a hamlet. They are made when somebody comes
  near and forgotten afterwards, so they do not change the count of the people.

Tests: `tests/assets/characters/outfit.test.ts`, `tests/sim/banners.test.ts`, `tests/sim/appearance.test.ts`.
