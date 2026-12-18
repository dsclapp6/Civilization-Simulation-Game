# The story: From Spear to Crown

A hero run (docs/HERO.md) now tells a tale. You begin as a spearman in your lord's garrison. You are knighted, then made a
captain of hired lances and given land. You take a seat at the Round Table, raise a banner of your own, and at last
conquer a city with your own host. Twenty-seven main chapters in five acts carry the tale. Twenty side quests from myth and
history sit beside them, and the open world goes on as before: missions, the townsfolk's troubles, outlaws, bazaars and wars.

The whole text, every scene and line, is in **docs/STORY-SCRIPT.md**. That file is generated from the script data: run
`node tools/storydoc.mjs > docs/STORY-SCRIPT.md` after changing it.

## Playing it

- **Story or open world.** On the class screen of a new hero run, choose **With the story** (the default) or
  **Open world only**. A hero save made before the story begins the tale at the muster the next time it is loaded. Steps it
  has already met (a level, the places taken) tick past by themselves.
- **The Story tab** on the Hero page (U) is first. It shows:
  - the act and the chapter (n of 27) with its objectives, ticked as they are done;
  - a scene to read when one is waiting (the tab carries a "!"), with **Continue** or the choices it asks;
  - the buttons a step needs: ride with your lord's host, raise your banner, march under it;
  - the side quests: those in hand, those to hear (and who tells them), those still to come, each with its source;
  - the chapters of the tale so far, and a chronicle.
- **The marker.** The map's "Find" marker follows the current step: it is put on the person to speak to (it follows him) or on
  the place to go. It is set again only when the step changes, so your own "Find" stands until then.
- **People of the tale.** E on them shows **Story: …** first (the step to speak with them), or **Hear a tale: …** (a side
  quest). Finishing a step opens the Story tab with its scene.
- **Fights of the tale.** Wolves, boars, outlaws and black knights wait at their place. They appear as you come within about
  130 m and attack within 40 m; your hired men fight beside you. A night step ("between 20:00 and 5:00") waits for the
  hour. A beast lost to a reload is brought back; one you killed is not. Walking away more than 450 m sends men back.
- **Duels** (the widow's champion, the Green Knight, the two tournament bouts) are one against one: your hired men stand and
  watch. The duel starts when you walk up to him. You win when he yields or falls; a lost duel can be fought again.
- **Vigil of arms.** E on the church of your lord's seat between 20:00 and 5:00, and kneel for half a minute.
- **Wars.** "Ride with the host" sends your lord's host against the nearest place he may take (as an urging, but without
  its renown). The third place taken is yours, as before. In Act IV you found your own house standing in a place you hold.
  Then you march under your own banner: your places are garrisoned and send their men, and the host is made up to
  30 + 12 for each place you hold + your hired men (at most 90). A place taken by your own host is bestowed on you.

## The main tale

| Act | Chapter | What happens | Rewards of note |
|---|---|---|---|
| I The Spear | The Muster | Answer the muster bell | |
| | Wolves at the Fold | Two wolves at the den above the fold | |
| | Watch and Ward | The night watch at the beacon on the hill; raiders come for it after dark | |
| | The Sealed Writ | Carry a writ to the next town; the rival is named | |
| | Wolf's Head | Clear the outlaws' camp; a purse of the rival's coin | a quest drop |
| | The Hue and Cry | The church is robbed; run the thieves down at the ford and bring the plate back | a quest drop |
| | First Blood | Ride with your lord's host and take a village | |
| II The Sword | The Vigil of Arms | Level 5, the vigil in the church, the accolade | **knighted** ("Sir"), a great-task drop |
| | The Judgement of God | Trial by combat for a widow, on the green | |
| | The Honourable Pass | Level 7; a knight holds the bridge on the pilgrims' road (the *pas d'armes*); two bouts | Hauteclere / Tell's Crossbow / Ring of Solomon |
| | The Green Knight | Level 8; the beheading game, the girdle (take or refuse), the Green Chapel | Galatine / Bow of the Grey Goose / Cloak of Eustace the Monk |
| | Fire and Sword | A second place taken for your lord | |
| III The Banner | A Company of Lances | Level 9; an indenture; hire three men | |
| | The Great Raid | A *chevauchée*: burn the rival's farms and beat off his riders | the Black Prince's Mace / the Fletcher King's Quiver / Gloves of the Cutpurse King |
| | Homage | A third place taken; it is yours; homage for it | |
| | The Hermit | Level 12; the Round Table and its three trials | |
| | Twrch Trwyth | The king of boars and his young | Horn of Bran Galed |
| | The Lady of the Lake | The mere at dusk or dawn | Excalibur / Quiver of Avalon / Carnwennan |
| | The Chapel Perilous | Level 16; a black knights' hold | |
| | The Siege Perilous | The High King's court; your name in gold | **Round Table**, 2 skill points, Shield of Galahad / Failnaught / Mantle of Arthur |
| IV The Crown | A Banner of Your Own | Found your house in a place you hold | |
| | The Borough Charter | The burgesses of your town ask a charter: seal it (renown and their goodwill) or tallage them (more coin) | |
| | The Black Knight | The rival burns your farms; take his seat with your own host | |
| | Camlann | A usurper claims the rival's seat by blood; his host on the field, then the usurper himself | Clarent / Bow of the Fisher King / Knife of Morgan le Fay |
| | The Crown of the March | Level 22; take a city under your banner | 2 skill points |
| Epilogue | The Fisher King | His hall far down the river; ask the question, or keep silent | asking: the Scabbard of Excalibur |
| | The Barge to Avalon | The mere at dusk, one last time: give the lake back what it lent, or keep it | giving back: 2 skill points; keeping: Pridwen / Mantle of Sherwood / Eleanor's Pendant |

Named pieces go by class (knight / archer / thief). One already owned gives a great-task drop instead.

## Side quests

| Quest | Told by | From | Source |
|---|---|---|---|
| The Faithful Hound | the shepherd | level 2 | Gelert, Llywelyn's hound (Beddgelert) |
| The Holy Well | the smith | level 2 | St Winefride's Well |
| The Pilgrims' Road | the priest | level 3 | pilgrimage and pilgrim badges |
| Wayland's Smithy | the smith | level 3 | the long barrow on the Ridgeway: a penny at night, a better blade by morning |
| The Stolen Relic | the hermit | level 4 | furta sacra (St Nicholas to Bari, 1087) |
| The Black Dog of the Moor | the tavern keeper | level 5 | Black Shuck (Bungay, 1577) |
| The Archer of the Greenwood | the merchant | level 7 | Robin Hood: fight him, or eat with him for the Locksley Bow, Fouke's Knife or Courtain |
| The Tournament | the herald | level 8, knighted | William Marshal; two bouts |
| A Knight's Ransom | your lord | level 9, knighted | the ransom of Richard I |
| The Loathly Lady | an old woman | level 10 | Dame Ragnelle's riddle; the right answer gives the Ring of Lunete |
| Herne's Oak | the priest | level 11 | Herne the Hunter, the Wild Hunt |
| Merlin at the Stone | the hermit | level 12, Act III | Vortigern's red and white dragons; a skill point |
| The Great Mortality | the priest | level 4 | the Black Death (1348-49): theriac from the abbey's infirmary |
| The Survey | your lord | level 5 | Domesday Book (1086): escort the king's commissioners |
| King John's Treasure | the tavern keeper | level 6 | the baggage train lost in the Wash (1216): the flats at dawn, and the men who followed you |
| The Knight of the Fountain | the captain | level 9, knighted | Chrétien's *Yvain*: pour water on the stone and fight Esclados the Red (Almace / Mantle of Sherwood / Fouke's Knife) |
| The Commons Rise | your lord | level 10, knighted | the Peasants' Revolt (1381): hear the commons (renown) or charge them (coin) |
| The Last of the Wake | the hermit | level 12 | Hereward the Wake: the sheriff's men on the fen causeway (Hereward's Seax / the Saint's Shield) |
| The Questing Beast | the herald | level 14, Act III | Malory: Pellinore's beast in the deep forest at dusk (Rhongomyniad for a knight) |
| The Knight with Two Swords | the hermit | level 15, Act III | Malory, Balin and Balan: the custom of the isle; unlace the fallen knight's helm for a skill point |

## Who the tale is about

The cast is found in the world when the tale begins, and found again if one of them dies.

- **Your lord:** always your liege. Swear to another lord and the tale goes on with him.
- **The captain:** a sergeant or man-at-arms of the seat, else its oldest soldier.
- **The priest:** the priest of the seat.
- **The hermit:** a monk, prior or abbot of the nearest abbey or priory.
- **The rival:** the lord of the nearest walled place outside your lord's realm that has a lordship to take (a bare castle has none). The city of the last chapter is chosen the same way.
- **The High King:** the lord of the greatest city.
- **The others:** the smith, shepherd and tavern keeper are near home. The merchant and herald are in the nearest town.
  The old woman is a woman of 55 or more there.

The wild places are found once from the land and saved: wooded for dens and greenwoods (and the fountain's pine, the
Questing Beast's forest), high for the standing stone, the beacon and the moor, a lake shore or river bank for the mere, a
ford, a bridge on the road, an isle in a river, low wet ground for the fen and the flats, open ground for the field of
Camlann and the common, and far down a river for the Fisher King.

**Older saves.** A save made before the tale grew to 27 chapters keeps its place: the save now records the chapter's id
(`StorySave.chId`), and a save that has only the old chapter number is mapped to the same chapter by the old order the first
time it is loaded. New chapters that fall before the one you are on are skipped, not owed.

## Code

- `src/sim/hero/script.ts`: the script as data (acts, chapters, steps, scenes, side quests). It has only type imports, so
  `tools/storydoc.mjs` reads it under node.
- `src/sim/hero/story.ts`: the engine.
  - It binds the cast, places and spots, and walks the steps each half-second.
  - It raises the fights and duels, and gives the rewards.
  - It builds the Story tab's view, and the E-options on people and the church.
  - It sees nothing of the world but the ports `index.ts` gives it (`StoryPorts`).
- The save is `HeroSave.story` (`StorySave` in `types.ts`). A run made without the story has `run.hero.story = false`.
- The hooks in `index.ts`:
  - `step`: the tick.
  - `onFightEnded`: duels.
  - `onSiegeFell`: places taken by your own host.
  - `beast-slain`.
  - The actions provider.
  - `view().story`.
  - `story.{ack, choose, march, found, own}`.
- `app/session.ts` gives the hero two more options:
  - `marchOwn`: `planAttack` with the hero as the lord, his host made up to the size asked.
  - `pin`: the objectives' `trackPerson` and `trackPlace`.
- Tests: `tests/sim/hero/story.test.ts`. They check the script's integrity, that every line fills, and the engine through
  fake ports: talk, wolves, the reload case, choices, side quests, and a run made without the story.

## Soldiers who die stay dead

In a fight to the death (battles, assaults, bandits, the story's fights), a man beaten down by his wounds is killed, not left
to get up after the fight. When a battle is lost, the losers who are down and not taken prisoner are put to the sword
("no quarter"). Two kinds of fight are spared this:

- a man only stunned, or down with a broken leg;
- duels and fights to subdue (a patrol taking a thief), which still end with men down, not dead.

Armour and shields matter more for it: in the test fights, the armoured side lost about a quarter fewer men and won
more often. Garrisons, the lord's host and the tale's foes mix knights, archers and men-at-arms. See docs/HERO.md.
