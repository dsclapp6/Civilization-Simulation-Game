# Imported models: sources and licence

Every model here is by **Quaternius** (https://quaternius.com) and released under **CC0 1.0** (public domain): free to use,
change and ship, with no attribution required. The credit is given here anyway.

The files were prepared for the game. The animations were stripped (the game's own rigs animate everything), and so were the
UVs, which no material uses. Nothing else was changed. At load time the game fits each model onto its own skeletons and
sizes, and brings it down to a triangle budget (`src/assets/glbRig.ts`, `src/assets/glbSimplify.ts`).

| Files | Pack | Where it came from |
| --- | --- | --- |
| `animals/horse.glb`, `horse_white.glb`, `ox.glb` (the Bull), `cow.glb`, `deer.glb`, `stag.glb`, `wolf.glb`, `fox.glb` | Ultimate Animated Animal Pack | `public/glb/animals_pack` in github.com/trebeljahr/quaternius-showcase (its LICENSES.md: CC0) |
| `animals/sheep.glb`, `animals/pig.glb` | Farm Animal Pack | poly.pizza/bundle/Farm-Animal-Pack-1kUvRTPLzT (CC0) |
| `weapons/longsword.glb` (Sword_Big), `war_axe.glb` (Axe), `axe.glb` (Axe_Small), `spear.glb`, `shield_round.glb`, `shield_heater.glb` | Medieval Weapons Pack | `public/glb/medieval_weapons_pack` in the same showcase repository |
| `weapons/sword.glb` | Knight Pack (its sword) | `public/glb/single_knight_pack` in the same showcase repository |
| `props/barrel.glb`, `crate.glb`, `sacks.glb` (Bags), `bench.glb` (Bench_1), `bench_plain.glb` (Bench_2), `cauldron.glb` | Medieval Village Pack | `public/glb/medieval_village_pack` in the same showcase repository |

To add a model, put the file under this folder and list it in `manifest.json`. A file that is not listed is never requested.
Wherever a model is missing, the procedural piece stays.
