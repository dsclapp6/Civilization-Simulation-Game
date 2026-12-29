# The open road (owner's pass, December 2026)

What you meet between one place and the next, what you can do to it, and how it is remembered. In any run; a few rules below are
for hero runs only (docs/HERO.md).

## Getting about

| | Speed |
|---|---|
| Walk (the last steps up to somebody) | 1.6 m/s |
| Run, the default | 4.2 m/s |
| Run hard (hold **R** or Shift) | 7.8 m/s |
| Horse: walk / trot (the default) | 2.2 / 7 m/s |
| Horse: canter / gallop (hold **R** or Shift; the gallop comes after 0.8 s) | 11.5 / 17 m/s |

On foot you move the way the keys point, at once: **W** goes forward, **W** then **D** bends round to the right, and **D** alone
turns you to the right where you stand. With the weapon drawn **A** and **D** step aside, to circle a foe. The body turns after the
movement instead of the movement waiting for the body.
(`src/player/movement.ts`, `src/player/body.ts`)

## What grows and what runs

- **Berries.** Bushes stand along the roads and at the wood's edge. **E** picks them: strawberries in spring, raspberries in summer,
  brambles in autumn, nothing in winter. A stripped bush bears again after three days. Some valleys are thick with them and the next has
  hardly any (`src/world/plenty.ts`).
- **Game.** Deer, boar, hares and foxes can be hunted with any weapon, on foot or from the saddle. A beast that is hurt bolts; a
  wolf, a boar or a dog turns on you.
- **Meat.** A killed beast leaves a carcass for about seven minutes. **E** takes its meat and hide.
- **Somebody's cow** is meat too, but its owner thinks less of you and so does the village.

(`src/sim/wilds/things.ts`, `src/combat/freestrike.ts`)

## Who goes along the roads

A party comes into sight every 35 to 70 seconds you are on a road, at most three at a time, going from one real place to another:

- **Traders** with a laden wagon (cloth, wool, salt, iron, ale, hides, cheese, honey or salt meat), a carter on the box and guards.
- **A noble** in a carriage, with mounted knights riding about it.
- **Plain folk** walking to market.
- **Highwaymen**, who step out of the trees and ask for your purse. Draw your sword, throw them some money, or stare them down
  (your level, valour and charm against theirs).
- **Highwaymen at work** on somebody else's wagon. Drive them off and the wagon's people thank you, and their town hears of it.

**Robbing a wagon or a carriage.** **E** on it. While it has guards that is an attack: they come at you, the knights on horseback.
Kill or rout them and **E** again empties it: the coin, the goods, and from a carriage a good piece of gear.

(`src/sim/wilds/parties.ts`, `src/sim/wilds/roads.ts`, `src/assets/roadWorks.ts`)

## Riding away

You do not have to answer robbers, nor fight them.

- **When they stop you** the card has *Ride for it* (*Run for it* on foot). Pressing a movement key does the same.
- **In the saddle at a trot or faster** your weapon stays where it is when they come at you, and the reins stay yours. **G** draws it if you
  would rather fight.
- **Once the nearest of them is 45 m behind you** for a second and a half, the fight is over. Nobody has won it. They stand and look after you.
- **On foot** you can get clear as well, with **R**. Your weapon stays put away while you make ground, until you strike, guard or stop. A robber who
  has a horse will catch you up.
- **On the map** a rider gets away from outlaws and wolves about nine times in ten.

A duel, a battle and a storm are not left by walking off.
(`gotAway`, `src/combat/arena.ts`; `src/sim/wilds/parties.ts`, `camps.ts`; `src/player/encounters.ts`; tests `tests/combat/escape.test.ts`)

## Striking anybody

A blow or an arrow needs no fight to be under way. It lands on whoever is in its path, from the ground or from the saddle:

- A **villager** is hurt and runs, or falls on his knees. The people within 30 m take fright for ten to twenty seconds, then come
  back to what they were doing.
- **Fighting men** within 42 m who see it (knights, men-at-arms, soldiers, archers; six at most) come at you.
- The place the victim comes from hears of it.

(`src/combat/freestrike.ts`; tests `tests/combat/freestrike.test.ts`)

## What a place thinks of you

Every place keeps an opinion of you from −100 to +100, and the county round it hears a part of each deed. It fades by about 1.2 a
day towards nothing. (`src/sim/standing/index.ts`)

| Standing | Word | At its gate |
|---|---|---|
| 50 and up | honoured | no levy |
| 15 to 50 | liked | half the levy |
| −15 to 15 | unknown | the levy |
| −55 to −15 | distrusted | double |
| below −55 | **hated** | shut to you, until you pay amends |

It also moves the prices you are given at market there, a little. In a hero run the men of a place that hates you come for you on
its land; you are not an outlaw of the whole realm for it.

| Deed | Standing where they come from |
|---|---|
| You strike one of theirs | −5 (a man-at-arms −8, a knight or a lord −12) |
| You kill one of theirs | −14 (a man-at-arms −20, a knight or a lord −30) |
| You draw on their travellers | −6 (a noble's −10) |
| You rob their wagon / their carriage | −14 / −26, half of it if nobody is left alive to tell |
| You kill a cow, an ox or a horse / a sheep, a pig or a goat / a hen | −7 / −4 / −1 |
| You force their gate | −8 |
| You save their traders | +9, and +4 where they were going |
| You rid their road of highwaymen | +3 to +5 |

The great choices of the story count as well (a charter sealed, barns burned). See docs/STORY.md.

**It is the whole place that thinks it.** What you did to one of its people is known to all of them: strike a knight of Fairbury and everyone in Fairbury starts from a colder
opinion of you, on top of what each has seen himself. It works the other way as well.

## The levy at the gates

It pays for the streets. It opens no lord's door (§At a lord's door).

Walled cities and towns have two wardens at each gate. A stranger pays to come in: **4d at a city, 2d at a walled town, twice that
with a horse**, once a day and good at every gate of that place. The question comes up as you near the gate, sooner the faster you
come, and stands until you answer it or go away.

- **Pay**, and walk in.
- **Not today**: stay outside. Walk in all the same and the wardens come after you.
- Where you are hated the gate is shut. **Amends** (40d and up, by how much they hate you) open it again.

People who live there, its lord, and captives led in pay nothing. (`src/sim/wilds/gates.ts`, `src/ui/panels/meet.ts`)

**The wall has no holes.** In a new game the pieces of a town's wall run into its towers and gatehouses, so the only ways in are the gates
(`closedWalls`, `src/world/layout/town.ts`; checked by `tests/world/walls.test.ts`). People plan their way by the gates (`src/agents/nav/path.ts`).

**A gate that is barred** (in an alarm, and by night when the place is on watch) is not the end of the road. The watch lets its own people through by the
wicket, the small door in the gate. You can ask too: **E** at the gate, *Call to the watch to open*. They refuse a man who is
hated there or whose House is at war with theirs, and anybody while there is fighting. From inside they always let you out in quiet times.

**Horses.** A city wants to know what you bring in. At the gate you may buy a permit for the horse (ninety days), bribe the guard to look away once, or leave it outside and go in on foot. A free city (docs/HERO.md
§The two houses) asks for nothing.

## The garrison

In a walled place men and bowmen stand on the walls and pairs walk the streets (`src/sim/wilds/guards.ts`). A guard who has you before his eyes while you force a door, break a chest, strike somebody or
walk into a barracks runs at you and calls those round him. With his back turned, or a house between you, he sees nothing. Beaten there, you wake in the dungeon.

## Inns

On the long roads between towns stand inns with a stable, a well and pigeons. A bed costs 3d and mends you wholly.

## Patrols in a hero run

A lord's patrol still rides at a man on land where he should not be (docs/LAW.md). In a hero run none is sent within 220 m of the
place the story has sent him to, and no second one within five minutes of the last. (`src/sim/law/watch.ts`)

## Camps

**Your own** (`src/sim/wilds/camps.ts`). Hold **E** in the open, clear of the houses, and *Make a campfire*: it wants firewood. A fire left
to itself is out, and gone, a day later. More wood gives it another day. Pitch a tent by it and sleep. Over the fire:

| dish | needs |
|---|---|
| Roast meat | meat |
| Grilled fish | fish |
| Stew | meat, vegetables and a pot |
| Pottage | vegetables and a pot |
| Porridge | oats and a pot |

Raw meat and fish can be eaten as they are. They fill you less and may make you ill. A hot meal is worth about twice a cold one.

**Other people's.** Travellers who have stopped by the way, met every three to five minutes on the open road: traders, pilgrims, envoys going
from one lord to another under their banner, soldiers, and robbers. Honest ones share their fire. Soldiers want to know who you are. Robbers want
your purse.

## Patrols and watchmen

Every place asks first **how you stand with its lord** (`footing`, `src/sim/wilds/question.ts`): *ours*, *friend*, *stranger*, *enemy* or *wanted*.

- **On the road** a patrol stops a stranger at about fifteen metres and asks who he is. Men of your own lord, and of a lord who thinks well of you,
  ride by with a word.
- **At the edge of a village** pairs of the lord's men walk the bounds; at a walled place they go round under the wall and guard the castle's
  door (`src/sim/wilds/perimeter.ts`). They see 30 m by day and 15 m by night, and hear a man 6 m behind them. You are a man of
  war to them with a blade in your hand or three men or more at your back. Sheathe it and walk in alone, and nobody troubles you.
- **An enemy** who comes past the line and is seen has six seconds to turn about. After that they attack.

What you can answer: your true name, a false one (a ready tongue helps, a war-band does not; a thief lies best), something for their
trouble, turn back, or your sword.

## Stalls

Every village has a stall on its green (`src/sim/wilds/stalls.ts`): bread, meat, ale, plain clothes, bandages, torches. Towns and cities have their markets, and there the
good armour and weapons are, at prices that take a while to earn.

## Chests

Chests stand in people's rooms (`src/sim/wilds/chests.ts`). A cottager's holds pennies, a merchant's or a guild's some shillings, and a lord's strongbox six to
fourteen shillings and more in a great city. The good ones are locked. They fill again in a fortnight. They belong to somebody: be seen at one and you are a thief, and
an armed man near by comes at the cry.

## Signposts

`src/world/signs.ts` (which place, which way, how far) and `src/render/vegetation/signLetters.ts` (the painted names). A post stands at a fork, where a village's road
begins and at town gates. Each arm **points along the road that leads to the place it names**, by the shortest way over the roads, and says the
distance. At the edge of a place one arm points back into it.

## Tests

`tests/sim/wilds.test.ts`, `tests/sim/camps.test.ts`, `tests/combat/freestrike.test.ts`, `tests/sim/law/watch.test.ts`, `tests/player/movement.test.ts`.

## Tents

A tent is 7 metres across and its canvas stops a man everywhere but at the door. Anybody may walk into one; one may sleep in his own, or
in one that nobody is left to guard. His own is bought as a good (`tent`), carried rolled up, goes up wherever the ground allows, and comes
down again. (`src/sim/wilds/tents.ts`; tests: `tests/sim/camps.test.ts`)

## The horse's load

**B** beside her opens the saddlebags, where single things go over (HERO.md, *Saddlebags*). One action beside his horse ties on what is heavy: the tent, bags, sacks, spare harness. One horse carries it, and it is seen on her
back, with the reins knotted on her neck when nobody is up. It costs her pace, up to 95 kg; the armor on her rider's own back does so
too, and he feels it on foot. (`src/sim/wilds/packs.ts`, `src/assets/animals/quadruped.ts` `buildLoad`)

## Forage

Berries, windfall apples, mushrooms, nuts, herbs and the vegetables at the edge of a garden can be picked up off the ground with **E**.
Arrows that have been shot and lie or stick within reach are picked up in passing. (`src/sim/wilds/things.ts`)

## At a castle's gate

Four of the garrison stand at a castle's gate by day and by night. The lord's own people go through with a nod. Anybody else is
asked his business: he may give his name, make something up, turn about, or draw. Money does not open this gate. Whoever is let in leaves his arms
there (§At a lord's door). Whoever is seen inside without leave is told so, and five seconds later they are on him. An enemy is not told. Archers stand on the
walls, and pairs of men walk the yard. While the errand of docs/WAR.md §From under the floor is going on nobody stops to ask.
(`src/sim/wilds/wards.ts`, `guards.ts`)

## At a lord's door

A palace, a keep, a hall and a manor are shut to strangers at every hour (`src/sim/wilds/halls.ts`). All of them have a leaf in their front door. E knocks. A friend is received, and so is anybody
of renown 35 and whoever has an errand there; for the rest it is a question of what they have heard of him, asked once a day. Where he is an enemy, knocking brings the guard.

Before the palace of a city the watch asks first (`src/sim/wilds/perimeter.ts`): whoever it lets by gives up his arms there and then, and the great door is open to him.

Nobody goes in armed. Weapons, shields and arrows hang at the door (`HeroSave.racked`), his men wait outside, and he has it all back when he comes out. If
they become his enemies while he is inside, his arms stay on the nail and he has to go and take them. His own lord's doors are open to him as he is. Picking
the lock, forcing the door, a stroke by night and a storm ask nobody, as before.

## The peace of a town

City gates have four men and town gates three. A bare blade within the walls is given six seconds to go away. A stranger met on the street
between ten at night and half past four pays sixpence. An enemy, or a man wanted there, has the watch on him in about a second.
(`src/sim/wilds/guards.ts` `orders`)

## Those who pass by

When highwaymen fall on the hero and a merchant's guards, a patrol or two or three knights are near enough to see it, they make up their
minds: they come in on his side, or put their heads down and spur away. Sometimes such knights are on the road when it begins. When it is
over they say a word and ride on. (`src/sim/wilds/parties.ts` `witness`, `aid`)
