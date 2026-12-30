# War in the zone (`src/combat`, `src/sim/military`, `src/ui/hud/battle.ts`, `src/ui/panels/battle.ts`)

Civilization pass, wave B, builder B4 (`docs/CIV.md` §9). Before this, a battle in the detail zone was a brawl on open ground and
a siege was a number on the map. Now the walls of a place are manned and stormed in the zone, the player can lead the men he
commands, and mounted men fight like horsemen. Everything works headless (tests, `tools/fullsim.ts`) and with the real zone, the
real renderer and the real UI; whatever another module has not built yet is looked up with `?.` and has a fallback.

Files:

| Where | What |
| --- | --- |
| `src/sim/military/alert.ts` | `alertOf`, `fortState`, the `forts` / `fortsVersion` view sources |
| `src/sim/military/command.ts` | the player's command span by rank, `battleGroups` / `orderGroup`, the six macro orders as group orders |
| `src/sim/military/commandModel.ts` | pure logic of the command HUD: keys, the wheel, what a click orders, the marks, the overview circle |
| `src/sim/military/war.ts` | additive types: `SiegeSetup`, `WarEngageOpts`, `SiegeStatus`, `WarCombatApi` (the combat module's side of the bridge) |
| `src/sim/military/battle.ts` | `beginDetail` hands the detail fight its siege set-up and the player's command; `concludeDetail` |
| `src/combat/command.ts` | the groups of a fight, their orders, formations, slots, morale |
| `src/combat/commander.ts` | the AI commander: the same orders, chosen by the situation |
| `src/combat/scene.ts` | the storm: stations, gate, ram, ladders, breaches, engines, the stairs |
| `src/combat/warActions.ts` | the player's verbs in a storm (push the ram, climb a ladder, man a station) |
| `src/combat/{arena,ai,fighter,strike,projectiles,weapons}.ts` | the fight itself: orders obeyed, saddle cuts, the couched spear, horses hit and falling, subdue |
| `src/ui/hud/battle.ts` | the group bar, banners, order wheel, storm card, the keys |
| `src/ui/panels/battle.ts` | the tactical view (C in battle) |
| `src/sim/military/plan.ts`, `src/app/campaign.ts`, `src/app/scenarios.ts` | the assault plan, the army campaign, the castle scenario (§12) |
| `src/agents/nav/walls.ts`, `src/combat/wallwalk.ts` | the wall-walk: floors, stairs, the jump (§13) |
| `tools/war-shots.mjs` | the screenshots below |

## 1. Alert and forts

`military.alertOf(settlement)` answers `peace`, `watch`, `alarm` or `assault`, derived from what is on the map (nothing is saved, so a
loaded game answers exactly as the saved one):

- **watch** — the place's lord is at war or in a feud, or a hostile army (not mustering) is within 6 km;
- **alarm** — a hostile army within 2 km, or a siege camp before the walls;
- **assault** — a storm is going on there (a battle whose siege is this place; it lasts until the detail fight is settled).

`military.fortState(building)` is the state of one fortification, or `null` when it is open and whole:

- a **gatehouse** is `shut` at night under `watch` and always from `alarm`; `broken` once its damage is ≥ 0.6 (it takes damage from the
  ram and the engines in the storm, and the damage is repaired by the daily `repairDamage`);
- a **wall** or **palisade** has a `breach` 0..1 that grows with its damage from 0.3 (≥ 0.5 can be climbed through).

The renderer reads the same through the `forts` and `fortsVersion` view sources (the list of every gate that is not open and every
breach). They are cheap: the list is rescanned only when a building is added or pulled down, and rebuilt only when a building, an army,
a siege, a war or the night changes; the version moves only when the list itself differs. The zone asks `fortState` for solid gates and
breaches as ways in; it asks `alertOf` to double the watch, muster the militia, ring the bells (B3).

## 2. Walls defended, and the assault

A storm reaches the zone when the player is in it: besieging (a soldier or the commander of the host), or a resident of the place
(he is put among the defenders even if the macro model had not listed him). `beginDetail` gives the fight a `SiegeSetup`: who attacks,
who defends, how many rams and ladders the siege record has, the engines (technology), the camp. The fight is the macro assault: its
result concludes it (the same record: gates, walls, garrison, plunder), and a fight not finished in `CFG.stormSeconds` (780 s) is
settled by the macro model.

**Stations.** The defenders stand where `zone.wallStations?(settlement)` says. Without it (or with none) the scene makes its own along
the wall buildings: wall 6 m, palisade 3 m, tower 9 m, gatehouse 7 m above the ground, two to a wall segment, a pair in a tower, one
at the gate. The stations nearest the besiegers' camp are manned first, and towers and the gate are preferred. Archers and
crossbowmen go up and shoot from the height (a shot from 6 m reaches further and the parapet covers the man behind it); spearmen and
the rest hold the gate and the breaches. A garrison seldom has archers enough for its walls, but every castle has bows in its
armoury: the lowest of the men who carry none take a shortbow (24 arrows) until two in five of the defenders shoot, as many as
there are stations; men without a shield go first, a man at arms needed on the wall leaves his shield, knights and riders hold the
gate. Once a ladder is up, two of the reserve take the stations beside its head. The attackers have the same stairs: with the gate
open or a breach made, the men inside go up to the wall-walk after the men still shooting from it (if no wall stands between them and
the stairs).

**The ram.** A crew of at least two carries it from the camp to the gate (the draw item is a `ram` in the `siegeWorks` view source, with
its swing phase). At the gate it swings every 3.2 s and on the stroke the gate takes a blow of `0.043 × crew/5` (0.3..1.3; an upgraded
gate takes 0.65 of it). Five men break a gate in 45 s; at 0.6 it is `broken` and the attackers pour in. The player can push beside
them (**Push the ram**): his weight counts in the crew. A ram has a roof: arrows from the wall do not reach its crew.

**Ladders.** A ladder is carried by at least two (1.2 m/s, slower with fewer bearers) to the foot of a wall segment away from the gate
and planted (a `ladder` item in `siegeWorks`, its foot on the ground and its head on the wall-top). The queue at its foot climbs one man
at a time at 0.8 m/s along its length (the `climb` animation: the body is carried along the ladder, not walked); the man who reaches the
top lands on the wall-walk and fights there as one of the men who hold it. A defender on the station beside the head may heave the
ladder off before anyone has landed (the climber falls: a bad knock, `a fall from a ladder`; the ladder lies 9 s and is raised again).
A man on the wall-walk with no defender within 4 m drops down inside after 12 s, and three of them inside at the gate for 6 s throw it
open ("The gate is thrown open from within!", the gatehouse then counts as broken). The player can climb (**Climb the ladder**). The
climb ends on the wall-walk: ladders are only set against a station whose floor is raised at least `LADDER_MIN_RISE` (1.5 m) above the ground
(`src/agents/stations.ts`), so never against a level 1 palisade (stakes and no walk — the timber castles are taken by the gate and the
ram), and every such station is on a floor the navigation stands a body on (`tests/combat/ladderTargets.test.ts` checks it over every
fortified place of two generated worlds). A climber who ends in the chamber of a gatehouse or tower the walk runs into is still on the wall
(`followPlayerBody`). If a floor is battered away he is put inside, at the foot of the stairs, never in stone.

**Breaches and engines.** An engine (trebuchet, mangonel: only when the House has the technique) throws a stone every 15 s at a wall
segment (projectile kind `stone`): damage 0.055, ×1.8 on a palisade, ×0.6 on a gatehouse. A wall with damage ≥ 0.5 is a breach: the
fighters path through it, and the scene counts it. **Man the wall** (a defender's verb) puts the player on a free station.

`SiegeStatus` (`combat.siegeStatus()`) is what the HUD's storm card shows: the gate (`shut`, `open`, `broken`) and its integrity, the
rams and ladders, how many are on the walls, the breaches, the stations manned, the engines.

## 3. Troops you direct

A detail fight keeps its men in **groups** (`foot`, `archers`, `horse`) on each side, in two layers: the AI's, and the player's. How
many men are the player's is his command level (SPEC §7): a squad is 8, a company 30, an army 60, the nearest men of his own side
that are in the fight (`commandSpan`). `military.battleGroups('own')` lists his groups (with an `all` row when there are several),
`battleGroups('enemy')` the enemy's groups as far as they are in sight, each with count, centre, facing, order, formation, target,
whether engaged and morale.

**Orders** (`military.orderGroup(group, order)`): `follow` (come with me: the group keeps about 4.5 m behind the player), `hold` (here),
`advance` (to a point, or towards the enemy), `move` (to a point, and no fighting on the way), `charge` (every man at the enemy, or the man
named), `loose` (at will, or at the man named: archers shoot, the rest fight as they please), `retreat` (to a point behind the group, and
off the field once clear of the enemy: they are counted among those who got away), and `formation`: `loose` (open order), `line` (two
ranks, 1.35 m between men), `shield_wall` (0.86 m between men, shields up, a crawl: 0.85 of the pace) and `wedge` (rows of 1, 3, 5…
with the strongest man at the tip). Every man keeps a **slot** in the formation relative to a moving anchor (the group's anchor walks at
1.85 m/s for foot, 2.7 for horse, slower while the group is ragged: the men close up by their cohesion); a man in melee fights where he
stands and comes back to his slot after; archers shoot from theirs.

**Morale** is each man's own: it drifts towards a level set by his health (and his legs) and by the odds, as a ratio of the men still
standing (a handful against a crowd breaks, an army that has lost a few does not); a blow, and a death nearby, push it down at once,
scaled by the size of the army so that a big host does not fall apart in seconds. A group's morale (the HUD's bar) is the mean of its
men's. A man whose courage fails runs, or, if he is noble and the fight allows it, yields.

**The AI commander** (`commander.ts`) gives its groups the same orders every 1.6 s: attackers advance in line (a shield wall against a
side of archers) and charge at 22 m, defenders hold, archers stand back and loose at 70 m, the horse wait on the flank and ride in
as soon as their foot are locked (from up to 130 m), or when enemy archers are exposed to them, or at 30 m with the odds in their favour,
and a charge once begun is carried through; the lost (ratio below 0.32, morale below 0.5) retreat. It commands every man the player does not, and the player's layer while he is down. The player's own orders hold for 45 s
before the AI would touch that group.

The six macro orders of the command panel (`hold`, `advance`, `charge`, `loose`, `retreat`, `follow`) become orders to every commanded
group at once (`orderAll`).

## 4. The command HUD and the tactical view

Keys in a battle where the player commands men (nothing changes for a man who only follows orders):

| Key | Does |
| --- | --- |
| **4 / 5 / 6 / 7** | select all / foot / archers / horse (again lets go) |
| **8** | the order wheel (1 follow · 2 hold · 3 advance · 4 charge · 5 loose · 6 retreat · 7 line · 8 shield wall · 9 wedge; 1–9 pick, Esc closes) |
| **C** | the tactical view (C or Esc back) |
| click on the group bar | selects the group |

Advance goes where the player looks, charge and loose at the man he looks at (the wheel reads the crosshair). The group bar shows the
four groups with their keycap, count, order word and a morale bar (green, gold, vermilion); banners float over every group, the
player's with a pole, the enemy's in red, at projected positions (DOM, the renderer's `project`).

**The tactical view** (C): the world slows to a quarter (`SLOW_SPEED`), the camera rises over the field (`setOverview`; the UI's renderer
controls always have the call, so after two seconds the panel checks that the field's centre is near the middle of the screen and, if the
renderer has no overhead camera, puts a free camera high above the field with `setCameraPose`), the banners stay, and orders are drawn on
the ground (`setOrderMarks`: gold arrows for the player's orders, hold flags, attack rings, the enemy's in red). Click ground to march the selected group there (alt: move
without fighting), click an enemy to charge (archers loose), drag a banner to move its group, right-drag turns, the wheel zooms, C or
Esc goes back and the previous speed returns. It closes itself when the player has no men to command or the battle ends.

## 5. Fighting

- **From the saddle**: the sword cuts to the side (a horseman's arc, reach lengthened by the horse's shoulder, a damage bonus from the
  ride), the spear thrusts and **couches** at speed (≥ 4.5 m/s, canter and gallop; trot is not enough): the damage is the weight of
  horse and rider at that speed (spear 0.7 of a lance). A **braced** spear (a foot spearman who does not move and faces the charge)
  strikes the horse and may stop the charge.
- **Horses** are hit and wounded: an arrow below the saddle height (1.25 m) hits the horse; a hurt horse slows (the gait is bounded
  by what it has left), rears (the `rear` animation), and a horse that is killed falls and throws its rider (`throwRider`), who gets
  up on foot (stunned). The corpse stays as an `AnimalDrawItem` of kind `dead`.
- **On foot**: the spear thrusts, the sword cuts and guards, the bow shoots from a drawn string (no regression in the tests and the
  shots: see 8).
- **Budget.** All of it runs in the arena's own sub-step, and a storm of 60 a side costs what a field battle of 60 a side costs (§7).

## 6. Subdue, captives

`combat.engage(sides, { intent: 'subdue' })`: the fight is to wound, not to kill. The subduing side (the side without the player,
else side 0, or `subdueSide`) strikes with 0.55 of its force, never lethal (a man falls to his knees at 14 % health rather than dying),
never hits the downed; the other side yields instead of fleeing when it is beaten. At the end the winner takes every downed or
yielding survivor alive: `FightResult.captured`, with the person bound and bandaged (`book.tend`).

`military.takeCaptive(captive, captor, opts)` and `military.release(captive, reason)` are what the law module (B3) uses to hold and
let go: the captive goes into the same book as a prisoner of war (ransom, release, the macro model's `captured` event).

## 7. Budgets and measurements

The war runs inside the arena's own sub-step (`combat.step`, 20 Hz), so the budget is the arena's (ARCHITECTURE §13, the wave 3 rule):
**under 1 ms per sub-step on average, no step over 8 ms**. `tests/combat/war.perf.test.ts` measures it (`npm run test:perf`; after a
throw-away fight, best of three identical deterministic fights, 90 s of fight at most), on a quiet machine:

| Scene | Sub-steps | `combat.step` mean | worst step |
| --- | --- | --- | --- |
| 20 v 20 brawl (the arena's own test, for reference) | 271 | 0.14 ms | 3.1 ms |
| field battle, **60 a side**: groups, formations, an AI commander on each side, archers, horse | 1072 | 0.47 ms | 3.0 ms |
| storm, **60 a side**: walls manned, ram, three ladders, shots from the height, the commander's orders | 1800 | 0.57 ms | 4.5 ms |

Other costs: `alertOf`, `fortState` and the `forts` version cost 28 ns an ask when nothing has changed (60 000 asks, 1.7 ms:
`tests/sim/military/alert.perf.test.ts`); the list behind them is rebuilt only when a building, an army, a siege, a war or the night changes.
The military module's hourly systems are as before (the storm adds no per-step work outside the arena). The macro/detail bridge builds the
siege set-up and the groups once, when the fight begins. In the live game the cost of drawing a crowd is the renderer's and the zone's:
a detail fight is capped at `CFG.detailMax` (60) men a side.

## 8. Tests

`npm test` runs all of these (the timing file only with `npm run test:perf`):

| File | What it pins down |
| --- | --- |
| `tests/sim/military/alert.test.ts` (10) | breach and gate rules, `alertOf` by army distance, siege camp and storm, `fortState` and the forts view |
| `tests/sim/military/captive.test.ts` (5) | `takeCaptive` / `release`, a prisoner taken in a fight is bound up, the old ransom flow still works |
| `tests/sim/military/storm.test.ts` (4) | the macro assault becomes a detail storm with the player in it, runs to a result and concludes the macro siege; defender and commander cases |
| `tests/sim/military/commandModel.test.ts` (9) | keys, wheel, clicks, marks, the overview circle, the signature that decides when banners are rebuilt |
| `tests/combat/command.test.ts` (10) | formation slots, groups and the AI commander (the horse waits, rides in when its foot are locked and carries the charge on), the player's orders (hold, advance, retreat, shield wall, follow), determinism |
| `tests/combat/storm.test.ts` (11) | stations at the wall-walk height, the armoury, crews and squads, the shut gate and the ram, pouring in, ladders and the climb, breaches, shots stopped by the parapet, engines, determinism |
| `tests/combat/warActions.test.ts` (7) | push the ram (also offered with a man in front), climb a ladder (with and without a way up), man a station, nothing offered outside a storm |
| `tests/combat/mounted.test.ts` (7) | what can be couched, the sword from the saddle, the couched spear, horses hit by arrows and blows, rearing, falling, thrown riders, the braced spear |
| `tests/combat/subdue.test.ts` (5) | strike to wound, the downed are not struck, the captured list, determinism, the other side winning |
| `tests/combat/foot.test.ts` (6) | the sword's cut cycle, spear reach, the bow's draw, range and flight |
| `tests/combat/war.perf.test.ts` (2, `PERF=1`) | 60 a side, a field battle and a storm: < 1 ms mean, < 8 ms worst per sub-step |
| `tests/sim/military/alert.perf.test.ts` (1, `PERF=1`) | the alert and forts answers are cheap when nothing has changed |

The storm tests use a ring of curtain wall with four towers and a gatehouse built into the mock world (`tests/combat/stormHelpers.ts`);
the military tests use the real combat module and the real player controller on a fake zone (`tests/sim/military/stormRig.ts`).

## 9. Screenshots

Taken with `node tools/war-shots.mjs` (Vite on :5186, headless Chromium, software GL; the REAL combat and military modules and the real
UI, the scenes set up through their APIs: `--quality=low --men=26` keeps the detail line small enough for the browser to draw on a shared
box; scene names on the command line: `battle wheel tactical assault defend mounted subdue foot`). The renderer in this branch has none of
B2's war art yet (no ram or ladder meshes, no order marks on the ground, no `setOverview`), so those are the gaps in the pictures.

`docs/military/`:

- `war-battle.png` — a field battle, the player a lord leading his host: the group bar (keys 4–7, count, order, morale), the gold banner
  over his foot, the enemy's red banners over the far line.
- `war-wheel.png` — the order wheel (8), foot selected: follow, hold, advance, charge, loose, fall back, line, shield wall, wedge.
- `war-tactical.png` — the tactical view (C): the world at a quarter speed (the clock shows no button lit), the camera over the field
  (the fallback overhead camera: this renderer has no `setOverview`), the two lines with their banners and orders, the order buttons.
- `war-assault-1-approach.png` — a castle stormed from the besiegers' side, the storm card at the top ("The gate holds · 1 ram · 5
  shooting from the walls": the garrison's armoury at work) and the defenders' banners over the gate.
- `war-assault-gate.png`, `war-assault-wall.png`, `war-assault-wall-foot.png` — the host before the gate, along the wall under fire,
  and at its foot with arrows in the grass and blood (two ladders up, four men on the wall-walk).
- `war-assault-push.png` — the player puts his shoulder to the ram: "Push the ram" in the action bar (the group bar sits above it).
- `war-defend.png`, `war-defend-gate-broken.png` — the same storm from inside: the lord with his men and a knight at his side, the
  enemy's foot advancing and then charging through the broken gate (the card reads "The gate is broken").

`docs/combat/`:

- `war-mounted-charge.png`, `war-mounted-fallen.png` — horsemen with lances ride into spearmen: a rider standing over the fallen, a
  horse down beside him, blood on the grass; riders and horses falling after the impact.
- `war-subdue.png` — a patrol against two trespassers, struck to the ground and taken alive (`captured`, nobody dead).
- `war-foot-bow-and-sword.png` — the bow and the sword on foot: an archer at full draw, a melee of axes, spears and shields, a man
  down with an arrow in him.

## 10. Contract changes and hand-offs

**Contract changes, all additive** (`src/sim/wave3.ts` is untouched):

- `src/core/time.ts`: `SLOW_SPEED = 0.25` and `SPEEDS = [1, 3, 8, SLOW_SPEED]`. The clock could not go below 1×, which the tactical view
  needs (the brief allows this one change). `setSpeed` accepts it; the clock's buttons never offer it; the tactical view sets it and puts
  the previous speed back; the combat module puts a game loaded at 0.25 back to 1×.
- `src/sim/military/war.ts` (new): `SiegeSetup`, `WarEngageOpts` (`engage`'s options: `intent`, `subdueSide`, `siege`, `command`), `SiegeStatus`,
  `WarCombatApi` (`groups`, `orderGroup`, `siegeStatus`, `sideOf` on the combat module), `isWarCombat`. The combat module satisfies the
  contract's `CombatApi` as before; the extended members are found with `isWarCombat`.
- `MilitaryRuntime` (`src/sim/military/types.ts`) now has `alertOf`, `fortState`, `battleGroups`, `orderGroup`, `takeCaptive`, `release`
  (they are optional in the contract's `MilitaryApi`, required members of the runtime).
- Projectile kind `stone` (engine shots) in `src/combat/projectiles.ts`; the `siegeWorks` view source is fed by the combat module.

**For B2 (3D and art):** draw `view.forts()` (a `shut` gate leaf, a `broken` gate, a breach by its 0..1: rubble across the segment) with
`view.fortsVersion()` to know when to rebuild; draw `view.siegeWorks()` (a ram with its roof and swing phase 0..1, ladders leaning from
their foot on the ground to the wall-top, mantlets, trebuchets and mangonels with the arm phase); the `climb` and `push` clips for the
men on a ladder and at the beam; the horse's `rear` animation and a horse corpse (an `AnimalDrawItem` with the `dead` animation, left where the horse fell); the `stone`
projectile; `setOverview` and `setOrderMarks` (the tactical view drives both; without them it falls back to `setCameraPose` and the
orders are not drawn on the ground).

**For B3 (law, watch, player body):** `ZoneApi.wallStations(settlement)` is consumed by the storm scene when present (the fallback
heights are in §2); the navigation now stands a body on the wall-walk (§13). The zone reads `military.alertOf` (watch doubled, militia to the walls,
bells) and `military.fortState` (a shut gate is solid; the navigation does not block the gatehouse, so a shut gate is the zone's to
enforce; a breach ≥ 0.5 is a way in). `combat.engage(sides, { intent: 'subdue' })` takes the side without the player as the one that
strikes to wound (else side 0, or `subdueSide`); `FightResult.captured` lists those it took alive; `military.takeCaptive(captive, captor,
{ settlement?, reason? })` and `military.release(captive, 'escaped' | 'pardoned' | 'served' | 'ransomed')` put them in the military book
and let them go.

**For B6 / B1 (UI):** keys 4–7 select a group, 8 opens the order wheel, C is the tactical view in a battle where the player commands men
and the command panel otherwise (`KEYMAP.battle`, handled through `registerHotkey` in the HUD part, so the key dispatch needs no edit);
the HUD part is `registerHudPart('battle')` and the tactical view the ext panel `battle`. `tools/war-flow.mjs` plays them in the real game (the castle scenario from the menu with one of the army's own ladders climbed onto the curtain and a fight there, Plan an attack, the retreat, raiders in the agenda, the stairs).

**Not done:** ranged garrisons are
the macro model's (a garrison with no archers is given bows from its armoury, §2); the macro kinds `archer` and `crossbow` that are not
careers are not turned into bows in the detail fight; a detail fight is not saved (a load settles it by the macro model, as before).

## 11. Deeper fighting: lines, guards, feints, ripostes, breath

Completion pass, wave D, builder D1 (from the collaborator's 05dc0df, reworked onto our arena). `src/combat/fighter.ts` (`Line`, `guardCover`),
`arena.ts` (`startAttack`), `strike.ts` (`impact`, `applyBlow`), `ai.ts` (`answer`, `feint`), `playerport.ts`, `src/ui/hud/battle.ts` (`DuelHud`).

- **Lines.** A blow comes on a line: `high` (the overhead, at the head), `mid` (the cut at the body, the thrust), `low` (a cut at the legs). The
  player chooses with the movement keys held with the blow: **W + J** over the top, **S + J** low, **A/D + J** the point (good against
  armour), **J** alone at the body. A low cut uses the `low` table of `wounds.ts` (legs); a leg wound is less deadly (×0.7) but slows the man.
- **Guards.** A guard is held on a line (**W + K** high, **K** mid, **S + K** low; the AI reads the blow). `guardCover(guard, blow, shield)`: its
  own line 1, the next 0.7, the far one 0.25; a shield covers the body (0.85) and the legs (0.55) whatever the guard. The cover multiplies the
  strength of the block, so a guard on the wrong line lets most of the blow through ("The cut comes under your guard!").
- **Parry and riposte.** A guard raised just as the blow lands (< 0.24 s) on the right line turns it aside, the attacker's guard is thrown wide
  (`openT` 0.5 s: his next blow finds more surely) and the parrier has 0.9 s of **riposte** (`riposteT`): his next blow starts 35 % quicker,
  hits 15 % harder and +0.12 surer.
- **Feints.** **K** in the first 70 % of one's own swing checks it (`feint`, 4 breath): a foe whose guard is up against it is drawn wide
  (`openT` 0.6 s). Practised AI fighters (melee ≥ 6) feint now and then at a foe who has put a guard against the line; the AI reads a habitual
  feinter less surely (`read` falls 0.04 a feint).
- **Breath.** A tired arm is slow and soft: below half its breath the windup lengthens up to a third, the blow's damage is 0.72–1.0 of full and
  its accuracy falls by up to 0.1. A fresh arm swings at the weapon table's pace.
- **The reading on the HUD** while steel is out (`DuelHud`, bottom centre): the three lines (High / Mid / Low) with the guard held lit green and
  the line of the blow coming ringed red, a line of advice ("Blow from above: guard W+K", "Guarded: mid", "Riposte! (J)") and a breath bar.
  The numbers come from `PlayerCombatPose.guardLine / threat / riposte / breath` through `PlayerCombatHud`.

**What was reworked from his version.** Merged as he wrote it, three of our tests failed. (1) The foot went down a second after contact and the
general's horse never saw them locked: the AI's choices (a low cut, a read of the blow, a feint) used the shared random stream and changed
every fight; they are now keyed hashes of the man and his blow (`hash01`), the AI reads the line surely enough (0.5 + 0.05 × melee) that a
guard on the wrong line is the exception, and the horse remembers its foot were locked for ten seconds (`Group.lockedT`), so it rides in
even if the foot are cut down between two thoughts of the general. (2) Armour helped less: the cover table was too stingy. (3) The
sword's cadence dropped: tiredness acted from a full breath; it now acts below half. `tests/combat/{command,fight,foot}.test.ts` pass unchanged.

## 12. The army campaign

Wave D, D1 (from d2fe1c9, f1409bf, e64497c). `src/sim/military/plan.ts`, `src/app/campaign.ts`, `src/app/scenarios.ts`,
`src/ui/hud/battle.ts` (`CompanyCard`).

**The assault plan.** An army storming a place goes by a plan: companies under captains (`Army.plan`, saved with the army), each with a task:
**bows on the walls** (`loose`), **the ram at the gate** (`ram`), **ladders to the walls** (`ladders`), **charge the breach** (`charge`, the main
body), **hold in reserve** (`reserve`). `defaultPlan` makes one from what the army is made of (archers to the walls, a ram crew of men-at-arms
and levy, ladders, the main body, a reserve), and the AI's armies storm with one made the same way.

- *The macro siege* (`planEffect`, `applyPlan` in `fieldFighters`): bows keep the defenders' heads down (their walls count for less), a manned
  ram (24 men, the heavy ones count most) breaks the gate, ladders bring more men to grips at once at a price, a charge fares by the breach,
  a reserve steadies the rest.
- *The storm in the zone* (`assignCompanies`, `SiegeSetup.tasks / companies / captains / present`, `Fighter.task`): the men of an army are
  dealt to its companies by kind in the army's roll; the detail storm takes the **ram's crew from the ram company and the ladders' squads
  from the ladder company**, the **reserve and the bowmen's company without bows hold back** (58 and 44 m before the gate) until the way is
  open, and a **captain who falls takes the heart out of his company** (−8 morale for each man of it). Re-tasking a company in the middle of a storm
  (`military.setCompanyTask / moveMen / setCaptain`) reaches the men at once (`combat.retask`).
- *The verbs* of `MilitaryRuntime`: `assaultPlan(army)` (the plan and what it will do, one line), `setCompanyTask`, `moveMen`, `setCaptain`,
  `stormNow(army)` (begins the siege when just arrived, then the storm), `reinforce(army, counts)`, `garrison(settlement, counts)`
  (`freshMen`: drilled men of a House in a garrison household of their own), `retreat(army)` (`soundRetreat`: the rearguard holds while the host
  falls back, a fraction of the losses of a rout; the siege is lifted and the host turns home).

**The campaign** (`CampaignMode`, `state.ext['campaign']`). The player rides with the host of his lord against a place: **march** (the days pass on
the road, a wait that ends at nightfall or at the walls), **camp** (at nightfall short of the enemy: tents round three fires, the men sitting, the
player among them; sleep (Z) and at first light the camp is struck), **before the walls** (by day the storm goes in at once; by night the host
camps before them and storms at dawn), **storm** (the military module's battle is fought round the player in the zone; the campaign ends with
the storm: "X is ours!" or "The storm is over"). `planAttack(sim, camp, lord, target, opts)` is the one step both the ruler's seat and the
scenario use (`CampaignApi.plan(target, rideAs?)` for the ruler page).

**The companies card** (`CompanyCard`, `src/ui/hud/battle.ts`): the HUD part `campaign` shows, while a campaign is on, the phase, the plan's
one line and each company with its task and its captain (selects), **Storm now** (before the walls, by day) and **Sound the retreat** (two clicks;
"Turn back" on the march). In the tactical view (C) the same card is in the panel. It is the same card, not a second command screen.

**The castle scenario** (main menu: *Scenario: the march on the castle*; `?scenario=castle`): a practice run kept in memory (never saved over the
real run, the records untouched): you take the place of a lord with a castle, the afternoon of the first day, and march as a knight in his host of
**250** on the nearest castle of a rival line held by **300** (`castleScenario`); the host camps before the walls, the storm goes in at dawn.

## 13. The wall-walk

Wave D, D1. `src/agents/nav/walls.ts` (`WallWalk`), `src/combat/wallwalk.ts` (the verbs), `src/player/body.ts`.

The tops of **walls** (7 m, 9 at level 2), **towers** (11/14), **gatehouses** (6.6/11.5) and the platform of a level 2 **palisade** (1.95 m) are
**floors**, at the heights of the building recipes (`agents/stations.ts walkHeight`). `Nav.walls` keeps them (rebuilt when a building changes: a
wall battered to a breach has no floor left). A body that is *on the walk* (`BodyState.onWalk`) is held to the union of the floors within a
stair's rise (4.8 m) of its own height: the parapet is a wall, it slides along it, it goes from the curtain to a tower and up (3 m/s), and its
height is that of the floor (`NavApi.walkMove / walkTopAt / groundBeside`, additive). The ground navigation is untouched.

- **Up:** *Climb the stairs* near the foot of a flight (a door in every tower and gatehouse, about every third segment of curtain; the foot is
  1.5 m inside the face), or *Climb the ladder* in a storm (the ladder's top is now the real walk); *Man the wall* (a defender's verb) too.
- **On the walk:** he walks, shoots and fights as anywhere; the arena counts him among the men on the walk (`followPlayerBody` reads
  `body().walk`): only they can strike him in melee and he them. Enemy archers shoot up at him from the ground and he down at them.
- **Down:** *Go down the stairs* at a landing; *Jump down from the wall* anywhere (the nearest ground, a wound by the height, `harm`); and if the
  floor is battered away from under him he falls the same way ("The wall gives way under you").
- A game saved on the walk loads with the body set down beside the wall (`placeBody` pushes a body out of a footprint).

The stairs are built now (docs/INTERIORS.md): stone flights up the inner face of one curtain segment in four, a door from each gatehouse's passage into
its left tower with ladders up inside, a ladder on every other length of a fighting palisade, a door and ladders inside every tower up to its top;
they are walked (ramps) onto the walk and off it, and *Climb the stairs* / *Go down the stairs* remain as shortcuts at the same places.

## 14. A save in the middle of a storm

Detail fights are not saved; the military module's record of the battle is (`rec.fight` is a number that means nothing in a new session). A load
puts the game back with the battle, the siege and the army with its plan, and no fight in the zone: `detailOver` finds no one fighting and
`concludeDetail` settles the battle by the macro model at the next step. `tests/sim/military/storm.test.ts` saves in the middle of a storm, loads
into a session with no combat module and runs the battle out.

Since the pass of Dec 24 2026 this holds only for storms the player is not in. His own campaign does not settle a storm behind his back: on a load the
broken-off battle is laid aside (`takeUp`), the host stands before the walls again with the men it has left, and after a moment it goes at them once
more. The gate and the walls are as they were.

## 15. Tests of wave D1

| File | What it pins down |
| --- | --- |
| `tests/combat/player.test.ts` (+5) | the cover table, the movement keys choose the line, a guard on the wrong line, the feint, the tired arm |
| `tests/combat/storm.test.ts` (+2) | the ram and ladder crews come from their companies, the reserve holds back and can be called in, a captain's fall |
| `tests/combat/wallwalk.test.ts` (4) | the stairs up and down, walking the walk, the jump, a ladder landing on the real walk |
| `tests/agents/nav-walk.test.ts` (6) | the floors and their heights, the parapet, wall to tower, the stairs, a wall battered away, a body inside a wall |
| `tests/sim/military/siege.test.ts` (+2) | 250 against 300 and the plan's worth, the retreat |
| `tests/sim/military/storm.test.ts` (+1) | a save in the middle of a storm |
| `tests/app/campaign.test.ts` (3) | the castle scenario, the camp and the dawn storm, the retreat |

## 16. Screenshots of wave D1

Taken with `PORT=5197 node tools/campaign-shots.mjs [duel] [camp] [wall]` (Vite on a private port, headless Chromium, software GL) into `docs/military/`:

- `d1-duel.png` — a duel with steel out: the three lines under the action bar, the foe's blow coming at the body ringed red ("Blow at the body:
  guard K"), the breath bar.
- `d1-campaign-camp.png` — the castle scenario at nightfall: the host camped before the walls (tents, fires, the men round them), the companies card
  at the right (250 men against Château Coury, 299 within; the plan's one line; five companies with their tasks and captains; Storm now and Sound the retreat).
- `d1-wall-walk.png` — the player on the gatehouse of Wexthwaite Castle, six metres above the ground, the gate leaves below him (`placeAt` with a
  height onto the real floor; `body().walk` is true).

# Taking places, and what no one can plan (December 2026)

## Taking a place

A storm no longer lasts until the last man is down (`src/combat/hold.ts`). A place is **taken**:

- when **nine in ten** of its garrison are down, fled or have given up, and more besiegers than defenders are on their feet; or
- when **half** of them are, the lord who holds it (or his captain) has been found and beaten, and there are more of yours standing.

The lord does not stand in the line. He keeps before his hall with two of his best men, so somebody has to go in after him. The meter in
the battle HUD shows the share down, how much is still needed, the numbers standing on both sides and whether the lord holds. When a place
falls the rest throw down their arms, and the flags and the men's coats change to the new lord's (docs/OUTFITS.md §Flags and livery).

**A village with your own men** (`src/sim/hero/seize.ts`): come to its standard with at least four men of your own and pull the flag down
(**E**). The men who keep it turn out, and the same rule decides.

## What happens at the walls

Every 13 to 24 seconds of a storm something happens that the orders did not foresee (`src/combat/siegeEvents.ts`), drawn from what
the two sides can do just then:

| event | what happens |
|---|---|
| A volley from the walls | A shout, 1.7 s, then a sheaf of arrows on the thick of the besiegers. Men with shields get under them; the rest take their chance. |
| A volley at the walls | The besiegers' archers answer. The men on the wall-walk duck and stop shooting for a while. |
| A sortie | The gate opens and up to fourteen of the best come out at the ram. They fight for about 20 s and fall back. If enough besiegers are in the gateway by then, it cannot be shut. Two at most in a storm. |
| Stones from the gate | What is piled over the gate goes down on the ram and its men. Another ram is brought up if there is one. |
| The mine | A stone wall only, once in a storm, and only after the ladders and rams have had their turn (75 s). The sappers fire the props. Smoke comes out of the ground for 10 s, those on the wall with the wit get off it, and it goes down. |

The rolls come from the fight's own random stream, so the same storm happens the same way twice.

**Who fights in detail.** Of a big host sixty a side at a time are drawn and fought man by man. They are picked so that each kind of soldier has its
own share (`takeEven`, `src/sim/military/battle.ts`): a host with one bow in five brings twelve, wherever they stand in the roster.

### Fresh men

In a storm that you are in, the rest are not left out of it (`src/combat/reserves.ts`): up to 260 a side stand behind the sixty. As men fall, those behind
come up file by file, from the camp or out of the yard and the hall, until nobody is left behind. The meter counts them, so a castle with 160 in it has
to be fought for 160 men deep. The besiegers come on in bigger bodies than the garrison. A side cut below 45% of its line sends more, sooner.

**Beaten off.** When the besiegers have nobody behind them and hardly an eighth of their men still stand, the storm fails and the garrison has won.
Where both hosts were in the fight from first to last, the fight itself decides, not the reckoning behind it (`BattleRec.whole`).

**The way round.** A man with a wall between him and his mark goes by the gate, the breach or a ladder instead of pushing at the stones
(`wayRound`, `src/combat/scene.ts`). Three men look for a way each step, and the ways are kept.

On the ground lie at most 130 of the dead.

**Who stands on the walls.** Two in five of the garrison are up with a bow, twelve at the least (`UP_SHARE`, `src/combat/scene.ts`). The rest wait in ranks
behind the gate. Archers near a breach step back from it to shoot. A man on a ladder does not stop to duck.

**When they sally.** Only when the party that would come out is at least about a fifth of the besiegers still standing (`SORTIE_ODDS`).

**Which gate.** A storm goes for a gate in the town's own wall, not the one of the castle inside it: the gate with the most open ground before it, and of two as
good the nearer (`storm`, `src/app/campaign.ts`).

## What gives way

`src/combat/scene.ts`, with docs/WORKSHOPS.md §What gives way for how it looks and who is hurt.

- **The second ram** is set to the weakest length of wall near the gate. Each blow on stone does about three fifths of what one on a
  gate does (`RAM_WALL`); a palisade gives about twice as fast as stone (`RAM_STAKES`). The wall cracks, then at half its strength comes down, and the men on it fall with it.
- **An engine's stone** strikes whoever it lands on. One in five goes over the wall and into a house, and a house hit often enough falls in.
- **A watchtower** is a mark for the engines. It topples with its men.
- **The breach** is a way in like a gate: the besiegers make for it, and the garrison forms behind it.

## Falling back to the camp

- **The camp.** Before a siege the parties from each of your places march in one after another under their own banner and have their
  own fires (`src/app/campaign.ts`).
- **Fall back** breaks off a storm in good order. The ring stays closed. The garrison is left with the men it has lost and less heart, and it
  loses more each day it is pressed. When nothing is left of its heart it opens the gates. So a place can be worn down.
- A knight in his lord's host has to ask. The lord listens when the host has been hard hit, or to a man of 60 renown.

## Sent to the relief

From level 4 a lord may send you to a place under attack (`src/sim/hero/missions.ts`). Six riders go with you. The fight is on when you come:
raiders in the streets, the men of the place against them. The riders keep the saddle, and join the fight once they are within 45 m of it; one left far behind is
brought up again. You have two days. A place you have sworn aid to can send for you as well.

## The king in his hall

From level 12 a lord may send you, alone, against a lord who will not yield. You go in past the watch to the hall where he sits
among his guards, and take him there. You can get away (75 m off): the guards you put down stay down, and the place loses heart for each of
them and each time you came. In the end it sends out the keys rather than have you back. After getting away you lie low for an hour.
Guards of the place who were about their day are called into the hall when the alarm is given. If you win, the place is held by your lord and
its flags change. If you are beaten you are not killed: they drag you out and throw you down before the door, and you may try again after an hour.
If you fight on until you have no health left, you fall as you would anywhere and wake at the nearest abbey or your lord's seat.
Indoors the fighters keep to the floor of the room (`src/agents/hallSpots.ts`).

## Sword and shield

| what you do | what happens |
|---|---|
| Strike a raised shield | The blade springs back and you are held up for 0.42 s, open for part of it |
| Raise your guard on the line of the blow, just before it lands (0.24 s) | The blow is turned aside, and you may answer |
| Hold the strike (a heavy blow from above) | Bites deep into the shield. An axe or a mace takes much more than a sword. At nothing it **splits** |
| Strike from behind your guard (guard, then strike) | A **jab**: quick, cheap, seven tenths of a thrust, and most of it gets past a shield, above all from another side |

The bars in the fight show both shields. Yours is remembered after the fight (`src/sim/shield.ts`): a smith, a carpenter or an armoury makes it whole
for a few pence, and rawhide binds it to 60% anywhere. A famous city's shield stands 1.4 times as much.

Tests: `tests/combat/hold.test.ts`, `siegeEvents.test.ts`, `shield.test.ts`, `tests/sim/hero/seize.test.ts`, `missions.test.ts`,
`tests/agents/hallfight.test.ts`.

## Every weapon its own way

Each kind of weapon has a style of its own (`src/combat/styles.ts`): a chain of three quick blows, a big hit, blows that follow one another into
a finisher, one out of a dodge or a run, and one off a parry. The harm and reach are the weapon's own; a style bends them.

| Weapon | How it fights | Click, click, hold | Click, hold |
|---|---|---|---|
| Sword | Even and quick; parry and answer | Leaping blow | Point after edge |
| Two-handed sword | Slow and wide, goes through several men | Splitting blow | Half-sword thrust |
| Axe | Hard on shields | Splitting axe | Hook his shield, then a click hews |
| Mace, hammer | Staggers, tires a guard, mail does not help | Skull-breaker | Guard-breaker |
| Spear | Long and quick; poor when he is close | Sweep (trips) | Low sweep |
| Bill | Long, pulls riders down | Hewing blow | Hook and drag |
| Staff | Knocks legs away | Head-cracker | Leg sweep |
| Knife | Very quick; half as much again on an open guard or a back | Collarbone stab | Hamstring cut |
| Fists | Jab, cross, hook | Boot to the chest | Hook to the jaw |

- **Dodge** (Space) goes the way the keys say; running it is a roll. Nothing touches you for a moment. A blow struck out of it, or at a run, is a rushing one.
  A dodge at the last moment leaves the other man open.
- **Guard and Space** drives him back: the shield in his face, or a boot without one.
- **Guard, then a click** is the jab. **S and a click** cuts low, **A or D and a click** thrusts. **W and a click** is now the next blow of the chain.
- The card in the fight names the blow just thrown and what follows from it.
- Other men use the same styles, and choose by what the player does with his guard.

The movements are 31 motions from the free CC0 libraries of Quaternius (Universal Animation Library 1 and 2) and KayKit (Adventurers), carried over to
the game's own figures by `tools/motions/build.mjs` (credits: `src/assets/characters/human/MOTIONS.md`). No package was added to the game: they are read as data. Hips, chest and feet
move on their own, so a man steps round his foe while he faces him. Tests: `tests/combat/styles.test.ts`, `combo.test.ts`.

## The great cities

New games (`greatCities`, `src/world/greatsites.ts`) put the great cities on ground of their own: up to four on the water, with their walls down to the
shore; one on a level shelf cut into a mountainside, the rock going up in steps behind it; the rest on the plain. The line under the clock says which. There are
more villages as well. Games saved before this keep the world they have. Tests: `tests/world/greatcities.test.ts`.

New games are also larger (`broad`: 20 km across, as against 16): more villages, cities with more streets, walled manors of great families with guards at their doors, a second market, a barracks and a dovecote. Mountain
roads are graded, so that they no longer fold over themselves. Older saves keep their world and its size.

## Cities at war

A few pairs of great cities of different crowns are always at odds (`src/sim/wilds/fronts.ts`). Sharpened stakes lie before their gates, armed men stand among them, and no stranger gets in on the toll alone: give your
word, slip the sergeant something, or turn back. Now and then the enemy is at the gate when you come. Go round, or stand with the city: its gate is open to you afterwards.

## The high seat

You take the realm for your lord first. With three places won in war, renown 60 and four men of your own you may tell him that his chair is yours (E on him; `src/sim/hero/usurp.ts`). It is settled there, to the
death, his household against you and yours. Win, and his places and his host are yours: you serve nobody, name the next town yourself, and hold what you take. Lose, and you are in a dungeon without a lord. In the tale this is the chapter
*The High Seat*, and you may also leave him his chair.

## The yard

Pells, straw men, quintains and targets are things of their own (`src/combat/dummies.ts`). Stand before one with the right weapon and strike: it rocks, the quintain swings round, the arrow stays in it, and you learn. Next to it in the
air you learn nothing.

## Walls within walls

In new worlds (`WorldGenOptions.concentric`, saved like the others: old worlds keep the castles they have) a great lord's stone castle has two rings, as at
Beaumaris and Harlech: a low outer wall with round towers at its corners and along its sides and its own twin-towered gatehouse, and fourteen metres behind it the
high inner wall with towers of its own (`ringed` in `src/world/layout/castle.ts`). Where the ground is too rough for two it has one.

**The outer gate is the one that is stormed.** The inner one stands open whatever the alert, for the garrison's coming and going, unless its lord has it locked
(`src/core/wards.ts`, used by the alert, the storm and the army's line).

How a castle is built follows its country: honey ashlar with pale string courses (the Angles), brick on a foot of boulders (the northern plain), pale stone
in bands (the Franks), dark stone in bands (the west), fieldstone (the north and the isles). All have battered feet, corbelled parapets with
loops, coped merlons of which one in a dozen is broken, and here and there ivy.

## By the drain

From level 9 a lord may ask you to open the gates of a city from inside, and a hero in a siege camp can choose it there (**E**, Go in by the drain;
`src/sim/hero/inside.ts`).

1. A grating in the bank outside the wall leads down into the sewer (docs/INTERIORS.md §Below). People live there and charge a toll.
2. The ladder at the far end comes up in a street.
3. A sergeant and three men stand inside the nearest gate. Tell the sergeant that you are the relief (your name and the dark help), or fight. Someone
   who only stands about near them is challenged.
4. **E** on the gate lifts the bar. Nine of your own men run in, and the garrison comes down the street. Beat it and the city is taken. If there is a siege,
   it ends with that.

If you walk away from that fight your men are thrown out and the bar goes back; you may try again after two hours.

**Beforehand**, once each. The bell and the barrel help against the lord in his hall as well: each leaves him one guard fewer.

| Where | What | What it does |
|---|---|---|
| The church | Cut the rope of the alarm bell | Fewer of the garrison come |
| A stable | Turn the horses loose | They come on foot, three levels worse |
| An alehouse, tavern or brewhouse | Send the watch a barrel (45d) | They see half as far, and are easier to talk round or rob |

## The keys of the inner gate

A royal castle inside a city has a wall and a gate of its own. While you are after its lord that gate is kept locked. The captain of the watch stands before it
with the keys on his belt. You can cut them from it (best from behind and in the dark, best of all as a thief), buy them, or fight him and his two men for them. Then **E** on
the inner gate.

## Their armoury

The barracks, the keep and the great hall of a hostile place have an armoury: **E**, Break open the armoury. It gives a weapon of a kind you do not carry
yet, and more off the racks. While a fight is on nobody more comes; otherwise up to three men do, those within 45 m of the noise. It fills again after 24 days.

A weapon or a shield can be changed **in the middle of a fight** while no enemy is within 5 m of you (the Hero page, **U**). Armour cannot.

Tests of these three: `tests/sim/hero/inside.test.ts`, `tests/sim/hero/rearm.test.ts`.

## Slip or guard

Each way of not being hit is good against some weapons (`src/combat/strike.ts`).

| against | guard | dodge |
|---|---|---|
| Sword, axe, knife | stops it, but a low cut gets under the shield | best: nothing touches you while you slip it |
| Spear, bill, lance (1.6 m and longer) | best | the point follows a man who goes too soon or straight back; go sideways, or at the last moment |
| Arrow, bolt | the shield takes it | works if you go as it flies |

A blow slipped late leaves him open: strike at once. Two dodges cannot follow each other without a breath between.

## The castle assault, ready to play

*Load Game* on the main menu (`src/app/assault.ts`). It is the ordinary game, set up at one hour: a hero of level 12, armed for his calling, a man of a lord
whose host of about 320 lies 150 m from a rival's stone castle with 160 in it. He leads a file of eight. The land is always the same (seed
`stormfront`), and so is the castle.

- **It is close.** The host is four levels better than the garrison, man for man, to make up for the wall. Left to itself the storm was beaten off after
  about eight minutes, in two runs; in the second only six of the garrison were left. With the hero putting a man down every twelve seconds
  the castle fell in five, in one run. All were driven by script.
- **To win:** nine in ten of the garrison, or half of them and the man who holds the place, who keeps before his hall.
- **Afterwards** the game goes on as any other.

Tests: `tests/app/assault.test.ts`, `tests/combat/reserves.test.ts`.

## From the camp to the wall

Nobody is set down before the gate any more (`src/combat/muster.ts`, December 24, 2026).

1. **At the camp.** The camp stands about 64 m behind the line, and stays standing during the storm. At first light the host is called to arms where it is: men take their arms, the ram's crew goes to its beam, the ladders are taken up.
2. **The walk.** They go to the line rank by rank at a walking pace (2.6 m/s). The ram and the ladders are brought up with them. You walk too. "Your place in the line" is on the compass, with a ring on the ground. Your weapon stays sheathed.
3. **The line.** The captain says a few words. The trumpets sound when you are in your place and at least 80 in 100 of the men are in theirs, and not before 24 s. If you do not come, they go without you after 100 s.
4. **Too early.** Going at the wall alone, or shooting, begins it at once: "They have seen you!".

Until the trumpets nobody shoots, no clock of the battle runs, and commanders give no orders. A storm that was fought on another day before the same walls forms up again from the camp. `tests/combat/muster.test.ts`, `tests/app/campaign.test.ts`.

**The ram strikes what it breaks** (`src/core/ram.ts`). It comes onto the line of the gate first, goes straight up it, squares itself, and stops where the iron head meets the gate at the end of the stroke. The blow, the splinters, the sound and the damage come at that moment and at that place; the drawing uses the same numbers. While the gate is open for a sortie the beam hangs still. A second ram waits behind the first. `tests/combat/ram.test.ts`.

**No courtesies in a storm** (`src/sim/military/underArms.ts`). No toll at the gate, no watch or patrol that stops you, no summons, no livery stable notice, no greeting: not while the place is being stormed, not while you are fighting, and not for three days after it is taken. `tests/sim/underArms.test.ts`.

**The mouse is never dead.** A conversation ends when a fight comes upon you. A blow or a guard takes your hands off the ram or any other job (not off a ladder). A bow taken up behind a raised shield brings the shield down. A mouse button let go outside the window is noticed at the next move. Out of breath, the game says so. `tests/combat/player.test.ts`, `tests/combat/warActions.test.ts`, `tests/player/mouse.test.ts`.

## Battle mode

**C** in a battle where you command men; in a battle of sixteen or more it opens by itself when the fight begins, unless you are a soldier with a squad in
another man's host (`src/ui/panels/battle.ts`, `src/sim/military/report.ts`). The world runs slow, and you look down on the field.

- **Who commands.** Your own men are always yours. In another man's host you lead a squad from level 7 and a company from level 13.
- **What the scouts say**, on the left: how many they are and of what kind, how far off, in what heart, their level against yours, who leads them, and how it is
  likely to go.
- **Where to attack from.** In the open: head on, either flank, or from behind. Each is judged by their bowmen, their horse, the slope and the water. Before a wall: the gate,
  a breach, or each side, by how many stand on it and whether a ladder can go up there. Point at one to see the way drawn on the ground. Click it and the chosen group goes; if you
  choose *All*, the archers hold them from the front while the rest go round.

## Fire and rebuilding

- **A burning building** (`src/sim/happenings/disasters.ts`): thatch and timber burn, stone does not. A torch or a fire arrow starts it. It spreads to the houses beside it, faster in a dry spell. Those who see
  you do it hate you for it, all over the place.
- **In a storm** the attackers burn up to four houses, and your men do it for you.
- **Towers, gatehouses and stone keeps** can be fired from within by hand: floors and roof burn and the shell stands.
- **Rebuilding** (`src/sim/happenings/rebuild.ts`): a scorched roof the neighbours mend. A house burnt out is raised again by a crew, from the footings, in stages, and
  its lord or its family pays for the stuff and the hands. A city works on four at once, a town on three, a castle on two, a village on one. Where nobody has the money the black gap stays.
  Nothing is begun while something still burns or an enemy lies before the walls.

## The tide of war

`src/sim/hero/tide.ts`. The kings and lords do not wait for you.

1. Every six to eleven days one of them gathers a host. Word of it reaches you.
2. Two to four days later a letter comes: *King X has taken Y from Z.* The place and up to three villages about it are his: flags, garrison, taxes, burnt houses.
3. If he is no friend of your lord he sends riders after you, every two to four days, for most of a month. They attack on sight.

A treaty with the place, or time, calls them off. The War page lists who is after you and the letters so far. A place you hold, your home, and wherever you are standing never fall behind your back:
those are fought for with you there.

## The war map

`src/sim/hero/marshal.ts`, `src/ui/panels/warmap.ts`. **C** opens it outside a battle; it is also in **M** and on the War tab. It opens at level 12 (`COMMAND_LEVEL`), or sooner in the story: at the
ford the captain gives you the command, and calling out the men is a step of that chapter. After *Captain of the March* the friendly lords send their men too.

- **The land.** The same map as **M**, washed in four colours: gold yours, blue allied, red against you, plain for everybody else, with the count of each. Pennants are hosts, with the
  number of men; arrows show where they go. A red ring is a place somebody marches on.
- **Who is who.** Your own places, your lord's and his kin and vassals, treaties, houses at war, what a place thinks of you, and the two camps: of the dozen lords nearest to your lord, up to four
  stand with him and up to four against him. A war between their kings changes the colours, whatever they were; word of it comes to you the same hour.
- **Calling out.** Your lord's men, your own places', and later the friendly lords'. You pay their bread. They gather before their gate, serve sixteen days, then go home and rest for five.
- **Sending.** Choose a host, click a place: *storm*, *siege* (slower, fewer dead), *raid* (cattle and money), *guard*, *home*. The card says how many stand there and how it is likely to go. What the story keeps
  for itself, and land of the Church, cannot be attacked.
- **Being there.** *Ride with them* puts you at their head: the camp, the line and the storm are played, and a place taken so counts as yours. *Wait for word* lets the days run till a rider comes.
- **They move too.** Every five to nine days one of the lords against you gathers a host for a place on your side. Word comes first. A host on guard there may beat them off.

One host at a time, two from level 16, three from 22, and one more as Captain of the March.

## Engines

Few places know how to build a throwing engine: the greatest city and some of the others, which keep a yard by the barracks with two of
them standing in it. Its master engineer sells one for £1 11s 8d (380d) to a man who is somebody there; at most three go with a host. They
stand behind a besieger's camp, and on the open ground within a rich city's walls. Three men serve one, and with those down it is idle until
others take it up. A stone goes 24 to 175 metres, about one in fifteen seconds, at the walls, the thick of the enemy, the ram, or the engine
that throws back. Whoever it comes down on is dead under it and those beside him are thrown down. It is seen coming.
(`src/combat/engines.ts`, `src/sim/military/engines.ts`, `src/sim/wilds/yards.ts`)

Above the gate there are cauldrons, of water, hot sand or, rarely, oil, for whoever is at the ram or at the foot of a ladder.

## In the field

Before the lines meet each general makes his plan: archers up on a rise within reach; a few horse or light foot sent wide to come in on the
enemy's archers or captain; the best foot kept back as a reserve; and sometimes a retreat that is not one, which turns when the others have
broken their ranks to run after it. Each is signalled by trumpet. A side that has lost half of itself and is outnumbered draws off in order,
the archers last. The hero's own men take no part in this: they are his to place. (`src/combat/tactics.ts`, `commander.ts`)

## Word of a host

A place that hears of a host of thirty or more calls in the men of its lord's other lands, and they gather there. Then he chooses by the
numbers and by his temper: to stand behind the walls with the gates shut, or to march out and meet them on open ground. A host that finds
more within than it can hope to beat turns back; one that the hero rides with sits down before the walls instead.
(`src/sim/military/answer.ts`, `src/app/campaign.ts`)

## What a castle is made of

Within: hall, keep, chapel, barracks with an armory behind a partition, stable, smithy, bakehouse, granary, well. Outside the gate: its home
farm, with six cottages, a barn, a cowshed, a henhouse and strips, and the people who work them. Cities have an infirmary (kept by monks and
a nun), a slaughterhouse, a second warehouse and a stable besides; towns have barracks, a granary and a stable. This is the world option
`castleLands`: worlds made before it stay as they were. (`src/world/layout/castle.ts`, `town.ts`, `src/sim/population.ts`)

## From under the floor

The first city the hero takes, he takes for his lord, and not by storm. In free roam the lord (or urging him to it) offers it from level 9;
in the tale it is the chapter of that name in the fourth act. In by the grating in the bank, along the sewer, up the drain into the castle's
dungeon, where there is somebody in every cell. The gaoler has the keys. Every prisoner let out comes along; at the armory each of them gets
a weapon, armor and two levels. Then three of the guard come down the stair, and up in the court there are four to eight more, a bowman among
them. Then the hall, and its lord. The city goes to the liege and does not count towards a place of his own. The marker leads from one step to
the next. Captured half way, he can get out of the cell and go on. (`src/sim/hero/stroke.ts`; tests: `tests/sim/hero/missions.test.ts`)
