# The hero pass (December 2026)

A new kind of run: you are one fighting man in a lord's service and you advance yourself. You do not build, manage a
household or live as anyone else. New run now goes straight to the class choice (Records and Scenario are gone from the
menu): pick a class and a difficulty, and whether to play it with the story.

**The story.** "From Spear to Crown" runs through the hero run unless you choose "Open world only": forty-nine chapters in
seven acts, from a trainee in your lord's yard to the leader of a host who takes the realm, with thirty-two side quests from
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
- The climb is steep: a level asks `120 × level^1.5 + 30 × level` xp (`src/sim/hero/progress.ts`), so level 10 is a good many days' work and 30 a career.
- Money buys upgrades in any settlement (Hero page, U): Vigour, Second Wind, Lean Living (hunger and thirst come slower),
  Physician's Care, A Bigger Pack, Haggling, Fleet Foot, Hawk's Eye, Iron Skin, Studies.

## What a level opens

Levels are gates, not only numbers. The Hero page says what the next one opens, and a line says it when you get there (`opensAtLevel`).

| What | From level |
|---|---|
| Gear of the seven tiers | 1, 3, 7, 14, 22, 30, 36 (`TIER_LEVEL`) |
| Men at your back | one at 1, two at 4, three at 7, four at 10, five at 13, six at 17, up to fourteen at 38 (`MEN_LEVEL`). Everyone counts: hired, sworn, or lent |
| Men you may hire | levies 4, archers 6, men-at-arms 10, knights 18 (`HIRE_OPENS`) |
| The ranks of a bought upgrade | the first at 4, then every three levels |
| The war map: hosts to call out and send | 12 (`COMMAND_LEVEL`), or sooner in the story, at the ford. A second host at 16, a third at 22 (docs/WAR.md §The war map) |

The story never waits on this: men the tale gives you come whatever your level.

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

## Armouries

A place's armoury gives a **weapon of a kind you do not carry yet** (another chance to try an axe, a spear, a mace) and a few more pieces from its racks. There are three:
the racks of a hostile barracks, keep or great hall (docs/WAR.md §Their armoury), the vault in a dungeon (docs/INTERIORS.md §Below), and the armoury of a place
you have just taken, which is yours to search.

## The map

- **Area levels.** Danger rises with distance from your home (level 40 at about 12 km) and with height. The nearest outlaw
  camps are level 2 to 4.
- **Sites** (70 or so per world): outlaw camps, guarded chests on summits, mythic caches. Their guards are raised when you
  come within 110 m and engage at 30 m (less if you sneak or walk). Clear them for xp and loot.
- **Highland villages**: four or five villages per world on broad, level mountain tops (`Settlement.highland`). They come
  with new games only (the world option `highland`, saved with the game), so a save made before keeps its world.
- **A wood by every village** (`nearWoods`, `plantWoods` in `src/world/fields.ts`): where the fields left none within a walk, one is planted on unfarmed ground
  a few hundred metres out; new games only as well. The hunt of the tale goes to the nearest real wood in any game. Deer, hares and a boar are in it, and the marker
  points to the nearest deer, then to the one that was brought down.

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
- **Defeat** is not death: you wake at your lord's seat or the nearest abbey, a fifth of your purse poorer.

## Your horse

A horse of your own comes when you whistle (**X**) (`src/sim/hero/mounts.ts`).

| horse | speed | stands | price | level | where |
|---|---|---|---|---|---|
| Old Dapple | × 0.70 | 70 | free | 1 | yours from the first day, in the tale and in the open world |
| A rouncey | × 0.88 | 110 | 110d | 2 | any stable |
| A courser | × 1.04 | 130 | 340d | 7 | a town |
| A destrier in a quilted trapper | × 0.98 | 220 | 720d | 13 | a town |
| An armoured destrier | × 1.08 | 340 | 1 600d | 21 | a city |

The last two wear your colours: the trapper is a dyed cloth to the hocks, the armoured one has plate over it. The old horse is taken for half her price.
**E** on a stable, or on the market cross or market hall of a town or a city. (Not every town has a stable; each has a cross.)

**The stable keeper** stands at the stable door by day (`src/sim/stables.ts`). **E** on them opens *Horses and harness*: horses, armour for her
(quilted, mail, plate), a riding saddle (quicker), a war saddle (half as easily thrown), saddlebags and panniers (more room in the pack).
What you own you put on and take off yourself under **U → Horse**, and it shows on her.

One horse is yours, and one comes to the whistle: a gift or a better one takes the stall of the last (`giveHorse`).

### Saddlebags and the chest

**B** beside her, on foot, opens them (`src/ui/panels/saddle.ts`, `src/sim/wilds/packs.ts`): what is on you on the left, on her on the right. A click sends a thing across, *All* the whole lot; spare
arms and armor go too. She bears 95 kg and goes the slower for it. A piece that is on her can be put on while she is within 12 m.

**The tent** is on her at the start. **T** pitches it on the ground before him, and beside it takes it down again.

**The chest** is the same one at his home and in his tent: **E** by the tent, or **B**, opens the same card with a third side. Nothing in it weighs on anybody. When nobody rides her, his horse stays by him
and grazes.

A load is felt from a third of what you can bear (`src/sim/load.ts`): it takes pace and breath, gently at first; laden to the full you go at half pace. From then on your plate shows it: *38 of 47 kg*.

If she goes down under you in a fight she lies where she fell; she mends at home and can be called again the next day.

## Quick bar

Six places at the foot of the screen, keys **1 to 6** or a click (`src/sim/hero/quick.ts`, `src/ui/hud/bar.ts`). They fill themselves with two weapons,
a torch if he has only one, bandage, salve, food and the waterskin. **Anything in the bag can go on any key**: point at it (**U → Gear and bag**, or **Tab**) and press
the number, or drag it on to the place; right-click empties a place, and putting a thing where another lies swaps the two. Food, drink, weapons, the torch, armour,
cloaks and rings, fire arrows and the whistle for the horse can all be there (`src/ui/core/barPick.ts`). Three bandages are in every pack from the start.

You see it done: the hand goes to the pouch, and there is bread in it, or a cup, or linen to wind on the arm (clips `pouch_eat`, `pouch_drink`, `pouch_bind`; `PlayerApi.gesture`). It can be done walking, running and from the saddle, not with
the hands full. Your plate has a bar for food under the one for breath, and the row that gains by it shows by how much. Plain food mends 3% of your health as well, out of a fight.

## Food and drink

Two meters under the breath, one for food and one for drink (`src/sim/economy/needs.ts`, hero runs only; other lives keep the household table). They go by the clock:

| Without | The meter | What it does |
|---|---|---|
| 8 hours | 50 | hungry, or thirsty: a line on the screen |
| 12 hours | 38 | weak: slower, less breath, blows a fifth lighter |
| 16 hours | 25 | weaker still |
| 24 hours | 0 | nothing mends, and it eats into his health |
| 36 hours without drink, 96 without food | 0 | dead |

A meal (a loaf) or a drink (a quart) fills 50. So one of each does for eight hours, and after sixteen it takes one and a half, not two. The table at home gives a meal and
a drink with it; nobody eats or drinks for him any more, except on a fast journey (streams, and what is in his pack) and as a prisoner, who is fed.

**The waterskin** holds twelve drinks and is on key 6 to begin with. Any well, the water butt at home, and any stream or lake (press its key at the water's edge) slakes him and fills it.
The sea does not.

He sets out with a week's food (eight loaves and four pounds of salt meat on him, as much again on his horse), a full skin with twelve more drinks on her, and six bandages. A game begun before
this gets the same once, when it is loaded. What he cooks over a fire goes into his bag, keeps for some days, and fills him more than bread.

## Coins

Everything has its price in whole coins (`src/sim/money.ts`). The books of the realm are still kept in pence, at eight coins to the penny. Common prices, before plenty and want move them:

| Thing | Coins |
|---|---|
| Water | 2 |
| Bread | 3 |
| Cheese, eggs, bandage | 6 |
| Meat | 10 to 13 |
| Roast meat | 18 |
| Arms | by strength and rarity: a knife a few dozen, a good sword many hundreds |

Every village has a board of food, water, bandages and plain clothes, and at least one more (a third where forty people live) (`src/sim/wilds/stalls.ts`). They are up from first light to dark.

## Talking

A conversation and the list on **E** show what suits the person (`src/ui/core/relevance.ts`): trade first with a seller, never with a lord or a child, sparring with
a fighting man. The rest is under *More…*.

## Jumping and falling

**Space** (`src/player/air.ts`): a jump; over a fence or a table that is not too deep; on to one that is. A horse at a trot or faster jumps too. With a foe
before you Space is the dodge, except at a run. A drop of up to about 3 m does no harm; from 7 m it costs about a third of his health, from 14 m it all but kills a sound man, and does kill a hurt one. Off a wall-walk he
goes over the edge if he jumps at it. Deep water breaks a fall.

### The leaping strike

A blow struck in the air is timed to the landing. If the blade reaches a man who does not guard, it hurts nearly twice as much and floors him; if not, nothing happens but the recovery.

### Out of the saddle

A rider killed or dragged from the saddle falls beside his horse, and she shies and bolts. A horse killed under her rider collapses, and he goes over her head with a small wound (`Arena.spill`,
`letLoose`). The same holds for you.

## Treaties

At the hall of a place that is not your lord's (**E** at its door) you can ask for three things, one after the other (`src/sim/hero/treaties.ts`):

| treaty | asks for | gives, every day |
|---|---|---|
| Safe conduct | a gift, standing −20 | a little |
| Trade | level 3, standing 5, a day after the last | four times that |
| Sworn aid | level 8, standing 25, four days after | nearly seven times, and room for two more men in your pay |

The bigger the place, the more it pays. War between your lords stops the pay. A place that comes to hate you (below −30) tears the treaty up. A
place you are sworn to may send for you when it is attacked. The War part of the Hero page lists them.

## Men for hire

- **Men of your own** are kept by the day, as before.
- **A company** (`src/sim/hero/company.ts`) is hired at a tavern for six days: spearmen, archers, men-at-arms, in a city knights too. Paid at once.
  Better places have bigger and better ones.
- They wait where they drink. **Sound your horn** and they come up the road at a run, six seconds later, into whatever you are in
  the middle of. Send them away and they wait again. The same horn calls the men of your own.

## What each place makes

Every city is known for one craft (`src/world/crafts.ts`, `src/sim/hero/makers.ts`):

- **The greatest city** makes everything well and shields best of all. In new worlds it is called **Balgor**.
- **Other cities** are each known for something else: swords, plate, bows, mail, hammers and so on.
- **Towns** have a lesser name for something. **Villages** make plain honest gear.

A piece of a place's own craft bears its name ("a steel heater shield of Balgor"), is better, has a mark of its own (a Balgor shield
stops more and stands 1.4 times the hacking before it splits), costs more, and is cheaper to better in that city. Smiths can only work so high: a village to level 10, a town to 24, a city to 40.
The Bazaar part of the Hero page lists what the places you know are known for.

## Hitpoints and levels

- You start with about a hundred points of health; levels, skills and gear add to it. A blow shows its number in the world: white for one you give, gold for a critical, red for one you take.
- Everyone you fight wears a small shield with a number over his head: his level. It is green to red by how he compares with you.
- **Where you are decides.** The land by your home is level 1 to 3 and it climbs with the distance (`landLevel`); a city is harder than its fields. Weapons and armour that foes carry follow
  their level (`gearQuality`), and so does what falls from them.
- **Highwaymen are the exception**: each has a level of his own, scattered round the land's (`robberLevel` in `src/sim/wilds/parties.ts`), so read the badges before you answer.

You start with 24 pence. That buys a few meals and not much else.

## Fit for the task, and levels by place

- **Places** have levels: a city's men are harder than the men of the land about it. The place line in the HUD shows the level, amber when it is hard for
  you, red when it is beyond you.
- **Beasts** have levels too, with the land they live in: "Grey wolf, level 9" is bigger and hits harder.
- **Tasks** weigh your level, arms, armour, shield and wounds against the work (`src/sim/hero/fit.ts`) and say what is short: "You want better armour
  and your shield mended first". Nothing stops you from going. The tale leads you through places in order; in the open world that is up to you.

## Skills

The skills are a progression chart, read from left to right (`src/ui/panels/skillTree.ts`): the basics in the first column, then a lane for each of the three paths and a column for each tier, with the level it opens at
over it. What you know is lit, and so is the line that leads to it; what you may learn next glows; the rest has its level on a lock. From tier 3 on you follow one path only (the dashed line).

## Shops

There is no buying out of the air. In a **city** go into the bazaar and up to the counter; in a **village** the smithy sells, of a lower tier (`bazaarOf`, `shop`). Shops shut at night. U shows
the bazaar page only while you stand in one.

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

**Your men stand over you** (`stoodOver` in `src/sim/hero/index.ts`). If men of yours are still on their feet when you are struck down, they fight on, and nobody
carries you off while they do. If they win, you are bandaged where you lie: it costs the rank, not the purse. If they lose, or it lasts more than forty seconds, it
ends as it would have without them.

**Beaten, but not killed** (`lieThere` in `src/sim/hero/index.ts`). When a fight is over and you cannot get up:

- If those who beat you serve a lord with a dungeon, or you are already in one, they carry you off after about two seconds (docs/INTERIORS.md §Taken).
- If your own side won, or it was only a duel, you are helped to your feet and pay nothing.
- Otherwise you are found after six seconds and wake at the abbey, for the one price above.
- If you are only stunned, it passes.

Tests: `tests/sim/hero/down.test.ts`.

## Gear on the body

What you wear shows on your man, in the world and on the Gear tab (`src/sim/hero/visual.ts`):

- **The shield in hand is the shield on your back.** A kite shield is the long pointed kite, a heater has its sharp
  corners, a round shield is round. With the weapon put away it hangs on your back in the same shape.
- **Sheathed weapons are worn.** A sword or longsword sits in a scabbard at the left hip (locket, chape and frog), a dagger
  at the right hip, a mace, axe or hammer hangs from the belt, and a bow, crossbow or polearm goes across the back.
- **Rarity shows.** Rare and better pieces brighten the blade; legendary and mythic ones get gilt hilts, a gilt rim and boss
  on the shield and studs on its face. Cloaks, hoods and surcoats follow the worn pieces' colours.
- **The Gear tab has your man in 3D** with the slots round him, head to foot, and the bag sorted under them: drag to turn him, the arrows turn him a step, and "Sheathe" /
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

- **Work, building and what gives way.** Smiths at the anvil, towers that go up by stages, trees and walls that come down on people, bucket
  lines at a fire: docs/WORKSHOPS.md.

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
- **Each weapon has its own way of fighting**, with its own chains and finishers: the table is in docs/WAR.md §Every weapon its own way.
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

## Quick menu

Hold nothing, open nothing: **Tab** (`src/ui/hud/quick.ts`, `src/sim/hero/quick.ts`) shows what you may want at once, in short lists.

| list | what is in it |
|---|---|
| Weapons | the best you carry of each kind, your shield, your bare hands; the state of each |
| Fire | light a torch, light your arrows, put them out |
| Healing | bandage (stops the bleeding, 14% of your health), healing salve (38%); one every seven seconds |
| Food | the best you carry, and what it does |

Press the number beside it, or click it. What you cannot use now says why.

## Wear

A weapon is used up by **hitting** things (`src/sim/hero/wear.ts`). Carrying it, holding it up and swinging at nothing cost nothing.

| what it meets | costs |
|---|---|
| Flesh | 1 |
| Mail or plate | 1.7 |
| A shield or a parrying blade | 2.6 |

A common blade is good for about 260 blows into flesh, an uncommon one for 1.4 times that, a rare one for twice. Relics do not break, nor
does the wood of the yard. Below 45% it cuts a little worse; at nothing it breaks, and is no use until a smith has mended it. A shield wears by the
blows it stops (docs/WAR.md §Sword and shield). Held up with nothing striking it, it loses nothing.

## Swimming

Deep water carries you (`src/player/swim.ts`). Swim with the walking keys, **Space** dives, and below you swim where you look. Up to the chest he wades, at half to four fifths of his pace, and it splashes; a horse wades too, and swims where it is deep. The bar at the top of the screen is your breath: when it
is gone you drown quickly. Mail tires you. Shoals scatter from you and can be caught; a pike in the rivers, a wels in the lakes and a shark in the sea come at
one who stays long (`src/sim/wilds/waters.ts`).

## Nights

A day awake tires you, and a tired man has less breath (`src/sim/wilds/nights.ts`). A fight wakes you up for as long as it lasts, and then it comes back. Sleep mends it: your own bed or a
bed at an inn wholly, a bed of brush nearly, the bare ground badly. **Where you lie matters**: a road near by, open ground and a fire bring men in the night; trees, a rock at your back, water and
men on watch keep them away. The card tells you how good the place is before you lie down.
In a village of his own lord's, or one that likes him, nobody touches him; the watch of a strange one moves him on; where he is wanted they come with steel.

## The wild tribes

In the deep woods and on the high ground live peoples who bow to no lord (`src/sim/wilds/tribes.ts`). Some go masked, all fight with knives, and each is as strong as its country is hard. A few
come down on whoever goes through their woods. A hearth that you break stays cold for a season, and what they had taken is there to be found.

### The cage

Beaten by them within reach of a hearth, he is not left lying: he wakes in a cage of poles at the edge of their firelight, in his shirt (`src/sim/hero/caged.ts`). His things lie in a heap by the fire,
and the same orange mark as in a dungeon (*Your gear*) stands over them till he has them back.
One of them comes over now and then to look at him, and while he looks nothing can be done. Ways out:

- **The lashings.** Feel about in the bracken for a flint, then saw: three turns. With bare nails it takes nine.
- **The earth.** They feed him from a horn bowl, and forget it. Four turns of digging.
- **The one who watches.** Call him over: take him by the collar through the poles (he has a knife, and the peg), pay him, or ask for *the law of the fire*, a duel with knives. Win it and he walks
  out with everything.
- **A wolf that is not there.** Howl, and most of them go out to look for it for half a minute.
- **Wait.** By night all but one of them sleep. After three days they tire of him and turn him out.

Out of the cage he has the firelight to cross: they see far in front of them and hardly behind, a run gives him away. He can take his things from the heap or leave them; left there, they stay till he
comes back for them. Beaten on the way, he is put back with new hide on the poles.

## Blessings

There are clergy in the churches. In your own lord's towns they will bless you for a small offering (2d): one small gift for a day, a different one by the day and the church.

**Where the tale begins** (`startFaults` in `src/sim/run.ts`): of all the lords who could take the hero on, the one whose village has the forge, the alehouse, the hall and the church within 130 m of its middle, with their people, and no other place within 500 m of open country.

## Letters

Every place keeps pigeons: in a dovecote, or under the eaves of its tavern (`src/sim/hero/post.ts`). Press **E** there, or open **U, Letters**.

- **The morning bird**: once a day, from seven o'clock, one letter tells what the houses about you did since the last (`src/sim/hero/digest.ts`; three of them at most): who grows, who raises men or walls,
  and what each means for you: a danger, a problem, worth watching, no trouble or good news, with the reason. These things no longer come as notes at the edge of the screen.
- **Swords on the map**: red crossed swords over a place that is against you, blue over one on your side (`sideOf`).
- **You send**: word to men you left elsewhere, a question to your lord, the price on your head to the reeve who set it, a warning to your town. You can carry three birds in a cage and let one go
  from anywhere. Without a bird, and away from a bird house, you call nobody.
- **The lesson**: in the first act the tavern keeper has you send a bird to your lord and read his answer (chapter *Word by Wing*, step kind `post`).
- **You receive**: a pigeon flies down and sits on your shoulder, on foot or in the saddle. **+ letter** shows at the bottom right, and the letter waits under **U, Letters**; it is not read out on the screen. An enemy gathering against your town, a price on your head, how it went without you.
- **A price on your head** comes when you fall on people, or on a patrol, and somebody gets away or looks on. Until it is paid or forgotten (24 days) men ride out for it. If nobody got away, nobody tells.
- **Your town attacked.** Once the first work of the tale is behind you (level 3 in the open world) it happens at random, days apart. A letter warns you some hours ahead; the horn sounds; the gold
  trail leads to the place. The two lines wait for you a while, and the enemy keeps a second line back. Warned, your men hold it more often without you. Lost, three roofs burn.

## The two houses

In a walled city two noble families agree about nothing (`src/sim/wilds/nobles.ts`). Walk its streets on foot and a page finds you. He asks for one of four things: stand with his house in a brawl,
carry a letter past the other's men, fetch a seal out of the other's hall, bring a cousin out of the dungeon. You may take a brawl to the other house instead. The steward pays at the door. What you do for one is
done against the other. Three services, and the city is open to you: no toll, and your horse goes in. Fall far enough with one, and its bravos wait for you after dark.

## Side arms

Anyone may carry another calling's weapon: an archer a blade, a thief a spear, a knight a bow. It is a **side arm**. It has half its attack, none of
its other gifts, and your class's skills add nothing to it. Every bazaar has one plain one for your class.

## Fire and light

- **Torches** (`src/sim/torches.ts`) stand on posts along the streets, in brackets on the inner face of walls, in iron baskets at the
  gates, and on the walls of castle rooms. After dark they are what a place is lit by.
- **A torch in your hand**: its key (2 to begin with), or **Tab**, *Take in hand*. It lights some twenty metres about you. With a one-handed weapon drawn it goes over to
  the left hand and the shield on to the back; a bow or a two-handed weapon needs both hands. The same key puts it out, and what is left of it burns another time. Markets
  and stalls sell torches, and you can make some at a campfire. One burns for about a third of a day.
- **Three torches are in your pack** when a hero's game begins. A hero from an older save finds them there once.
- **Set fire to a house or a tower**: stand within five metres of one and press **U**. *Set fire to the …* lights a torch if none is burning
  and puts it to the building. Thatch and timber catch; so do watchtowers and the inside of a tower, a gatehouse or a stone keep, which are gutted
  and stand as shells. Curtain walls and your own roof do not burn. In a storm it takes the heart out of those within. Anywhere else it is arson,
  and whoever sees you remembers it.
- **Fire arrows**: with a bow in hand, by a campfire, a street torch, a burning house or your own torch, you light the next ten arrows. They burn a man for a few seconds and set thatch and timber alight. Enemy archers who stand by a fire do
  the same.
- **Put fire to it**: with a lit torch in hand, on the wheel of a timber building (docs/WAR.md §Fire and rebuilding).

## Searching the fallen

Nothing jumps out of a dead man any more. **E** searches him where he lies (`src/sim/hero/spoils.ts`). What he has about him goes by what he was: a purse,
now and then a piece of his gear, and bread, bandages, arrows, leather, iron. A knight and a captain carry most. A wagon or a carriage has
its strongbox, its load, and what the travellers had with them for the road.

Animals are cut up: a slice of meat, and hide, leather or wool where the beast has it. All of it is stuff a smith or a cook takes.

## Made to order

A smith makes you a piece from what you bring (`src/sim/hero/craft.ts`): iron, planks, leather or hides, cloth or wool, and a fee. It is the cheap way to decent
gear. Only a city's smiths make rare pieces, for twice the stuff.

## Your men

`src/sim/hero/companions.ts`. **C** opens *Men*, wherever you have any; in a battle it is battle mode.

- **At the tavern** the lord's own men drink. Each can be hired **for a week**, in his lord's colours, after which he goes home; or **for good**, for about
  twelve times as much. Levies from level 4, the better ones later, and never more than your level lets you lead (§What a level opens). Where you are hated nobody comes.
- **Stay here / Follow me**, one by one or all. A man told to stay is there when you come back, weeks later.
- **Call him** when he is within earshot (450 m). Farther off, **send a pigeon**: choose a place or your own camp fire, pay the bird and his
  food and drink for the way, and he walks there.

- **Drill** a hired man for money (`drillPrice`): a level and a better arm, once a day, up to three levels over yours.

Very rarely a side quest ends with somebody who wants to come with you for good: one for each people, with a weapon and a way of fighting that nobody else has. There are **four** of these in a life, not
before levels 4, 9, 15 and 22, and they rise as you rise. The neighbours who lend a hand with the first tasks say so when they come, and say goodbye when it is done.

## Keys

One key, one thing. **Settings → Controls** binds any of them to another key; taking a key that is in use makes the two change places.

| Key | What it does |
|---|---|
| **W S A D** | Forward, back, left, right. With **W** held, A and D bend round; alone they turn you where you stand; with the weapon drawn they step aside |
| Mouse, or **← →** | Turn the view |
| **R** (or Shift) | Run, held with a direction (gallop on a horse) |
| **F** | Horse: mount, dismount |
| **X** | Whistle for your horse: one press |
| **B** | Saddlebags, on foot beside your horse |
| **T** | Your tent: pitch it, or take it down |
| **E** | Do, talk, take; hold it for every choice |
| **Tab** | Quick menu: weapons, healing, food |
| **Z** | Sleep or wait |
| **G** | Draw or put away the weapon |
| Left button or **J** | Strike; hold for a heavy blow. With the weapon put away it is drawn for the blow. A click never walks you anywhere |
| Right button or **K** | Guard (with a bow: draw) |
| **Space** | Jump, vault; facing a foe: dodge (at a run: jump) |
| **1 to 6** | The quick bar (battle mode has its own numbers) |
| **Q** / **V** | Your two skills |
| **C** | Command: your men; the war map, once you command hosts; in a battle, battle mode |
| **0** | What to do now: opens the card in the top left corner, and closes it |
| **U** · **M** | You (story, tasks, gear and bag, skills, letters, war) · map. **I** opens the same page at the bag |
| **Alt** / **Esc** | Free the cursor / close a page, or open the menu |

In battle mode, **4 to 7** choose a group. The keys of the other books (ledger, family, realm, builder, ruler, *live as*) do nothing in
a hero run; the books that make sense for a hero are in the menu. The bar of moves that used to come up with the weapon is gone.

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
