# Open model libraries for Millennia (survey, Dec 22 2026)

Where to source models that suit the game, by category. Nothing here is imported yet, except the Quaternius models already
listed in `public/models/CREDITS.md`. Triangle counts are of the original files. "Seen" means the model was loaded and
rendered; the others were only read about or listed.

## Licences in one line each

| Licence | What it asks |
|---|---|
| CC0 | Nothing |
| MIT | Keep the licence text with the files |
| CC-BY 4.0 | Name the author |
| CC-BY-SA 3.0 | Name the author, link the licence, and share changed files under the same licence |

## Libraries

| Library | Licence | Use it for |
|---|---|---|
| [Millennium A.D.](https://github.com/0ADMods/millenniumad), a 0 A.D. mod set in AD 500-1000 | [CC-BY-SA 3.0](https://github.com/0ADMods/millenniumad/blob/master/art/license.txt) | Clothes, armour, helmets, shields, houses, churches |
| [0 A.D.](https://github.com/0ad/0ad) | [CC-BY-SA 3.0](https://github.com/0ad/0ad/blob/master/binaries/data/mods/public/art/LICENSE.txt) | The bodies those clothes fit, trees, animals |
| [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) | MIT | Goat, donkey, dog, goose, rooster. Its 115 people are all modern |
| [KayKit](https://github.com/KayKit-Game-Assets) | CC0 | Interior furniture (Dungeon pack). Its people have big cartoon heads |
| [Babylon.js village pack](https://github.com/BabylonJS/Assets/tree/master/meshes/villagePack) | CC-BY 4.0 | Wagon, well, log saw. Bright cartoon colours, so recolour |
| Quaternius (the style already in the game) | CC0 | [Village](https://quaternius.com/packs/medievalvillagemegakit.html), [props](https://quaternius.com/packs/fantasypropsmegakit.html), [nature](https://quaternius.com/packs/stylizednaturemegakit.html) |
| Kenney | CC0 | [Town](https://kenney.nl/assets/fantasy-town-kit), [castle](https://kenney.nl/assets/castle-kit), [nature](https://kenney.nl/assets/nature-kit). Simple toy style |
| [ez-tree](https://github.com/dgreenheck/ez-tree) | MIT | Generating our own tree shapes, exported as GLB |
| [MakeHuman asset packs](https://static.makehumancommunity.org/assets/assetpacks/suits02.html) | CC0 (suits02) | Viking tunic, trousers and boots, monk robes. Not seen |

## Clothes and armour (seen)

**Now in the game** (later the same day): 32 of these outfits, 11 helmets and the crown, re-cut for this game's figures, beside 37 painted
here, which also fill the plate-armour gap named below. See docs/OUTFITS.md and `public/outfits/CREDITS.md` (CC-BY-SA 3.0).

One 980-triangle body, [`m_tunic_long`](https://github.com/0ad/0ad/blob/master/binaries/data/mods/public/art/meshes/skeletal/new/m_tunic_long.dae),
wears most of the mod's 266 outfit textures. A new outfit is therefore a new picture, not a new model. The transparent
parts of each picture take a dye colour, which suits house and town colours.

- Work clothes: [shirts](https://github.com/0ADMods/millenniumad/tree/master/art/textures/skins/skeletal/norse/basic),
  [dyed tunics and gambesons](https://github.com/0ADMods/millenniumad/tree/master/art/textures/skins/skeletal/norse/advanced)
- Armour: [mail](https://github.com/0ADMods/millenniumad/tree/master/art/textures/skins/skeletal/norse/elite),
  [scale](https://github.com/0ADMods/millenniumad/tree/master/art/textures/skins/skeletal/caro/elite),
  [lamellar](https://github.com/0ADMods/millenniumad/tree/master/art/textures/skins/skeletal/byza/elite)
- Rank: [royal robe](https://github.com/0ADMods/millenniumad/tree/master/art/textures/skins/skeletal/caro/hero),
  [priest robes](https://github.com/0ADMods/millenniumad/tree/master/art/textures/skins/skeletal/caro/etc/healer),
  [capes](https://github.com/0ADMods/millenniumad/tree/master/art/meshes/props/new/capes)
- Dresses: [Frankish](https://github.com/0ADMods/millenniumad/tree/master/art/textures/skins/skeletal/caro/etc/female),
  [Norse](https://github.com/0ADMods/millenniumad/tree/master/art/textures/skins/skeletal/norse/female)

**Gap: plate armour.** No good match turned up. The CC0 knights on OpenGameArt
([one](https://opengameart.org/content/cartoon-medieval-knight), [two](https://opengameart.org/content/low-poly-knight))
are whole figures in a cartoon or fantasy style, and were not rendered.

## Helmets, shields and horse armour (seen)

[Norse helmet](https://github.com/0ADMods/millenniumad/blob/master/art/meshes/props/helmet/norse_helmet_a.dae) 176, [Coppergate helmet](https://github.com/0ADMods/millenniumad/blob/master/art/meshes/props/helmet/anglo_copper_gate_helmet.dae) 344,
[crown](https://github.com/0ADMods/millenniumad/blob/master/art/meshes/props/helmet/anglo_crown.dae) 476, [round shield](https://github.com/0ADMods/millenniumad/blob/master/art/meshes/props/shield/shield_norse_round_e.dae) 106 (239 painted
faces to choose from), [horse armour](https://github.com/0ADMods/millenniumad/blob/master/art/meshes/props/horse/cataphract_armor.dae) 568.

## Houses and buildings (seen)

[Anglo-Saxon house](https://github.com/0ADMods/millenniumad/blob/master/art/meshes/structural/anglo_house_01.dae) 1,555, [hall](https://github.com/0ADMods/millenniumad/blob/master/art/meshes/structural/anglo_civil_center.dae) 1,377,
[Frankish house](https://github.com/0ADMods/millenniumad/blob/master/art/meshes/structural/caro_house_01.dae), [watermill](https://github.com/0ADMods/millenniumad/blob/master/art/meshes/structural/caro_watermill.dae) 2,565,
[church](https://github.com/0ADMods/millenniumad/blob/master/art/meshes/structural/caro_church.dae) 6,458.

## Trees (seen)

[Birch](https://github.com/0ad/0ad/blob/master/binaries/data/mods/public/art/meshes/gaia/euro_birch_01.dae) 572, [fir](https://github.com/0ad/0ad/blob/master/binaries/data/mods/public/art/meshes/gaia/fir_tree_tall_1.dae) 440, [elm](https://github.com/0ad/0ad/blob/master/binaries/data/mods/public/art/meshes/gaia/tree_elm_01.dae) 324.

## Animals (seen)

- Microsoft Rocketbox: [goat](https://github.com/microsoft/Microsoft-Rocketbox/tree/master/Assets/Animals/Goat_Brown_01) 2,536, [donkey](https://github.com/microsoft/Microsoft-Rocketbox/tree/master/Assets/Animals/Donkey_Grey_01) 2,574,
  [German shepherd](https://github.com/microsoft/Microsoft-Rocketbox/tree/master/Assets/Animals/Dog_GermanShepard_01) 2,232, [goose](https://github.com/microsoft/Microsoft-Rocketbox/tree/master/Assets/Animals/Bird_Goose_White_01) 1,000,
  [rooster](https://github.com/microsoft/Microsoft-Rocketbox/tree/master/Assets/Animals/Bird_Rooster_Brown_01) 1,696.
- 0 A.D., much lighter: [goat](https://github.com/0ad/0ad/blob/master/binaries/data/mods/public/art/meshes/skeletal/goat_male.dae) 508, [boar](https://github.com/0ad/0ad/blob/master/binaries/data/mods/public/art/meshes/skeletal/animal_boar.dae) 362.

## Objects (seen)

[Wagon](https://github.com/BabylonJS/Assets/tree/master/meshes/villagePack/wagon) 2,900, [well](https://github.com/BabylonJS/Assets/tree/master/meshes/villagePack/waterwell) 390, [log saw](https://github.com/BabylonJS/Assets/tree/master/meshes/villagePack/logSaw) 2,018, and the
[KayKit Dungeon pack](https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0) (203 pieces: tables, beds, chests,
candles, kegs, banners).

## What an import has to handle

- The mod and 0 A.D. are Collada (`.dae`) with PNG or DDS textures, and scale differs between files. Convert to GLB first.
- The bodies are headless. They need the game's own heads, or 0 A.D.'s.
- People are procedural here and carry role, culture, heraldry and swinging cloth. An imported body must be fitted to the
  game's skeleton, as `warpToRig` does for the animals.
- CC-BY-SA files need their own credit and licence note, kept apart from the CC0 models.
