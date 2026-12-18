# Millennia

Play a knight, archer or thief in a simulated medieval world. Choose **Story** to follow
[From Spear to Crown](docs/STORY.md), or **Open World** to set your own course. Both share
[Hero progression](docs/HERO.md), settlements, trade, politics and combat.

The browser build uses TypeScript, Three.js and a dependency-free Rust engine compiled to
WebAssembly. The title image and hero portraits load independently from the 3D game. Terrain,
buildings and characters use procedural geometry with tiered materials. See the
[browser engine specification](docs/BROWSER-ENGINE.md) for budgets, builds and benchmarks.

![A village at midday](docs/game/village.png)

## Run it

```bash
npm install
npm run dev            # open the printed URL, normally http://localhost:5173/
```

```bash
npm run build          # type-check and make a production build in dist/
npm run preview        # serve the build
```

**New Game** opens the hero, difficulty and campaign choices. **Continue** appears when a
campaign is saved in this browser on this site. For an older integrated GPU, try **Settings → Low**
with **Adaptive resolution** enabled. The game requires WebGL2. Text and HUD resolution stay
independent of the 3D canvas.

## How it plays

Press **U** for Hero. Follow the story, equip gear, upgrade skills and take on tasks. The class,
weapon poses, skill paths, death penalties and attack chains are described in [Hero](docs/HERO.md).

### World systems and legacy starts

The rest of this guide also describes earlier dynasty and lord campaigns, available through
existing saves or developer modes. Some actions and hotkeys depend on your campaign and rank.

In a lord campaign you start as **the lord of a manor** in your own hall, holding the fields, purse and men of your
lands. Rule from the first morning in **the ruler's seat (U)**: name the crop of each field's next sowing, send your
serfs' week-work to building, set capable men to research, raise and knight soldiers, and give your steward standing
trade orders. At the same time you are one person to make strong: train at the yard and the butts, ride, and fight
with your own sword. Under *Men & arms*, **Fight as him** puts you in one of your knights' place to fight on your
behalf (U again brings you back to your lord), and any man of arms can be **challenged to a duel** to the yield from the
action wheel: honourable, no crime, and renown for the victor. You may live as anyone else at any time, and the House
goes on after you.

**Go inside** any home, the lord's hall, the church, a workshop, an inn or a barn (the action on its door): the room is
drawn with its hearth and furniture and the people of the house at the table; W A S D walks about it, E talks to the one
you face, and out through the door you are back in the street. **People (V)** lists everyone of your town, ruler and
knights included, with *Live as* on each. **Build mode (B)** changes anything in your lands: grow your seat into a castle
stage by stage, place new buildings (a green ghost fits, a red one says why), click any building to enlarge, repair or
pull it down. Tasks train the skill of their work (farming, a craft, fighting, learning); anyone may win a knight's spurs
on merit; and the character you play, struck down, lives gravely hurt and recovers (Recuperate takes them to bed).

Tasks are given **in person**: a gold **!** over someone's head means they have something for you; walk up and speak
to them to take it up. Gilded **wings** over someone mean a task can be finished with them. The screen starts clear:
the task card, hints, the clock card, the minimap, notices and messages all start folded to a line or a count (urgent
notices still show); the arrow on each unfolds it, and the game remembers.

You walk the village in **first person**: the mouse (or trackpad) turns the view, no button held, and the crosshair
names the person, door, strip or tree you look at and what **E** does there (hold **E** for every option). **Alt**
(**Option** on a Mac) frees the cursor to point and click at the world and the buttons; the mouse wheel steps out to a view
over your shoulder, farther out, and the map. What you are meant to be doing is written in the
top left corner (the *tracker*), shown by a gold marker in the world, the compass ribbon and the minimap; **Y** asks
"what now?" and **O** opens the journal. A day lasts thirty minutes, a season four days, a year sixteen: speed it up with
**2** and **3** while you wait, slow down when you work or fight. When you sleep, the day is written up.

![Tracker, compass, minimap and the tooltip that follows the cursor](docs/game/clarity-hover-person.png)

| Key / mouse | Action |
|---|---|
| **W A S D**, **Shift**, **X**, **Space** | Move, sprint, slow walk, dodge roll |
| **Mouse**, **Alt** / **Option** | The mouse looks (the first click takes it); Alt frees the cursor to point and click (a click walks to the thing and does its default action); Alt again takes the mouse back. **Esc** frees it too |
| **Wheel** | First person, over the shoulder, farther out, the map |
| **E** (tap / hold) | The default action on what is under the crosshair / the action wheel |
| **G** | Draw or put away your weapon; looking, with it drawn: left strikes, right guards, bow: draw and aim along the crosshair |
| **F**, **Q** | Mount a horse, stop the work in hand |
| **1 2 3**, **P** | Speed 1×, 3×, 8×; pause |
| **Y**, **O**, **N** | What now? card, the journal (tasks, today, people, places), minimap on or off |
| **Tab I H J M L Z** | Character, inventory, family and House, ledger, map and travel, chronicle, sleep or wait |
| **V**, **B** | People of your town (live as anyone); build mode |
| **U** | The ruler's seat: fields and labour, research, men and arms (fight as one of your knights), trade orders, rivals and news |
| **R F2 T K C** | Requests and news, wounds, House techniques, realm and politics, command and army |
| **F1**, **Esc** | Help and controls; Esc leaves mouse-look, else closes a page, else the pause menu |

The same list, and how to play, is in the game (**F1** or the pause menu) and in [docs/PLAYING.md](docs/PLAYING.md). In
your first minutes a scene-setting card and a short tour of home, strip and church lead into a first day of tasks
(meet your family, fetch water, help on the strip, sleep at home), and a few small hint cards teach the controls; they
can be dismissed or switched off in the settings. The old scheme (the mouse always turns the camera) is the setting
*Always use mouse-look*.

### What is in it

- **A living continent.** Kingdoms, counties, towns, villages, castles and abbeys on generated terrain; more than ten
  thousand people with families, trades, moods and memories; markets with real prices; seasons, weather, harvests,
  famine and plague. Only people near you are drawn in detail; the rest live by the simulation's own rules.
- **A life.** Stats and skills that grow by practice, perks, careers (farmer, craftsman, merchant, priest, soldier, knight,
  outlaw, noble…), marriage and children, property, dues and rank, and a family tree that is your lives' continuity.
- **Combat and wounds.** Melee with weapons, shields and armour, bows, crossbows and lances; blows leave wounds that
  bleed and mend (or fester); nobles yield and are ransomed.
- **War and politics.** Lords raise levies; armies muster, march, besiege castles and raid villages; Houses form
  alliances, press claims, make peace; elections fill the posts of a town; peasants rebel.
- **Techniques and events.** What a House knows (ploughs, mills, schools, longbows, trebuchets) lives in its people and
  can be learned, taught and lost. Villagers ask favours; fires, fairs, plague and outlaws come and go.

| | |
|---|---|
| ![Fighting: the HUD in a fight](docs/game/fight.png) | ![The reticle with a drawn bow](docs/game/bow-aim.png) |
| Melee: stance chip, blood bar, red flash on a blow | Bow: the reticle's ring closes as the string comes back |
| ![The command page](docs/game/command.png) | ![Realm and politics](docs/game/politics.png) |
| Command and army, with the levy call | Realm and politics |
| ![A notice](docs/game/notice-request.png) | ![House techniques](docs/game/techs.png) |
| Notices open the right page (Enter) | The House tree |

## Developer modes

Choose the entry with `?mode=` on the URL (default `game`):

| `?mode=` | What it is |
|---|---|
| `game` | the game. Extras: `autostart=1`, `seed=abc`, `difficulty=squire\|knight\|lord\|king`, `quality=`, `time=0..1`, `season=0..3`, `debug=1` (frame and system timings), `shots=1` (hooks for tools), `hud=1`, `devzone=1` |
| `world` | fly over a generated continent (renderer) |
| `gallery` | every building, plant, crop, prop and effect |
| `chars` | characters, horses, animals and all their animations |
| `village` | a single settlement living its day (agents, routines, animals) |
| `ui` | every screen and panel of the UI with mock data |

## Tools

Headless Node tools run with `npx tsx tools/<name>.ts`; browser tools use Playwright with the preinstalled
Chromium (software GL, so they are slow) and write screenshots under `docs/`.

| Tool | Purpose |
|---|---|
| `npm run bench:browser` | Playwright frame samples, phase timings and rendering workload. See [measurement instructions](docs/BROWSER-ENGINE.md). |
| `tools/fullsim.ts --years 30` | the whole simulation (every module, real continent): population, food, wars, battles, sieges, raids, happenings, slowest systems |
| `tools/headless.ts` | macro life only: demographics over N years (`npm run sim`) |
| `tools/econ.ts --preset real` | economy report: prices, prosperity, hunger |
| `tools/pacing.ts` | how often something turns up for the player (SPEC §21) |
| `tools/politics.ts` | wars, changes of power and politics' cost per year |
| `tools/worldmap.ts` | renders a continent to PNG |
| `node tools/game-shots.mjs` | screenshots of the real game (village, street, prompt, map, travel, fights, panels…) into `docs/game/` |
| `node tools/game-clarity-shots.mjs` | screenshots of the clarity pass (tracker, compass, minimap, "What now?", banner, cursor tooltips, journal, day summary, intro and tour) into `docs/game/clarity-*.png`; `--size=1920x1080`, `--real` for the real objectives module |
| `node tools/game-flow.mjs` | clicks and types through a whole session (run start, hotkeys, pages, notices, a journey, death, save and continue) and checks what the game reports |
| `tools/render-shots.mjs`, `gallery-shots.mjs`, `chars-shots.mjs`, `village-shots.mjs`, `ui-shots.mjs`, `combat-shots.mjs`, `military-shots.mjs`, `politics-shots.mjs`, `advancement-shots.mjs` | per-module screenshot sets |

## Tests

```bash
npm run typecheck      # tsc --noEmit
npm test               # vitest: unit and integration suites for every module (tests/ mirrors src/)
npm run test:perf      # timing budgets (run alone, they are sensitive to machine load)
npm run test:long      # long demographic runs (SIM_LONG=1)
```

Determinism is a rule: the simulation draws every random number from named streams of the run's seed, so the same seed
and the same inputs give the same world, and a save round trip is hash-identical (tested).

## Architecture map

```
src/core/      shared contracts and utilities: math, rng, noise, time, events, domain types, the view model
src/content/   data tables (JSON): goods, recipes, buildings, careers, perks, techs, happenings, dialogue
src/world/     continent generation (terrain, rivers, kingdoms, roads, settlements); static per seed
src/sim/       the simulation, no DOM and no three: state, clock, population, life, careers, money, save
  economy/       farming, crafts, markets, prices, jobs, dues, holdings, needs
  social/        opinions, conversation, courtship, news, speech
  politics/      Houses, titles, diplomacy, wars, offices and elections, management, unrest
  military/      forces, levies, armies, battles, sieges, raids, ransom, the player's career in arms
  advancement/   techniques that live in people, learning, loss
  happenings/    events, disasters, requests, festivals
src/agents/    the detail zone near the player: navigation, routines, steering, animals
src/combat/    melee, archery, wounds, the player's fighting port, NPC fight AI
src/player/    possession of a character: movement, interaction, riding, map travel, encounters
src/assets/    procedural models and materials: buildings, characters, animals, vegetation, props
src/render/    the Three.js renderer: terrain streaming, water, sky, lighting, vegetation, cameras
src/ui/        the DOM UI: HUD, panels, menus, notices, the first-minutes guide
src/app/       bootstrap, main loop, input, saving, the run session
tools/         headless tools and screenshot scripts          tests/   vitest suites mirroring src/
docs/          design and module docs, screenshots
```

Where to read next:

- [docs/SPEC.md](docs/SPEC.md): what the game is (pillars, systems, controls).
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how it is built (contracts, module plug-in rules, budgets).
- [docs/PLAYING.md](docs/PLAYING.md): playing, controls, the screen, fighting, war and politics.
- Module notes: [docs/ECONOMY.md](docs/ECONOMY.md), [docs/SOCIAL.md](docs/SOCIAL.md), [docs/AGENTS.md](docs/AGENTS.md),
  [docs/ART.md](docs/ART.md), `src/sim/politics/README.md`, and the folders under `docs/` (`combat`, `military`,
  `advancement`, `render`, `ui`…) for module screenshots.
