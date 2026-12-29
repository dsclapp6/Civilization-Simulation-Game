# Work you can see, works that grow, and what gives way (December 2026)

Three things that belong together: people strike the thing they are working on, a town's buildings go up by stages under people's hands, and
whatever stands can come down on somebody.

## Yards

`src/sim/workyards.ts` lays out what stands before a workshop, a barracks or a craftsman's home, and where a person stands at each thing.
The economy's prop feed draws the things and the agents' schedule sends people to them from the **same layout**, so the hammer comes
down on the anvil. A round is a circuit of stops with the seconds spent at each. The rounds of one yard run on one clock: the striker
stands across the anvil exactly while the smith holds the bar on it.

| Place | What goes on |
|---|---|
| Smithy | The smith heats the bar, forges it, quenches it. A striker with a sledge, and at the bellows between heats. A founder melts bronze and pours it into the moulds (pommels, buckles). A bladesmith at the second anvil, a grinder at the stone. |
| Bloomery | Hammering the bloom while it is hot, and working the bellows. |
| Carpenter, wheelwright, cooper, fletcher | Sawing and squaring at the trestles, driving spokes and hoops, fletching at the bench. |
| Barracks, training yard | Sword at the pell, spear at the straw man, pairs who strike and guard in turn, a rank that watches. |
| Horse lane | One rider at a time tilts at the quintain with the lance couched, and trots back round behind it. |
| Others | Tanner, weaver, spinner, baker, butcher, alewife, potter, chandler, mason. |

**Steel is forged, not cast.** Swords and armour are hammered out. What is poured is bronze and pewter: the fittings.

**Fields.** Hay and stubble are raked, in rows. **Patrols** go on foot or in the saddle.

**What a stroke throws up** (`src/agents/workfx.ts`): sparks, chips, stone dust, steam and glare, told from the phase of the animation, so
the spark flies when the hammer is down. Seen within 48 m and heard within 30 m (the `noise` event).

**One thing, one person.** The bar lies on the anvil before the hammer falls, and tongs hold it. Nobody stands where somebody else is standing: every stop of a yard is taken by the one who comes to it
first (`src/sim/workyards.ts`). A finished blade is carried to the man who ordered it, a cooked meal is ladled out and handed over.

**A day of small jobs.** Between their work people fetch water, feed hens, sweep, buy bread, have a word with a neighbour and go on (`src/agents/itinerary.ts`). Each has an order of his own, new each
day. At night they go to bed.

## The mill

Somebody works at every windmill: fills sacks, ties them and carries them to the cart.

## The town's stores

Each place has a store of its main goods with a bar for how long it lasts (E at a granary or the market). Hunters go out with bows in the morning and carry deer home; what they bring is counted in.

## The plough team

`src/sim/ploughing.ts` (the way over a strip and the hours), `src/agents/ploughteams.ts` (the teams), `src/assets/ploughWorks.ts` (plough and yoke), `src/render/fields.ts` (the soil).

Two oxen under one yoke draw a wheeled plough with a mouldboard. A man holds the stilts, and a boy, a woman or another man walks beside the beasts with a goad.
Full teams were larger (up to eight oxen, often four or fewer, lent between neighbours); two are shown.

- **The way.** The first furrows go up and down the middle of the strip and the rest outwards from them, always turning to the right, so every slice is thrown towards the middle. That is what made the ridges of ridge and furrow. The team turns on the headland, 5.6 m kept free at each end inside the strip.
- **The pace.** One strip is one day's work: 8 to 16 furrows, about 900 m, at an ox's walk. The farm still lands the strip at its own hour (docs/ECONOMY.md). The team works the daylight hours of the day before that, so it is done when the strip is.
- **The soil** is turned exactly as far as the share has come. Without a team near you it follows the day's progress, furrow by furrow.
- **The people** are the holder's own household if they can be spared, else others of the village who work the land. They are there when the day's work starts, eat by the plough at noon, and lead the oxen home at night. The plough stays in the field.
- **All the warm half of the year.** On every working day of spring and summer two strips of the fallow are stirred to kill the weeds, those nearest the houses first
  (`StripFeed.stir`), so a team is out from the first morning of a game. It is for the eye: the strip stays fallow in the books until its own ploughing in autumn.
- **How many.** As many as the village has pairs of oxen, six at most, on strips within 250 m of you. Other strips being ploughed have people breaking clods on them.
- **In its way.** Stand before the oxen and the team stops, and the driver tells you to stand clear.

**Your own ploughing** (own team or hired) uses the same thing: you walk behind the plough with your hands on the stilts, and somebody of your house or the village drives. A step aside lets go. The team waits a minute for you, then goes home.
Your bouts tell hours in a minute or two, so more is done than you walk: at the end of a furrow those done meanwhile are turned over while you come round, and the rest in a few seconds when the strip is finished. With only a spade there is no team, and no change.

## Works

`src/sim/construction/common.ts`. A town is never finished. Each place takes up one work at a time: a well, a watchtower, a cottage, butts, a training yard,
a market cross, a granary, a dovecote, a chapel, a smithy and others, by what it lacks. Each is an ordinary construction site
(docs/CONSTRUCTION.md §4), so it goes from pegs to footings to frame to roof with people at it. The hands are boon-work and the timber is
given, so it costs the lord nothing. Works are under way at different stages when a game begins. The next is begun one and a half to five
days after the last. A place adds at most five buildings and one more for every eighty people. When the last peg is in, the crew cheers.

## Towers

The **watchtower** is a timber tower on four legs (two levels). Two men keep the watch at the outer corners of the platform, with bows, turn and
turn about. New towers keep away from those that stand. A lord who fears a raid builds one before he can pay for walls.

- **He sees it first.** Wolves, a boar or armed men near the place: he rings and calls out which way.
- **He sees smoke first.** With a man on the tower the fire bell rings at once.

## What gives way

`src/sim/mishaps/falls.ts` decides, `src/render/falls.ts` draws. There is always a moment to look up and run, and not everybody takes it.

| What | How it goes |
|---|---|
| A felled tree | It cracks, leans and goes over, away from the axe, more or less: the better the woodsman, the truer. A house in its way holds it up, with a hole in the thatch. |
| A house burnt through | The roof comes in on whoever is still under it. |
| A watchtower burnt or hewn | It topples, and the men on it are thrown down. With an axe you can hew through the legs of one that is not your own place's. |
| A wall battered or mined | It cracks, sags and spills to both sides. Those on it come down with it. See docs/WAR.md §What gives way. |

People struck are wounded by the ordinary rules (docs/CIV.md), so an arm is broken or a man is killed. Two run to help him and others stop and look.
Animals bolt. **If it was your tree**, the place holds it against you, and a tree that kills a man is a deodand: forfeit to the crown.

`src/sim/mishaps/woodmen.ts`: woodcutters hew at real trees, and those trees fall. Four a day at most near you, seventy seconds apart at least.

## Fire

`src/sim/mishaps/firefight.ts`. The bell rings, the residents run out, and up to fourteen hands come from 95 m about. Where the well is
near enough they make a chain, a man every 2.5 m; else they run with buckets. A man with a hook drags the thatch off the next house.
Rain helps. What water it takes depends on how far the fire has got.

- **Somebody left inside.** A child or an old man may not get out. After about half a minute one of the others goes in for them. You can go
  in first: **E** on the house, *Go in for …*. You will be burnt, and the place will not forget it.
- **You can throw water** too: **E** on the house, *Fetch water*.
- The line breaks up when fighting begins.

## When it goes wrong

`src/sim/mishaps/accidents.ts`. Work near you goes wrong at most about once in seventeen minutes of play: a scaffold board, a stone from the hoist, an axe
that glances, a kick, hot iron, a blade in the reaping, the bite of a sow, a load off the cart. The kinds are those of the coroners' rolls.

## In the street

`src/sim/mishaps/street.ts`.

- **A horse at speed** scatters the people in front of it. Most hear the hooves. One who does not is ridden down, and it is remembered.
- **Ice** takes a hurrying man's feet from under him.
- **After nine at night** some do not walk straight.
- **Lightning** in a heavy storm strikes a tree and brings it down.

## Code

- `services.mishaps` (`MishapsApi`, `src/sim/wave3.ts`): `tree`, `building` and `strike` for whoever breaks something; `falls`, `falling` and `fought` for whoever asks.
- `folk.ts`: the orders people are under while it lasts, by priority: look, fight the fire, give aid, get out of the way, hurt. A higher one takes the place of a lower.
- `src/core/falls.ts`: the sums both sides share (how long a thing of that height takes to fall).
- `?shots=1` and `window.__game.session.sim.services.mishaps` to set things off by hand.
- Tests: `tests/sim/mishaps/mishaps.test.ts`, `tests/combat/walldown.test.ts`, `tests/agents/workyards.test.ts`, `tests/agents/townworks.test.ts`, `tests/sim/ploughing.test.ts`, `tests/agents/ploughteam.test.ts`, `tests/agents/playerplough.test.ts`.
