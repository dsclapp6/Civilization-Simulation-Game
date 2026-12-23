# Where the fighting motions come from

`motions.json` holds 31 short motions made by `tools/motions/build.mjs` from three openly licensed sets. Each was moved onto the game's
own 17-bone body, kept on the spot, and fitted so that the blow lands when the fight says it does.

| Set | Author | Licence | From |
| --- | --- | --- | --- |
| Universal Animation Library (Standard) | Quaternius | CC0 1.0 | <https://opengameart.org/content/universal-animation-library>, <https://quaternius.com/packs/universalanimationlibrary.html> |
| Universal Animation Library 2 (Standard) | Quaternius | CC0 1.0 | <https://opengameart.org/content/universal-animation-library-2> |
| KayKit Character Pack: Adventurers 1.0 (`Knight.glb`) | Kay Lousberg | CC0 1.0 | <https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0> |

CC0 asks for no credit; it is given gladly. Which source clip each motion was made from is the table `MAKE` in the build script.

To make them again: put `AnimationLibrary_Godot_Standard.glb`, `UAL2_Standard.glb` and `Knight.glb` in one folder and run
`node tools/motions/build.mjs <that folder> src/assets/characters/human/motions.json`. To look at them:
`?mode=chars&scene=strip&shot=1&plain=1&t=0.2&anim=attack_slash:3,attack_overhead:2:war_axe` (a row for each, eight moments from left to right).
