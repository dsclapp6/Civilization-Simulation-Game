# The open road (owner's pass, December 2026)

What you meet between one place and the next, what you can do to it, and how it is remembered. In any run; a few rules below are
for hero runs only (docs/HERO.md).

## Getting about

| | Speed |
|---|---|
| Walk (the last steps up to somebody) | 1.6 m/s |
| Run, the default | 4.2 m/s |
| Run hard (hold **Shift**) | 7.8 m/s |
| Horse: walk / trot (the default) | 2.2 / 7 m/s |
| Horse: canter / gallop (hold **Shift**; the gallop comes after 0.8 s) | 11.5 / 17 m/s |

On foot you move the way the keys point, at once: **W** goes forward, **W** then **D** bends round to the right, and **D** alone
turns you to the right where you stand. With the weapon drawn **A** and **D** step aside, to circle a foe. The body turns after the
movement instead of the movement waiting for the body.
(`src/player/movement.ts`, `src/player/body.ts`)

## What grows and what runs

- **Berries.** Bushes stand along the roads and at the wood's edge. **E** picks them: strawberries in spring, raspberries in summer,
  brambles in autumn, nothing in winter. A stripped bush bears again after three days.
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

## The levy at the gates

Walled cities and towns have two wardens at each gate. A stranger pays to come in: **4d at a city, 2d at a walled town, twice that
with a horse**, once a day and good at every gate of that place. The question comes up as you near the gate, sooner the faster you
come, and stands until you answer it or go away.

- **Pay**, and walk in.
- **Not today**: stay outside. Walk in all the same and the wardens come after you.
- Where you are hated the gate is shut. **Amends** (40d and up, by how much they hate you) open it again.

People who live there, its lord, and captives led in pay nothing. (`src/sim/wilds/gates.ts`, `src/ui/panels/meet.ts`)

## Patrols in a hero run

A lord's patrol still rides at a man on land where he should not be (docs/LAW.md). In a hero run none is sent within 220 m of the
place the story has sent him to, and no second one within five minutes of the last. (`src/sim/law/watch.ts`)

## Tests

`tests/sim/wilds.test.ts`, `tests/combat/freestrike.test.ts`, `tests/sim/law/watch.test.ts`, `tests/player/movement.test.ts`.
