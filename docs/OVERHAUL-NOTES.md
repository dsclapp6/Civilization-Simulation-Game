# Overhaul notes (December 2026)

What changed in this pass, what it does in play, and what is still hard.

## Done

| Area | What you get now | Where |
|---|---|---|
| Camera | Third person by default (old saves are moved over once). The camera boom eases toward the facing, so turns no longer snap. | `render/camera/cameraRig.ts`, `ui/types.ts`, `app/settings.ts` |
| Turning | On foot, a change of direction is an arc. A full reversal is a slow pivot. In first person, strafing eases. | `player/body.ts` |
| Graphics | Render scale up to 1.5 on medium, plus a light sharpening pass on high. | `render/quality.ts`, `render/post/postFx.ts` |
| HUD | Six main dock buttons (build, people, ruler, army, map, journal). Everything else is behind "More". Compact HUD is on by default. | `ui/core/requests.ts`, `ui/hud/hud.ts` |
| Charges | Mounted riders now keep moving through the enemy line, wheel off and charge again. Before, they stopped dead on contact. The first blow of a charge shakes the morale of everyone near the man struck, and a couched lance at full gallop shakes it most. Riding a person down outside a battle now works. | `combat/ai.ts`, `combat/strike.ts`, `combat/arena.ts`, `combat/playerport.ts` |
| Switching people | `[` and `]` step through your household and House, with no confirmation card. | `ui/app/ui.ts`, `ui/core/liveAsModel.ts` |
| Attacking a village | The map card of any place you don't hold has an "Attack this place" button. | `ui/panels/map.ts` |
| Matters in your charge | See below. | `sim/objectives/charge.ts` |
| Thirst | A fifth need (water-drop icon). See below. | `sim/economy/needs.ts`, `sim/economy/work-misc.ts` |
| Blade edge | Your blade goes dull. See below. | `sim/edge.ts`, `combat/strike.ts` |
| Sowing | The seed-and-cover mini-game's score now sets how evenly the seed takes, so a ragged sowing leaves bare patches. Unplayed counts as 0.9; a perfect sowing gives 1.05. The score also sets the care of every bout on a strip, and the yield of a garden bed. | `sim/economy/work-farm.ts` |
| Mounting | (A full run. In a hero run one press of F is enough, since the Dec 19 pass.) F puts your foot in the stirrup, and F again as the marker crosses the gold band swings you up. Too soon or too late costs breath, and the horse stays restless for a few seconds. Riding skill widens the band. | `player/mountTry.ts`, `player/controller.ts`, HUD bar in `ui/hud/hud.ts` |
| Build mode | A site card lists your household's people: what each is doing right now and their assigned task. Buttons send them to the site, to the fields, or back to their own choice. | `ui/builder/builder.ts` |
| Permanent death | On knight, lord and king difficulty, a killing blow or a fatal fever now kills the character you play. The House goes on through an heir, or the run ends. Only squire keeps the old rule (struck down, then recover). | `combat/wounds.ts` |

### Matters in your charge (the weekly and daily duties)

Anyone who heads a household or holds land gets these. Each one is a task with a "!" over the person to see, and a verb on that person.

- **Fields (weekly, due on the holy day).**
  - A household head works the strips (3 bouts) or sends a grown son or daughter.
  - A lord tells the reeve to put the hands on the demesne, at 1d per two strips.
  - **If neglected:** the crop loses 45% of its yield. A second week in a row kills it outright. Less harvest means empty stores, households buying bread with their purse, and then real hunger, which lowers prosperity and raises deaths.
- **Noon meal (daily, 10:00 to 14:30).** Bread and ale for the hands, from the household stores, through the cook, a servant or the spouse.
  - An empty larder can't send it; you have to buy food first. With no ale, they get water and grumble.
  - **If missed:** the hands think less of you, and the crop's care drops.
- **The blade (weekly, for men of arms and lords).** It loses a little edge every week.
  - When it falls below 80%: grind it on a wheel at the smithy (a steady-hand mini-game), hone it on a whetstone anywhere (best 80%), or pay the smith 1d.
  - **If ignored:** it rusts further.
  - A blunt blade does about 20% less damage in a fight; a keen one about 5% more. Every blow that meets something wears it.
- **New land.** When a place comes into your hands:
  - "Take possession": hear its reeve.
  - Two tenants bring petitions (seed corn, a roof, a heriot, a boundary). Grant one (it costs coin, and they and their household think better of you) or refuse it (they remember).
  - **If ignored:** both cost goodwill.

### Thirst

- Thirst drops through the waking day, faster in heat and in heavy work, and slowly while asleep or skipping time.
- You get a drink at the household table at 7:00 and 18:00. The noon drink is yours to find: the well, the water butt at home, or ale from your pack.
- When thirsty, you work slower. At zero, it costs health. Long enough at zero, it can kill.

### Raids that carry people off, and getting them back (`src/sim/raids`)

- **Carried off.** A bandit raid now also takes some of the place's folk: none on squire, up to one on knight, one or two on lord, one to three on king. Lords, clergy, the player and anyone under 12 or over 50 are never taken.
- **Where they go.** The raiders sell them to the gaoler of a nearby place that is not yours: the gaol, a keep, a tower cell, else a locked barn. They are held there for a ransom. After a set number of days (14 / 9 / 7 / 5 by difficulty) they are sold to slavers and lost for good. You get a warning two days before.
- **Ways to free them:**
  - **Pay the ransom.** From your purse, then your household's. They walk home.
  - **Send smugglers.** Costs about a third of the ransom. They try two days later. If they're caught, the gaol gets warier, adds a guard, and the ransom goes up.
  - **Bribe the gaoler.** In person, at his door, any hour. Uses Charisma and Persuasion. The silver is gone either way.
  - **Smuggle them out yourself.** In person, after dark only. Uses Stealth and Agility against the number of guards and how wary the gaol is, plus the steady-hand mini-game. If you're caught, the law of that place takes you prisoner, and the gaol doubles its watch and raises the price.
- **The mission.** Each of your people who is held gets a "Free …" matter in the journal (in your charge). Its beacon points at the gaol. It counts as done however they get out, and failed if they are sold or die.
- **Prisoners of war** that the military module holds for your House show up in the same list. You can smuggle them out, bribe for them or ransom them the same way.
- **Other folk.** Captives who aren't yours are ransomed by their own kin when the family can pay.
- **Castles are guarded at night.** A castle's grounds are shut after dark, so its watch sends riders after anyone at the keep door. To smuggle someone out of a castle, you first have to talk past the riders, bribe them, or slip by. A village lock-up is far easier.
- **Fixed in the law module.** Being taken prisoner now ends any patrol that was still halting you, so the patrol's dialog turns into the prisoner card instead of staying open.

### Sending for goods and folk (`src/sim/imports`, the "Send for…" screen)

- **Opening it.** The dock (behind More), the apostrophe key, or a button on the ruler's Trade page.
- **Goods.** A carter buys at the best markets within reach. The cost comes out of the household's purse, and your own purse covers what it lacks. The goods reach your stores after the days on the road, and a note tells you when the cart is in.
- **Folk:**
  - **Hired hand.** Any household head can take one on. He joins your household.
  - **A family of settlers, or a master craftsman** (smith, carpenter, mason, weaver, baker, miller, tanner, potter) with his wife. Only a lord can send for these, to settle a place he holds. Each needs an empty cottage there, so build cottages first. Cottages already promised to folk on the road count as taken. When they arrive, they set up a household of their own.
- **Tabs.** Goods, Folk, On the road, Captives.

### The hero pass (see `docs/HERO.md`)

- New run type "Live as a hero": a knight, archer or thief in a lord's service. Levels 1 to 40, three-path skill trees with
  one peak, five rarities and item levels, several hundred items per class, Arthurian mythic relics from guarded caches.
- Lord's missions, leave to travel (or be a deserter), swearing to another lord, villagers' odd jobs, abbey tasks.
- Outlaw camps, summit chests and mythic caches whose level rises with distance and height.
- Castle archers shoot at you near hostile walls; a fallen place's techniques pass to the conqueror; towns trade daily and
  evenings are livelier; four or five highland villages per world.
- Building, the ruler page and "live as" are hidden in hero runs.
- Characters: real eyes (white, iris, pupil, lids, lashes), nose, lips and ears on a smooth-shaded skin material; hands
  with a palm, four two-jointed fingers and a thumb. F or G now draws the hero's own weapon and shield.

### The hero's war (see `docs/HERO.md`, "War and lands")

- The menu no longer has Records or Scenario. New run picks a class and a difficulty.
- New worlds have 35% more villages, and the largest third of the towns are cities. This is the `moreVillages` world
  option, so old saves keep their world.
- The lord's garrison: 40 men at the start, and a new man every 2 days.
- You can urge your lord to attack a place. The first two attacks go to villages; from the third conquest on, every place
  taken is given to you and pays rents.
- Sellswords can be hired at taverns.
- 58 townsfolk's troubles across six mechanics, with real wolves, boars and outlaws.
- Bazaars and books of arms. Skill tiers 5 and 6 (Mastery and Crown).
- Drop rates by kind of foe, and hides and meat from beasts.
- Body parts within each hit region, with fitting wounds and effects. Fighting AI that takes turns.
- Trees: leaf tufts on oak, beech and ash; broadleaf trees keep some of their leaves in winter and leaf out sooner in
  spring; one tree in five is a giant (1.3 to 1.66 times as tall).

### The story (see `docs/STORY.md`; the full script is `docs/STORY-SCRIPT.md`)

- "From Spear to Crown":
  - 27 main chapters in 5 acts: the muster, wolves, the beacon watch, a sealed writ, outlaws, the hue and cry, first blood.
  - Then the vigil and the accolade, trial by combat, the honourable pass at the bridge, the Green Knight, a second place,
    a company of lances, the great raid (a chevauchée), homage for your first place, and the hermit's three trials
    (Twrch Trwyth, the Lady of the Lake, the Chapel Perilous).
  - Then the Siege Perilous, your own house and banner, a borough charter, the Black Knight's seat taken with your own
    host, Camlann against a usurper, a city, the Fisher King, and the barge to Avalon.
- 20 side quests: Gelert, a holy well, the pilgrims' road, Wayland's Smithy, a stolen relic, Black Shuck, Robin Hood,
  a tournament, a knight's ransom, Dame Ragnelle, Herne the Hunter, Merlin; and the Black Death, the Domesday survey,
  King John's treasure in the Wash, the Knight of the Fountain, the Peasants' Revolt, Hereward the Wake, the Questing
  Beast, Balin's isle.
- Saves from before the expansion keep their chapter (the save records the chapter's id now, `chId`).
- The tale is told through real people and places of the world: your liege, his priest, the lord of a rival town, the lord
  of the greatest city. Choices are remembered and change scenes and rewards: the green girdle, Robin Hood, the riddle,
  the Grail question.
- The new-run class screen has **With the story** and **Open world only**. Old hero saves begin the tale at the muster.
- Killed soldiers stay dead: in fights to the death the wounded are killed, and a lost battle gives no quarter. Garrisons
  and hosts mix knights and archers.

### The fall, gear you can see, combos, a smaller HUD (see `docs/HERO.md`)

- **Dying costs you.** A fall takes a fifth of your purse and a rank of your skill tree, the damage ranks first (else an
  unspent point, else the next one earned).
- **Gear shows on the body.** The shield in your hand is the shape on your back when you sheathe (kite, heater, round);
  swords hang in a scabbard at the hip, daggers on the right, bows and polearms across the back. Rare and better pieces
  are brighter and gilt.
- **The Gear tab has your man in 3D**: turn him, draw or sheathe, and he changes the moment you equip something.
- **Fighting.** Three-blow combos with a different form for each blow (forehand, backhand, diagonal finisher; a knife's gut
  stab, rising stab, thrust), a quicker chain and a harder finisher for the player, a guard stance that holds while you
  move, and blows timed to land on their impact frame.
- **HUD size.** The clock, plate, task card, button bar and fight cards are about 78% of their old size by default, with a
  slider in Settings.
- **Shading.** People are shaded smooth on Medium and High (crisp edges kept), and the ground shades their legs.

### Looking about, a stable, the big map, smoother motion (owner's pass, Dec 18 2026)

- **The keyboard turns the view.** ← → turn it (easing from slow to fast when held). A and D turn it too whenever the mouse is
  not looking (cursor free, or a browser that will not lend the game the mouse, as the Claude browser pane will not), and
  step aside while it is; Settings → *A and D turn the view* switches that off. (`src/app/inputLogic.ts`, `src/app/input.ts`)
- **A livery stable in the hero's home town**, built on the first steps if the town has none; three horses tied at its rail,
  hired with **E** (8d, two days) and ridden with **F**. (`src/sim/hero/index.ts`, `src/agents/animals.ts`,
  `src/player/providers.ts`, `src/player/controller.ts`; test `tests/sim/hero/livery.test.ts`)
- **The top-right corner** is one small line of time and date over a frameless minimap with the place's name at its foot.
  (`src/ui/hud/hud.ts`, `src/ui/hud/minimap.ts`, `src/ui/style/owner.css`)
- **The big map** (**N** then, **M** since the Dec 19 pass, or a click on the minimap): a zoomable chart from the street to the continent. Far out, a sketch drawn
  once from the world grid (land by biome with hill shading, woods, sea, lakes, rivers, roads, places, kingdom borders and
  names); close in, each place's buildings; the town you are in is live (people, named buildings, home, marks, you).
  (`src/ui/panels/atlas.ts`; the old *Realm* map is now the drawer of this one)
- **Smoother motion.** The people, beasts and your own body are now placed between the world's 20-a-second steps by the sim's
  own carry-over (`Simulation.stepFraction`), not by a wall-clock guess that wobbled by up to a frame.
- **Rust.** A rewrite of the whole game in Rust was looked at and not done. The browser engine merged from the main branch
  (`docs/BROWSER-ENGINE.md`) moves only the heavy number work (terrain, path searches, textures) to Rust/Wasm, with the
  TypeScript versions kept as a fallback; this pass sits on top of it.

### The open road, a longer story, fewer buttons (owner's pass, Dec 19 2026)

- **Moving.** Running is faster (4.2 m/s, 7.8 with **Shift**), **A** and **D** steer whether or not the mouse is looking, and you go the way the
  keys point at once, the body coming round after. (`src/player/movement.ts`, `src/player/body.ts`)
- **Horses.** A trot of 7 m/s, a canter of 11.5 and a gallop of 17: more than twice a man at full run. Every weapon works from the
  saddle. A hero mounts with one press of **F**.
- **Striking anybody.** People and beasts can be hit outside a fight. Villagers near by take fright for a short while; knights and
  soldiers who see it come at you; a killed beast leaves meat. (`src/combat/freestrike.ts`)
- **The roads.** Berries by season, game, traders with wagons, nobles in carriages with mounted knights, folk walking to market, and
  highwaymen who ask for your purse or are already robbing somebody. Wagons and carriages can be robbed. (`src/sim/wilds/`)
- **What a place thinks of you**, by what you did to its people, and the land round it hears a part. (`src/sim/standing/`)
- **The levy at the gates** of walled cities and towns: less where you are liked, double where you are distrusted, and a shut gate
  where you are hated, until you make amends. (`src/sim/wilds/gates.ts`)
- **The story, rewritten as one tale**: 39 chapters in 7 acts, from a trainee in the yard to the man who takes the realm, with
  companions, and choices that come back. The Arthurian chapters of the first version are side quests now (31 in all).
  (docs/STORY.md; `src/sim/hero/script.ts`, `story.ts`, `campaign.ts`)
- **Fewer buttons.** A hero run has four on the bar (Hero, Bag, Map, Story) and one short set of keys. The other books are in the
  menu under *More pages*.
- **One map.** **M** opens it and shuts it. Click to set a marker, **Enter** to run there. The list of places is a drawer that starts
  shut. (`src/ui/panels/atlas.ts`, `mapDrawer.ts`)
- **Found by playing the whole tale through**, and put right: a host that stood idle at a storm, men thrown about when somebody joined
  a battle late, a siege that went on for one last man on the wall, hosts that could not be raised while the garrison was away,
  patrols that stopped the hero in the middle of a chapter, and a gate question that vanished when you rode up fast.

All of it is in docs/ROADS.md, docs/STORY.md and docs/HERO.md.

### The pixel look (Dec 22 2026)

- **Pixel textures, now the default.** The 24 surface layers (grass, cobbles, thatch, slate, brick, linen, bark and the rest)
  are painted procedurally as 32 × 32 tiles of hard-edged pixels (`src/assets/core/pixelSurfaces.ts`). A seeded generator
  (Mulberry32) paints them, so they are the same on every run. They go through the same uniforms and shaders as the photo
  detail (`src/assets/core/surfaceTextures.ts`), drawn nearest-neighbour up close and mipmapped far off, and each tile's
  height field becomes its relief. Like the photos they only shade the authored colours, so seasons, snow and tints still
  rule. About 16 pixels a metre on the ground.
- **A warmer light** for that look (`gradePixelLook` in `src/render/sky/atmosphere.ts`): by day the sun is warmer, the shade
  bluer and the air a little thicker, so distant hills fade into haze. Nights and storms are as before.
- **Settings → Pixel textures** switches between the pixel look and the photo detail at once, in the running game. The
  "A and D turn the view" setting is now remembered across reloads too (it was missing from the saved defaults).
- Tests: `tests/assets/pixelSurfaces.test.ts` (same bytes every run, no seams, sane patterns and relief, the grade, the
  settings).

#### Phase 1 of the Valheim pass: light, shadow, sky and bloom (Dec 22 2026)

- **High-contrast daylight in the pixel look** (`PIXEL_LIGHT` and `gradePixelLook` in `src/render/sky/atmosphere.ts`). By
  day it replaces the photo look's balanced, shadow-filling light: the sun is held low (at most about 31 degrees, so
  even noon shadows fall long; dawn and dusk are not moved) and golden (#ffd9a0); the sky light drops from 1.6 to 1.2 and
  turns cool slate blue (#6b88a8) over a dark earthy bounce; the shadowless side fill drops from 0.7 to 0.22; sky
  reflections on buildings and people drop from 0.45 to 0.22. Shaded sides now sit at well under half the photo look's
  share of the sun. The zenith is a deeper blue over a pale warm horizon haze, and the air is about twice as thick by day.
  The photo look (Settings -> Pixel textures off) keeps its own light, which its tests pin.
  - The values were set by eye in a village at morning, noon and late afternoon. They are not the literal numbers of the
    feedback (sun 2.6-3.2, sky light 0.35-0.5): with this game's light units those left the shade nearly black and flat
    ground dull under a low sun, so the sun is stronger (about 4.6) and the sky light 1.2. The ratio is what was asked for.
  - The table is exposed as `window.__pixelLight` for live tuning, like `__surfaceTex` and `__skyEnv`.
- **Clouds**: the sky's noise had a weak hash, so clouds came out in square cells with long straight streaks. It now
  uses a better hash, quintic smoothing and turned octaves (`src/render/sky/sky.ts`).
- **Bloom on medium too** (`src/render/quality.ts`, `src/render/post/postFx.ts`): the post chain (bloom at threshold
  0.85, strength 0.22, radius 0.4, then the grade, vignette and output) now runs on medium as well as high, with a
  neutral grade (saturation 1.0). A context that cannot build it draws straight to the screen instead. Low has none.
- **Shadows**: medium's shadow map is 2048 (was 1536). The renderer already used sRGB output, ACES tone mapping and soft
  PCF shadows fitted to the camera's view (three.js r186 folded PCFSoftShadowMap into PCFShadowMap).
- Groundwork for phase 2, done before the feedback: a slightly desaturated palette (`src/assets/palette.ts`), moss in the
  joints of stone, ashlar, cobbles and rock, clumped grass and leaf tiles, and about 16-20 texels a metre on every world
  surface (`src/assets/core/pixelSurfaces.ts`).

#### Phase 2 of the Valheim pass: bold pixel textures (Dec 22 2026)

- **Why the tiles read faint**: they were painted as soft noise with up to 200 brightness levels each, and the shader
  then toned every tile above a set contrast back down (the cobbles to about 40 % of their pattern), and would not let a
  texel go darker than about half the surface's colour, so joints and overlaps could never go dark.
- **Flat tones** (`Tile.posterize` in `src/assets/core/pixelSurfaces.ts`): every tile now ends on four or five flat tones
  of its material (3 to 18 brightness levels with tints such as moss, against up to 207 before). Each material has its own ramp:
  ground, leaves, stone, wood, roofs, plaster, cloth and pale (sand, snow). A little dither breaks the band edges into speckle.
- **Repainted**: pebbles with a lit top and a cast shadow in the soil and fields; cracks in soil, rock and plaster; deep
  mortar in cobbles and stone; thatch courses with a bright ragged lip and a near-black shadow under it; slates and roof
  tiles with a lit lower lip, a deep overlap shadow and chipped corners; plaster with trowel sweeps, grit, a hairline crack
  and worn patches where the daub shows; timber with grain along the post, splits and a knot; planks with dark seams, a
  lit lip, grain and nails; bark with deep fissures, lit plates and a little moss; puddles with a glint on their rim.
- **The shader keeps the whole pattern** (`src/assets/core/surfaceTextures.ts`): the pixel tiles are no longer toned down,
  and in the pixel look a texel may go as dark as a tenth of the colour (the photo look keeps its old limits). Far off the
  tiles are filtered trilinear with up to 8× anisotropy; up close they stay nearest-neighbour.
- **Dirt up the foot of walls** (`GLSL_SURF_FRAG` in `src/assets/core/materials.ts`): about the bottom metre of plaster,
  timber, planks and stone walls darkens in three stepped bands, in whole texels of the wall's own tile, with a ragged
  top edge. Pixel look only.
- **Contact shadows** (`src/render/dynamicLayers.ts`): the existing shadow blobs under people and animals are deeper
  in the pixel look and drawn in three hard steps, like a sprite's shadow.
- **Texel density**: ashlar shrank from 1 m blocks to 0.7 m (1.4 m a tile), so every world surface is now 16-23 texels a
  metre (a test keeps it there).

#### Phase 3 of the Valheim pass: trees, ground cover, edges (Dec 22 2026)

- **Trees rebuilt** (`src/assets/vegetation/plants.ts`). Crowns are no longer single spiky blobs. Each is a cluster of
  jagged leaf layers: a lens of six to eight points with drooping tips, lit on top and dark beneath. Each layer turns to
  face out from the crown's heart, so a broadleaf reads as a lumpy ball of clumps with shade inside it. The willow's
  layers hang and weep; pines and spruces keep flat tiers.
  - Trunks are one continuous tube that tapers and bends (less for short, thick ones) and flares at the foot, with
    three or four roots. Separate prisms per segment had stepped at every joint, and the willow's stacked into blocks.
  - Wildflowers: their stalks and base leaves are plain green now. As leaves, the blossom season painted them white
    along with the petals, which showed as white spikes in summer meadows (the world's own flowers had this too).
  - The triangle budgets are unchanged (300, 60 and 12 at the three distances). Wind sway, per-tree colour, leaf fall and
    blossom still come from the vegetation shader, which already had them.
- **Dense ground cover** (`src/render/vegetation/groundCover.ts`, kits in `COVER`). Grass, tall grass, wildflowers, ferns
  and pebbles are laid round the camera, one candidate every 0.8 m, according to the ground:
  - meadow thick, with patches where the sward thins into tussocks;
  - heath and moor tussocky; marsh in tall grass;
  - the forest floor ferny; shingle and rock stony.
  - Never on roads, yards, fields, snow, water, or under any building (cells are laid out again when buildings change).
  - Clumps of tall grass and fern gather at the feet of trees, and grass round rocks, stumps and logs. That is what makes
    woods read as groves with undergrowth.
  - It is render-only: the sim never sees it, so there is nothing to fell or walk round. Where trees stand is still the
    world's scatter (`src/world`, outside this pass).
  - The radius is 36 m on medium and 42 m on high; it is off on low. Cells are built a few per frame and fade out in the
    dither at the edge.
  - Blades are real thin triangles with a dark root and a pale tip, not alpha-cutout cards. They stay crisp, need no alpha
    test, and keep the shader's wind, season tint and snow.
- **Edges in the pixel look**:
  - Road verges (`src/render/roads.ts`) now crumble into the grass in whole texels. The edge wanders in and out over the
    0.55 m verge and has a dark lip of trodden earth, instead of a straight, soft fade. The photo look fades as before.
  - Water (`src/render/water/waterMaterial.ts`): the shallowest water breaks up so the bank shows through, a ragged rim of
    foam runs along the shore and river banks, and the rolling foam is stepped into flat tones.
- Tests: `tests/render/groundCover.test.ts` (kit budgets, no plants on roads, yards, fields, water or buildings, a meadow
  cell holds dozens of plants, the fade radius, buildings clearing it).

#### Phase 4 of the Valheim pass: buildings, lights, clutter, smoke (Dec 22 2026)

- **Deeper roofs** (`src/assets/buildings/roof.ts` `buildRoof`). Every roof's eaves reach a quarter further than the
  overhang its layout reserved (up to 10 cm more; verges up to 6 cm), into the margin the layout leaves for thatch bulge:
  thatch 0.58 m (was 0.48), tile 0.45 m, others 0.375 m.
  - Walls, doors and rooms stay exactly where they were. A first try set the walls in to make room for deeper eaves,
    but that moved every door off the agents' door table and left a few rooms too tight to reach their benches.
  - Hard roofs (tile, slate, shingle, plank) get a row of rafter tails under the overhang (`emitTails`).
- **Recessed doors and windows** (`src/assets/buildings/parts.ts` `opening`). Timber frames are real jambs, a lintel and a
  deep sill standing 13–20 cm proud of the wall, with their inner faces in shade. Stone surrounds are extruded rings with a
  shaded reveal back to the glass. The pane or the door now sits back in its own shadow.
- **Thicker plinths**: the sill wall stands out 10 cm (was 6 cm) and carries a dressed cap course.
- **Baked shade** (`src/assets/buildings/shading.ts`). Walls, frames, trim and plinths darken towards the ground (about
  0.55 at the foot) and up under the roof (about 0.65 right against the soffit).
  - The eave shade is found from the roof's own underside, so it follows lean-tos, jetties and towers.
  - It is multiplied in after the texture class is read from the colour, so a darkened plaster wall stays plaster.
  - Wall faces are split into a foot band, a body and an eave band so the shade has rows to fall on.
- **The budget rule**. The extra detail (reveals, wall bands, rafter tails, plinth caps) comes in two steps and is
  dropped where it would break a kind's triangle budget (`triBudget` in `buildings/index.ts`, the same numbers as
  `tests/assets/assets.test.ts`).
  - Most models keep all of it: 83 % of kind × level × culture × variant.
  - The heaviest (manor houses, taverns, the keep, churches) keep the plainer model they had.
  - The last step also drops the deeper reach for the very few models it would push over budget or off their plot
    (a teuton tavern, a gael slaughterhouse).
  - The new shade and the deeper roofs apply to every model.
- **Glowing windows and flickering light** (`src/assets/core/materials.ts` `createWindowMaterial`):
  - Lit panes flicker with a slow breath and a quicker lick. Every window of a house flickers together (one hearth),
    and so does the warm pool of light at its door (`src/render/buildings.ts`).
  - In the pixel look the glass is leaded in diamond quarries.
  - Panes are brighter (`WINDOW_GLOW` 1.4) and keep their colour at night: the moonlight grade, which greys out dim colours,
    no longer turns the dimmer windows pink-grey (`ML_KEEP_COLOUR` in `src/render/sky/atmospherePatch.ts`).
- **Village clutter** (`src/render/vegetation/villageClutter.ts`). Homes and workshops within 80 m (45 m on low) gather
  barrels, crates, sacks, a woodpile with its chopping stump, logs, straw, a trough or a bench. They sit against the back
  and side walls and at the front corners, never in the doorway, on a road, in water or inside another building.
  - It is render-only and the same for a house every time; one instanced draw per prop model.
  - Unfinished, burning or badly damaged buildings have none.
- **Smoke and embers** (`src/assets/layers/fx.ts`). Chimney smoke is two puffs a beat apart, darker at the pot and paling
  as it spreads, so it rises as a continuous rope that bends with the wind. Now and then an ember rides up out of the pot.
- **Fixed: sparks never drew.** The spark-streak particles (forge sparks, the sparks of a burning building) were wound the
  wrong way round after being stretched along their path, so the GPU culled them as back faces. Forge sparks show again.
- Tests: `tests/assets/shading.test.ts` (foot and eave shade, panes and roofs untouched, budgets kept with the detail
  dropped only where needed, reveals present) and `tests/render/villageClutter.test.ts` (clutter outside the walls, off
  roads and water, deterministic, none for unfinished or far buildings, turns off).

### The targeted visual upgrade: people, animals, weapons, plants, roads, map (Dec 22 2026)

- **3D models (GLB) loader** (`src/assets/glbRegistry.ts`): three's own GLTFLoader, no new packages. The asset pass
  below replaced the first, near-camera way of drawing them (`glbActors.ts`, removed).
- **People** (`src/assets/characters/human/`). The face is now one carved surface: brow ridge over shadowed sockets,
  lids, a real nose with nostrils, cheekbones, lips and a chin (`faceRelief` in `head.ts`), with almond eyes and brows set
  on it (no sphere eyes or dots). A head is about a seventh of the height; men have broader shoulders and a V-taper.
  - Soldiers get spaulders, a baldric and leather bracers; non-plate boots a turned-down cuff; knees a kneecap.
  - Baked shade under the chin, in the armpits, under the belt and at the feet (`bakeHumanAO`).
  - Named pivots for the body parts (`CHARACTER_PIVOTS` in `skeleton.ts`). The idle stance is more relaxed.
- **Weapons** (`items.ts`): diamond-section blades with fullers, wrapped grips, wheel or pear pommels, tapered guards;
  axes with a socket, cheek and bright edge; a leaf-bladed spear with its binding; round shields with planks and heater
  and kite shields with a leather border.
- **Animals** (`src/assets/animals/quadruped.ts`): a sculpted body (croup, tucked flank, deep girth, breast), real eyes
  under a brow instead of black spheres, and baked shade (`bakeQuadAO`).
- **Trees and bushes** (`src/assets/vegetation/plants.ts`, `src/assets/core/leafAtlas.ts`). Broadleaf crowns (oak, beech,
  birch, ash, willow, apple), bushes and brambles are clumps of leaf cards: a pixel-art leaf cluster painted in code,
  cut out with an alpha test of 0.45, its holes casting dappled shadow. Cards face out from the crown, warm on top and
  cool beneath, and take the season's tint and the wind as before. The far trees use fewer cards, so nothing pops. Trunks
  bow and swell into a root flare. Pines and spruces are unchanged.
- **Ground cover** (`src/render/vegetation/groundCover.ts`): grass in bent three-blade tufts with pale tips; clover
  patches; mossy stones in the woods; thick verges beside roads, paths and yards; reeds at the water's edge and pebbles on
  stony shores; rock outcrops breaking steep slopes. Wild flowers are a little muted.
- **Roads** (`src/render/roads.ts`): a crowned cross-section with sunk wheel ruts that catch the light, edges that feather
  out over the outer 35 %, muddy ruts and a grass strip between them on tracks, gravel on the shoulders, and raised curbs
  of long dressed stones on cobbled streets.
- **Road life and field edges** (`villageClutter.ts`, new props in `src/assets/props/props.ts`): signposts at a road's
  ends, milestones along the roads, now and then a wayside shrine or cross, lanterns on posts through the villages, old
  broken fences by the tracks, and hedgerows (or dry-stone walls in stony country) round the open fields.
- **The map** (`src/ui/core/mapInk.ts`, used by `panels/atlas.ts` and `hud/minimap.ts`, no three.js): parchment with
  stains and a sepia vignette, ink contours every 40 m, inked and hatched coasts, tracks and paths as dashes, pictograms
  for the places (towers, keeps, churches, houses), a compass rose and a ruled sepia border.
- **Not done**: terraced fields. Terraces would change the ground's height, which is the world's (sim) data, not render.
- Contract changes (optional members only): `PropKind` gains `milestone`, `shrine`, `fence_broken`, `hedgerow`,
  `field_wall`; `CoverKind` gains `clover`, `moss`, `reeds`, `outcrop`; `PlantSpec.cards`.
- Tests: `tests/assets/glbRegistry.test.ts`, `tests/assets/leafCards.test.ts`, `tests/render/roadside.test.ts`,
  `tests/ui/mapInk.test.ts`; `tests/render/groundCover.test.ts` updated (kits stay real blades; tall grass and flowers
  ≤ 36 triangles, the rest ≤ 28).

### Imported CC0 models: animals, weapons, props (asset pass, Dec 22 2026)

Quaternius' CC0 models (sources in `public/models/CREDITS.md`, 23 files, 2.9 MB) now stand in for the procedural animals,
the common weapons and shields, and five village props. They are drawn in the game's own way rather than as separate
animated figures, so every distance, animation, hitbox and camera hook is kept. Each model is read once, made lighter,
then re-fitted onto the game's own skeleton or size and drawn in the same single batch (one draw call for a crowd, one
instanced mesh per prop kind).

- **Loading** (`glbRegistry.ts`): the manifest lists the files. `preloadGlbModels()` fetches them all before the world
  is built (`src/app/session.ts`, at "Gathering the folk…"), and before the character and asset galleries build their
  scenes. Headless runs fetch nothing and keep the procedural pieces, as does any kind whose file is missing.
- **Reading and fitting** (`src/assets/glbRig.ts`): the model's mesh in its bind pose, with its colours, materials,
  joints and weights. A rigid piece hung on a bone (a stag's antlers) follows that bone. `warpToRig` places each
  bone's part onto a target bone segment. A leg is placed whole and its weight shared out by height, so knees bend where
  the game's knees are.
- **Simplifying** (`src/assets/glbSimplify.ts`): quadric edge collapse to a triangle budget. All budgets are in one table
  there (`BUDGETS`).
  - Corners are welded by place alone. Welding by place and material splits a shell into loose strips, which opened
    see-through gaps in the first version.
  - Material edges and open rims are lines that vertices may only slide along. The last triangle of any colour patch
    stays, which keeps the animals' eye glints.
  - A move that would drift more than 1.5% of the model's length is refused, so a model stays above its budget rather
    than break.
  - `tests/assets/glbShipped.test.ts` draws all 23 shipped models before and after, from many sides, and fails on holes,
    lost colours or a changed outline.
- **Animals** (`src/assets/animals/glbQuad.ts`): horse (bay; the white horse model for pale coats), ox (the Bull), cow,
  deer (the stag for adult males), wolf, fox, sheep and pig. The model's torso box is mapped onto the procedural barrel,
  its legs onto the leg bones, and its neck, head, ears and tail onto theirs. The coat colour replaces the model's main
  colour, but its light and dark patches are kept as shading. Gaits, grazing, lying, fighting and the saddle, reins and
  barding of the procedural horse are all unchanged. Goats, boars, dogs, cats, hares and birds stay procedural.
- **Weapons** (`src/assets/characters/human/glbItems.ts`): sword (the knight pack's), longsword, war axe, woodsman's
  axe, spear, round and heater shields.
  - `fitStatic` turns each model onto the procedural item it replaces: longest side along the shaft, guard or head at
    the same end, edge on the same side. Shields are matched to face out.
  - Budgets are 200–560 triangles, because every soldier carries a copy.
  - Every shield, imported or procedural, is drawn at `SHIELD_SCALE` (0.72, in `items.ts`): a round shield is 60 cm
    across and a heater 55 cm tall. At full size they hid most of the body.
  - These stay procedural: heraldic shields (their painted arms), bows (the string draws), the hero's finer gilded
    gear (tier 2 and up), the dagger and the scythe (the pack's are a notched fantasy cleaver and a short hook on a
    twisted stick).
- **Props** (`src/assets/props/glbProps.ts`): barrel, crate, sack pile, bench (with or without a back) and the cauldron's
  pot. They are written into the prop builder as plain triangles, so the photo-texture classes, snow, shadows and
  instancing all apply. Colours are lifted ×1.45 to match the game's woods. The cauldron keeps its fire, logs and smoke;
  the counted sack piles stay procedural. The compact yard versions use the same models (`decorInto`).
- **People stay procedural, a decision for you.**
  - The free tier of Modular Character Outfits – Fantasy holds only two fantasy outfits (Peasant and Ranger). They are
    headless, without hands or skin, made to sit on the 122 MB Universal Base Characters, T-posed, textured, and 8,500 to
    22,000 triangles each.
  - The showcase's modular men and women are mostly modern (dungarees, hard hats).
  - The knight pack's character has big-head (chibi) proportions.
  - A few model bodies would clash with everyone else and lose the role, culture, heraldry, armour and swinging cloaks
    and skirts that the procedural people carry.
- Where to source more (clothes, armour, houses, trees, animals), with licences: `docs/ASSET-SOURCES.md`.
- This departs from ARCHITECTURE §14 ("no external textures or models"), as asked. Deleting a file from the manifest
  brings that piece's procedural version back.
- Removed: `src/assets/glbActors.ts` (the near-camera animated model pool, now unused).
- Tests: `tests/assets/glbModels.test.ts` covers preloading headless, reading a skinned model and a hung piece, the
  simplifier's budget and outline, the animal fit (legs to the ground, rig bones, coat colour), the weapon fit and props
  with and without a model. `tests/assets/glbRegistry.test.ts` lost its pool and role tests with `glbActors.ts`.

### Outfits, flags and livery (Dec 22 2026)

Painted clothes and armour for everybody, half of them made here and half re-cut from open games; each place flies its lord's arms and
his men wear them. See docs/OUTFITS.md. The imported half is CC-BY-SA 3.0 and has to stay credited.

### Taking places, sieges, the road, gear and the longer beginning (Dec 22 2026)

The owner's long request, by where it is described:

| asked for | where |
|---|---|
| A place taken by beating most of its garrison, or its lord; flags change | docs/WAR.md §Taking a place |
| Castles with a great hall, a throne room, a kitchen | docs/INTERIORS.md §The royal castle |
| Campfires, cooking, raw food; travellers' camps; robbers | docs/ROADS.md §Camps |
| Patrols and perimeter guards who question or attack | docs/ROADS.md §Patrols and watchmen |
| Mercenaries from a tavern, called by horn | docs/HERO.md §Men for hire |
| Volleys, sorties, the ram, the siege camp, retreat | docs/WAR.md §What happens at the walls, §Falling back to the camp |
| Relief of a city, the king in his throne room | docs/WAR.md §Sent to the relief, §The king in his hall |
| Shields that throw a blade back, a blow that breaks them, a jab | docs/WAR.md §Sword and shield |
| What each city makes, Balgor's shields, levels of places, men and beasts | docs/HERO.md §What each place makes, §Fit for the task |
| Wooden sword, armoury, tavern, cooking, two kinds of horse, treaties | docs/STORY.md, docs/HERO.md §Your horse, §Treaties |

Found and put right while looking at it in the running game:

- Walls of towns had gaps one could walk through, and people walked into shut gates. See docs/ROADS.md §The levy at the gates.
- The men drawn from a big host were sometimes all of one kind, so that only one side had archers.
- A road patrol of a foreign lord wished the player a good day instead of stopping him.
- The guards of a throne room were out about their day when the king was attacked, and the player vanished after losing there.
- Anybody called out by a mission could be there twice after a sleep or a journey: once where he was called and once from his own day (`resync`, `src/agents/zone.ts`).
- The king's small children sat on the thrones and stayed there through the fight.
- Relief riders were drawn standing inside their horses, and joined the fight from hundreds of metres away.
- The ground floor of every kind of house flickered.
- The banner with the name of a place came up in the middle of a storm.

**Old saves** keep their world: the royal castles and the name Balgor come only with a new game. A tale already begun goes on from its chapter;
it does not go back for the new ones.

**First guesses, to be tuned by playing:** the prices and speeds of the horses, what treaties pay, how often the watch asks, how much a
shield stands, and how often something happens in a storm.

### Dungeons, great cities, a way of fighting for each weapon (Dec 23 2026)

| asked for | where |
|---|---|
| Prisons under the big castles; those you free become your soldiers | docs/INTERIORS.md §Below |
| Overpowered on the road, imprisoned; out by talk, tricks and violence, with your gear | docs/INTERIORS.md §Taken; docs/STORY.md, The Sunken Lane |
| Several big cities, on the water, in a mountain, on the plain; many villages | docs/WAR.md §The great cities |
| Dodge, big hit, jab, deflecting, combos, looser movement | docs/WAR.md §Every weapon its own way |
| Each weapon with its own mechanics and speed | the same |
| Raiding an armoury for a new weapon | docs/WAR.md §Their armoury, docs/HERO.md §Armouries |
| The keys to the inner walls | docs/WAR.md §The keys of the inner gate |
| Up a sewer into the city, and the gates opened from inside | docs/WAR.md §By the drain |

**Packages.** None was added. The fighting movements are data from three free CC0 animation libraries (credits: `src/assets/characters/human/MOTIONS.md`), fitted to the game's own figures.

**Keys that changed.** W and a click is the next blow of the chain (it used to be an overhead blow; hold the button for the big one). S and a click still cuts low.

**Old saves** keep their world, so the new cities and the extra villages need a new game. Dungeons, sewers, the way of fighting and the new errands work in an old
one, wherever the place has a castle or a city wall.

**First guesses, to be tuned by playing:** how fast keepers notice you, the odds of each trick in the cell, how many men come to the gate, what the keys cost.

### Smoother, fairer, busier: the pass of Dec 23 2026

| asked for | where |
|---|---|
| Smoother, by Rust or otherwise | docs/BROWSER-ENGINE.md §Frame budget |
| No flashing on what you look at | a steady outline (`src/render/feedback/hover.ts`) |
| Quick menu for weapons, healing, food | docs/HERO.md §Quick menu |
| Raw meat for the first errand | the story gives it into your bag before it asks you to cook |
| Berries off the bushes; something in a carriage | docs/ROADS.md §What grows and what runs, docs/HERO.md §Searching the fallen |
| Better dodges; which weapon follows a dodge, which a shield | docs/WAR.md §Slip or guard |
| Swords and shields that break from hitting | docs/HERO.md §Wear |
| Searching people, cutting up animals, stuff for the smith | docs/HERO.md §Searching the fallen, §Made to order |
| No bar with the weapon out; keys you can bind; few keys, none twice | docs/HERO.md §Keys |
| Other callings' weapons, weaker | docs/HERO.md §Side arms |
| Fire arrows, for enemies too; torches in castles, villages, cities | docs/HERO.md §Fire and light |
| Camp fires gone after a day | docs/ROADS.md §Camps |
| Stalls in villages, good arms in cities, chests | docs/ROADS.md §Stalls, §Chests |
| What you do to one, the whole place holds against you | docs/ROADS.md §What a place thinks of you |
| Men for a week or for good, stay or follow, pigeons | docs/HERO.md §Your men |
| Battle mode with a report | docs/WAR.md §Battle mode |
| Burning, and rebuilding in stages if there is money | docs/WAR.md §Fire and rebuilding |
| Kings taking places, and hunting you | docs/WAR.md §The tide of war |

**First guesses, to be tuned by playing:** how long a blade lasts, what is in a purse or a chest, what a man costs for good, how often a king takes a place, how many riders he sends.

### Your own trade, real work, and what gives way: the second pass of Dec 23 2026

| asked for | where |
|---|---|
| An archer's duels and first training are shooting | docs/STORY.md §By calling |
| How to call your horse, on a key of its own | X whistles; the intro card and the first hint say so (docs/HERO.md §Your horse) |
| Men who struck the air strike dummies, or each other's shields | docs/WORKSHOPS.md §Yards |
| Smiths at the anvil, metal poured into moulds | docs/WORKSHOPS.md §Yards (steel is forged; bronze and pewter fittings are what is cast) |
| Raking the fields; patrols in the saddle as well as on foot | docs/WORKSHOPS.md §Yards |
| Building as projects of a town, by stages; a watchtower with archers | docs/WORKSHOPS.md §Works, §Towers |
| Burnt houses, towers and battered walls that come down, and the people on them | docs/WORKSHOPS.md §What gives way, docs/WAR.md §What gives way |
| A felled tree that lands on somebody | docs/WORKSHOPS.md §What gives way |
| Oxen at the plough (asked for after the rest) | docs/WORKSHOPS.md §The plough team |
| Neighbouring cases | docs/WORKSHOPS.md §Fire, §When it goes wrong, §In the street; the mine in docs/WAR.md §What happens at the walls |

**Contracts, all additive.** `services.mishaps` (`MishapsApi`); `CombatApi.knock?`, `setButts?`, `shootButt?`, `pullArrows?` with `StrawButt` and `StrawArrow`; `HappeningsApi.quench?`,
`mend?`; `ZoneAgent.order?`, `ZoneApi.frighten?`, `main?` on a `goto` order and `yaw?` on a `perform`; `SimView.falls?` and `FallView`; events `noise` and `treeFelled`; the building kind `watchtower`;
`KEYMAP.input.whistle`; the sounds `whistle`, `creak`, `crash`, `splash`; new work animations, held things and yard props.
For the plough team: `SimView.ploughing?` with `PloughingView`; the kinds `plough` and `yoke` of `SiegeWorkDrawItem` and its `tilt?`, `turn?`, `dip?`, `reach?`; `EconomyApi.ploughing?` with `PloughDay`; `ZoneApi.ploughStand?`; the animations `work_plough` and `work_goad`, the held `goad`, the effect `clods`.

**First guesses, to be tuned by playing:** how often work goes wrong, how many look up in time, how much water a fire takes, how long a wall holds against a ram, when a mine is ready.

**Not done.** A man under a falling thing is hurt by one number, not by where it strikes. Far from you nothing of this is acted out: only its result is reckoned.

### Getting away, stones, dealing with people, fire, and a castle to storm (Dec 24 2026)

| asked for | where |
|---|---|
| Ride away from robbers instead of being held by them | docs/ROADS.md §Riding away |
| Rocks and boulders over the whole map | `stones`, `src/world/scatter.ts`: crags, slabs, great single boulders and field stones, thick on high and steep ground and thin on ploughland |
| People who buy, pay and barter; goods rare or common by region | docs/ECONOMY.md §Trading with people, §Regions |
| A torch from the start, and setting a house or tower alight | docs/HERO.md §Fire and light |
| A game to load: a soldier in a great assault on a castle | docs/WAR.md §The castle assault, ready to play; docs/PLAYING.md §Load Game |

**Found on the way and mended.** In every storm men used to push against walls for ever instead of going round by the gate; of a large host only sixty ever
fought; leaving a storm and coming back settled it by a dice roll; villagers went on about lost mares in the middle of a battle.

**Contracts, all additive.** `FightResult.escaped`; the player's `pace()`; the scatter kinds `crag` and `slab`; `MarketLine.plenty`, `want`, `why`, `need`; `EconomyApi.folk?`, `district?`;
`SocialHooks.offerHook?`; `EconSave.folk?`; `HeroSave.torches?`; `UiHost.loadGames?`, `loadGame?` with `LoadEntry`; `WarEngageOpts.reserves?`, `fielded?`; `BattleRec.whole?`; the military `takeUp?`;
`IdbSaveStore(name)`; `PlaqueInput.fighting?`.

**First guesses, to be tuned by playing:** how hard the assault is, how deep people's purses are, how far apart the prices of two districts lie.

### The assault, second pass (Dec 24 2026)

What changed for the player: docs/WAR.md §From the camp to the wall, docs/CLARITY.md §Hints that go away, docs/BROWSER-ENGINE.md §Third look.

Contract additions, all optional: `CombatApi.mustering?()`, `MilitaryApi.stormNow?(army, muster?)`, `SiegeSetup.muster?`, `SiegeStatus.muster?`, the event `stormBegun`, the sound `trumpet`.

### Stairs, locks, levels, signs, and a real-looking land (Dec 25 2026)

| Asked for | Where it is described |
|---|---|
| Broad stairs up the walls, ladders | docs/INTERIORS.md §Stairs and ladders of the walls |
| Locked doors and picking them | docs/INTERIORS.md §Locks |
| A slower climb, and what each level opens; a limit on companions | docs/HERO.md §What a level opens |
| Signposts that point somewhere | docs/ROADS.md §Signposts |
| The trail to the task; the mouse strikes and no longer walks | docs/CLARITY.md §The way to go, §5 |
| Ground, grass, leaves, bricks, ivy, varied houses | docs/ART.md §0 |
| Castles after the great ones | docs/WAR.md §Walls within walls |

**Contracts.** Added, all optional: `ActionOption.along?` with `ClimbPath`; `NavApi.ladderFoot?`, `onLadder?`; `SimView.lead?()` with `LeadView`; `PlayerApi.setLeading?`, `drawToStrike?`;
settings `trail`, `realisticDefault?`; `BuildingAsset.ivy?`; `WorldGenOptions.concentric?`. **Removed**: the optional `PlayerApi.pointerClick`, with click-to-walk.

**Not done:** moats (water before a wall would stop the ram and the ladders as the storm now works).

## Flagged: hard, partly done, or needs a decision from you

1. **Art.** The look is procedural low-poly, built in code; since Dec 22 the animals, common weapons and five props come from CC0 models (above), while people and buildings are still built in code. The sharpening pass and render scale help edges. Crisp, detailed characters, buildings and horses would need either authored 3D assets (a big asset pipeline) or a much more detailed procedural kit. This is the single biggest gap from "sharper graphics", and code alone won't close it.
2. **Animation of the new played tasks.**
   - Mounting is played as a timed swing, but the body still uses the existing mount clip once you are up. There is no visible foot-in-stirrup pose during the swing.
   - Grinding uses the stirring animation with a sword in hand.
   - Good clips for these need a proper animation rig.
3. **NPCs don't drink.** Thirst is the player's need only. NPC households drink macro-style through ale in their stores. NPC workers already take a packed noon meal in the field; they don't yet go home or slack visibly when no meal is sent. That consequence is applied to the numbers (opinion, crop care), not shown on screen.
4. **Imports are a first cut.**
   - Prices are a guess from the nearest market plus carriage.
   - Settlers move into an empty cottage if one is still empty when they arrive. Locals who marry can take an empty cottage first; if that happens, the newcomers squeeze in with neighbours. No cottage is reserved for them.
   - Men-at-arms are still raised on the ruler's Military page, not here.
5. **How brutal raids are.**
   - Bandits now carry people off, and the numbers are by difficulty (see above). Army raids already took prisoners through the military module.
   - Not done: a raid that strips a holding bare. People who are sold off are recorded as dying of an "unknown" cause, because there is no "lost abroad" cause of death yet.
   - If you are caught smuggling where no law module runs, you are beaten instead of taken.
6. **Permanent death is a big change in feel.** Before, the character you played could not die from a blow or a fever. Now they can on every difficulty except squire. If that turns out too harsh, a middle ground is one close call per character on knight.
7. **The audit of every person type was not exhaustive.** I went through the lord (he had no duties, so he got the matters above), household heads, men of arms (the blade), and the war loop (charges, morale shock). Clergy, craft guilds, the market chain and siege play were not reworked in this pass.
8. **Thirst balance is a first guess.** On a hot day, a player who works through noon without drinking gets close to parched by late afternoon. Tune `THIRST_PER_HOUR` in `sim/economy/needs.ts` if that feels too much.
9. **Combo feel.** The chain was checked in the game, but only at about 10 fps in the browser pane: three taps of J gave the
   forehand, backhand and finisher in turn. Worth a feel check at full speed: whether the half-second window is generous
   enough now that early clicks are kept, and whether the finisher's +20% is right.

## Tests

- After the dungeons, the great cities and the ways of fighting (Dec 23): 2,453 passed, 4 skipped, none failed; the build is clean.
  - New: `tests/sim/hero/{below,inside,down,rearm}.test.ts`, `tests/render/cameraBelow.test.ts`, and cases added to the combat, world and story tests.
  - Looked at in the running game through the debug hooks: taken, the gaoler, the guardroom, freeing prisoners, out by the stair, the sewer and its people,
    the fight at the gate, the bar lifted and the city taken, the armoury raid, the captain at the inner gate, and one city each on the water, in the mountain and on the plain.
  - Faults found by looking, and mended: the camera going through walls and into the hero's face underground; walls cut away there; prisoners and the captive
    hero in armour; a gaoler (and later his replacement) whom bare hands could not beat; a beaten hero who lay on the ground for good; a cell door still
    open behind a man just locked in; the captain of the watch drafted into the king's guard, keys and all; guards who "came" to an armoury from the far side
    of the city; no way to use a weapon taken in the middle of a fight; a mouth of the drain with half a front;
    a hero carried off to the dungeon from among his own men, who were still standing.
  - In that check of the city's fall the watch and part of the garrison were thinned by a debug hook, so how hard it is for a player is not measured. Nor is
    smoothness at full frame rate.

- After the open road, the new story and the fewer buttons (Dec 19): 2,253 passed, 4 skipped, none failed. The whole tale was also
  played through in the running game, from the yard to the crown, with scripted keys.
  - New: `tests/sim/wilds.test.ts`, `tests/combat/freestrike.test.ts`, `tests/combat/bout.test.ts`, `tests/combat/openGate.test.ts`,
    `tests/app/heroHost.test.ts`, `tests/sim/needed.test.ts`, and cases added to the story, watch, controller and clock tests.
  - Smoothness at full frame rate was not measured: the game was driven in a hidden browser pane, which draws no frames by itself.

- After the owner's pass (keys, stable, big map, smoothing), merged with the browser engine from the main branch: 2,204
  passed, 4 skipped, none failed. Played in the merged game through the debug hooks: turning with the keys, hiring, mounting
  and riding a livery horse, the corner clock and minimap, and the big map near and far. Smoothness at full frame rate was
  not measured.

- After the fall, gear, combos, HUD and shading pass: 2,193 passed, 4 skipped, 3 failed. All three failures were 30-second
  timeouts in long world simulations run beside the whole suite (`prices.test.ts` "prices over a hundred years",
  `disasters.test.ts` "happenings scale with the difficulty tier", `news.test.ts` "counts a year as it rolls"). Each passes
  on its own; the price test takes 7.4 s alone.
  - New: `tests/sim/hero/fall.test.ts` (8) and `tests/combat/combo.test.ts` (9, one of them the early click kept).
  - Changed: `tests/sim/hero/story.test.ts` (27 chapters, 20 side quests, the old-save chapter mapping).
  - Combat, player and app tests after the last input change: 323 passed.

- After the hero's war pass: 2,164 passed, 4 skipped, none failed. New: `tests/sim/hero/campaign.test.ts` and
  `tests/combat/parts.test.ts`. Changed: `tests/combat/fight.test.ts` (the armour comparison runs over 20 matches, since
  wounds now vary more), and `tests/combat/foot.test.ts` (the cadence dummy has more endurance, so a lucky heart thrust
  can't end the count early).

- New tests:
  - `tests/sim/objectives/charge.test.ts`: fields, neglect, noon meal, blade, new land and petitions.
  - `tests/sim/economy/edge-thirst-sowing.test.ts`
  - `tests/combat/charge.test.ts`
  - The swing-up test in `tests/player/controller.test.ts`
  - `tests/sim/raids/raids.test.ts`: carried off, ransom, sold off, hired smugglers, bribe and smuggling in person, caught and taken, goods by cart, settlers and craftsmen, hired hand
  - `tests/ui/imports.test.ts`
- Tests updated for the intended changes:
  - Setting defaults
  - The need list
  - Mounting (now played through `mountUp` in `tests/player/fakes.ts`)
  - Sparing (squire only)
- Full suite: 2,123 passed. One 100-year price test timed out under load during the full run; it passes alone in 5.6 s.
- After raids and imports: 2,137 passed and 1 failed. The failure was the help page, which must list every key; it now lists the new apostrophe key. That test, plus the law, raid and screen tests, then passed on their own (117).
