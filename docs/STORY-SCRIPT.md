# From Spear to Crown: the script

Generated from `src/sim/hero/script.ts` by `node tools/storydoc.mjs`. Do not edit by hand: see docs/STORY.md for how the story plays.

Names in braces are filled from the world when the tale begins: {lord} your liege, {seat} his seat, {captain} the captain of its garrison, {priest} its priest, {hermit} a monk of the nearest abbey ({abbey}), {rival} the lord of the nearest foreign town ({rivalSeat}), {king} the lord of the greatest city ({court}), {dest} and {town} the nearest places, {held} your first place, {city} the city you take, {Hero} you ("Sir" once knighted).

## Act I: The Spear

_A spearman of the garrison, at his lord's call._

### The Muster

Answer your lord's muster at {seat}.

1. Answer the muster: speak to {lord} `talk`

> **The Muster**
>
> _Spring. The bell of {seat} rings the muster at first light, and forty spears answer it. One of them is yours._
> _By old custom a man owes his lord forty days of service a year. {lord} means to have every one of yours._
> **{lord}:** {hero}. Your father ate my father's bread, and now you eat mine. Today you begin to earn it.
> **{captain}:** Spear up, and keep the point low. A wolf comes at the legs.
> **{lord}:** The shepherds swear wolves have taken six ewes this fortnight. The den is in the wood above the fold. Bring me the pelts.

**Reward:** 20 experience

### Wolves at the Fold

The shepherds are losing ewes to a pack in the wood above the fold.

1. Kill the wolves at the den in the wood above {seat} `fight`
2. Bring the pelts to {lord} `talk`

> **Two Pelts**
>
> **{lord}:** Two pelts. King Edgar took three hundred wolf-skins a year in tribute from the Welsh princes. I am a more modest man.
> _He tosses you a purse. The captain grins: silver from the lord's own hand, that is as good as a knighthood._

**Reward:** 24d · 80 experience · 2 renown

### Watch and Ward

Keep the night watch at the beacon on the hill above {seat}.

1. Take the night watch from {captain} `talk`
2. Keep the beacon on the hill between dusk and dawn `fight`
3. Report to {captain} `talk`

> **Watch and Ward**
>
> **{captain}:** The king's law says every town keeps watch from sunset to sunrise, and every hill that sees the sea or the march keeps a beacon. Ours is yours tonight.
> **{captain}:** Pitch, furze and a tar barrel on a pole. If you see riders on the road at night, you light it, and every beacon from here to the next shire lights after it.
> **{captain}:** And if they see you first, you fight. Nobody lights a beacon from his grave.

> **The Beacon Burns**
>
> _They came for the beacon first, as raiders do: three men in dark cloaks, quiet as foxes. They did not expect a spear._
> _You put the torch to the tar barrel. Far off, a point of light answers on the next hill, then another beyond it._

> **A Quiet Road**
>
> **{captain}:** Every village between here and the river had its doors barred by midnight. The raiders turned back without a cow.
> **{captain}:** That is how a war is won, {hero}: mostly nobody sees it.

**Reward:** 20d · 140 experience · 3 renown

### The Sealed Writ

Carry your lord's writ to the reeve of {dest}.

1. Take the sealed writ from {lord} `talk`
2. Carry the writ to {dest} `reach`
3. Bring the reeve's word back to {lord} `talk`

> **The Sealed Writ**
>
> **{lord}:** This writ goes to the reeve of {dest}, under my seal. A hart pressed in red wax. If the seal is broken when it arrives, so are you.
> **{captain}:** Keep off the high road after dark. There are men in the woods who would take the writ for the wax, and you for the boots.

> **At {dest}**
>
> _The reeve of {dest} breaks the seal at the door of his hall, reads, and swears._
> _"Robbers on the road again, and paid in good silver. Tell your lord what they say in the alehouses: that the silver is {rival}'s."_

> **A Name**
>
> **{lord}:** {rival} of {rivalSeat}. His father and mine fought over a mill-race for twenty years. The son fights with other men's hands.
> **{lord}:** Then we cut off the hands. There is an outlaws' camp in the greenwood. Burn it.

**Reward:** 30d · 120 experience · 3 renown

### Wolf's Head

Burn the outlaws' camp in the greenwood.

1. Clear the outlaws' camp: {site} `clear`
2. Show {lord} the purse of {rivalSeat} coin `talk`

> **Wolf's Head**
>
> _The law calls an outlaw a wolf's head: he is outside its peace, and any man may kill him as he would a wolf._
> _Among the spoil is a purse of new pennies, every one struck at the mint of {rivalSeat}._

> **Proof Enough**
>
> **{lord}:** {rivalSeat}'s coin in a robber's purse. Not proof a judge would hang a man on. Proof enough for me.
> **{lord}:** We ride. Not on {rivalSeat} itself: it has walls. On a village of his, so that he learns what it costs him.
> **{captain}:** Saddle up, lads. Bread for three days, and leave the ale.

**Reward:** 40d · 180 experience · 4 renown · a quest drop

### The Hue and Cry

Thieves have robbed the church of {seat}.

1. Answer {priest}'s hue and cry `talk`
2. Run the church thieves down at the ford `fight`
3. Bring the altar plate back to {priest} `talk`

> **The Hue and Cry**
>
> **{priest}:** The plate of the altar! The silver cup and the paten, gone in the night, and the poor-box with them.
> **{priest}:** I have raised the hue and cry. By the Statute of Winchester every man who hears it must follow, horn to horn and town to town, and if the thieves are not taken the whole hundred pays for what they stole.
> **{priest}:** The miller saw two men with a sack wading the ford at dusk. Follow them, for God's sake and the hundred's purse.

> **At the Ford**
>
> _The thieves made their stand in the reeds of the ford, the sack between them. The cup is dented. The paten is not._

> **The Plate Restored**
>
> **{priest}:** Bless you. The hundred will not pay twice for the same cup, and I will not have to say Mass out of a wooden bowl.
> **{priest}:** I shall mention your name at the altar. God hears; so, more usefully, does your lord.

**Reward:** 30d · 220 experience · 5 renown · a quest drop

### First Blood

Ride with your lord's host against a village of {rival}'s.

1. Ride with your lord's host and take a village (the Story tab, or the War tab) `march`
2. Report to {lord} `talk`

> **First Blood**
>
> _The village is taken by noon. The lord's men drive off the cattle and burn the barns. The old soldiers call it a chevauchée: a ride through the enemy's purse._
> _You killed a man today, and tonight you are still alive. That, say the old men at the fire, is the whole of soldiering._
> **{lord}:** You stood when others ran, {hero}. I don't forget it.

**Reward:** 60d · 260 experience · 8 renown

## Act II: The Sword

_Knighted, and tried._

### The Vigil of Arms

{lord} means to knight you.

1. Prove yourself: reach level 5 (lord's missions, the townsfolk's troubles, outlaws) `level`
2. Go to {lord}: he has sent for you `talk`
3. Keep the vigil of arms in the church of {seat}, between dusk and dawn (E on the church) `vigil`
4. Receive the accolade from {lord} `talk`

> **Kneel**
>
> **{lord}:** Kneel, {hero}. No, not here. Tonight, in the church.
> **{lord}:** Bathe, put on a white tunic, and lay your arms on the altar. Keep watch over them until the bell rings for prime. Then come to me.
> **{priest}:** The bath washes the old life away. The white is for a clean soul. The red cloak you will wear afterwards is for the blood you must be ready to shed.

> **The Vigil of Arms**
>
> _You kneel on cold stone with your sword on the altar. The candles gutter. Somewhere about the third hour you stop feeling your knees, and begin, for the first time, to pray in earnest._
> _At dawn the bell rings for prime._

> **The Accolade**
>
> **{lord}:** Kneel.
> _He strikes you on the neck with his open hand, hard enough to make your ears ring. It is the accolade: the one blow a knight must take and never return._
> **{lord}:** Be brave. Be loyal. Be generous. Keep faith. Rise, Sir {hero}.
> **{captain}:** Gilt spurs. He will want a horse to go with them, my lord.
> **{lord}:** He will want a great deal. Let him earn it.

**Reward:** 320 experience · 15 renown · a great-quest drop · flag `knighted`

### The Judgement of God

A widow of {seat} needs a champion.

1. Hear {priest} about the widow's case `talk`
2. Fight {rival}'s champion on the green of {seat} `duel`
3. Tell {lord} the verdict `talk`

> **The Judgement of God**
>
> **{priest}:** A widow of this parish is accused, by a man of {rivalSeat}, of moving a boundary stone. He demands the judgement of God: trial by combat.
> **{priest}:** She cannot fight. The law lets a champion stand for her, and God, they say, strengthens the arm that is in the right.
> **{priest}:** His champion is already waiting on the green. Will you stand for her?

> **The Verdict**
>
> _The champion yields with your blade at his throat. The crowd on the green roars and the widow weeps._
> _Whether God gave the verdict or your sword did, the boundary stone stays where it is._

> **Mark It**
>
> **{lord}:** {rival} sends hired champions to steal widows' fields. Mark that, Sir {hero}. A man who will do that will do anything.

**Reward:** 80d · 400 experience · 12 renown

### The Honourable Pass

A knight holds the bridge on the pilgrims' road against all comers.

1. Reach level 7 `level`
2. Hear the challenge from {herald} `talk`
3. Break lances on the bridge: the first bout `duel`
4. The second bout, against the keeper of the pass `duel`

> **The Honourable Pass**
>
> **the herald:** Hear the challenge! A knight of the march holds the bridge on the pilgrims' road, and no knight may cross it without breaking lances with him or leaving a glove.
> **the herald:** In Spain, Suero de Quiñones held the bridge of Órbigo for a month with nine companions, to be quit of the iron collar he wore every Thursday for his lady. Three hundred lances, he vowed.
> **the herald:** This one vows fewer. Two bouts, sir knight. Win both, and the pass is yours, and the tale of it.

> **The Pass Is Won**
>
> _The second knight yields on the planks of the bridge, and the heralds cry your name to the pilgrims on the road._
> **the herald:** The keeper of the pass leaves his glove on the parapet, and his collar with it. He says it is lighter to lose than to wear.

**Reward:** 90d · 550 experience · 14 renown · legend.hauteclere (knight), legend.tells_crossbow (archer), legend.ring_of_solomon (thief)

### The Green Knight

A stranger in green asks a game of the season.

1. Reach level 8 `level`
2. Attend the feast in {lord}'s hall `talk`
3. Wait for the season to turn (2 days) `wait`
4. On the road: the lady's gift (the Story tab) `choice`
5. Seek the Green Chapel and keep your bargain `duel`

> **The Green Knight**
>
> _The feast is half eaten when the doors of the hall bang open. A knight rides in on a green horse. His skin is green and his beard is green. In one hand he carries a holly bough, and in the other an axe._
> **The Green Knight:** I come in peace, as the holly shows. I ask a game for the season. Let one of you strike me a single blow with this axe, and when the season turns I will return it.
> _No one moves. {lord} looks at you._
> **{Hero}:** I'll play your game.
> _Your blow takes his head clean off. It rolls among the rushes. The body walks over, picks it up by the hair, and the head opens its eyes._
> **The Green Knight:** The Green Chapel, Sir {hero}. When the season turns. Do not make me come looking for you.

> **The Green Girdle**
>
> _On the road you lodge at a castle whose lord is out hunting. In the morning his lady comes to you with a gift: a girdle of green silk worked with gold._
> **The Lady of the Castle:** Whoever wears this cannot be slain by any blow. Take it. Tell no one; least of all my husband.
> - **Choice: Take the girdle, and keep it secret**
>   _You knot it under your surcoat. It is very light. It does not feel like cheating, quite._
> - **Choice: Refuse it: you will face the axe as you are**
>   **The Lady of the Castle:** Then you are either very brave or very foolish. My husband will be pleased with you either way.

> **The Green Chapel** _(if girdle.refuse)_
>
> **The Green Knight:** Enough. You have paid your blow. And you refused my wife's girdle: oh yes, I sent her.
> **The Green Knight:** I have tested many knights. You are the truest of them. Take this instead.
> _He laughs, and goes back into the hill as if it were a door._

> **The Green Chapel**
>
> **The Green Knight:** Enough. You have paid your blow, and you wore the girdle my wife gave you. I sent her to test you.
> **The Green Knight:** You loved your life a little too well to be honest about it. That is a small fault in a knight. Keep the girdle, and let it remind you.
> _He laughs, and goes back into the hill as if it were a door._

**Reward:** 600 experience · 20 renown · myth.galatine (knight), legend.bow_of_the_grey_goose (archer), legend.cloak_of_eustace_the_monk (thief)

### Fire and Sword

Take a second place for your lord.

1. Take a second place with your lord's host `march`
2. Report to {lord} `talk`

> **A Promise**
>
> **{lord}:** Two places taken in my name, and {rival} has not dared to come out from behind his walls.
> **{lord}:** Here is my word before these men: the next place you take with me shall be yours to hold, of me, for your service.

**Reward:** 100d · 650 experience · 15 renown

## Act III: The Banner

_A captain of lances, a holder of land, and a seat that kills the unworthy._

### A Company of Lances

An indenture: you are to raise and pay your own men.

1. Reach level 9 `level`
2. Sign {lord}'s indenture `talk`
3. Hire at least three men in the taverns (E on a tavern or alehouse) `retinue`

> **An Indenture**
>
> **{lord}:** Kings no longer wait for the feudal host. They sign indentures: so many lances, for so many days, at so many pence a day.
> **{lord}:** I am making you a captain. Raise your own men in the taverns, pay them from your own purse, and lead them where I send you.
> **{captain}:** Hire archers, sir. A yeoman with a war bow will empty a saddle at two hundred paces, and he eats less than the horse.

**Reward:** 60d · 500 experience · 10 renown

### The Great Raid

Burn the farms of {rivalSeat}, as the Black Prince burned the south of France.

1. Take your orders from {lord} `talk`
2. Ride to the farms of {rivalSeat} and beat off the men sent to stop you `fight`
3. Report to {lord} `talk`

> **The Great Raid**
>
> **{lord}:** When the Black Prince rode out of Bordeaux in the autumn of 1355, he burned five hundred villages between the Garonne and the sea at Narbonne. The French king did not come out to fight him.
> **{lord}:** A lord who cannot protect his farms is not much of a lord. Ride to the fields of {rivalSeat} with your lances and show his people what his protection is worth.
> **{captain}:** Burn the ricks, drive off the beasts, and do not stop to loot the church. That is how men get hanged.

> **Smoke over {rivalSeat}**
>
> _The farms of {rivalSeat} burn behind you. The men sent out to stop you lie in the stubble._
> _From the walls, {rival} watches the smoke go up and does not open his gate._

> **What Protection Is Worth**
>
> **{lord}:** His reeves will be at his door by Sunday asking why their ricks are ash. Good. A lord who cannot answer them is half beaten.
> **{lord}:** You did that with a company, {hero}. One day you will do it with a host.

**Reward:** 150d · 800 experience · 15 renown · legend.black_princes_mace (knight), legend.fletcher_kings_quiver (archer), legend.gloves_of_the_cutpurse_king (thief)

### Homage

The third place you take is to be yours.

1. Take a third place with your lord's host: it will be yours `march`
2. Do homage to {lord} for {held} `talk`

> **Homage**
>
> _You kneel bareheaded before {lord} and put your hands between his._
> **{Hero}:** I become your man, for the lands I hold of you, and I will keep faith with you against all men.
> _He raises you and gives you the kiss of peace. Someone puts a clod of earth from {held} in your hand. The land is yours._
> **{lord}:** Now you have something to lose, Sir {hero}. We shall see what kind of lord you make.

**Reward:** 120d · 900 experience · 25 renown

### The Hermit

A holy man of {abbey} has a tale of a round table.

1. Reach level 12 `level`
2. Hear {hermit} of {abbey} `talk`

> **The Hermit**
>
> **{hermit}:** You have the look of a man who has heard of the Round Table and doesn't believe in it.
> **{hermit}:** It stands in the High King's hall at {court}. Merlin made it round so that no knight should sit at its head, and none below the salt.
> **{hermit}:** One seat is always empty: the Siege Perilous. An unworthy man who sits in it dies. A worthy one finds his name written on it in letters of gold.
> **{hermit}:** Three things are asked of a knight first. Hunt the king of boars, as Arthur did. Take a sword from the Lady of the Lake, if she will give you one. And come out of the Chapel Perilous alive.
> **{Hero}:** And then?
> **{hermit}:** Then go to {court} and sit down, and find out.

**Reward:** 250 experience

### Twrch Trwyth

Hunt the king of boars, as Arthur did.

1. Hunt Twrch Trwyth, the king of boars, and his young in the forest `fight`

> **The King of Boars**
>
> _In the old Welsh tale, Arthur hunted the boar Twrch Trwyth from Ireland across all Wales to the Severn, to take the comb and shears that lay between its ears._
> _Your boar has no comb between its ears, only an old spear-head grown over with bristle. You take its tusks for the hermit, and something else, carved bone, tangled in its mane._

**Reward:** 1000 experience · 15 renown · myth.horn_of_bran_galed (any)

### The Lady of the Lake

Go to the water at dusk or dawn.

1. Go to the shore of the mere between dusk and dawn `reach`

> **The Lady of the Lake**
>
> _Mist lies on the water. Out in the middle the surface stirs, and an arm rises from it, clothed in white samite._
> _In its hand is a weapon. You wade out, though the water is cold enough to stop your heart, and take it. The arm sinks without a ripple._
> **The Lady of the Lake:** Take it, and use it well. When you can use it no longer, give it back to the water.

**Reward:** 1000 experience · myth.excalibur (knight), myth.quiver_of_avalon (archer), myth.carnwennan (thief)

### The Chapel Perilous

Come out of the Chapel Perilous alive.

1. Reach level 16: the chapel is guarded by black knights `level`
2. Fight your way into {site}, the Chapel Perilous `clear`

> **The Chapel Perilous**
>
> _In the old book, Lancelot found a chapel guarded by thirty knights in black, who gave way before him; inside, a dead knight lay under a silk cloth._
> _Here the black knights did not give way. You had to cut a road through them. In the chapel there is only cold ash on the altar, and a smell of old blood._

**Reward:** 1400 experience · 20 renown

### The Siege Perilous

Take your seat at the Round Table, or die in it.

1. Ride to the High King's court at {court} `reach`
2. Ask {king} for a seat at the Round Table `talk`

> **The Siege Perilous**
>
> _The table fills half the hall: oak, painted in segments like a wheel, a name in gold on every seat. One seat is blank._
> **{king}:** The hermit of {abbey} sent word of you. The boar, the lake and the chapel: they say you did all three.
> **{king}:** Sit, then. If you are not what they say, we will bury you with honour.
> _You sit. Nothing happens. Then letters of gold rise in the wood under your hand, and spell your name._
> **{king}:** Sir {hero}, of the Round Table. Welcome, brother.

**Reward:** 2200 experience · 50 renown · 2 skill points · myth.shield_of_galahad (knight), myth.failnaught (archer), myth.mantle_of_arthur (thief) · flag `roundTable`

## Act IV: The Crown

_Your own house, your own host, your own wars._

### A Banner of Your Own

Found your own house, with arms of your own.

1. Raise your banner in a place of your own (the Story tab, standing in {held}) `found`

> **A Banner of Your Own**
>
> _A herald paints your arms on a new banner: azure, a hart argent, a gold crown about its neck._
> _Colour on metal, metal on colour, never colour on colour: that is the herald's rule, so that arms can be read across a battlefield._
> _It goes up over {held}. You are no longer a man of {lord}'s house, but the head of your own, holding your lands of him._

**Reward:** 700 experience · 20 renown

### The Borough Charter

The burgesses of {held} ask a charter of their new lord.

1. Hear the burgesses' petition from {merchant} `talk`
2. Let the clerk write it fair (a day) `wait`
3. Seal the charter, or tallage the town (the Story tab) `choice`

> **The Burgesses**
>
> **the merchant:** Lord, the burgesses ask a charter of you, as King Richard sold them to half the towns of England to pay for his crusade.
> **the merchant:** A market every week, a fair at Michaelmas, our own reeve chosen by ourselves, and the town's rent paid to you once a year instead of tolls at every gate.
> **the merchant:** Or, they say, you could tallage us, as your father's kind did. We would pay. Once.

> **The Charter**
>
> _The clerk has the charter written fair on parchment, with a space at the foot for your seal. The burgesses wait in the yard._
> - **Choice: Seal it: let them have their market and their reeve**
>   **the merchant:** God save you, lord. The fair will bring merchants from three shires, and the rent will be paid on the nail.
>   _They ring the church bell when the charter is read in the market place. Free towns remember who freed them._
> - **Choice: Tallage them: a heavy tax, and no charter**
>   _The burgesses pay in silence, and the silence follows you through the streets for a long time._

**Reward:** 600 experience
**If charter.grant:** 120d · 20 renown
**If charter.tallage:** 450d

### The Black Knight

{rival} burns your farms. This war is yours.

1. Go to {lord}: there is news from {held} `talk`
2. Muster your own host and take {rivalSeat} (the Story tab) `own`

> **The Black Knight**
>
> **{lord}:** {rival} has burned two of your farms and hanged your reeve from his own gate. He calls himself the Black Knight now, and rides in black harness.
> **{lord}:** I am old, and my host is spent. This war is yours, Sir {hero}. Take your banner and your men, and finish it.
> **{captain}:** Your own host, sir. Your own levy from your own fields, and the sellswords from the taverns. They will follow your banner now, not his.

> **The Black Banner Falls**
>
> _{rivalSeat} falls. {rival}'s black banner comes down, and yours goes up in its place._
> _You took it with your own host, under your own arms. No one gave it to you._

**Reward:** 300d · 2600 experience · 40 renown

### Camlann

A usurper claims {rivalSeat} by blood.

1. Hear the news from the march: {herald} `talk`
2. Meet the usurper's host on the field by the river `fight`
3. Fight the usurper `duel`
4. Tell {lord} of the field `talk`

> **The Usurper**
>
> **the herald:** Lord, there is news from the march. A kinsman of {rival}'s has raised his banner, gathered every man that lost a farm to you, and named himself lord of {rivalSeat} by right of blood.
> **the herald:** The chronicles of the Welsh have one line for the last battle of Arthur: "The strife of Camlann, in which Arthur and Medraut fell."
> **the herald:** They are camped on a field by the river. If you mean to keep what you hold, you will have to make your own Camlann, and not fall in it.

> **The Field**
>
> _The first rush breaks on your shields. Behind it, on a black horse, the usurper waits with his sword drawn and his visor down._

> **The Sword of Peace**
>
> _The usurper goes down at last and does not rise. His sword is a strange old blade with a golden hilt, the kind that hangs in a treasury and is carried in processions._
> _In the old romance Mordred stole such a sword, Clarent, the sword of peace, and killed his king with it. Not this time._

> **After Camlann**
>
> **{lord}:** Arthur fell at Camlann and was carried to Avalon. You walked off your field. That is the better story.
> **{lord}:** No one will dispute {rivalSeat} with you now. Look higher.

**Reward:** 3200 experience · 45 renown · myth.clarent (knight), myth.bow_of_the_fisher_king (archer), myth.knife_of_morgan_le_fay (thief)

### The Crown of the March

A city, under your own banner.

1. Reach level 22 `level`
2. Take {city} under your own banner (the Story tab) `own`

> **The Keys of {city}**
>
> _{city} opens its gates. The burgesses bring you the keys on a cushion, as they would to a king._
> _A soldier's son who once carried a spear at {seat} is lord of a city. The minstrels are already making a song of it. They have got most of it wrong._

**Reward:** 4000 experience · 60 renown · 2 skill points

## Epilogue: The Grail

_One question, asked or not._

### The Fisher King

A wounded king fishes by a river far away.

1. Seek the Fisher King's hall by the river, far from {seat} `reach`
2. In the Fisher King's hall (the Story tab) `choice`

> **The Fisher King**
>
> _A crippled king sits fishing by the river, because fishing is the only thing his wound allows him. He takes you up to his hall._
> _A procession passes through the hall: a lance that bleeds from its point, a silver dish, and a maiden carrying a cup that shines brighter than all the candles._
> _Perceval saw this once and said nothing, because he had been taught that a knight does not ask questions. The land stayed waste for his silence._
> - **Choice: Ask: "Whom does the Grail serve?"**
>   **The Fisher King:** At last. At last someone asks.
>   _The king stands, healed. Outside, they say, the fields of his land turned green again that same night._
> - **Choice: Say nothing, as a courteous knight should**
>   _The procession passes and the hall goes dark. In the morning the castle is gone, and you are alone by the river._
>   _Some questions have to be asked while they can be._

**Reward:** 3000 experience
**If grail.ask:** 30 renown · myth.scabbard_of_excalibur (any)

### The Barge to Avalon

What the lake lends, the lake takes back.

1. Go down to the mere at dusk, one last time `reach`
2. At the water's edge (the Story tab) `choice`

> **The Barge to Avalon**
>
> _At dusk a black barge comes across the mere with three queens in it, hooded, and no one at the oars._
> _When Arthur lay dying, he bade Sir Bedivere throw Excalibur into the water. Twice Bedivere hid it, because it was too fine to lose. The third time he threw it, and an arm in white samite caught it, brandished it three times and drew it under._
> **The Queen of the Barge:** What the lake lends, the lake takes back, in the end. Will you give, sir knight, or keep?
> - **Choice: Give your best blade to the water**
>   _An arm in white samite rises out of the mere, catches it by the hilt, brandishes it three times, and is gone._
>   **The Queen of the Barge:** Then you will be remembered as Bedivere was not: the first time.
> - **Choice: Keep it: a lord needs his sword**
>   **The Queen of the Barge:** So said Bedivere, twice. Keep it, then, and this besides. You will need them both.
>   _Something is left on the shore where the barge touched: arms of an older make than any you have seen._

**Reward:** 2000 experience
**If avalon.return:** 40 renown · 2 skill points
**If avalon.keep:** myth.pridwen (knight), legend.mantle_of_sherwood (archer), legend.eleanors_pendant (thief)

> **Here Ends the Tale**
>
> _Here ends the tale of {Hero}: spearman of {seat}, knight of {lord}, of the Round Table, lord of {heldList}._
> _The world goes on. There are always more wars, and more wolves._

## Side quests

### The Faithful Hound

A shepherd's dog went after the wolves and did not come back. Told by the shepherd, from level 2. _Source: Welsh legend: Gelert, Llywelyn's hound, at Beddgelert._

> **The Faithful Hound**
>
> **the shepherd:** My dog went into the glen after the wolves last night, and he hasn't come back.
> **the shepherd:** In my grandfather's tale, a prince killed his hound Gelert because he found it bloody beside his son's empty cradle. Then he heard the child crying, and found the dead wolf the dog had killed to save it.
> **the shepherd:** I named mine Gelert, for that dog. Bring him home if you can.

1. Find Gelert in the glen, and the wolves `fight`
2. Bring Gelert home to {shepherd} `talk`

> **Gelert**
>
> _You find the dog in the bracken, torn about the shoulder, standing over a dead wolf. He wags his tail at you._

> **Home**
>
> **the shepherd:** Gelert! You old fool. Look at you.
> **the shepherd:** I have no silver to give you, sir. Take the best of the cheese, and my thanks, which are worth more than they sound.

**Reward:** 20d · 160 experience · 3 renown

### The Holy Well

The smith's daughter has the fever. Told by the smith, from level 2. _Source: Holy wells of Britain; St Winefride's Well at Holywell._

> **The Holy Well**
>
> **the smith:** My girl has the fever. The priest says pray. The wise-woman says water from the holy well in the hills, where a saint's head was struck off and a spring rose where it fell.
> **the smith:** St Winefride's well in the west cures the sick, they say. Ours is smaller, but it's ours. Will you fetch the water? There are wolves on the hill path.

1. Fetch water from the holy well in the hills `fight`
2. Take the water to {smith} `talk`

> **The Fever Breaks**
>
> **the smith:** She drank it and slept, and the fever broke in the night. Holy water or the turn of the illness, I don't care which.
> **the smith:** I will put an edge on anything of yours, for nothing, as long as I live.

**Reward:** 10d · 200 experience · 4 renown

### The Pilgrims' Road

Clear the road to {abbey} ahead of the pilgrims. Told by {priest}, from level 3. _Source: Pilgrimage to the shrines, and the pewter badges pilgrims brought home._

> **The Pilgrims' Road**
>
> **{priest}:** A party of pilgrims sets out for {abbey} at dawn, to pray at the shrine and come home with a pewter badge in their hats. Robbers wait on that road.
> **{priest}:** Clear it ahead of them, and God will see it, even if the pilgrims never do.

1. Clear the robbers from the road to {abbey} `fight`
2. See the road clear to {abbey} `reach`

> **At the Shrine**
>
> _The road is clear to {abbey}. The pilgrims will never know why their way was quiet. At the shrine a monk sells you a pewter badge, and you find you want one._

**Reward:** 30d · 240 experience · 5 renown

### Wayland's Smithy

A penny on the capstone of the old barrow, and a better blade by morning. Told by the smith, from level 3. _Source: Wayland's Smithy, a long barrow on the Ridgeway, Oxfordshire._

> **Wayland's Smithy**
>
> **the smith:** You know the old long barrow out on the down? Folk call it Wayland's Smithy, after the smith of the old gods.
> **the smith:** Leave your horse and a silver penny on the capstone at night, and by morning it is shod better than I could do it. Leave a blade, and the same.
> **the smith:** I don't believe it, mind. But I have never had the nerve to try.

1. Leave a silver penny (1s) on the capstone of the barrow at night `reach`
2. Leave it until another day `wait`
3. Go back to the barrow `reach`

> **A Penny on the Stone**
>
> _You lay your blade and a silver penny on the capstone and walk away without looking back, as the stories say you must._

> **Wayland's Work**
>
> _The penny is gone. Your blade lies where you left it, with a new edge. You would swear it is sharper than any edge a smith ever put on it._

**Reward:** 220 experience · the weapon in hand +3 levels

### The Stolen Relic

Robbers took the saint's finger-bone from the altar of {abbey}. Told by {hermit}, from level 4. _Source: Furta sacra, the holy thefts of relics (St Nicholas to Bari, 1087)._

> **The Stolen Relic**
>
> **{hermit}:** Thieves took the finger-bone of our saint from the altar. Holy theft, the men of Bari called it, when they carried St Nicholas off from Myra. But these were no pious sailors: they were robbers, and the reliquary is gold.
> **{hermit}:** They are hiding in the old quarry in the wood. Bring the saint home.

1. Take back the relic from the robbers in the old quarry `fight`
2. Bring the relic to {hermit} `talk`

> **The Saint Comes Home**
>
> **{hermit}:** Our saint is home. The brothers will sing for you at every office for a year.
> **{hermit}:** Take this. The reliquary's guardians left it in the quarry, and it is better in a knight's hands than a robber's.

**Reward:** 320 experience · 8 renown · a quest drop

### The Black Dog of the Moor

A black dog as big as a calf haunts the moor by night. Told by the tavern keeper, from level 5. _Source: Black Shuck of East Anglia (Bungay and Blythburgh, 1577)._

> **The Black Dog**
>
> **the tavern keeper:** Nobody crosses the moor after dark now. There is a black dog up there as big as a calf, with eyes like coals.
> **the tavern keeper:** In the east country they call it Black Shuck. They say it once burst into a church in a storm and killed two men at their prayers.
> **the tavern keeper:** It's only a wolf, I tell them. A big one. I would stand you ale for a month if you proved it.

1. Hunt the black dog on the moor after dark `fight`
2. Tell {tavern} what you found `talk`

> **Only a Wolf**
>
> _It was a wolf: the biggest you have ever seen, black as pitch and grey at the muzzle, with its mate beside it. Its eyes were only eyes after all._

> **Ale on the House**
>
> **the tavern keeper:** A wolf! I told them so. Ale is on the house, and that's a promise. And here: the drovers took up a purse for whoever did it.

**Reward:** 60d · 420 experience · 6 renown

### The Archer of the Greenwood

A merchant wants his silver back from an archer in Lincoln green. Told by the merchant, from level 7. _Source: The ballads of Robin Hood (A Gest of Robyn Hode, 15th century)._

> **The Archer of the Greenwood**
>
> **the merchant:** Outlaws in the greenwood took my silver and left me my life. Their leader wore Lincoln green, and split a willow wand with an arrow at a hundred paces, for a wager.
> **the merchant:** They say he robs only the rich. I am rich. Bring me his head, or at least my silver.

1. Find the outlaw archers in the greenwood `reach`
2. The archer in green (the Story tab) `choice`
3. Fight the outlaw archers _(only if robinMeet.fight)_ `fight`
4. Go back to {merchant} `talk`

> **In the Greenwood**
>
> _A dozen bows are drawn on you before you see a single man. A tall archer in green steps out of the trees._
> **The Archer in Green:** You have come for the merchant's silver. He squeezed it out of his tenants at a shilling in the pound, and we gave it back to them. There's none left.
> **The Archer in Green:** Draw, if you must. Or sit down and eat the king's deer with us, and go home with a lighter heart and a better bow.
> - **Choice: Draw: the merchant paid for his silver**
>   **The Archer in Green:** So be it. Loose!
> - **Choice: Sit down and eat with them**
>   _The venison is good and the ale is better. In the morning the archer gives you a gift and a warning: the merchant will not thank you._

> **The Merchant** _(if robinMeet.fight)_
>
> **the merchant:** Dead, are they? Good. And the silver went to the peasants? Then the peasants can pay me again at Michaelmas.

> **The Merchant**
>
> **the merchant:** You ate with them? I see. Well, I paid you for nothing, and I suppose that is my lesson.

**Reward:** 500 experience · 6 renown
**If robinMeet.fight:** 120d
**If robinMeet.spare:** legend.the_locksley_bow (archer), legend.foukes_knife (thief), legend.courtain (knight)

### The Tournament

Two bouts on the meadow at {town}, for a purse and a gold collar. Told by the herald, from level 8 (knighted). _Source: The tournaments of the 12th and 13th centuries; William Marshal._

> **The Tournament**
>
> **the herald:** Oyez, oyez! A tournament on the meadow at {town}: the prize a purse of silver and a gold collar!
> **the herald:** In a tournament the man who beats a knight takes his horse and harness and holds him to ransom. William the Marshal beat five hundred knights that way, and grew richer than earls.
> **the herald:** Two bouts, with blunted swords. Well, mostly blunted.

1. Win the first bout on the meadow at {town} `duel`
2. Win the second bout, against the champion `duel`

> **The Prize**
>
> **the herald:** The prize goes to Sir {hero}! The purse and the collar, and the ransoms of two knights besides!

**Reward:** 200d · 750 experience · 15 renown · legend.crown_helm_of_bouvines (knight), legend.cr_cy_war_bow (archer), legend.the_pardoners_blade (thief)

### A Knight's Ransom

Carry your lord's purse to {dest} and bring his nephew home. Told by {lord}, from level 9 (knighted). _Source: Ransom in war; the ransom of Richard I (1194)._

> **A Knight's Ransom**
>
> **{lord}:** My nephew Sir Odo was taken at the ford and is held at {dest} for ransom. Sixty pence, which is cheap for him.
> **{lord}:** When King Richard was taken coming home from the crusade, his ransom was a hundred and fifty thousand marks, and his mother squeezed it out of every abbey in England.
> **{lord}:** Take the purse. Bring Odo back. And watch the road: word of a purse travels faster than the purse.

1. Carry the ransom to {dest}: the road will be watched `fight`
2. Pay the ransom at {dest} `reach`
3. Bring Sir Odo home to {lord} `talk`

> **Counted Out**
>
> _The ransom is counted out coin by coin on a table in the hall at {dest}. Sir Odo, thinner and cheerful, is handed over with his horse._

> **Odo**
>
> **{lord}:** Odo! You look terrible. Sir {hero}, my thanks; and his too, when he remembers his manners.

**Reward:** 90d · 600 experience · 10 renown

### The Loathly Lady

An old woman of {town} has a riddle. Told by the old woman, from level 10. _Source: The Wedding of Sir Gawain and Dame Ragnelle (15th century)._

> **The Loathly Lady**
>
> **the old woman:** Sir knight! Yes, you. Answer me a riddle, and I will give you a gift fit for a king.
> **the old woman:** In the old tale King Arthur had a year to find the answer or lose his head. Dame Ragnelle gave it to him, and Sir Gawain married her for it.

1. Answer the riddle (the Story tab) `choice`

> **The Riddle**
>
> **the old woman:** So, sir knight: what is it that women most desire?
> - **Choice: To be fair of face, and young**
>   **the old woman:** Wrong, and you should be glad it costs you nothing. Arthur would have lost his head.
> - **Choice: Riches, and fine clothes**
>   **the old woman:** Wrong, and you should be glad it costs you nothing. Arthur would have lost his head.
> - **Choice: A handsome lover**
>   **the old woman:** Ha! Wrong. Arthur would have lost his head.
> - **Choice: Sovereignty: to have their own way**
>   **the old woman:** Sovereignty. Their own way. The answer that saved a king's neck.
>   **the old woman:** Here is your gift. It belonged to a lady who knew how to keep a knight hidden from his enemies.

**Reward:** 60 experience
**If ragnelleRiddle.sovereignty:** 400 experience · 8 renown · myth.ring_of_lunete (any)

### Herne's Oak

Something hunts the old forest by night. Told by {priest}, from level 11. _Source: Herne the Hunter of Windsor Forest; the Wild Hunt._

> **Herne's Oak**
>
> **{priest}:** The verderers will not go into the old forest by night. They say Herne the Hunter rides there, with antlers on his head and a chain in his hand and his hounds behind him.
> **{priest}:** I am a priest, sir, and I don't believe in ghosts. I believe in wolves. Something is killing the forest folk.

1. Go into the old forest after dark and face the Wild Hunt `fight`

> **The Wild Hunt**
>
> _The hunt was a pack of wolves led by a grey old dog-wolf. But at the edge of your sight, for a moment, there was a rider among the oaks with antlers on his head._
> _Then there wasn't._

**Reward:** 850 experience · 8 renown · myth.mantle_of_herne (archer) · a great-quest drop

### Merlin at the Stone

An old man at the standing stone asks for you by name. Told by {hermit}, from level 12, in act 3. _Source: Geoffrey of Monmouth: Vortigern's tower and the red and white dragons._

> **The Old Man at the Stone**
>
> **{hermit}:** There is an old man who sits at the standing stone on the hill on clear nights. He says his name is Myrddin: Merlin. He is either mad or he isn't.
> **{hermit}:** Either way, he asked for you by name.

1. Climb to the standing stone on the hill at night `reach`

> **Merlin**
>
> **Merlin:** When I was a boy, King Vortigern's tower kept falling down. His wise men told him to wet its stones with the blood of a boy who had no father. I was that boy.
> **Merlin:** I told him to dig. Under the tower was a pool, and in it two dragons, one red and one white, and they fought, and the red one won. That was the Britons and the Saxons, and I said so, and I was right.
> **Merlin:** Here is a prophecy for you, free: you will be remembered for one thing you did, and for nothing you meant. Go home. You're cold.
> _When you look back, the hilltop is empty. But you come down it knowing more than you did._

**Reward:** 300 experience · 1 skill point

### The Great Mortality

The pestilence is two valleys over. Told by {priest}, from level 4. _Source: The Black Death of 1348-49; the Paris physicians' report of 1348._

> **The Great Mortality**
>
> **{priest}:** The pestilence is in a village two valleys over. In the great mortality of 1348 it took one in three across all Christendom, and the masters of Paris blamed a conjunction of Saturn, Jupiter and Mars.
> **{priest}:** I blame nothing; I bury. The infirmarer of {abbey} keeps theriac and vinegar of the four thieves. Ride there and bring back all he can spare, before it comes over the hill.

1. Ride to the infirmary of {abbey} for theriac `reach`
2. Bring the physic back to {priest} `talk`

> **The Infirmary**
>
> _The infirmarer of {abbey} fills your saddlebags with jars of treacle, vinegar and herbs, and a letter: "Burn the bedding. Bury deep. Pray."_

> **Before It Comes**
>
> **{priest}:** God reward you. Whether the theriac does any good I cannot tell you. The burning and the burying will.

**Reward:** 15d · 260 experience · 6 renown

### The Survey

The king's commissioners need an escort. Told by {lord}, from level 5. _Source: Domesday Book (1086) and the Anglo-Saxon Chronicle's complaint of it._

> **The Survey**
>
> **{lord}:** The king's commissioners are come to write down the land, as the Conqueror did in 1086: how many hides, how many ploughs, how many villeins, mills and fishponds.
> **{lord}:** The Saxon chronicler said it was a shame to tell, but not an ox nor a cow nor a pig was left out. They want an escort to {town} and {dest}, and I want them to count my land generously.

1. See the commissioners safe to {town} `reach`
2. And on to {dest} `reach`
3. Report to {lord} `talk`

> **Counted at {town}**
>
> _The clerks count the ploughs of {town} while the reeve sweats. You stand behind them looking large, and the count comes out fair._

> **Written Down**
>
> **{lord}:** Written down and sealed. What is in the king's book is the king's, and what is not is nobody's; so I am pleased to find so much of it is mine.

**Reward:** 80d · 320 experience · 4 renown

### King John's Treasure

An iron-bound chest on the river flats at low tide. Told by the tavern keeper, from level 6. _Source: King John's baggage train lost in the Wash, October 1216._

> **King John's Treasure**
>
> **the tavern keeper:** In the October before he died, King John sent his baggage train across the Wash on the ebb, to save a day. The tide came in faster than his guides.
> **the tavern keeper:** Wagons, horses, the crown jewels of England and his grandmother's regalia: all in the sand. He died at Newark a week later, of dysentery and, they said, grief.
> **the tavern keeper:** A fisher swears he saw an iron-bound chest on the river flats at the lowest tide. Go at dawn, when the water is out. And do not go alone, if you can help it: the fisher has been talking in every alehouse.

1. Go out on the river flats at dawn, at low water `reach`
2. Keep the chest from the men who followed you `fight`

> **On the Flats**
>
> _Black mud, the smell of salt, and an iron corner sticking out of the sand. As you dig, you hear boots squelching up behind you._

> **The Chest**
>
> _Not the crown of England. But silver pennies of King John's, a great many of them, and a cup of an old fashion that has lain in the mud for a long time._

**Reward:** 160d · 420 experience · a great-quest drop

### The Knight of the Fountain

A spring in the forest that calls up a storm, and a knight. Told by {captain}, from level 9 (knighted). _Source: Chrétien de Troyes, Yvain, the Knight of the Lion (c. 1180); the Welsh Owain._

> **The Knight of the Fountain**
>
> **{captain}:** Seven years ago I found a spring in the forest under a pine, with a stone beside it and a basin hanging on a chain. I poured water on the stone.
> **{captain}:** The sky went black, hail stripped the trees, and when it cleared every bird in the forest sang. Then a knight in red came and knocked me off my horse without a word.
> **{captain}:** Calogrenant told the same tale at Arthur's court, and Yvain went and did better. Go and do better.

1. Find the spring under the pine in the forest `reach`
2. The stone by the spring (the Story tab) `choice`
3. Fight the knight of the fountain _(only if fountainBasin.pour)_ `duel`

> **The Spring under the Pine**
>
> _The spring is cold enough to hurt. The basin on its chain is gold, or looks it. The stone beside the spring is an emerald, or looks it._
> - **Choice: Pour a basin of water on the stone**
>   _Thunder. Hail. The pines bend and crack. Then silence, and birdsong, and hoofbeats._
>   **Esclados the Red:** Who has broken my forest? You will answer for every tree.
> - **Choice: Leave the stone alone**
>   _You drink, and ride on. Some doors are best left shut; though you will never know what was behind this one._

> **The Fountain Kept**
>
> _The red knight yields, and rides back into the forest towards a castle you cannot see from here._
> _When you tell {captain}, he swears for a while. Seven years, and all it wanted was a bigger horse._

**Reward:** 200 experience
**If fountainBasin.pour:** 600 experience · 10 renown · legend.almace (knight), legend.mantle_of_sherwood (archer), legend.foukes_knife (thief)

### The Commons Rise

The villeins of the march are camped on the common. Told by {lord}, from level 10 (knighted). _Source: The Peasants' Revolt of 1381: John Ball, Wat Tyler, Mile End._

> **The Commons Rise**
>
> **{lord}:** The villeins of the march have thrown down their tools over the new tax. They are camped on the common with bows and bills and a hedge-priest preaching to them.
> **{lord}:** In the great rising of 1381 a priest named John Ball asked the commons of Kent: "When Adam delved and Eve span, who was then the gentleman?" Then they burned the Savoy palace.
> **{lord}:** Ride to the common. Disperse them, or talk them home. I do not much care which, so long as the fields are worked on Monday.

1. Ride to the common where the villeins are camped `reach`
2. The commons' captain (the Story tab) `choice`
3. Break the commons on the field _(only if commonsMeet.charge)_ `fight`
4. Report to {lord} `talk`

> **On the Common**
>
> _Two hundred men and women on the common, sullen, most of them with nothing sharper than a hayfork. A man with a bill steps out to speak for them._
> **The Commons' Captain:** We will pay what our fathers paid. Not a penny more for a war we never chose. Will you hear us, sir, or ride us down?
> - **Choice: Hear them, and carry their grievance to your lord**
>   _You hear them out: the tax, the reeve who takes double, the mill that grinds the lord's corn first. They go home with your word that their lord will hear it._
> - **Choice: Ride them down**
>   **The Commons' Captain:** Then God judge between us. Bows!

> **The Common Cleared** _(if commonsMeet.charge)_
>
> **{lord}:** Cleared, and the ringleaders dead. The fields will be worked on Monday. Not well, mind; but worked.

> **A Word Kept**
>
> **{lord}:** The reeve takes double? I will have his hand. And the tax stays as it was this year.
> **{lord}:** King Richard promised the commons everything at Mile End and hanged them after. I would rather have my fields worked than my gallows full.

**Reward:** 650 experience
**If commonsMeet.hear:** 12 renown
**If commonsMeet.charge:** 160d

### The Last of the Wake

The sheriff's men hunt an old fenman on the marsh. Told by {hermit}, from level 12. _Source: Hereward the Wake and the siege of Ely (1070-71); the Gesta Herewardi._

> **The Last of the Wake**
>
> **{hermit}:** When the Conqueror came, Hereward the Wake held out against him in the fens around Ely for a year and more, on causeways only the fenmen knew.
> **{hermit}:** The Normans took Ely at last, when the monks showed them the way in. Hereward vanished into the reeds. Some say he made his peace with the king; some say he is there still.
> **{hermit}:** There is an old fenman out on the marsh who keeps his stories, and the sheriff's men are hunting him for poaching the king's eels. Go and see that they do not find him.

1. Find the old fenman on the marsh before the sheriff's men do `fight`

> **In the Reeds**
>
> _The sheriff's men will not be telling anyone what happened on the causeway. The old fenman pushes a blade into your hands, wrapped in oilcloth._
> **The Fenman:** Hereward's, so my grandfather said. Maybe it was. Take it; I cannot eat it.

**Reward:** 700 experience · 6 renown · legend.herewards_seax (thief), legend.the_saints_shield (knight) · a quest drop

### The Questing Beast

Thirty couple of hounds, baying in the deep forest. Told by the herald, from level 14, in act 3. _Source: Malory, Le Morte d'Arthur: King Pellinore and the Beast Glatisant._

> **The Questing Beast**
>
> **the herald:** King Pellinore hunted the Questing Beast all his life: the head of a serpent, the body of a leopard, the haunches of a lion, the feet of a hart.
> **the herald:** From its belly came a noise like thirty couple of hounds giving tongue. Pellinore never caught it. Sir Palamedes took up the quest after him and never caught it either.
> **the herald:** The foresters swear they have heard the hounds in the deep forest. It will be boars, I expect. Big ones.

1. Hunt the Questing Beast in the deep forest at dusk `fight`

> **Thirty Couple of Hounds**
>
> _Boars, as the herald said, and big ones. But as the last of them falls you hear it, deep in the forest: thirty couple of hounds, questing, going away._

**Reward:** 1100 experience · 8 renown · myth.rhongomyniad (knight) · a great-quest drop

### The Knight with Two Swords

An island where a knight must fight all comers. Told by {hermit}, from level 15, in act 3. _Source: Malory, Le Morte d'Arthur, Book II: Balin and Balan._

> **The Knight with Two Swords**
>
> **{hermit}:** There is an island in the river where a knight must joust with all comers. It is the custom of the isle, and no one remembers who made it.
> **{hermit}:** Balin, the knight with two swords, came to that isle with a borrowed shield. The knight of the isle did not know him, and he did not know the knight of the isle. They fought until both were dying.
> **{hermit}:** Go and break the custom. But before you strike the last blow, look at whom you are striking.

1. Ride to the isle in the river `reach`
2. Joust with the knight of the isle `duel`
3. The fallen knight (the Story tab) `choice`

> **The Custom of the Isle**
>
> _The knight of the isle is down, his sword out of reach, his breath loud inside the helm._
> - **Choice: Unlace his helm before you do anything else**
>   _A young face, frightened and furious. He is somebody's brother; he was set here by men who have since died._
>   **The Knight of the Isle:** Balin and Balan were buried in one tomb because neither would lift a visor. I am glad you did. The custom is broken.
> - **Choice: Finish it: that is the custom**
>   _You keep the custom of the isle. Later, the hermit asks you whom you killed, and you cannot tell him._

**Reward:** 1200 experience · a great-quest drop
**If balinHelm.unlace:** 10 renown · 1 skill point
**If balinHelm.strike:** 2 renown
