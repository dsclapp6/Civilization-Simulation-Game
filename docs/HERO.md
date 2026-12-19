# The hero pass (December 2026)

A new kind of run: you are one fighting man in a lord's service and you advance yourself. You do not build, manage a
household or live as anyone else. New run now goes straight to the class choice (Records and Scenario are gone from the
menu): pick a class and a difficulty, and whether to play it with the story.

**The story.** "From Spear to Crown" runs through the hero run unless you choose "Open world only": thirty-nine chapters in
seven acts, from a trainee in your lord's yard to the leader of a host who takes the realm, with thirty-one side quests from
myth and history. It is the first tab of the Hero page. See docs/STORY.md, and docs/STORY-SCRIPT.md for the full script.

**The open road.** Running, riding, hunting, the traffic of the roads, what a place thinks of you and the levy at the gates are in
docs/ROADS.md.

## Classes

| Class  | Kit at the start | Class skill (Q) | Peak paths (one peak only) |
|--------|------------------|-----------------|----------------------------|
| Knight | arming sword, round shield, gambeson, nasal helm, riding boots | Shield Bash | Templar, Dark Knight, Warlord |
| Archer | hunting bow, quiver (40 arrows), jack, archer's hood, forest boots | Volley | Marksman, Volley, Ranger |
| Thief  | dagger, parrying dagger, dark doublet, cowl, soft boots | Melt Away (stealth, then a backstab) | Assassin, Shadow, Duelist |

Each path's peak gives a second skill on **V** (Holy Light, Soul Rend, War Cry; Piercing Shot, Arrow Storm, Hunter's Mark;
Death Mark, Smoke Bomb, Flurry). The tree is a shared trunk plus three paths of six tiers. Tiers 3, 4, 5 (Mastery) and 6
(Crown) open at levels 12, 20, 28 and 35. Once you climb one path's peak the other two peaks are closed, and Mastery and
Crown exist only on the path of your peak. A priest at an abbey or church can unlearn the tree for 20d a level. Books of
arms from a bazaar give extra skill points (below).

## Levels, money, upgrades

- Levels 1 to 40. You get xp from kills (more for foes above your level), odd jobs, missions, abbey tasks and great tasks.
  A task's xp is capped at your level + 2, so a letter carried at level 1 does not jump you five levels.
- Every level: one skill point, more health and stamina, full health.
- Money buys upgrades in any settlement (Hero page, U): Vigour, Second Wind, Lean Living (hunger and thirst come slower),
  Physician's Care, A Bigger Pack, Haggling, Fleet Foot, Hawk's Eye, Iron Skin, Studies.

## Items

- Five rarities: common, uncommon, rare, legendary, mythic. Every item has a level (1 to 40); its stats scale with level and
  rarity. You can wear an item up to your level + 3.
- The catalogue is generated from families, materials and makers: several hundred weapons and several hundred armour pieces
  per class, plus rings, amulets and cloaks for anyone.
- **Mythic** pieces are Arthurian relics (Excalibur, Clarent, Arondight, Rhongomyniad, Pridwen, the Helm of Uther, Failnaught, the Quiver of Avalon…). They never drop
  from kills, chests or armouries: only from a mythic cache (a ruined chapel on a summit, heavily guarded) or a great task.
  Each relic exists once per run.
- **Drops.** Every foe has a chance to drop a piece: an outlaw 14%, a levy 12%, an archer 16%, a man-at-arms 30%, a knight
  55%, a captain 75%. Better foes drop rarer pieces, and they also carry coin. Wolves, boars and deer give hides and meat.
  The Hero tab lists them ("What foes carry"). Haggling raises your luck a little.
- At a smithy you can reforge a piece up to your level + 3. Anywhere you can salvage a piece for 30% of its value. In a
  settlement you can sell (75% without a market). Mythic pieces cannot be sold.

## The map

- **Area levels.** Danger rises with distance from your home (level 40 at about 12 km) and with height. The nearest outlaw
  camps are level 2 to 4.
- **Sites** (70 or so per world): outlaw camps, guarded chests on summits, mythic caches. Their guards are raised when you
  come within 110 m and engage at 30 m (less if you sneak or walk). Clear them for xp and loot.
- **Highland villages**: four or five villages per world on broad, level mountain tops (`Settlement.highland`). They come
  with new games only (the world option `highland`, saved with the game), so a save made before keeps its world.

## War and lands

- **Your lord's garrison** starts at 40 men (spearmen, archers and a few men-at-arms). Every 2 days a lad of the place who
  has come of age takes up the spear, up to 90.
- **Counsel your lord** (Hero page, War tab): name a place and he marches on it, you riding with his host. It costs renown
  (12, then 4 more for every place taken), and he hears you from level 3. One war at a time.
- **The first two attacks go to villages and hamlets**, the nearest first, so they are easier. After that towns and cities
  within 7 km are on the list too.
- **From the third place taken, it is yours.** The lord gives you its manor (you hold it under him) and it pays you rents
  every day: about 17½d a week for every 100 people living there.
- **Hire men at a tavern** (E on a tavern or alehouse):
  - a spearman: 2s 6d, then 6d a week (from level 6);
  - an archer: 4s, then 9d a week (from level 8);
  - a man-at-arms: 7s 6d, then 16d a week (from level 12).
  Once you hold a place, any of them will sign on whatever your level. You can keep 4 men, plus 1 for every 4 levels and
  4 for every place you hold (24 at most). They follow you and fight beside you. Their wages come out of your purse every
  day, and if you can't pay, they leave.

## Service

- **Your lord** (E on him): one mission a day: carry a letter, ride to a place, clear a camp, join a march, take a place.
  Ask him for leave (8 days) before you leave his lands. Without leave you are a deserter, and his men attack you when you
  come back.
- **Swear to another lord** once your renown is at least 10 + 2 × your level.
- **Villagers** pay for a bout of work (40 s): coin and bread.
- **Townsfolk's troubles** (58 kinds). About one person in seven has a trouble of their own each day, and when you walk
  past they call it out. Kinds of trouble:
  - Rescue: a child who ran off into the wolf wood, a woodcutter or a lost old man. They follow you home.
  - Recovery: stolen cattle, sheep or a horse; a stolen purse or a ring.
  - Finding: a lost hawk, a swarm of bees, an axe in the wood.
  - Hunting: a great boar, an old grey wolf, a pack that is killing the sheep.
  - Escort: a merchant, a bride or a healer to the next town, with outlaws waiting halfway.
  - Defence: a farm against raiders at dusk.
  The threat is real outlaws, wolves or boars at the spot. Pay and xp rise with the danger.
- **Bazaars** in every market or smithy building (E, "Browse the bazaar"). A village has 5 pieces, a town 9, a city 14,
  with rarer pieces in bigger places. The stock changes every week. **Books of arms** each give one skill point: the first
  costs 60d and each one after costs 45% more, up to 12 books.
- **Abbeys** have their own tasks: fetch, deliver, clear rebels.
- **Sieges**: send supplies to your lord's besieging army (60/240/960d) or give to his scholars. When a place your side
  besieged falls, its armoury opens to you (a site with an armoury's loot).
- **Defeat** is not death: you wake at your lord's seat or the nearest abbey, 15% poorer.

## The price of a fall

When you are killed you do not lose the run, but a fall costs you (`recover` and `payForFall` in `src/sim/hero/index.ts`):

- **A fifth of your purse** (`FALL_PURSE`), gone with the men who stripped you.
- **A skill point.** A rank comes off your tree, and the ranks that add to your blows go first (attack, critical chance,
  critical damage: `isBlowNode`), then the higher tiers. Only the top taken node of a path can lose a rank, so nothing above
  it is left hanging, and a skill that gives an ability keeps its last rank. With no rank that can go, an unspent point is
  taken, else the next point you earn (`pointDebt`: the next level-up pays it instead of giving a point).
- You wake bandaged at your liege's hall or the nearest abbey, at a little under half health.

The Hero tab shows the last fall and the running count: "The price of a fall: 3 ranks lost; 1 point owed". The tree's
ranks can be bought back with the points of later levels. Tests: `tests/sim/hero/fall.test.ts`.

## Gear on the body

What you wear shows on your man, in the world and on the Gear tab (`src/sim/hero/visual.ts`):

- **The shield in hand is the shield on your back.** A kite shield is the long pointed kite, a heater has its sharp
  corners, a round shield is round. With the weapon put away it hangs on your back in the same shape.
- **Sheathed weapons are worn.** A sword or longsword sits in a scabbard at the left hip (locket, chape and frog), a dagger
  at the right hip, a mace, axe or hammer hangs from the belt, and a bow, crossbow or polearm goes across the back.
- **Rarity shows.** Rare and better pieces brighten the blade; legendary and mythic ones get gilt hilts, a gilt rim and boss
  on the shield and studs on its face. Cloaks, hoods and surcoats follow the worn pieces' colours.
- **The Gear tab has your man in 3D** beside the worn list: drag to turn him, the arrows turn him a step, and "Sheathe" /
  "Draw" shows him armed or with everything put away. It redraws the moment you equip something. (`src/render/portrait.ts`
  renders him in a small scene of his own with the main renderer and copies the pixels into the panel.)

## The world around you

- **Castle archers.** Within 85 m of the walls, towers and gatehouse of a place held against you (at war or feud with your
  lord, besieged by your side, or a lord whose service you broke), the garrison shoots at you and at a besieging host's men.
  Real arrows: a shield turns them, armour blunts them, moving makes them miss. (`src/combat/wallfire.ts`)
- **Conquest takes the know-how.** When a place falls to a siege, every technique its residents knew that the conquering
  House did not, the House now has, so its buildings' upgrades and bonuses open at once. (`src/sim/military/spoils.ts`)
- **Busier places.** Towns and cities trade every day, not only on market day: half the sellers keep their stalls, and some
  folk shop. Evenings: soldiers dice by the barracks, townsfolk stroll the square, neighbours gather on the green.
- **The livery stable.** Your home town keeps a public stable (built on your first steps if the town has none, on a spot the
  builders choose for your lord). Three horses stand tied at its rail day and night: **E** on one hires her for 8d for two
  days; **F** beside her puts you in the saddle. When the hire runs out she is the stable's again (you may finish the ride you are on).
  (`src/sim/hero/index.ts` `ensureLivery`, `src/agents/animals.ts` `liveryOf`, `src/player/controller.ts` `hireHorse`)

## Fighting

- **Where a blow lands.** Each of the six body regions is split into parts: for example skull, face, eye, jaw and neck for
  the head, and heart, lung, ribs, belly, shoulder and groin for the body; the limbs are split the same way. A part changes
  the damage and the wound:
  - A heart or neck hit can kill outright, and an artery bleeds fast.
  - A knee drops a man to one knee, and a hand blow can disarm.
  - A belly blow doubles a man over, and a skull or jaw blow stuns.
  - An eye blinds and breaks his nerve.
  Critical hits and backstabs find vital parts three times as often. Armour still has to be beaten first, and a shallow
  cut that only just got through does much less than a deep thrust.
- **Smarter foes.** Men no longer all swing at once:
  - At most two press you (three against another man). The rest circle just out of reach and wait for an opening.
  - A man steps back after his attack to let the next one in.
  - They punish an open guard, and circle a raised shield instead of hacking at it.
  - Hurt men hang back.
  - Wolves take turns as a pack.
- **The dead stay dead.** In a fight to the death a man beaten down by his wounds is killed, not left to get up afterwards,
  and the losers of a battle who lie wounded and are not taken prisoner are killed ("no quarter"). This covers battles,
  assaults, bandits and the story's fights. A man only stunned or down with a broken leg is spared. So are duels and fights
  to subdue (a patrol taking a thief), which still end with men down. Garrisons are a mix:
  - knights (about one in twelve, from eight men up);
  - archers (three in ten; every third lad who finishes his drill becomes one);
  - men-at-arms, and levy spearmen.
  Outlaw bands carry a bow in every third man, and knights can be hired at a tavern from level 20 (or once you hold a place).

- **From the saddle.** Every weapon works on horseback: a cut reaches further and comes down harder the faster you ride, a lance is
  couched at anything above a walk, and a bow can be drawn at a gallop. Your hired men and the knights you meet ride too.
- **Anyone can be struck**, in a fight or out of one, and any animal. What follows is in docs/ROADS.md.
- **Coming up late.** A man who joins a battle under way takes his place in it, and nobody else is moved.
- **At a storm** your own men go in by the plan until you give them an order yourself. When the walls are lost and only a handful
  of the garrison is left up there, they throw down their arms. (`src/combat/commander.ts`, `src/combat/scene.ts`)
- **Combos.** Strike again as a blow ends (within about half a second) and the next blow chains on, up to three:
  - each chained blow is a different form: a forehand cut, then a backhand, then a diagonal finisher; an overhead
    alternates its diagonals; a thrust goes straight, then rising;
  - the second and third wind-ups are quicker (`COMBO_FLOW`), and the third blow is a finisher that hits 20% harder
    (`COMBO_FINISHER`);
  - a pause breaks the chain. The fight card says where you are: "Chain 2 of 3: strike again for the finisher", then
    "Finisher!";
  - a click made while the blow still lands or recovers is kept and thrown as soon as the recovery allows, so you can tap
    J in rhythm without timing the release. A tap shorter than one frame (a slow frame) still counts.
    (`src/combat/playerport.ts` `quickQueued`; `src/app/input.ts`.)
- **The thief fights with the knife.** A dagger thrusts by default. Its chain is a low gut stab, a rising stab, then a
  straight thrust, from a crouched knife stance.
- **A fighting guard.** With a weapon drawn in a fight your man stands in guard instead of idling, blade up and shield
  forward (a knife fighter crouches, blade low), and keeps the guard as he steps and circles. The blows are timed to their
  impact frame, so a quick or slow weapon swings at its own pace and still lands on the beat. (`src/combat/arena.ts`
  `blowForm`, `src/assets/characters/human/clips.ts`, the `attack_*_1/2` and `guard_*` clips; tests:
  `tests/combat/combo.test.ts`.)

## The screen

The clock (top right) is one small line (time, part of the day, date) over a round-cornered minimap; a click on the minimap or
**M** opens the map (see PLAYING.md). The button bar (bottom right) has four buttons: Hero, Bag, Map, Story. Everything else is in
the menu (**Esc**, *More pages*). Your plate and the task card (top left), the button bar and the fight
cards are drawn smaller: about three quarters of their old size. **Settings → HUD size** sets them from 60% to 120% (the
`hudScale` setting); the rest of the interface keeps its own **Interface size**.

## Graphics

- On Medium and High, people are shaded smooth: sleeves, hose, hoods and mail round out, and steel catches a proper
  highlight, while hard edges (a plate's rim, a blade's bevel, a box) stay crisp. Low keeps the faceted look.
- The ground shades people's legs and feet: less sky light reaches the shins than the shoulders, so figures stand on the
  ground rather than float over it.
- (`src/assets/characters/engine/crowd.ts`: `CROWD_SMOOTH`, set by the quality preset through `AssetLibrary.setDetail`.)

## Keys

A hero run has one short set of keys, listed under **F1** too:

| Key | What it does |
|---|---|
| **W S** | Forward and back |
| **A D** | Turn left and right: with **W** held you bend round to that side, alone you turn where you stand. With the weapon drawn on foot they step aside |
| Mouse, or **← →** | Turn the view |
| **Shift** | Hold to run (gallop on a horse) |
| **F** | Mount or dismount |
| **E** | Do, talk, take; hold it for every choice |
| **G** | Draw or put away your weapon |
| Left button or **J** | Strike; hold for a heavy blow |
| Right button or **K** | Guard (with a bow: draw) |
| **Space** | Roll out of the way |
| **Q** / **V** | Your two skills |
| **M** · **O** · **U** · **I** · **Z** | Map · story · hero · bag · sleep or wait |
| **Alt** / **Esc** | Free the cursor / close a page, or open the menu |

In a battle where you command men, **4 to 8** and **C** give orders (PLAYING.md). The keys of the other books (ledger, family,
realm, builder, ruler, *live as*) do nothing in a hero run; the books that make sense for a hero are in the menu.

## Code

- `src/sim/hero/`: the runtime (`index.ts`), catalogue, loot and drops (`loot.ts`), progress, skills, tasks, the site
  generator (`world.ts`), war and lands (`campaign.ts`), townsfolk's troubles (`scenarios.ts`), bazaars (`bazaar.ts`), the
  story (`script.ts`, the text; `story.ts`, the engine; docs/STORY.md).
- `src/combat/parts.ts`: body parts and their effects; `wounds.ts`, `strike.ts` and `ai.ts` use them.
- `src/world/siting.ts`: the `moreVillages` world option (35% more villages, the largest third of towns made cities).
- `src/ui/panels/hero.ts`, `src/ui/hud/hero.ts`, `src/ui/style/hero.css`: the Hero page and the plate.
- `src/sim/run.ts` `rollHero`: picks a soldier aged 17 to 34 in a lord's settlement.
- `src/sim/hero/visual.ts`: what the worn gear looks like on the body; `src/render/portrait.ts`: the Gear tab's figure.
- Tests: `tests/sim/hero/rules.test.ts`, `tests/sim/hero/campaign.test.ts`, `tests/sim/hero/story.test.ts`, `tests/combat/parts.test.ts`,
  `tests/world/highland.test.ts`, `tests/sim/hero/fall.test.ts`, `tests/combat/combo.test.ts`, `tests/app/heroHost.test.ts`,
  `tests/combat/openGate.test.ts`.
