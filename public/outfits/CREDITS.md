# Outfits: credits and licences

Two sheets of clothes and armour live in this folder. They have different licences, so keep them apart.

## `imported.json`, `imported_colour.png`, `imported_mask.png` (CC-BY-SA 3.0)

Clothes, armour, cloaks, helmets and a crown re-cut from the art of two open games:

- **Millennium A.D.**, a mod for 0 A.D. (<https://github.com/0ADMods/millenniumad>). Original authors:
  "The Council of Modders, Fallen Empire Studio, Scion Development", 2015.
- **0 A.D.** (<http://www.wildfiregames.com/>). Original author: "Wildfire Games", 2009.

Licence: Creative Commons Attribution-ShareAlike 3.0, <http://creativecommons.org/licenses/by-sa/3.0/>.
Some of the source textures are derived from materials by CGTextures (<http://www.cgtextures.com/>), used by the original
authors with special permission to distribute them as CC-BY-SA.

**Changed from the originals** by `tools/outfits/import_outfits.py`: cut out of the original skins, resized, laid out for this
game's figures, part of the colours turned into dye masks; the helmets' meshes were rounded and re-indexed.

**What the licence asks of whoever passes these three files on:** keep this credit, and release the files, and any changed
version of them, under the same licence (CC-BY-SA 3.0). It covers these three files, not the rest of the game.

## `own.json`, `own_colour.png`, `own_mask.png` (original)

Painted for this game by the recipes in `tools/outfits/recipes.ts` (`npx tsx tools/outfits/paint.ts`). No outside material.
