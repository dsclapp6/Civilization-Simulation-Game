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

## Flagged: hard, partly done, or needs a decision from you

1. **Art.** The look is procedural low-poly, built in code with no models. The sharpening pass and render scale help edges. Crisp, detailed characters, buildings and horses would need either authored 3D assets (a big asset pipeline) or a much more detailed procedural kit. This is the single biggest gap from "sharper graphics", and code alone won't close it.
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
