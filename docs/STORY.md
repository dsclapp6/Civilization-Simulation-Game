# The story: From Spear to Crown

A hero run (docs/HERO.md) tells one long tale. You begin as a trainee with a wooden sword, on trial in your lord's yard. You earn
steel at the forge and an old horse, learn the tavern and the cooking fire, work his land, drive off the beasts, clear the road of highwaymen, ride with his embassy to the king, are knighted, march in his wars,
win land and a banner, and at the end lead a host of your own to the king's city and take the realm.

**Forty-seven chapters in seven acts**, one cause running into the next: who is paying the robbers on your lord's road, and why.
**Thirty-three side quests** from history and legend stand beside them, told by the people of the place when you have the level for them.
The open world goes on as before: missions, townsfolk's troubles, outlaws, bazaars and wars.

The whole text, every scene and line, is in **docs/STORY-SCRIPT.md**. That file is generated: run
`node tools/storydoc.mjs > docs/STORY-SCRIPT.md` after changing `src/sim/hero/script.ts`. It gives the whole plot away.

## Playing it

- **Story or open world.** On the class screen of a new hero run, choose **With the story** (the default) or **Open world only**.
- **What to do now** is on the card in the top left corner: the step, and a line on how. A gold marker stands in the world, on the
  compass and on the map. It follows a person who walks about.
- **O opens the story** (the first tab of the Hero page, U): the chapter and its steps, a scene if one is waiting, the side quests
  in hand and those to hear, and the chapters so far. The scenes themselves come up as a card where you stand, with the choices.
- **E on a person of the tale** shows **Story: …** first, or **Hear a tale: …** for a side quest. When he is indoors, **E** on the
  door does the same; the hint on the card says so.
- **Companions.** Perrin, Maud and Old Cuddy are in training with you. They stand about the green, and go with you on the steps that
  name them. They fight beside you, and the tale does not let them die before their time.
- **Fights of the tale** wait at their place. They appear as you come near and attack within about 40 m. Walk far away and they give
  up; come back and they are there again. A night step waits for the hour: **Z** waits for nightfall.
- **Duels** are one against one: everyone else stands and watches. A lost duel can be fought again.
- **People the tale needs** do not die of old age, fever or a stray arrow while it still needs them. When your lord dies all the same
  (in a battle, after his part is told), your oath passes to whoever holds his lands.

### By calling

The tale is the same for all three callings, but the trials are your own (`by` in `script.ts`).

- **A knight** crosses blades: with Perrin on the green, at the standing stone, in the lists.
- **An archer shoots.** The first lesson is five arrows each with Perrin at the straw. Tom Skerry, the lists, the yearly match and the
  tournament are matches too, each at a longer distance against a steadier hand. Stand at your mark to begin. You and the other shoot
  turn about; the gold counts 9, then 7, 5, 3 and 1, and the better count wins. The card says which way an arrow went astray. Walk off
  and the match is broken off; a lost match can be shot again. The arrows are real ones, so they drop. (`src/sim/hero/butts.ts`)
- **A thief** fights with the knife: let him miss, get behind him, cut there.
- The smith gives each the tool of the trade.

### The wars of the tale

- **Your lord's wars.** "Ride with the host" (on the Story tab, on him, or at his door) sends his host against the nearest place he
  may take, and you ride with it. The third place taken is yours. If the host is beaten back the card says so, and you may ask again.
- **Your own wars.** From Act V you march under your own banner. The host is raised round you even if your garrison is still away with
  the last one, and the men of it are worth a good half of your own level.
- **On the march.** The days pass on the road; if night falls first you make camp, and **Z** sleeps until first light. Before the
  walls the host forms up at a gate it can reach. Your men go in by themselves; you need give no orders, but you can (**C**, or
  4 to 8).
- **The war map.** In *The Battle at the Ford* the captain hands you the map of the march: **C** opens it from then on, whatever your level, and calling out your lord's men is a step of that chapter. In
  *Captain of the March* the friendly lords send theirs as well, and you send a host somewhere (docs/WAR.md §The war map).
- **When it is over** you are free to go where you like. Nobody calls you a deserter for leaving a war that is won.

## The main tale

| Act | Chapters |
|---|---|
| **I The Yard**: a trainee with a borrowed spear | The Trainee · Steel · The Bench by the Fire · The Lord's Acres · Meat for the Hall · Wolves at the Fold · The Long Night · The Oath |
| **II The Road**: nothing comes through any more, and somebody wants it so | The Carter · Stand and Deliver · The Sealed Writ · Watch and Ward · Wolf's Head · Hands and Seals · Tom Skerry |
| **III The Embassy**: to the king, to ask for justice | The King's Road · The Lists · The King's Forest · A Small Favour · The Vigil · Smoke |
| **IV The March**: your lord goes to war, and you ride at his side | First Blood · A Horse for the War · A Company of Lances · A Cup with Perrin · The Great Raid · A Promise · The Sunken Lane · The Open Gate · The Battle at the Ford · Homage |
| **V The Banner**: land of your own, and a name to march under | A Banner of Your Own · The Charter · Captain of the March · The Black Shields · The Thinner Pack |
| **VI The Crown**: one question, and a host behind it | The Question · Nine Lords · Bread for a Host · The King's Host · Whichever of Us · The Walls · The Crown |
| **Epilogue: The Yard** | Spring again, where it began |

**The Sunken Lane** is the one fight in the tale that cannot be won. You go alone to meet a man who has something to sell, and sixteen of the rival lord's men come over the
banks. Beaten or still standing, after about forty seconds you are carried off, and the chapter goes on in a cell (docs/INTERIORS.md §Taken). Nothing is lost by it. Who
knew the day you would be there is the question the next chapter answers.

**Choices that are remembered** and change later scenes and rewards: the boy Jankin, the pennies, the king's box, what you promise
Perrin over a cup, the barns, the charter, the forty pence, Perrin on the bridge, and the crown.

**Rewards of note.**

| Chapter | Reward |
|---|---|
| Steel | your first real weapon, and Old Dapple |
| The Oath | you are a sworn spearman |
| Hands and Seals | two treaties that pay every day |
| Tom Skerry | a rouncey, better than Dapple |
| The Lists | Hauteclere / Tell's Crossbow / the Ring of Solomon |
| The Vigil | **knighted**, and a great-task drop |
| The Great Raid | the Black Prince's Mace / the Fletcher King's Quiver / Gloves of the Cutpurse King |
| Homage | your first land |
| The King's Host | Clarent / the Bow of the Fisher King / the Knife of Morgan le Fay |
| The Walls | 2 skill points |
| The Crown | the realm is yours: its crown and the king's office |

Named pieces go by class (knight / archer / thief). One already owned gives a great-task drop instead.

### What the first acts teach

| Chapter | You learn |
|---|---|
| The Trainee | to strike and guard, with wood |
| Steel | the forge, wearing gear, mounting: Old Dapple comes when you whistle, slow and bare |
| The Bench by the Fire | the tavern and its sellswords, a campfire, cooking |
| The Lord's Acres, Meat for the Hall | farming and hunting |
| Wolves at the Fold, The Long Night | fighting beasts |
| Stand and Deliver | highwaymen |
| Hands and Seals | treaties, whose money hires men |
| First Blood | the first attack on another place |
| A Horse for the War | buying a faster horse or an armoured one (docs/HERO.md §Your horse) |

## Side quests

| Quest | Told by | From | Source |
|---|---|---|---|
| The Faithful Hound | the shepherd | level 2 | Gelert, Llywelyn's hound (Beddgelert) |
| The Holy Well | the smith | level 2 | St Winefride's Well |
| The Pilgrims' Road | the priest | level 3 | pilgrimage and pilgrim badges |
| Wayland's Smithy | the smith | level 3 | the long barrow on the Ridgeway |
| The Hue and Cry | the priest | level 3 | the Statute of Winchester, 1285 |
| The Stolen Relic | the hermit | level 4 | furta sacra (St Nicholas to Bari, 1087) |
| The Great Mortality | the priest | level 4 | the Black Death (1348-49) |
| The Black Dog of the Moor | the tavern keeper | level 5 | Black Shuck (Bungay, 1577) |
| The Survey | your lord | level 5 | Domesday Book (1086) |
| King John's Treasure | the tavern keeper | level 6 | the baggage train lost in the Wash (1216) |
| The Judgement of God | the priest | level 6, knighted, before the rival falls | trial by combat in English law |
| The Archer of the Greenwood | the merchant | level 7 | Robin Hood |
| The Shields of Balgor | the captain | level 8, after your oath | the marks of the city guilds |
| The Honourable Pass | the herald | level 7, knighted | Suero de Quiñones and the *Paso Honroso* (1434) |
| The Tournament | the herald | level 8, knighted | William Marshal |
| The Green Knight | the priest | level 8, knighted | *Sir Gawain and the Green Knight* |
| A Knight's Ransom | your lord | level 9, knighted | the ransom of Richard I |
| The Knight of the Fountain | the captain | level 9, knighted | Chrétien's *Yvain* |
| The Loathly Lady | an old woman | level 10 | Dame Ragnelle's riddle |
| The Commons Rise | your lord | level 10, knighted | the Peasants' Revolt (1381) |
| The King of Boars | the hermit | level 10, knighted | Culhwch and Olwen: Twrch Trwyth |
| The Lady of the Lake | the hermit | after The King of Boars | Malory, Book I |
| Herne's Oak | the priest | level 11 | Herne the Hunter, the Wild Hunt |
| Merlin at the Stone | the hermit | level 12, Act IV | Vortigern's red and white dragons |
| The Last of the Wake | the hermit | level 12 | Hereward the Wake |
| The Chapel Perilous | the hermit | level 13, after The Lady of the Lake | Malory, Book VI |
| The Siege Perilous | the hermit | after The Chapel Perilous | Robert de Boron |
| The Questing Beast | the herald | level 14, Act IV | Malory: Pellinore's beast |
| Camlann | the herald | level 14, after The Black Shields | the *Annales Cambriae* |
| The Knight with Two Swords | the hermit | level 15, Act IV | Malory, Balin and Balan |
| The Fisher King | the hermit | level 15, after The Siege Perilous | Chrétien's *Perceval* |
| The Barge to Avalon | the hermit | after The Fisher King | Malory, Book XXI |

The Arthurian quests run in a chain from The King of Boars to The Barge to Avalon. In the story before this pass they were main
chapters; now the main tale is the war, and they stand beside it.

## Who the tale is about

- **Made for the tale:** the captain of the garrison, Perrin, Maud and Old Cuddy.
- **Found in the world** when the tale begins, and found again if one of them dies: your lord (always your liege), the priest of his
  seat, a monk of the nearest abbey (the hermit), the lord of the nearest walled place outside your lord's realm (the rival), the
  lord of the greatest city (the king), and the smith, shepherd, tavern keeper, merchant, herald and old woman near home or in the
  nearest town.

**The places** are found once from the land and saved: dens and greenwoods in the woods, the beacon and the standing stone high up,
the mere on a shore, the ford and the bridge at real fords and bridges of the world's roads. All of them are on dry ground you can
reach, clear of houses.

**Older saves.** A save made in an earlier version of the story goes on from the chapter nearest in the new one
(`StorySave.chId`). A hero save from before there was a story begins at The Trainee.

## Code

- `src/sim/hero/script.ts`: the script as data (acts, chapters, steps, scenes, side quests). It has only type imports, so
  `tools/storydoc.mjs` reads it under node.
- `src/sim/hero/story.ts`: the engine.
  - It binds the cast, places and spots, and walks the steps each half-second.
  - It raises the fights and duels, sends the companions along, and gives the rewards.
  - It builds the Story tab's view, and the E-options on people, doors and the church.
  - It sees nothing of the world but the ports `index.ts` gives it (`StoryPorts`).
- `src/sim/hero/campaign.ts`: the lord's wars and the hero's own, the men's levels (`seasoned`), the garrison (`stiffen`).
- `src/app/campaign.ts`: the march, the camp and the storm of a host the player rides with.
- `src/ui/panels/scene.ts`: the card a scene comes up on. `src/ui/panels/hero.ts`: the Story tab.
- The save is `HeroSave.story` (`StorySave` in `types.ts`). A run made without the story has `run.hero.story = false`.
- A person with `flags.needed` survives what would kill him (`sim/succession.ts`, `combat/wounds.ts`).
- Tests:
  - `tests/sim/hero/story.test.ts`: the script's integrity, every line fills, and the whole tale played through fake ports.
  - `tests/sim/hero/butts.test.ts`: the shooting matches.
  - `tests/sim/hero/campaign.test.ts`, `tests/app/heroHost.test.ts`, `tests/app/campaign.test.ts`: the wars.
  - `tests/combat/openGate.test.ts`: the storm of a town whose gate stands open. `tests/sim/needed.test.ts`.

## Soldiers who die stay dead

In a fight to the death (battles, assaults, bandits, the story's fights), a man beaten down by his wounds is killed, not left
to get up after the fight. When a battle is lost, the losers who are down and not taken prisoner are put to the sword
("no quarter"). Two kinds of fight are spared this:

- a man only stunned, or down with a broken leg;
- duels and fights to subdue (a patrol taking a thief), which still end with men down, not dead.

Garrisons, the lord's host and the tale's foes mix knights, archers and men-at-arms. See docs/HERO.md.
