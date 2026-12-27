# From Spear to Crown: the script

Generated from `src/sim/hero/script.ts` by `node tools/storydoc.mjs`. Do not edit by hand: see docs/STORY.md for how the story plays.

Names in braces are filled from the world when the tale begins: {lord} your liege, {seat} his seat, {captain} the captain of its garrison, {priest} its priest, {hermit} a monk of the nearest abbey ({abbey}), {rival} the lord of the nearest foreign town ({rivalSeat}), {king} the lord of the greatest city ({court}), {dest} and {town} the nearest places, {held} your first place, {Hero} you ("Sir" once knighted). The captain, Perrin, Maud and Old Cuddy are the tale's own people, made for it.

## Act I: The Yard

_A trainee with a borrowed spear._

### The Trainee

You have been taken on at {seat}, on trial. The captain wants you in the yard.

1. Report to {captain}, the captain of the garrison `talk`
   - Hint: Walk to the gold marker and press E.
2. Cross wooden blades with Perrin on the green `duel`
   - Hint: Left button strikes, right button guards, Space rolls. Lift your guard on the side the blow comes from.

> **The Yard**
>
> _Spring. Four of you stand in the mud of the yard at {seat}: two farm boys, a fletcher's daughter, and you, with a borrowed spear that is a good deal taller than you would like._
> **{captain}:** I am {captain}. You are not soldiers. You are four mouths the kitchen did not ask for. Lean those spears on the wall before somebody loses an eye. Here you begin with wood.
> _He puts {wood} in your hand. It has belonged to a great many people, and none of them were gentle with it._
> **Perrin:** He says that every year. My cousin was a mouth for two winters. Now he has a horse.
> **Old Cuddy:** Your cousin has a horse because the man in front of him had an arrow. Stand up straight, lad.
> **{captain}:** {hero}, Perrin. On the green. Whoever sits down first scours the other one's mail for a month.

> **Wood**
>
> _Perrin sits in the grass and laughs until he has to hold his ribs. He is the first friend you make at {seat}._
> **Perrin:** A month of scouring mail. Listen. Whichever of us gets on in the world first, he pulls the other one up after him. Agreed?
> **{Hero}:** Agreed.
> **Old Cuddy:** I have one eye, and I saw that. I have seen it before, too.

**Reward:** 50 experience

### Steel

Wood is for the yard. The smith of {seat} has something for you.

1. Go to {smith} at the forge `talk`
   - Hint: The gold marker shows the way.
2. Put away the wood, and take up the steel `wear`
   - Hint: U opens your Hero page: under Gear, press Wear on it.
3. Show it to {captain} `talk`
4. Get up on Old Dapple `mount`
   - Hint: Press X to whistle: she comes to you from anywhere. F beside her puts you in the saddle; F again gets you down.

> **The Armory**
>
> **the smith:** So you are the one who sat Perrin down. The captain says you may have steel. He says it as if it were his.
> _{smith} goes along the rack with a finger, past the good ones, past the fair ones, and stops at the end._
> **the smith:** This. It is plain, it is straight, and it has never belonged to anybody important. Bring it back when it is dull and I will put the edge on again. Bring it back in two pieces and I will put you on again.
> **the smith:** And take this one as well. It is not your trade and you will never be good with it. But the day will come when what you do well is no use, and you will be glad of something you do badly. Tab puts either in your hand.
> **the smith:** Village work, mind. I make an honest blade. If you ever want a great one you must go to the cities. Each of them is proud of something. They say a shield of {shieldCity} has never been split by one man in one day.

> **Old Dapple**
>
> **{captain}:** That is a better noise than the wood made. Now. About that horse of yours.
> _She is grey, and wide, and asleep. Her name is Dapple. She pulled the plough at {seat} for eleven years, and then she stopped, and nobody has been able to change her mind._
> **{captain}:** Nobody else would have her, so she is yours, and I have written it down. She is slow, and she has a blanket where a war horse has mail. But she is a horse, and it is a long way to anywhere.
> **Perrin:** My cousin's horse is faster than that.
> **Old Cuddy:** Your cousin's horse is not here. When you have silver, {hero}, any stable will take her in part payment for something with legs.

**Reward:** 40 experience

### The Bench by the Fire

There is a bench in every tavern where men with blades sit.

1. Find {tavern}, who keeps the tavern `talk`
2. Make a campfire in the open `work`
   - Hint: Go a few steps clear of the houses, hold E on nothing in particular, and choose Make a campfire.
3. Roast the meat over it `work`
   - Hint: Press E on the fire. The raw meat in your bag (U) is what goes over it. If you have none left, {tavern} will cut you more: E on them.
4. Go back to {tavern} `talk`

> **The Bench by the Fire**
>
> **the tavern keeper:** New one? Sit. Everybody who carries a blade in {seat} sits on that bench sooner or later, and most of them owe me for it.
> **the tavern keeper:** Look well at who else sits here. Sellswords. One day you will want men behind you, and this is where they are kept. You will pay them, and they will come when you blow for them.
> **the tavern keeper:** But you will be hungry before you are a captain. Here: three cuts of raw meat and some wood. Put them in your bag. You can eat the meat as it is, and be sorry all night. Or you can make a fire and learn something. There is no roast without meat to put over it, and nobody else will hand you any: after this you hunt for it, or you buy it.

> **A Cook of Sorts**
>
> **the tavern keeper:** Black on one side, red on the other. I have been paid for worse.
> **the tavern keeper:** Now you will not starve on the road. A hot meal does you twice the good of a cold one, and mends you besides. Anybody camped by the way will let you use their fire, if they are honest. If they are not, you will know it by the second question.

**Reward:** 8d · 60 experience

### The Lord's Acres

A spearman in training works the land like everybody else.

1. Present yourself to {lord} `talk`
2. Do three jobs on the land of {seat} `work`
   - Hint: Stand on a field strip, at a garden, by a beast or a tree and press E. Hold E to see every job.
3. Pick berries for the kitchen `bring`
   - Hint: Bushes with fruit on them grow along the roads: press E on one.
4. Take the berries to {captain} `talk`

> **The Lord's Acres**
>
> **{lord}:** So you are the new one. I have thirty men and two hundred acres, and the acres come first. A man who will not bend his back for the barley will not bend it behind a shield either.
> **{lord}:** Three honest jobs on my land. Then fill your hood with berries for the kitchen. The cook has opinions, and I am afraid of her.

> **Blisters**
>
> **{captain}:** Blisters. Good. Put goose fat on them, and do not let Maud see you crying.
> **Maud:** I saw him. He did better than Perrin. Perrin told the ox a story.
> **{captain}:** Do you know why {lord} sends spearmen to the plough? So that when somebody comes to burn a field, you know what it cost.

**Reward:** 6d · 70 experience

### Meat for the Hall

Maud knows how to use a bow. You know how to carry things.

1. Find Maud on the green `talk`
2. Hunt wild game, and take the meat _(with Maud)_ `bring`
   - Hint: Deer and boar keep to the woods, hares to the fields. Kill one and press E on it.
3. Bring the meat to {captain} `talk`

> **Meat for the Hall**
>
> **Maud:** There is no meat in the hall. There are deer in the wood and boar under the oaks, and the cook says that if she has to boil one more turnip she will not answer for herself.
> **Maud:** Go slowly. Run at a deer and you will learn how fast a deer is. Any wild beast will do, but not somebody's cow. They know every cow here by name, and by tonight they would know yours.

> **Forty Fed**
>
> _They eat in the hall that night as if it were Christmas. {lord} sends a jug down from the high table. It reaches your end empty, but it is the thought._
> **{captain}:** You fed forty and brought both hands back. Tomorrow you may find out what the other end of that spear is for.

**Reward:** 12d · 90 experience

### Wolves at the Fold

Something is killing the ewes of {seat}.

1. Ask {shepherd} about the dead ewes `talk`
2. Kill the two wolves in the wood above {seat} _(with Perrin, Maud)_ `fight`
   - Hint: Perrin and Maud come with you.
3. Bring the pelts to {lord} `talk`

> **Wolves at the Fold**
>
> **the shepherd:** Six ewes in a fortnight. And the old ram last night, and he fought them. You can see in the grass where he fought them.
> **the shepherd:** They lie up in the wood above the fold. I have counted two. I can count a good deal higher than two, so that is the good news.
> **Perrin:** Two wolves and three of us. One each, and one to carry the purse.

> **Two Pelts**
>
> **{lord}:** Two pelts. My grandfather would have sewn the tails on his cloak and never talked about anything else. We buried him in it.
> _He tosses you a purse. The captain says nothing at all, which is the nicest thing he has said to you so far._

**Reward:** 24d · 100 experience · 2 renown

### The Long Night

The rest of the pack comes down to the fold after dark.

1. Take the night watch from {captain} `talk`
2. Hold the fold against the pack, between dusk and dawn _(with Perrin, Maud, Old Cuddy; between 20:00 and 5:00)_ `fight`
   - Hint: Z waits for nightfall.

> **The Long Night**
>
> **{captain}:** The two you killed were the bold ones. The rest came down to the fold last night, and the shepherd's boy is up a tree and will not come out of it.
> **Old Cuddy:** I will sit up with them. I sleep badly, and wolves are good company next to some.
> **{captain}:** After dark, then, at the fold outside the houses. Backs together, and nobody runs. A wolf cannot count, but it knows what running means.

> **Before Cockcrow**
>
> _Towards dawn it is over. Old Cuddy sits down on the wall of the fold and asks whether anybody thought to bring cheese._
> **Old Cuddy:** You stood. I have seen belted knights who did not. That is all there is to it, you know. The rest is sharpening.
> **Perrin:** I stood, too.
> **Old Cuddy:** You did. You looked round to see who was watching, but you stood.

**Reward:** 20d · 160 experience · 3 renown

### The Oath

Boars are in the barley, and the trial is nearly over.

1. Drive the boars out of {lord}'s barley _(with Perrin)_ `fight`
2. Go to {lord}: your trial is over `talk`

> **The Oath**
>
> **{lord}:** The barley is safe, the fold is safe, and the cook has smiled at me. Kneel, {hero}. Not for long. The floor is wet.
> **{lord}:** Will you keep my peace, and hold my walls, and tell me the truth even when I am shouting?
> **{Hero}:** I will.
> **{lord}:** Then you are my man and I am your lord, which means that when you are hungry it is my fault. People forget the second half.
> _The captain takes back the borrowed spear and puts a place at the table where it used to lean. Perrin is sworn after you, and Maud after him. Old Cuddy weeps and says it is the smoke._

**Reward:** 30d · 180 experience · 4 renown · a quest drop · flag `sworn`

## Act II: The Road

_Nothing comes through any more, and somebody wants it so._

### The Carter

A wagon from {town} never came.

1. See {captain}: something is wrong on the road `talk`
2. Search the road for the missing carter _(with Perrin, Old Cuddy)_ `reach`
3. Take the news to {merchant} in {town} _(with Perrin, Maud)_ `talk`
   - Hint: M opens the map; Enter walks you there by the road.

> **The Carter**
>
> **{captain}:** A carter is two days late from {town}. He is never late. He has a wife.
> **{captain}:** Take Perrin and Cuddy and walk the road until you find out why.

> **Eleven Pence**
>
> _The wagon lies in the ditch with its wheels in the air. The salt is gone and the cloth is gone. The carter sits in the hedge with a broken head, guarding a wheel._
> **Old Cuddy:** They left his purse. Look, eleven pence in it. What sort of robber takes the salt and leaves the purse?
> **Perrin:** A stupid one.
> **Old Cuddy:** Or one who has been paid already, and only wants the road empty.

> **The Price of Salt**
>
> **the merchant:** That makes eleven wagons since Candlemas. Nothing moves between here and {court} any more. Salt has doubled, iron has doubled, and for once in my life I am not the one growing rich on it.
> **the merchant:** They say the king will have to send men to clear the roads, and put a tax on us to pay for the men.
> **Maud:** Then whoever it is, he has cost us twice.

**Reward:** 24d · 150 experience · 3 renown

### Stand and Deliver

The robbers are still on the road between {seat} and {dest}.

1. Walk the road to {dest} until the highwaymen find you _(with Perrin, Maud)_ `fight`
2. Decide what becomes of the boy `choice`
3. Report to {captain} `talk`

> **Stand and Deliver**
>
> _It is over very quickly, and you are surprised by how quiet a wood is afterwards. They were poor men with good new swords._

> **The Boy with the Horses**
>
> _One of them is left. He is perhaps fifteen. He has dropped his knife and is trying to look like somebody who was only passing._
> **Perrin:** The law says hang him. The law is quite clear. There is even a tree.
> **Jankin:** I only hold the horses, sir. I do not even like the horses.
> - **Choice: Let him live: he can hold our horses now**
>   **Jankin:** You will not be sorry, sir. Well, you may be, but it will not be because of me.
>   _He follows you home at ten paces, like a dog that has been kicked by experts._
> - **Choice: Hang him: the law is the law**
>   _It takes longer than you had thought, and nobody talks on the way home. Maud walks in front, by herself._
>   **Perrin:** Somebody had to say it.

> **One More Mouth** _(if jankin.spare)_
>
> **{captain}:** I sent you out for robbers and you have brought one home.
> **Jankin:** Former robber, sir.
> **{captain}:** He sleeps in the stable with one eye open, and you feed him out of your own bowl. And {hero}. Well. Never mind. Go and eat.

> **Six**
>
> **{captain}:** The law is the law. I have hanged six men in my life, and I can still tell you what every one of them said.
> **{captain}:** Go and sleep, if you can.

**Reward:** 30d · 200 experience · 4 renown

### The Sealed Writ

Is {dest} being robbed as well, or only {seat}?

1. Take the sealed writ from {lord} `talk`
2. Carry the writ to {dest} `reach`
3. Show the new penny to {lord} `talk`

> **The Sealed Writ**
>
> **{lord}:** This goes to the reeve of {dest}, under my seal. If the seal is broken when it gets there, so are you.
> **{captain}:** He wants to know whether {dest} is being robbed as well, or only us. Keep your eyes open on the road, and your mouth shut in the alehouse.

> **A Little Crown**
>
> _The reeve of {dest} breaks the seal at the door of his hall, reads, and swears. Then he goes in and comes back with something in his hand._
> _"Robbed? They drink here. They are the only men in the shire who pay on time. Look at this, it is what they pay with."_
> _It is a new silver penny, so new that it is sharp. Under the cross, so small that you have to take it to the window, somebody has struck a little crown._

> **A Name**
>
> **{lord}:** A crown for a mint mark. {rival} has a mint at {rivalSeat}, and he thinks well of himself. He has wanted my water meadows since I was a boy.
> **{captain}:** He hires robbers, the roads die, we starve, and he buys the meadows cheap. It fits.
> _It is a good answer. It will be a long time before you find out that it was the wrong one._

**Reward:** 30d · 180 experience · 3 renown

### Watch and Ward

Riders without lanterns have been seen on the road.

1. Take the beacon watch from {captain} `talk`
2. Keep the beacon on the hill between dusk and dawn _(between 20:00 and 5:00)_ `fight`
   - Hint: Z waits for nightfall.
3. Report to {captain} `talk`

> **Watch and Ward**
>
> **{captain}:** Robbers are one thing. Last night there were riders on the road without lanterns. The beacon on the hill is yours tonight.
> **{captain}:** Pitch and furze and a tar barrel on a pole. If you see riders, light it, and every beacon from here to the river lights after it.
> **{captain}:** And if they see you first, fight. Nobody lights a beacon from his grave.

> **The Beacon Burns**
>
> _They came for the beacon first, quiet as foxes. Two were robbers. The third had a soldier's haircut and a soldier's boots, and he died giving orders._
> _You put the torch to the barrel. Far off a point of light answers on the next hill, and then another beyond it._

> **A Quiet Road**
>
> **{captain}:** Every village between here and the river had its doors barred by midnight. They turned back without a cow.
> **{captain}:** That is how a war is won, {hero}. Mostly nobody sees it.
> **Perrin:** Then how does anybody get a horse out of it?

**Reward:** 30d · 220 experience · 4 renown

### Wolf's Head

Somebody has found where the robbers sleep.

1. See {captain} about the robbers' camp `talk`
2. Clear the robbers' camp: {site} _(with Perrin, Maud, Old Cuddy)_ `clear`
3. Decide about the silver `choice`
4. Show {lord} the rolls of new silver `talk`

> **Wolf's Head**
>
> **{captain}:** The boar hunters have found where they sleep. It is a proper camp, with a ditch. Robbers do not dig ditches. Sergeants make people dig ditches.
> **{captain}:** Take all three of them with you. Burn it, and bring me whatever is worth reading.

> **Forty Pence**
>
> _In the biggest hut there is a strongbox, and in the box are forty new pennies in paper rolls, just as they come from a mint. Not one of them has ever bought anything. Every one has the little crown._
> **Maud:** Robbers who have not had to rob anybody.
> **Perrin:** Forty pennies. Nobody has counted them but us, you know.

> **Nobody But Us**
>
> _Perrin says it lightly, the way he says everything. He is looking at the rolls and not at you._
> - **Choice: All of it goes to {lord}**
>   **Perrin:** Of course it does. I only said that nobody had counted.
> - **Choice: Let him have one roll: who would know?**
>   **Perrin:** You are a friend. I will not forget it.
>   _He puts it inside his shirt. Maud looks at the fire. She does not say anything, and goes on not saying it for two days._

> **Wages**
>
> **{lord}:** Rolled, and never spent. Nobody robs a man of rolled silver and leaves the paper on it. This is not loot, it is a wage.
> **{captain}:** Then this is not thieving at all. Somebody is making war on us, and he has been too polite to mention it.

**Reward:** 40d · 280 experience · 5 renown · a quest drop
**If pennies.give:** 3 renown
**If pennies.share:** 10d

### Hands and Seals

{lord} would like to have friends along the road, and has nobody else to send.

1. See {lord} about the neighbours `talk`
2. Seal a treaty with two other places `treaty`
   - Hint: Go to the hall of a place that is not your lord's and press E at its door. The Hero page (U) shows your treaties under War.
3. Bring the seals to {lord} `talk`

> **Hands and Seals**
>
> **{lord}:** I have been counting. I have so many men, and the road is so long. If I put one man on every furlong of it I should have nobody left to be robbed.
> **{lord}:** So we shall ask the neighbours. Go to two of them, to the hall, with a gift, and be civil. Ask for safe conduct first. It costs them nothing. When they know you, ask for a share in the market tolls, and that will cost them something, and they will give it.
> **{captain}:** And keep what they pay you. I mean it. A man with a purse can hire an archer. A man with two can hire a knight. That is all a great lord is, {hero}: a man whom a great many people pay a little.

> **Wax**
>
> **{lord}:** Two seals. And nobody shouted? I once came back from a treaty with a black eye.
> **{lord}:** They will pay you by the week, for as long as you are welcome there. Do no harm in a place you have sealed with. They burn the parchment first and ask about it afterwards.

**Reward:** 60d · 260 experience · 5 renown

### Tom Skerry

The robbers' captain offers to settle it man to man.

1. Hear the challenge from {captain} `talk`
2. Meet Tom Skerry at the standing stone `duel`
3. Tell {lord} what Tom Skerry said `talk`

> **Tom Skerry**
>
> **{captain}:** The man who led that camp was not in it. Tom Skerry. He was a sergeant once, and a good one. I know, because I was the sergeant who stood next to him.
> **{captain}:** He has sent word. He is at the standing stone, and he will settle it with one of us, man to man, so that no more of his boys have to burn. He was always fair about that sort of thing.
> **Maud:** He robbed eleven wagons.
> **{captain}:** Very fairly, I expect.

> **Clean Boots**
>
> **Tom Skerry:** That is enough. That is enough, lad. Who taught you to go low?
> **{Hero}:** {captain}.
> **Tom Skerry:** He would. Well, you have earned something. You think it is {rival} who pays us. So did I, for a year. Then I met the man who brings the silver.
> **Tom Skerry:** He had clean boots. Have you ever been to {rivalSeat}? Nobody in {rivalSeat} has clean boots.
> _He will not say any more than that. He limps away over the hill, and by the custom of such fights you let him go._

> **Somebody Who Has Seen It**
>
> **{lord}:** Clean boots. A man may wash his boots.
> **{captain}:** Skerry never lied to me. He robbed me once, but he was quite open about it.
> **{lord}:** It is past what I can mend with thirty men. The king keeps the roads. That is what a king is for. I shall send to {court} and ask him for justice, and somebody must go who has held this silver in his hand.
> _Everyone at the table turns and looks at you, and so does Perrin._
> **{lord}:** And Perrin, too. To carry things.

**Reward:** 60d · 350 experience · 8 renown · a horse of your own

## Act III: The Embassy

_To the king, to ask for justice._

### The King's Road

You ride to {court} with {lord}'s plea for justice.

1. Make ready: see {captain} `talk`
2. Ride to {court}, and go in by a gate _(with Perrin, Maud)_ `reach`
   - Hint: Your horse waits at home: F mounts. The wardens at a city gate take a levy: have a few pence on you.
3. Lay the silver before {king} `talk`

> **Rules for a City**
>
> **{captain}:** Rules for a city. Nobody there will say what they mean. Do not drink with anyone who is paying. Keep your knife where you can reach it and your opinions where you cannot.
> **Old Cuddy:** I went once. There was a man who ate fire. I have thought about him every day since. If you see him, tell him.
> **{captain}:** {lord} has lent you a horse each, and yours is better than you are. Be back before the barley is in.

> **{court}**
>
> _You see {court} an hour before you reach it, and smell it a little sooner. The road grows shops on both sides, and then walls. Inside the gate there are more people in one street than in all of {seat}, and not one of them looks up._
> **Perrin:** I am never going home.
> **Maud:** You have been here for as long as it takes to boil an egg.
> **Perrin:** I know.

> **The Audience**
>
> _{king} receives you in a small room and not in the big one. There is a fire, and a chessboard, and nobody else. That is either a great honour or the opposite._
> **{king}:** Rolled silver. Show me.
> _You put the penny on the board between the pieces. The king turns it over once. He does not take it to the window._
> **{king}:** {rival}. How tiresome of him. But I cannot accuse a great lord on the word of one spearman. Now, if the spearman were a man people had heard of. If he had stood in my lists, say, and been looked at.
> **{Hero}:** My lord sent me with a message, sire. Not to be looked at.
> **{king}:** Everybody who comes here says that. The lists open in the morning.

**Reward:** 350 experience · 6 renown

### The Lists

The king will listen to a man who has been looked at.

1. Win your first bout in the king's lists, outside {court} `duel`
2. Win the second bout, against the black shield `duel`

> **The Lists**
>
> _By the second bout the crowd has learned your name, and by evening somebody has put it in a song. The last man you beat carried a black shield. He would not say whose._
> _Perrin has eleven shillings from people who had thought you looked small._
> **Perrin:** Half of it is yours. Well, a third.

**Reward:** 120d · 450 experience · 12 renown · legend.hauteclere (knight), legend.tells_crossbow (archer), legend.ring_of_solomon (thief)

### The King's Forest

The king would like company.

1. Go back to {king} `talk`
2. Hunt boar in the king's wood outside {court} _(with Perrin)_ `fight`

> **Come and Kill Something**
>
> **{king}:** You ride well for a man who was walking a month ago. There are boar in my wood. Come and kill something with me.

> **The Forester**
>
> _The boars are dead. The king's cloak has not so much as a leaf on it. He is looking at the hills._
> **{king}:** Do you see that ridge? There are two packs of wolves on it. My foresters could kill them all in one winter. I do not let them.
> **{king}:** Two packs hunt each other. One pack hunts my deer. A good forester keeps two, and he feeds whichever is the thinner.
> **{Hero}:** And the sheep, sire?
> **{king}:** What about the sheep?

**Reward:** 400 experience · 5 renown

### A Small Favour

The king has lost a box.

1. Hear what {king} wants of you `talk`
2. Find the steward's carriage on the road, beat its knights, and take the iron box _(with Perrin, Maud)_ `carriage`
   - Hint: Ride a road outside the city and the carriage will come. Strike its guards, then press E on the carriage.
3. The iron box `choice`
4. Take the box back to {king} `talk`

> **A Small Favour**
>
> **{king}:** Now, the favour. A steward of {rival}'s left this city this morning in a carriage, with knights about him and an iron box under the seat. The box is mine. I should like it back.
> **{king}:** You need not open it. It is dull. If his knights object, let them object. You will be doing the king's work on the king's road.
> **Perrin:** The king's own errand. Do you know what that is worth?

> **The Iron Box**
>
> _The knights are down, and the carriage stands in the road with its door open. The iron box is heavier than it looks. Its lock took a sword-cut in the fight and hangs by one pin._
> **Perrin:** He said it was dull. Nobody has ever said that about a dull box.
> - **Choice: Look inside**
>   _Letters, and an account book. The light is going, and you cannot make out much: sums, and dates, and the names of villages you know. Beside every sum is stamped the same little crown._
>   **Perrin:** {rival}'s accounts, then. Shut it. Shut it, somebody is coming.
> - **Choice: Leave it shut: you said you would**
>   _You tie the lid down with your own belt. Perrin watches the box all the way back to {court}, and he watches you._
>   **Perrin:** You are a better man than I am. I do not mean it kindly.

> **Curious Swords** _(if box.open)_
>
> **{king}:** The lock is broken.
> **{Hero}:** A sword did it, sire.
> **{king}:** Swords are so curious.
> _He feeds the papers into the fire one at a time. He does not read them. It seems that he knows them already._
> **{king}:** Tonight you will keep a vigil in my church. In the morning you will get up from it a knight. I like to have good men in the March.

> **Your Own Belt**
>
> **{king}:** Shut, and tied with your own belt. How very like {lord} you are.
> _He feeds the papers into the fire one at a time. He does not read them. It seems that he knows them already._
> **{king}:** Tonight you will keep a vigil in my church. In the morning you will get up from it a knight. I like to have good men in the March.

**Reward:** 240d · 600 experience · 8 renown

### The Vigil

One night on a stone floor.

1. Keep the vigil in a church of {court}, between dusk and dawn _(between 20:00 and 5:00)_ `vigil`
   - Hint: Press E on the church after dark. Z waits for nightfall.
2. Receive the accolade from {king} `talk`

> **The Vigil**
>
> _You kneel on cold stone with your {arm} on the altar. Somewhere about the third hour you stop feeling your knees. You think about a promise on the green at {seat}, and about who is not kneeling next to you._
> **Perrin:** I brought your cloak, that is all. It is cold in here.
> **Perrin:** I asked him, you know. The king's steward. I asked whether there might be two. There is one.

> **The Accolade**
>
> _The king strikes you on the neck with his open hand, hard enough to make your ears ring. It is the one blow a knight must take and never give back._
> **{king}:** Be brave, be true, and be obedient. Most men manage two of them. Get up, Sir {hero}.
> **{king}:** Go home and tell {lord} that the king will see to his roads. There will have to be a small tax.

**Reward:** 500 experience · 15 renown · a great-quest drop · flag `knighted`

### Smoke

The road home.

1. Ride home to {seat} _(with Perrin, Maud)_ `reach`
2. Drive the black shields off the green of {seat} _(with Perrin, Maud)_ `fight`
3. Find {lord} `talk`

> **Smoke**
>
> _You see the smoke an hour before {seat}, and nobody says that it might be a chimney._
> **Maud:** That is the mill. And that is the fold.
> _There are men on the green in good mail. Their shields are painted black, and they have not troubled to cover them._

> **The Wall of the Fold**
>
> _They break at last, and run. Old Cuddy is sitting against the wall of the fold with one hand pressed to his side and his one eye open._
> **Old Cuddy:** You took your time. Did you see the man who eats fire?
> **{Hero}:** No. I looked for him.
> **Old Cuddy:** Pity. Listen. I was at the gate. I held it as long as there was a gate. Do not let {captain} say that I was asleep.
> _He was not asleep. You tell everybody that._

> **Which of Us**
>
> **{lord}:** Black shields. I asked a king for justice. He has sent me a tax, and {rival} has sent me this.
> **{lord}:** You went out of here my spearman with my message. You come back the king's knight with his. So which of us do you serve, Sir {hero}?
> **{Hero}:** You asked me once to tell you the truth even when you were shouting. You are not even shouting. I am your man.
> **{lord}:** Then God help {rival}.

**Reward:** 600 experience · 10 renown

## Act IV: The March

_Your lord goes to war, and you ride at his side._

### First Blood

{lord} goes to war, and you with him.

1. Ride with {lord}'s host and take a village `march`
   - Hint: Tell {lord} you are ready (E), or open your story (U).
2. Report to {lord} `talk`

> **First Blood**
>
> **{lord}:** You did that well and you did not enjoy it. Try to keep both.
> **{captain}:** The king's new tax was in a barrel in the reeve's house, counted and ready to go. We gave it back to the people it came from. Some of them wept. One of them asked for a receipt.

**Reward:** 80d · 600 experience · 10 renown

### A Horse for the War

The captain has watched you ride.

1. See {captain}: he has been watching you ride `talk`
2. Buy a better horse in a town `horse`
   - Hint: Press E on a stable or a market in a town or a city. Your old horse goes in part payment. A courser is quickest; a destrier wears a quilted coat.
3. Show her to {captain} `talk`

> **Something with Legs**
>
> **{captain}:** I watched you ride yesterday. It was like watching a man argue with a chair. A war is won by whoever is somewhere first.
> **{captain}:** Here is money. Go to a town with a proper stable. A courser runs like a hare, and has nothing on her. A destrier in a quilted coat is slower, and will still be standing when the arrows stop. If ever you are rich, the cities have them in plate.

> **A Horse for the War**
>
> **{captain}:** Ah. Now that is a horse. Look at her. She is thinking of killing me.
> **Perrin:** It is faster than my cousin's.

**Reward:** 400 experience · 5 renown

### A Company of Lances

You are to raise and pay your own men.

1. Sign {lord}'s indenture `talk`
2. Hire men of your own `retinue`
   - Hint: Press E on a tavern or an alehouse.
3. Show Maud the company on the green `talk`

> **A Company of Lances**
>
> **{lord}:** Wars are won by men who are paid on Saturday. Here is an indenture: one skin, cut in two along a crooked line. Half for you and half for me. When the two halves fit, so does the money.
> **{lord}:** Raise me a company. Look in the taverns. You will want men who are too poor to say no and too proud to run.

> **Three Sellswords and a Drum**
>
> **Maud:** Three sellswords and a drum. People have conquered more with less. I have the archers, by the way. I am not asking you, I am telling you.
> **Perrin:** And what have I got?
> _It is a fair question, and it stays in the air after the drum has stopped._

**Reward:** 60d · 500 experience · 8 renown

### A Cup with Perrin

Perrin wants to talk.

1. Sit down with Perrin on the green `talk`
2. Answer Perrin `choice`

> **A Cup with Perrin**
>
> _Perrin has a jug and two cups, and he has not waited for you._
> **Perrin:** Whichever of us gets on first, he pulls the other one up after him. I have a good memory and no horse. I asked {lord} for a place. He told me to be patient.
> **Perrin:** My cousin was patient. You remember my cousin. The horse came home by itself.
> - **Choice: Half of the first land I am given is yours**
>   **Perrin:** Half.
>   _He looks at you for a long time._
>   **Perrin:** And you mean it. That is the worst thing about you. You always do.
> - **Choice: Take my share of the pay**
>   _He takes it. Then he counts it, which he never used to do._
>   **Perrin:** Thank you, Sir {hero}.
> - **Choice: Be patient. It will come**
>   **Perrin:** That is what he said. It is word for word what he said.

**Reward:** 250 experience
**If cup.silver:** -40d

### The Great Raid

No barns, no host.

1. Take your orders from {lord} `talk`
2. Ride to the farms of {rivalSeat} and beat the men sent to stop you _(with Perrin, Maud)_ `fight`
3. The barns `choice`
4. Report to {lord} `talk`

> **The Great Raid**
>
> **{lord}:** {rival} feeds his host from the farms round {rivalSeat}. No barns, no host. I do not like the order. I am giving it all the same, so that you need not like it either.
> **{captain}:** Burn the barns, drive off the beasts, and keep out of the church. That is how men get hanged.

> **Eleven Barns**
>
> _The men sent out to stop you are down. There are eleven barns along the lane, full to the doors, and a woman is standing in front of the first of them with a hay fork._
> **Perrin:** Orders.
> **Maud:** It is barley, {hero}. You know what it costs.
> - **Choice: Burn them**
>   _Barley burns with a sound like rain. The woman does not shout. She looks at you carefully, the way one does to remember a face._
> - **Choice: Take the carts and the mules. Leave the barns**
>   _Perrin throws his torch into the ditch. He says nothing all the way home, and that is not like him._

> **Forty Mules** _(if barns.leave)_
>
> **{lord}:** You left the barns.
> **{Hero}:** I brought you forty mules.
> **{lord}:** You have disobeyed me with forty mules. Very well. I find that I shall sleep.

> **It Will Shorten the War**
>
> **{lord}:** It is done, then. It will shorten the war. My father said that about every one of his.

**Reward:** 120d · 800 experience · 12 renown · legend.black_princes_mace (knight), legend.fletcher_kings_quiver (archer), legend.gloves_of_the_cutpurse_king (thief)
**If barns.burn:** 6 renown · −25 standing at {rivalSeat} (you burned their barley)
**If barns.leave:** +18 standing at {rivalSeat} (you left them their barley)

### A Promise

A second place for {lord}.

1. Take a second place with {lord}'s host `march`
   - Hint: Tell {lord} you are ready (E), or open your story (U).
2. Report to {lord} `talk`

> **A Promise**
>
> **{lord}:** Two places taken, and {rival} has not come out from behind his walls. So here is my word, in front of all of you. The next one is not mine to keep and yours to guard. It is yours.
> _They cheer you until the dogs start. Perrin is by the door. He is clapping, too. When you look again there is only the door._

**Reward:** 120d · 800 experience · 12 renown

### The Sunken Lane

Somebody has something to sell, and will sell it only to you.

1. See {captain}: a letter has come for you `talk`
2. Go alone to the sunken lane, and meet the man `taken`
   - Hint: The gold marker shows the way. Your company stays at home for this one.
3. Get out of the dungeon, and not without your arms `escape`
4. Go home to {captain} at {seat} `talk`

> **A Man in the Sunken Lane**
>
> **{captain}:** There is a man who cooks for {rival}. He will sell us the count of the host, down to the last kettle. He will meet you in the sunken lane, and nobody else, and you are to come alone.
> **{Hero}:** That is a trap.
> **{captain}:** Very likely. It is also the count of the host. I have told nobody. You know it, I know it, {lord} knows it, and Perrin has saddled your horse.

> **An Ordinary Day**
>
> _Up here it is an ordinary day. A boy is carrying water across the yard. He looks at you, and at what you have in your hand, and he puts both buckets down very gently and goes back the way he came._
> _You had forgotten how much sky there is._

> **Four People**
>
> _They have been laying your place at the table. {captain} has a sheet of paper in front of him, with your armor on it in a list, and he turns it over when you come in._
> **{captain}:** Your horse came home by itself. One has to write these things down. Sit. Eat something. Do not tell me about it yet.
> **{Hero}:** They were waiting in the lane before I was. They knew the day. Four people knew the day.
> **{captain}:** I can count, {hero}. I have been trying not to.
> **Maud:** Perrin was sick in the straw when the mare came in without you. I held his head. I thought, well, he is fond of you.

**Reward:** 60d · 900 experience · 10 renown

### Under the Wall

One bowl more than there was.

1. See {captain}: a man has not come back `talk`
2. Go in by the drain under the wall of {drain} `under`
   - Hint: The grating is in the bank outside the wall: press E there. Then along the channel to the far end, and up the ladder. Some people live down in the middle of it.
3. Let a prisoner out of the dungeon of {drain} `under`
   - Hint: The hatch is by the great door in the castle yard. The gaoler has the keys.
4. Go home to {captain} at {seat} `talk`

> **Somebody Is Eating**
>
> **{captain}:** Wat Sedge has not come back from {drain}. He went in with a load of onions to count their garrison.
> **{Hero}:** Dead?
> **{captain}:** There is a man on the gate there who likes our ale. He says that the kitchen sends down one bowl more than it did. They do not feed the dead.
> _You have some experience of that bowl._
> **{captain}:** They watch the gates. Nobody watches the drain. Nobody with a nose. You go in by the bank outside the wall, and you come up in the street like a turnip.

> **Like a Turnip**
>
> _The grating lifts. A woman with a basket looks at you, and at the grating, and at you, and decides that she has seen nothing at all._

> **One Bowl Fewer**
>
> _He has been scratching days into the wall. He got as far as nineteen and lost his place, and began again._
> **{Hero}:** Can you walk?
> _He says that he can run, if somebody will point him at it._

> **Onions**
>
> _Wat Sedge has got home before you, by the road, asleep in the back of somebody's cart. He counted forty-one men, and two of them are cousins of his._
> **{captain}:** You went into that place a second time. On purpose. For Wat.
> **{Hero}:** He would have done it for the onions.

**Reward:** 70d · 900 experience · 10 renown

### The Open Gate

Somebody has been going over the wall at night.

1. Ask {captain} what is wrong `talk`
2. Walk round the green of {seat} after dark _(with Maud; between 20:00 and 5:00)_ `fight`
   - Hint: Z waits for nightfall.
3. Tell {lord} who lifted the bar `talk`

> **Boots On**
>
> **{captain}:** Somebody has been going over the wall at night and coming back before morning. I do not want to say who, because I do not want to have said it.
> **{captain}:** Sleep in your boots. Better still, do not sleep. Walk round the green after dark.

> **The Open Gate**
>
> _The postern was never forced. The bar has been lifted out and laid neatly along the foot of the wall, the way Old Cuddy taught every one of you to do it._
> **Maud:** Perrin's bed is cold and his things are gone. He has left you this.
> _It is a rag for scouring mail, stiff with old sand._

> **A List** _(if jankin.spare)_
>
> **{lord}:** He sat at my fire.
> **Jankin:** I saw him on the north road, my lord. There was a man with him, on a grey horse. The man had clean boots.
> _Nobody says anything for a while. {rival}'s country lies to the east. The north road goes to {court}, and to nowhere else._
> **{lord}:** {rival} must have friends in the city. Is that what it means?
> **{Hero}:** I do not know, my lord. I am making a list.

> **A List**
>
> **{lord}:** He sat at my fire.
> **{Hero}:** He asked us for something, and we told him to be patient.
> **{lord}:** You are making excuses for him.
> **{Hero}:** No, my lord. I am making a list.

**Reward:** 800 experience · 8 renown

### The Battle at the Ford

{rival} is coming, and you are to command.

1. Plan the battle with {captain} `talk`
2. Hold the ford with {lord}'s men _(with Maud)_ `fight`

> **Two Knees**
>
> **{captain}:** {rival} is coming to finish it, and to do that he has to get his feet wet. I am going to say something now, and you are not to make a fuss. You will command.
> **{Hero}:** You are the captain.
> **{captain}:** I have thirty years and two bad knees, and I know exactly what I would do. So does he. He will be ready for it. Go and do something else.

> **The Battle at the Ford**
>
> _They came into the water in good order and went out of it in none. Men you have never spoken to are shouting your name._
> **{captain}:** Do you hear that? Enjoy it until supper. After supper go round the wounded, and learn theirs.

**Reward:** 150d · 1000 experience · 20 renown

### From Under the Floor

{lord} wants a city. He has not got a host that could take one.

1. Go to {lord}: he has been looking at a map `talk`
2. Take {prize} from beneath: the drain, the cells, the armory, the hall `stroke`
3. Bring {lord} the keys of {prize} `talk`

> **A Map of {prize}**
>
> **{lord}:** Every lord I ever envied had a city. {prize} has walls that nobody has got over since my grandfather's time, and he only got over them because he was drunk, and he fell off on the inside.
> **{captain}:** We have the men to stand outside and shout, my lord.
> **{Hero}:** I have been under a wall. The drain comes up in their dungeon.
> **{captain}:** And who is in their dungeon? Ours, half of them. Taken on the road, waiting for somebody to pay. Put a blade in every hand down there and you have a garrison, on the wrong side of the door.
> **{lord}:** Then open the cells, find where they keep the arms, and go up the stairs. Bring me the man in the chair. Alive, if he will allow it.

> **Up the Stairs**
>
> _They come up into the hall behind you, blinking, in other men's helmets. One of them sits down in the great chair to see what it is like. He says that it is not as comfortable as you would think._
> _Down in the streets of {prize} people are opening their shutters to find out who they belong to this morning._

> **The Keys of {prize}**
>
> **{lord}:** It is heavier than I thought it would be.
> **{captain}:** There are nineteen keys on it, my lord. One is for a pantry.
> **{lord}:** You went in with what you stood up in, and came out with a city and an army. I shall have to be careful how I thank you. The next place we take is going to be yours.

**Reward:** 200d · 1400 experience · 25 renown · 1 skill point

### Homage

The third place you take is to be yours.

1. Take a third place with {lord}'s host: it will be yours `march`
   - Hint: Tell {lord} you are ready (E), or open your story (U).
2. Do homage to {lord} for {held} `talk`

> **Homage**
>
> **{lord}:** {held}. The roof leaks, the mill owes money to the priest, and two of the families have not spoken since the old king's time. It is yours.
> **{Hero}:** I become your man for the lands I hold of you, and I will keep faith with you.
> **{lord}:** That is twice you have knelt to me on a wet floor. I have a feeling there will not be a third time.

**Reward:** 120d · 1000 experience · 20 renown

## Act V: The Banner

_Land of your own, and a name to march under._

### A Banner of Your Own

A house needs a sign over the door.

1. Raise your banner in {held} `found`
   - Hint: Stand in {held}, open your story (U) and press the button.

> **A Banner of Your Own**
>
> _A spear, upright, on a green field. The cloth was Maud's second-best sheet._
> **Maud:** It is a good device. It is also easy to sew.
> **{captain}:** I have served {lord} for thirty years. He says that I am lent. I say that I have been stolen.
> _It goes up over {held}, and the wind takes it. You are the head of a house. So far the house is the three of you, and a roof that leaks._

**Reward:** 700 experience · 20 renown

### The Charter

The people of {held} have something to ask their new lord.

1. Hear the petition of {held} from {merchant} in {town} `talk`
2. Let the clerk write it out fair (a day) `wait`
   - Hint: Z sleeps.
3. Seal the charter, or tax {held} `choice`

> **The Burgesses**
>
> **the merchant:** The people of {held} have asked me to speak for them, lord, because I have done this before. They would like a charter. A market every week, a fair in the autumn, their own reeve chosen by themselves, and one rent paid to you once a year instead of a toll at every gate.
> **the merchant:** Or you could simply take what you need, as they do elsewhere. They would pay. People do pay, once.

> **The Charter**
>
> _The clerk has it written out fair, with a space at the foot for your seal. Most of {held} has found some reason to be in the yard._
> - **Choice: Seal it**
>   **the merchant:** God keep you, lord. The rent will be on your table the morning it is due.
>   _They ring the church bell when it is read out. Two families who have not spoken since the old king's time are seen to nod._
> - **Choice: Take a heavy tax instead, and give no charter**
>   _They pay in silence. The silence follows you through the streets for a long time afterwards._

**Reward:** 600 experience
**If charter.grant:** 120d · 20 renown · +25 standing at {held} (you gave them their charter)
**If charter.tallage:** 450d · −25 standing at {held} (you taxed them and gave nothing)

### Two Tables

{city} has a council, and the council has two ends.

1. Ask {herald} how a city is run `talk`
2. Walk the streets of {city} `reach`
   - Hint: A place at war asks questions at its gate: give your word, pay, or stand with its men.
3. Do a service for one of the noble houses of {city} `favour`
   - Hint: Go about on foot. Their page will find you.
4. Go back to {herald} `talk`

> **Two Tables**
>
> **the herald:** You have land now, so you will want to know how a city is run. It is quite simple. {city} has a council, and the council has two ends, and at each end there is a family.
> **the herald:** They have not agreed since the year of the great wind. They cannot fight each other in the open, because of the peace. So they need people who are nobody in particular.
> **{Hero}:** I am getting tired of being nobody in particular.
> **the herald:** Then do one of them a service, and be somebody. Walk about. They have very young men who stand at corners and look for swords.

> **One End of the Table**
>
> **the herald:** I hear that you were seen in {city}, and by whom, and what they said about it at the other end of the table.
> **{Hero}:** Is that good?
> **the herald:** It is a city. It is Tuesday. Next week the other end will want you, and pay better. When you go to war one day, remember which of them opened a gate, and why.

**Reward:** 60d · 900 experience · 10 renown

### Captain of the March

Nine lords, and not one will follow any of the others.

1. Go to {lord}: he has had letters `talk`
2. Fill up your own company `retinue`
   - Hint: Press E on a tavern or an alehouse.
3. Inspect the host with {captain} `talk`

> **Nobody's Cousin**
>
> **{lord}:** I have had letters from nine lords of the March. They want an end to {rival}, and they agree about nothing else, except that not one of them will serve under any of the others.
> **{lord}:** So they will serve under you. You are nobody's cousin. I had never thought of it as a strength before.
> **{captain}:** Captain of the March. It means that when it goes wrong, they will all know where to look. Fill up your company first.

> **Captain of the March**
>
> **{captain}:** They are ready. They are not good, but they know where to stand, and they know your name. I have seen kings with less.

**Reward:** 100d · 900 experience · 20 renown

### The Black Shields

{rival} burns your farms. This war is yours.

1. Go to {lord}: there is news from {held} `talk`
2. Lead your host against {rivalSeat}, and take it `own`
   - Hint: Give {captain} the word (E), or open your story (U).
3. Open the iron box in {rival}'s chamber at {rivalSeat} _(with Maud)_ `reach`

> **Two Farms**
>
> **{lord}:** {rival} has burned two farms at {held}. It is not war, it is spite. And it was Perrin who led them there.
> **Maud:** He knew which ones to burn. He picked the two that you had mended yourself.
> **{captain}:** Then we go to {rivalSeat}, all of us, and we do not come back until it is finished.

> **The Black Shields**
>
> _{rivalSeat} opens its gates at noon. The black shields lie in a heap in the market place, and children are already playing with them. Perrin is not among the prisoners. He was never here for longer than a night, they say. He was always riding north._
> _In the lord's chamber the hearth is still warm. Beside it stands an iron box, the twin of one that you have carried._

> **The Other Half** _(if box.open)_
>
> _Letters, and an account book. {rival} kept his copies. You have held the other half of this book in your hands, once, on the road, in a bad light._
> _"Paid to T. Skerry and his fellowship, for the roads about {seat}, forty pence the month. By order." And another: "When {lord} grows strong, pay {rival}. When {rival} grows strong, send {lord} a knight."_
> **Maud:** Send him a knight. {hero}. That is you.
> _The little crown was never {rival}'s mint mark. It is the king's._

> **The Twin Box**
>
> _Letters, and an account book. {rival} kept his copies. You tied the lid of the other half of this book down with your own belt, and gave it back to the man who wrote it._
> _"Paid to T. Skerry and his fellowship, for the roads about {seat}, forty pence the month. By order." And another: "When {lord} grows strong, pay {rival}. When {rival} grows strong, send {lord} a knight."_
> **Maud:** Send him a knight. {hero}. That is you.
> _The little crown was never {rival}'s mint mark. It is the king's._

**Reward:** 300d · 2400 experience · 40 renown · flag `rivalFallen`

### The Thinner Pack

Somebody has to tell {lord}.

1. Read the letters to {lord} `talk`
2. Decide what to do about the king `choice`

> **The Thinner Pack**
>
> _{lord} reads it twice, and then he asks you to read it to him, as if it might say something else aloud._
> **{lord}:** Thirty years. I named a son for him. What was it that he said to you, about the wolves?
> **{Hero}:** That a good forester keeps two packs, and feeds whichever is the thinner.
> **{lord}:** How many did we bury?
> _You do not know the number. Maud does. She has kept it, from the first day, and she says it._

> **What Will You Do?**
>
> **{lord}:** I swore to him, and I shall not break it. But you are not sworn to anybody but me, and I let you go. I let you go, do you hear? What will you do?
> - **Choice: Go to {court} and ask him to his face**
>   **{lord}:** He will be very reasonable. Be careful of that. He was always at his most reasonable just before.
> - **Choice: Send him back his forty pence, in their rolls**
>   _They come back within the week, still rolled, with a summons folded round them. "The king would be glad of a word." So you go to {court} after all._

**Reward:** 700 experience · 5 renown

### The High Seat

The host is his. The men are yours.

1. Settle it with {lord}: whose host is it? `choice`
2. Fight {lord} for his chair _(only if highSeat.challenge)_ `duel`
   - Hint: On the green of {seat}. It is to the death, and he knows it.
3. His household will not have it _(only if highSeat.challenge; with Maud)_ `fight`

> **The High Seat**
>
> _{lord} sends the others out of the hall. The letters are on the table, under his hand._
> **{lord}:** If you go to {court} you go with my men behind you, or you go alone and are hanged. And I cannot give you my men. I swore. So here we are.
> **{captain}:** He has won you every yard you have, my lord. They would follow him. I only say what they say.
> **{lord}:** I know what they say. I am old, not deaf.
> - **Choice: Leave him his chair, and ask him for his blessing**
>   **{lord}:** Then I shall look out of the window for a month, and if some of my men should happen to be somewhere else, I shall not have counted them.
>   _He looks out of the window. It is the bravest thing that you ever saw him do._
> - **Choice: Tell him that the chair is yours, and that he knows it**
>   _Nobody in the hall breathes. The old man looks at you for a long time, and the odd thing is that he seems relieved._
>   **{lord}:** I took it from a man too. He was asleep. You might at least let me get my sword.
>   **{captain}:** On the green, then. In the daylight, where they can all see it.

> **His Chair**
>
> _He does not yield. You had thought that he might. He gets up twice, and the second time he has forgotten the sword._
> **The old lord:** Wolves. Mind the... two packs. Tell him that I...
> _Then he is only an old man lying on the grass at {seat}, and there is nobody to report to._
> **{captain}:** Somebody has to say it. The lord is dead. Long live... You will want to sit down, my lord. It is that one. The one with the arms.

> **The Household**
>
> _Four of them had eaten at his table for twenty years, and could not have done anything else. You have them buried beside him._
> **Maud:** You could have asked him again.
> **{Hero}:** I did ask him.
> _The host is yours: every spear of it. In the morning they are drawn up in the yard, and it is very quiet, and they are all looking at you to find out what happens next._

**Reward:** 900 experience · 10 renown
**If highSeat.challenge:** 1 skill point

## Act VI: The Crown

_One question, and a host behind it._

### The Question

The king would be glad of a word.

1. Ride to {court} _(with Maud)_ `reach`
2. Ask {king} why `talk`
3. Cut your way out: the horses are by the lists, outside {court} _(with Maud)_ `fight`

> **The Question**
>
> **{king}:** You have read my letters. I did tell you that they were dull.
> **{Hero}:** Forty pence a month.
> **{king}:** Do you know what a real war costs? All the great lords at once, and their cousins? I have seen one. I was nine. So I keep a small war in the March. I have kept it small for twenty years, and the rest of the realm has got its harvest in.
> **{Hero}:** And the sheep, sire?
> **{king}:** You remembered that. I could use a man who remembers things. No? Then you will not mind if I use somebody who wants it more.
> _The man who steps out from behind the king's chair is wearing the king's colours and very clean boots. It is Perrin._

> **Wolf's Head**
>
> _You cut your way to the horses. Behind you they are already nailing a writ to the gate, with the nails held in somebody's teeth. It calls you a wolf's head: any man may kill you who can._
> **Maud:** They have spelled your name wrong.

**Reward:** 1300 experience · 10 renown · flag `outlawed`

### Nine Lords

A wolf's head needs a great many friends.

1. Ask the towns for help: {merchant} `talk`
2. Ask the Church for help: {hermit} `talk`
3. Hear from {herald} what the lords say `talk`
4. Fill up your own company again `retinue`
   - Hint: Press E on a tavern or an alehouse.
5. Count heads with {captain} `talk`

> **Old Silver**
>
> **the merchant:** The towns have paid for those roads twice. Once to the robbers, and once in tax to be rid of them. We can add, Sir {hero}. It is more or less all that we can do.
> **the merchant:** You shall have silver. Old silver. We have scraped the new sort off our hands.

> **Under the Lead**
>
> **{hermit}:** The king has been generous to us. He gave us a roof. I have been up to look at it, and every sheet of the lead has a little crown on it.
> **{hermit}:** I shall pray for both of you. But I shall have forty beds made up, and I shall leave the gate open, and I shall not be able to remember why.

> **Who Would Be King**
>
> **the herald:** Nine lords have read your copies. Eight of them will ride. The ninth wants to know who would be king afterwards.
> **{Hero}:** I have not thought about it.
> **the herald:** That is what I told him. He said that in that case he would ride, too.

> **Old Sellswords**
>
> **{captain}:** Half of these fought against you last year. I asked one why he had come. He said he would like to be on the side that learns people's names.

**Reward:** 260d · 1300 experience · 20 renown

### Bread for a Host

An army is a town with no fields.

1. Buy sixty cartloads of bread and bacon in {town} (15s) `reach`
2. Bring the carts to {captain} `talk`

> **Bread for a Host**
>
> _Sixty carts. {captain} goes along the line of them with a tally stick, as happy as you have ever seen him._
> **{captain}:** They sing about the charge. Nobody sings about the bacon. I have never met anybody who won and had not got the bacon.

**Reward:** 600 experience · 8 renown

### The King's Host

They have been told that you are robbers.

1. Meet the king's host in the open, on the road to {court} _(with Maud)_ `fight`

> **The King's Host**
>
> _They were better armed than you, and there were more of them, and they had been told that you were robbers. By evening the king's host is a great many men walking home._
> **{captain}:** I am perfectly all right. It is the knee. It is the other knee, now.
> **Maud:** The bridge is held. It is Perrin. He has sent all his men away. He says that he will talk to you, and nobody else.

**Reward:** 2200 experience · 30 renown · myth.clarent (knight), myth.bow_of_the_fisher_king (archer), myth.knife_of_morgan_le_fay (thief)

### Whichever of Us

One man is holding the bridge.

1. Go and talk to Perrin at the bridge `talk`
2. Fight Perrin `duel`
3. Perrin is down `choice`

> **Half** _(if cup.promise)_
>
> **Perrin:** You got on in the world first. I have been waiting for the hand up.
> **Perrin:** Half, you said. I would have had half a village and a mill that owes money to a priest. Do you know what he offered me? He offered me the March.
> **Perrin:** I cannot go back now, and I cannot let you by. So it will have to be staves again.

> **A Friend's Wages** _(if cup.silver)_
>
> **Perrin:** You got on in the world first. I have been waiting for the hand up.
> **Perrin:** You gave me your wages. Have you any idea what that is like, to be handed a friend's wages? I would have forgiven you if you had spent them on yourself.
> **Perrin:** I cannot go back now, and I cannot let you by. So it will have to be staves again.

> **Very Patient**
>
> **Perrin:** You got on in the world first. I have been waiting for the hand up.
> **Perrin:** Be patient, you said. Well, I have been very patient, and you can see how far it has got me. I am at the end of a bridge.
> **Perrin:** I cannot go back now, and I cannot let you by. So it will have to be staves again.

> **Whichever of Us**
>
> _He sits down in the road, as he once sat down in the grass at {seat}. He is not laughing this time._
> **Perrin:** Go on, then. A month of scouring mail, was it?
> - **Choice: Give him your hand**
>   _He looks at it for a long time. Then he takes it, and you pull him up after you._
>   **Perrin:** There is a postern by the tannery. I have the keeping of the bar.
> - **Choice: Finish it**
>   _It is quick. You were both taught to be quick, by the same people. Maud takes off her cloak and puts it over him._
>   **Maud:** He was always cold in the mornings.

**Reward:** 1800 experience · 15 renown

### The Walls of {court}

There is only the city left.

1. Lead your host against {court}, and take it `own`
   - Hint: Give {captain} the word (E), or open your story (U). If the walls hold, fall back to a camp: E there sends you in by the drain, to lift the bar of a gate from inside.

> **The Postern by the Tannery** _(if perrinEnd.spare)_
>
> _The postern by the tannery is open. The bar has been lifted out and laid neatly along the foot of the wall._
> **Maud:** So he did learn something.
> _By noon a spear on a green field is flying over {court}. Nobody in the street looks up, and then, one after another, they do._

> **The Walls of {court}**
>
> _It takes all day, and it takes people whose names you learned at the ford. By evening a spear on a green field is flying over {court}. Nobody in the street looks up, and then, one after another, they do._

**Reward:** 3500 experience · 50 renown · 2 skill points

### The Crown

A small room, a fire, and a chessboard.

1. Find {king} in {court} _(with Maud)_ `reach`
2. The crown _(only if highSeat.challenge)_ `choice`
3. The crown _(only if highSeat.challenge)_ `choice`

> **The Small Room**
>
> _{king} is in the small room. There is a fire, and a chessboard, and nobody else._
> **{king}:** Two packs. I always did forget the shepherd.
> **{king}:** There it is, on the chair. You had better pick it up. It is a ridiculous object, but people become upset when nobody is wearing it.

> **The Crown**
>
> _The doors are open. Nine lords are in the hall, and the towns, and the abbey, and a woman from {rivalSeat} who has brought her hay fork. They are all looking at you._
> - **Choice: Put it on**
>   _It is heavier than the box was. {lord} comes up the hall on his bad leg and begins, with some difficulty, to kneel._
>   **{Hero}:** Not you, my lord.
>   **{lord}:** Why not? The floor is dry, at least.
> - **Choice: Leave it on the chair, and rule until the lords can choose**
>   **{Hero}:** I will sit next to it. When there is nobody left who is hungry on somebody's orders, you can decide who wears it.
>   **the herald:** The ninth lord says that he knew you would say that. He says that this is why it will be you.
>   _It stays on the chair for a year, and then one morning they put it on you while you are busy with the accounts._

> **The Crown**
>
> _The doors are open. Nine lords are in the hall, and the towns, and the abbey, and a woman from {rivalSeat} who has brought her hay fork. They are all looking at you. There is a gap where one of them ought to be._
> - **Choice: Put it on**
>   _It is heavier than the box was. {captain} comes up the hall in his good coat and begins, with some difficulty, to kneel._
>   **{Hero}:** He would have made a joke about the floor.
>   **{captain}:** He would, my lord. It is dry, at least.
> - **Choice: Leave it on the chair, and rule until the lords can choose**
>   **{Hero}:** I have taken one chair already, and I have not had a night's sleep in it. You can decide who wears that.
>   **the herald:** The ninth lord says that this is why it will be you.
>   _It stays on the chair for a year, and then one morning they put it on you while you are busy with the accounts._

**Reward:** 2000 experience · 60 renown · the crown of the realm

## Epilogue: The Yard

_Spring again._

### The Yard

Spring, at {seat}.

1. Go home to {seat} _(with Maud)_ `reach`

> **The Yard** _(if perrinEnd.spare)_
>
> _Spring. Four of them stand in the mud of the yard at {seat}: two farm boys, a carter's daughter, and a very small one with a borrowed spear._
> **{captain}:** You are not soldiers. You are four mouths the kitchen did not ask for.
> **Perrin:** He says that every year. Staves, on the green, the two of you. And whichever of you gets on in the world first, remember the other one.
> _The very small one is staring at you. He asks whether it is true that you began here._
> **{Hero}:** You see that field? I weeded it.
> **Maud:** He cried. I saw him.

> **The Yard**
>
> _Spring. Four of them stand in the mud of the yard at {seat}: two farm boys, a carter's daughter, and a very small one with a borrowed spear._
> **{captain}:** You are not soldiers. You are four mouths the kitchen did not ask for.
> _The very small one is staring at you. He asks whether it is true that you began here._
> **{Hero}:** You see that field? I weeded it.
> **Maud:** He cried. I saw him.

**Reward:** 1000 experience · 1 skill point

> **Here Ends the Tale**
>
> _Here ends the tale of {Hero}, who came to {seat} with a borrowed spear, and kept a realm as one keeps a field._
> _The world goes on. There are always more wolves, and somebody has to sit up with the sheep._

## Side quests

### The Shields of {shieldCity}

The captain has wanted one for thirty years, and has never been able to say so. Told by {captain}, from level 8 (sworn), after "your oath". _Source: The city guilds, and the marks they struck in their work: Cologne swords, Milanese harness, Bordeaux steel._

> **The Shields of {shieldCity}**
>
> **{captain}:** Show me yours. Hm. Lime wood, and a rim of rawhide. It will stop three blows from an axe, and the fourth will come in to see you.
> **{captain}:** At {shieldCity} they glue it in seven plies and bind it in iron, and there is a mark burned on the inside, so. My captain had one. He died in his bed at seventy, and it was hanging over the bed.
> **{captain}:** I never had the money. Then I had the money, and never had the time. You go. And when you come back, let me hold it for a moment.

1. Ride to {shieldCity}, where the great shields are made `reach`
2. Buy a piece of {shieldCity} work, and wear it `wear`
   - Hint: Press E on a forge or the market there. Each city is known for one kind of work: the Hero page (U) lists them under Bazaar.
3. Show it to {captain} `talk`

> **{shieldCity}**
>
> _You hear {shieldCity} before you see it. There are forges on both sides of every street, and the river comes out of the city a different colour from the one it went in._
> _A shield hangs over the gate. There is an axe in it. The gatekeeper says that the axe has been there for a hundred years, because nobody can get it out._

> **For a Moment**
>
> _{captain} turns it over, and finds the mark on the inside with a thumb. The captain puts an arm through the straps and stands there, in the yard, with the rain coming on._
> **{captain}:** Lighter than I thought.
> **Old Cuddy:** Everything is, by the time you get it.
> **{captain}:** Take it back. Take it back, before I forget whose it is. And lift it in time. The best shield in the world is no use at your knee.

**Reward:** 120d · 700 experience · 10 renown · 1 skill point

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

### Eleven Pence

An old woman's son is in the cells for a debt he has paid twice. Told by the old woman, from level 5. _Source: Gaol delivery rolls: many a prisoner stayed in for the gaoler's fees after the debt was paid.._

> **Eleven Pence**
>
> **the old woman:** He owed eleven pence for a pig. He paid it. Then he owed eleven pence for the straw that he lay on while they found out that he had paid it.
> **the old woman:** I have been to the clerk. The clerk says there is no such prisoner. I took him a loaf this morning, so there is.
> **{Hero}:** Which lord?
> **the old woman:** Does it matter, dear? They all buy the same locks.

1. Let somebody out of a lord's dungeon `under`
   - Hint: The hatch is by the great door in the castle yard. Pay the fine, take the gaoler's keys, or pick the lock.
2. Tell {lady} that he is out `talk`

> **And a Pig**
>
> **the old woman:** He came in at the door and asked what there was to eat. I hit him with the ladle. Then I cried a good deal.
> **the old woman:** Here. It is eleven pence. I want it to go to somebody who earned it, for once. And this was his grandfather's, and he is not to have it, he would only owe somebody for it.

**Reward:** 11d · 420 experience · 6 renown · a great-quest drop

### Wayland's Smithy

A penny on the capstone of the old barrow, and a better blade by morning. Told by the smith, from level 3. _Source: Wayland's Smithy, a long barrow on the Ridgeway, Oxfordshire._

> **Wayland's Smithy**
>
> **the smith:** You know the old long barrow out on the down? Folk call it Wayland's Smithy, after the smith of the old gods.
> **the smith:** Leave your horse and a silver penny on the capstone at night, and by morning it is shod better than I could do it. Leave a blade, and the same.
> **the smith:** I don't believe it, mind. But I have never had the nerve to try.

1. Leave a silver penny (1s) on the capstone of the barrow at night _(between 20:00 and 5:00)_ `reach`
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

1. Hunt the black dog on the moor after dark _(between 20:00 and 5:00)_ `fight`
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
2. The archer in green `choice`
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

Two contests on the meadow at {town}, for a purse and a gold collar. Told by the herald, from level 8 (knighted). _Source: The tournaments of the 12th and 13th centuries; William Marshal._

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

1. Answer the riddle `choice`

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

1. Go into the old forest after dark and face the Wild Hunt _(between 21:00 and 4:00)_ `fight`

> **The Wild Hunt**
>
> _The hunt was a pack of wolves led by a grey old dog-wolf. But at the edge of your sight, for a moment, there was a rider among the oaks with antlers on his head._
> _Then there wasn't._

**Reward:** 850 experience · 8 renown · myth.mantle_of_herne (archer) · a great-quest drop

### Merlin at the Stone

An old man at the standing stone asks for you by name. Told by {hermit}, from level 12, from act 4. _Source: Geoffrey of Monmouth: Vortigern's tower and the red and white dragons._

> **The Old Man at the Stone**
>
> **{hermit}:** There is an old man who sits at the standing stone on the hill on clear nights. He says his name is Myrddin: Merlin. He is either mad or he isn't.
> **{hermit}:** Either way, he asked for you by name.

1. Climb to the standing stone on the hill at night _(between 21:00 and 4:00)_ `reach`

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

1. Go out on the river flats at dawn, at low water _(between 4:00 and 8:00)_ `reach`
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
2. The stone by the spring `choice`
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
2. The commons' captain `choice`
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

Thirty couple of hounds, baying in the deep forest. Told by the herald, from level 14, from act 4. _Source: Malory, Le Morte d'Arthur: King Pellinore and the Beast Glatisant._

> **The Questing Beast**
>
> **the herald:** King Pellinore hunted the Questing Beast all his life: the head of a serpent, the body of a leopard, the haunches of a lion, the feet of a hart.
> **the herald:** From its belly came a noise like thirty couple of hounds giving tongue. Pellinore never caught it. Sir Palamedes took up the quest after him and never caught it either.
> **the herald:** The foresters swear they have heard the hounds in the deep forest. It will be boars, I expect. Big ones.

1. Hunt the Questing Beast in the deep forest at dusk _(between 17:00 and 21:00)_ `fight`

> **Thirty Couple of Hounds**
>
> _Boars, as the herald said, and big ones. But as the last of them falls you hear it, deep in the forest: thirty couple of hounds, questing, going away._

**Reward:** 1100 experience · 8 renown · myth.rhongomyniad (knight) · a great-quest drop

### The Knight with Two Swords

An island where a knight must fight all comers. Told by {hermit}, from level 15, from act 4. _Source: Malory, Le Morte d'Arthur, Book II: Balin and Balan._

> **The Knight with Two Swords**
>
> **{hermit}:** There is an island in the river where a knight must joust with all comers. It is the custom of the isle, and no one remembers who made it.
> **{hermit}:** Balin, the knight with two swords, came to that isle with a borrowed shield. The knight of the isle did not know him, and he did not know the knight of the isle. They fought until both were dying.
> **{hermit}:** Go and break the custom. But before you strike the last blow, look at whom you are striking.

1. Ride to the isle in the river `reach`
2. Joust with the knight of the isle `duel`
3. The fallen knight `choice`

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

### The Hue and Cry

Thieves have robbed the church of {seat}. Told by {priest}, from level 3. _Source: The Statute of Winchester, 1285: the hue and cry._

> **The Hue and Cry**
>
> **{priest}:** The plate of the altar! The silver cup and the paten, gone in the night, and the poor-box with them.
> **{priest}:** I have raised the hue and cry. By the Statute of Winchester every man who hears it must follow, horn to horn and town to town, and if the thieves are not taken the whole hundred pays for what they stole.
> **{priest}:** The miller saw two men with a sack wading the ford at dusk. Follow them, for God's sake and the hundred's purse.

1. Run the church thieves down at the ford `fight`
2. Bring the altar plate back to {priest} `talk`

> **At the Ford**
>
> _The thieves made their stand in the reeds of the ford, the sack between them. The cup is dented. The paten is not._

> **The Plate Restored**
>
> **{priest}:** Bless you. The hundred will not pay twice for the same cup, and I will not have to say Mass out of a wooden bowl.
> **{priest}:** I shall mention your name at the altar. God hears; so, more usefully, does your lord.

**Reward:** 30d · 220 experience · 5 renown · a quest drop

### The Judgement of God

A widow of {seat} needs a champion. Told by {priest}, from level 6 (knighted), until rivalFallen. _Source: Trial by combat in English law, from 1066._

> **The Judgement of God**
>
> **{priest}:** A widow of this parish is accused, by a man of {rivalSeat}, of moving a boundary stone. He demands the judgement of God: trial by combat.
> **{priest}:** She cannot fight. The law lets a champion stand for her, and God, they say, strengthens the arm that is in the right.
> **{priest}:** His champion is already waiting on the green. Will you stand for her?

1. Fight {rival}'s champion on the green of {seat} `duel`
2. Tell {lord} the verdict `talk`

> **The Verdict**
>
> _The champion yields with your blade at his throat. The crowd on the green roars and the widow weeps._
> _Whether God gave the verdict or your {arm} did, the boundary stone stays where it is._

> **Mark It**
>
> **{lord}:** {rival} sends hired champions to steal widows' fields. Mark that, Sir {hero}. A man who will do that will do anything.

**Reward:** 80d · 400 experience · 12 renown

### The Honourable Pass

A knight holds the bridge on the pilgrims' road against all comers. Told by the herald, from level 7 (knighted). _Source: Suero de Quiñones and the Paso Honroso, 1434._

> **The Honourable Pass**
>
> **the herald:** Hear the challenge! A knight of the march holds the bridge on the pilgrims' road, and no knight may cross it without breaking lances with him or leaving a glove.
> **the herald:** In Spain, Suero de Quiñones held the bridge of Órbigo for a month with nine companions, to be quit of the iron collar he wore every Thursday for his lady. Three hundred lances, he vowed.
> **the herald:** This one vows fewer. Two bouts, sir knight. Win both, and the pass is yours, and the tale of it.

1. Break lances on the bridge: the first bout `duel`
2. The second bout, against the keeper of the pass `duel`

> **The Pass Is Won**
>
> _The second knight yields on the planks of the bridge, and the heralds cry your name to the pilgrims on the road._
> **the herald:** The keeper of the pass leaves his glove on the parapet, and his collar with it. He says it is lighter to lose than to wear.

**Reward:** 90d · 550 experience · 14 renown · a great-quest drop

### The Green Knight

A stranger in green asks a game of the season. Told by {priest}, from level 8 (knighted). _Source: Sir Gawain and the Green Knight (late 14th century)._

> **The Green Knight**
>
> _The feast is half eaten when the doors of the hall bang open. A knight rides in on a green horse. His skin is green and his beard is green. In one hand he carries a holly bough, and in the other an axe._
> **The Green Knight:** I come in peace, as the holly shows. I ask a game for the season. Let one of you strike me a single blow with this axe, and when the season turns I will return it.
> _No one moves. {lord} looks at you._
> **{Hero}:** I'll play your game.
> _Your blow takes his head clean off. It rolls among the rushes. The body walks over, picks it up by the hair, and the head opens its eyes._
> **The Green Knight:** The Green Chapel, Sir {hero}. When the season turns. Do not make me come looking for you.

1. Wait for the season to turn (2 days) `wait`
2. On the road: the lady's gift `choice`
3. Seek the Green Chapel and keep your bargain `duel`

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

### The King of Boars

A holy man of {abbey} has a tale of a round table, and it begins with a boar. Told by {hermit}, from level 10 (knighted). _Source: Culhwch and Olwen: Arthur hunts the boar Twrch Trwyth._

> **The Hermit**
>
> **{hermit}:** You have the look of a man who has heard of the Round Table and doesn't believe in it.
> **{hermit}:** It stands in the High King's hall at {court}. Merlin made it round so that no knight should sit at its head, and none below the salt.
> **{hermit}:** One seat is always empty: the Siege Perilous. An unworthy man who sits in it dies. A worthy one finds his name written on it in letters of gold.
> **{hermit}:** Three things are asked of a knight first. Hunt the king of boars, as Arthur did. Take a sword from the Lady of the Lake, if she will give you one. And come out of the Chapel Perilous alive.
> **{Hero}:** And then?
> **{hermit}:** Then go to {court} and sit down, and find out.

1. Hunt Twrch Trwyth, the king of boars, and his young in the forest `fight`

> **The King of Boars**
>
> _In the old Welsh tale, Arthur hunted the boar Twrch Trwyth from Ireland across all Wales to the Severn, to take the comb and shears that lay between its ears._
> _Your boar has no comb between its ears, only an old spear-head grown over with bristle. You take its tusks for the hermit, and something else, carved bone, tangled in its mane._

**Reward:** 900 experience · 12 renown · myth.horn_of_bran_galed (any) · flag `twrch`

### The Lady of the Lake

Go to the water at dusk or dawn. Told by {hermit}, from level 10 (twrch), after "The King of Boars". _Source: Malory, Le Morte d'Arthur, Book I: the sword from the lake._

> **The Water at Dusk**
>
> **{hermit}:** The boar's tusks, and the king's comb. Good. That is the hunt done. Now you must be given something, and that is harder than taking it.
> **{hermit}:** Go to the shore of the mere between dusk and dawn, and wait. If she comes, do not talk. You are not at your best when you talk.

1. Go to the shore of the mere between dusk and dawn _(between 18:00 and 7:00)_ `reach`

> **The Lady of the Lake**
>
> _Mist lies on the water. Out in the middle the surface stirs, and an arm rises from it, clothed in white samite._
> _In its hand is a weapon. You wade out, though the water is cold enough to stop your heart, and take it. The arm sinks without a ripple._
> **The Lady of the Lake:** Take it, and use it well. When you can use it no longer, give it back to the water.

**Reward:** 900 experience · myth.excalibur (knight), myth.quiver_of_avalon (archer), myth.carnwennan (thief) · flag `lady`

### The Chapel Perilous

Come out of the Chapel Perilous alive. Told by {hermit}, from level 13 (lady), after "The Lady of the Lake". _Source: Malory, Book VI: Lancelot in the Chapel Perilous._

> **The Third Thing**
>
> **{hermit}:** A sword from the water. Then there is only the chapel left. Black knights keep it, and what they keep it from I have never been able to learn.

1. Fight your way into {site}, the Chapel Perilous `clear`

> **The Chapel Perilous**
>
> _In the old book, Lancelot found a chapel guarded by thirty knights in black, who gave way before him; inside, a dead knight lay under a silk cloth._
> _Here the black knights did not give way. You had to cut a road through them. In the chapel there is only cold ash on the altar, and a smell of old blood._

**Reward:** 1400 experience · 20 renown · flag `perilous`

### The Siege Perilous

One seat at the table is always empty. Told by {hermit}, from level 13 (perilous), after "The Chapel Perilous". _Source: The Siege Perilous of the Round Table (Robert de Boron, c. 1200)._

> **An Empty Seat**
>
> **{hermit}:** The boar, the lake and the chapel. There is a hall at {court} with a round table in it that nobody has sat at for a hundred years. Go in and look at the seats.

1. Find the hall of the round table at {court} `reach`

> **The Siege Perilous**
>
> _The hall is locked, and the key is in the lock. The table fills half of it: oak, painted in segments like a wheel, with a name in gold on every seat. One seat is blank._
> _You sit down in it. Nothing happens. Then letters of gold rise in the wood under your hand, one at a time, and spell your name._
> **A Voice at the Door:** There you are. We had begun to think that nobody would dare to look.

**Reward:** 2000 experience · 30 renown · 2 skill points · myth.shield_of_galahad (knight), myth.failnaught (archer), myth.mantle_of_arthur (thief) · flag `roundTable`

### Camlann

A usurper claims {rivalSeat} by blood. Told by the herald, from level 14 (rivalFallen), after "The Black Shields". _Source: The Annales Cambriae: the strife of Camlann, in which Arthur and Medraut fell._

> **The Usurper**
>
> **the herald:** Lord, there is news from the march. A kinsman of {rival}'s has raised his banner, gathered every man that lost a farm to you, and named himself lord of {rivalSeat} by right of blood.
> **the herald:** The chronicles of the Welsh have one line for the last battle of Arthur: "The strife of Camlann, in which Arthur and Medraut fell."
> **the herald:** They are camped on a field by the river. If you mean to keep what you hold, you will have to make your own Camlann, and not fall in it.

1. Meet the usurper's host on the field by the river _(with Maud)_ `fight`
2. Fight the usurper `duel`
3. Tell {lord} of the field `talk`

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

**Reward:** 2400 experience · 30 renown · a great-quest drop

### The Fisher King

A wounded king fishes by a river far away. Told by {hermit}, from level 15 (roundTable), after "The Siege Perilous". _Source: Chrétien de Troyes, Perceval, the Story of the Grail (c. 1190)._

> **One Question**
>
> **{hermit}:** You have sat at the table, so I may tell you this. Far from here a king with a wound fishes in a river, because it is the only thing he can do. His land is as sick as he is.
> **{hermit}:** You will see something pass through his hall. When you do, ask about it. Perceval did not, and he was sorry for the rest of his life.

1. Seek the Fisher King's hall by the river, far from {seat} `reach`
2. In the Fisher King's hall `choice`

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

**Reward:** 2200 experience · flag `grail`
**If grail.ask:** 30 renown · myth.scabbard_of_excalibur (any)

### The Barge to Avalon

What the lake lends, the lake takes back. Told by {hermit}, from level 15 (grail), after "The Fisher King". _Source: Malory, Book XXI: Bedivere and the sword._

> **What the Lake Lends**
>
> **{hermit}:** There was a light on the mere last night, and a boat with nobody rowing it. I think that somebody has come for something she lent you.

1. Go down to the mere at dusk, one last time _(between 18:00 and 7:00)_ `reach`
2. At the water's edge `choice`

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
