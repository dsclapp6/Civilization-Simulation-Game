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
> **{Hero}:** I walked two days to get here, captain. My mother thinks that I am already a knight.
> **{captain}:** Then write to her slowly.
> **{captain}:** I am {captain}. You are not soldiers. You are four mouths the kitchen did not ask for. Lean those spears on the wall before somebody loses an eye. Here you begin with wood.
> _He puts {wood} in your hand. It has belonged to a great many people, and none of them were gentle with it._
> **Maud:** I am Maud. I make arrows. If you borrow one, you bring it back, and you wipe it first.
> **Perrin:** He says that every year. My cousin was a mouth for two winters. Now he has a horse.
> **Old Cuddy:** Your cousin has a horse because the man in front of him had an arrow. Stand up straight, lad.
> **Old Cuddy:** And I am Cuddy. I had two eyes when I started, so take that as advice. Watch the shoulders, not the hands. The hands tell lies.
> **{captain}:** {hero}, Perrin. On the green. Whoever sits down first scours the other one's mail for a month.
> **{captain}:** Nobody dies in my yard. It makes a mess and I have to write it down. Get up when you are knocked over, say well struck, and do it again. That is the whole of the art. The rest is weather.

> **Wood**
>
> _Perrin sits in the grass and laughs until he has to hold his ribs. He is the first friend you make at {seat}._
> **{Hero}:** You let me win.
> **Perrin:** I did not! Do I look like a man who scours mail for pleasure?
> **Perrin:** A month of scouring mail. Listen. Whichever of us gets on in the world first, he pulls the other one up after him. Agreed?
> **{Hero}:** Agreed.
> **{captain}:** You have a pair of arms, {hero}, and now and then they do what you tell them. I have started with less. Go and see {smith} before I change my mind.
> **Old Cuddy:** I have one eye, and I saw that. I have seen it before, too.
> **{Hero}:** Seen it before? What happened to them?
> **Old Cuddy:** One of them did very well. Ask me another day.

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
> **{Hero}:** He said it to you as well?
> **the smith:** He says it every spring. Then he comes round after dark and asks me whether the new ones have been fed. You did not hear that from me.
> _{smith} goes along the rack with a finger, past the good ones, past the fair ones, and stops at the end._
> **the smith:** This. It is plain, it is straight, and it has never belonged to anybody important. Bring it back when it is dull and I will put the edge on again. Bring it back in two pieces and I will put you on again.
> **{Hero}:** What do I owe you?
> **the smith:** Nothing, today. {lord} pays for the first. After that I am a poor man with a hungry forge: two hundred coins for a plain sword, forty for a spear, and a loaf is still three. So you see what a sword is worth. It is worth seventy dinners.
> **the smith:** And take this one as well. It is not your trade and you will never be good with it. But the day will come when what you do well is no use, and you will be glad of something you do badly. Tab puts either in your hand.
> **the smith:** Village work, mind. I make an honest blade. If you ever want a great one you must go to the cities. Each of them is proud of something. They say a shield of {shieldCity} has never been split by one man in one day.
> **the smith:** One more thing. The better it is, and the fewer there are of it, the more they will ask. If a man offers you a famous blade cheap, look at the hilt, and then look behind you.

> **Old Dapple**
>
> **{captain}:** Better noise than the wood made. Now, about that horse of yours.
> _She is grey, wide and asleep. She pulled the plough for eleven years, then stopped, and nobody has changed her mind since._
> **{Hero}:** Does she bite?
> **{captain}:** That would mean waking up.
> **{captain}:** Nobody else would have her, so she is yours. I have written it down.
> **{captain}:** Hang your bags on her. She will carry your tent, your bread and your bad decisions, and she will eat grass wherever you leave her. Whistle, and she comes. Not fast. But she comes.
> **Perrin:** My cousin's horse is faster.
> **Old Cuddy:** Your cousin's horse is not here.
> _The mare opens one eye, looks you over from your boots to your hair, and shuts it again. It is not a refusal._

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
> **the tavern keeper:** New blade? Sit. Everybody sits there in the end, and most of them owe me for it.
> **{Hero}:** The captain sent me to learn something.
> **the tavern keeper:** Did he? He sat there himself once, thinner than you, with a face like a wet Sunday. He burned his supper, too.
> **the tavern keeper:** Here: raw meat and firewood. Eat it raw and be sorry all night, or make a fire and be a cook.
> **the tavern keeper:** What you have cooked goes in your bag, and it keeps for days. A hot dinner is worth two cold ones. And drink. Every stream in the country is free, and I say that as a woman who sells ale.
> **the tavern keeper:** That is the last meat you get for nothing. The next has legs.
> **the tavern keeper:** If you run short on the road, look for a stall. There is hardly a village now without bread and water and clean linen for a cut. A few coins, that is all. Do not be proud about it. Proud men come in here feet first.

> **A Cook of Sorts**
>
> **the tavern keeper:** Black on one side, red on the other. I have been paid for worse.
> **{Hero}:** It was hot. I counted that as a victory.
> **the tavern keeper:** So did the captain, in his day.
> **the tavern keeper:** Now those two birds in your cage. Tell your lord you are alive: it saves him asking me.
> **the tavern keeper:** Hot food mends you. Honest folk by the road will share their fire. The other kind ask what is in your purse first.
> **the tavern keeper:** You have a kind face, so I will tell you how the world goes. A labourer makes sixteen coins on a good day. If somebody offers you two hundred for an easy morning, it is not going to be an easy morning.

**Reward:** 8d · 60 experience

### Word by Wing

There are pigeons under the eaves of the tavern, and two in a cage on your belt.

1. Send a bird to {lord} `post`
   - Hint: U, then Letters: press Ask for news. The bird goes from wherever you stand. Taverns and dovecotes have more.
2. Wait for the answer, and read it `post`
   - Hint: Stay in the open: the bird comes down on your shoulder. When "+ letter" shows, press U, then Letters.

**Reward:** 40 experience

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
> **{lord}:** The new one. Good. I have thirty men, two hundred acres, and a cook I am afraid of.
> **{Hero}:** I came to learn the sword, my lord.
> **{lord}:** And you will. But I have seen a great many men who could cut a field to pieces, and very few who could grow one. You will do the harder thing first.
> **{lord}:** Three jobs on my land, then a hood of berries for her. Do not come back without the berries.
> **{captain}:** Say yes, my lord.
> **{Hero}:** Yes, my lord.

> **Blisters**
>
> **{captain}:** Blisters. Goose fat on them, and do not let Maud see you cry.
> **{Hero}:** I have not cried.
> **Maud:** Too late. He still did better than Perrin. Perrin told the ox a story.
> **{captain}:** Now when somebody burns a field, you will know what he burned.
> **{Hero}:** Is that why he sends us all out there?
> **{captain}:** He does it because the weeds do not pull themselves. But he picks who goes. I noticed that after about ten years.

**Reward:** 6d · 70 experience

### Meat for the Hall

Maud knows how to use a bow. You know how to carry things.

1. Find Maud on the green `talk`
2. Hunt wild game, and take the meat _(with Maud)_ `bring`
   - Hint: Deer and boar keep to the woods, hares to the fields. Kill one and press E on it.
3. Bring the meat to {captain} `talk`

> **Meat for the Hall**
>
> **Maud:** The cook has turnips. Only turnips. She has started talking to them.
> **{Hero}:** And what do they say?
> **Maud:** That they would like some company.
> **Maud:** Deer in the wood, boar under the oaks. Go slowly: run at a deer and you learn how fast a deer is. And no cows. They all have names.
> **Maud:** I will come along and lend you a hand with this one. Only this one, mind: I have forty shafts to fletch by Sunday. You do the walking, and I will tell you what you are doing wrong.

> **Forty Fed**
>
> _The hall eats as if it were Christmas. {lord} sends a jug down from the high table. It reaches you empty, but it is the thought._
> **Maud:** That was not bad. You breathe like a bellows, but that was not bad. I am back to my feathers now. Shout if you need me, and I will see whether I hear it.
> **{captain}:** Forty fed, and both hands still on you. Tomorrow we try the other end of that spear.
> **{Hero}:** The other end of the spear?
> **{captain}:** So far you have only met things that run away.

**Reward:** 12d · 90 experience

### Wolves at the Fold

Something is killing the ewes of {seat}.

1. Ask {shepherd} about the dead ewes `talk`
2. Kill the two wolves in the wood above {seat} _(with Perrin, Maud)_ `fight`
   - Hint: Perrin and Maud come with you.
3. Bring the pelts to {lord} `talk`

> **Wolves at the Fold**
>
> **the shepherd:** Six ewes in a fortnight. Then the old ram, and he fought them.
> **{Hero}:** Was he a good ram?
> **the shepherd:** He was a terrible ram. He put me in the pond twice. I miss him every morning.
> **the shepherd:** Two wolves, up in the wood. I can count higher than two, so that is the good news.
> **Perrin:** Two wolves, three of us. One each, and one to carry the purse.
> **{Hero}:** Three of us? You are coming?
> **Perrin:** Let me lend you a hand. The captain said I might, as long as I am back to scour that mail by evening. Your mail. I have not forgotten.
> **Maud:** And I am coming to see that somebody hits something. Up to the wood and home again. After that you are on your own feet, like everybody else.
> **the shepherd:** They do not run from people any more. They come straight at you, low and quiet, and there is always one that you have not seen.

> **Two Pelts**
>
> **{lord}:** Two pelts. My grandfather would have talked of nothing else. We buried him in his.
> **{Hero}:** There are more of them, my lord. We heard them, further up.
> **{lord}:** There are always more of them. One does what one can reach.
> _The captain says nothing at all, which is the nicest thing he has said to you so far._
> **Perrin:** That is me done, then. I have a bucket of sand and a very long evening in front of me. You were all right up there, you know. You stood in the right place.
> **Maud:** He means that he stood behind you.

**Reward:** 24d · 100 experience · 2 renown

### The Long Night

The rest of the pack comes down to the fold after dark.

1. Take the night watch from {captain} `talk`
2. Hold the fold against the pack, between dusk and dawn _(with Perrin, Maud, Old Cuddy; between 20:00 and 5:00)_ `fight`
   - Hint: Z waits for nightfall.

> **The Long Night**
>
> **{captain}:** You killed the bold ones. The rest came last night. The shepherd's boy is up a tree and has asked for his supper there.
> **{Hero}:** Is he hurt?
> **{captain}:** He is bored. It is a good sign in a boy.
> **{captain}:** After dark, at the fold. Backs together, and nobody runs. Wolves cannot count, but they know running.
> **{captain}:** Take Perrin, Maud and Cuddy with you. They are lent, not given: I want all three on that wall again by breakfast, and I want them the same shape.
> **Old Cuddy:** I will come. I sleep badly, and I have had worse company than wolves.
> **Perrin:** I will hold the lantern. No? Then I will hold the spear, and somebody else can be cheerful.

> **Before Cockcrow**
>
> _Dawn. Old Cuddy sits down on the wall and asks whether anybody thought to bring cheese._
> **Maud:** I brought cheese. I am the only one of you who ever thinks.
> **Old Cuddy:** You stood. I have seen belted knights who did not. The rest is only sharpening.
> **{Hero}:** I was frightened the whole time.
> **Old Cuddy:** Of course you were. So were they. That is the only fair part of it.
> **Perrin:** I stood, too.
> **Old Cuddy:** You did. You looked round to see who was watching, but you stood.
> _They go back down the hill to their own work, one after another: Maud to her feathers, Perrin to his bucket, and Cuddy to his bed. The boy is still up his tree. He says that he has got used to it._

**Reward:** 20d · 160 experience · 3 renown

### The Oath

Boars are in the barley, and the trial is nearly over.

1. Drive the boars out of {lord}'s barley _(with Perrin)_ `fight`
2. Go to {lord}: your trial is over `talk`

> **The Oath**
>
> **{lord}:** The barley is safe, the fold is safe, and the cook has smiled at me. Kneel, {hero}. Be quick, the floor is wet.
> _They have put down fresh rushes. It has not helped. Half the household has found something to do in the hall, and the cook is standing on a bench to see better._
> **{lord}:** Will you keep my peace, hold my walls, and tell me the truth even when I am shouting?
> **{Hero}:** I will.
> **{lord}:** Say it so that the ones at the back can hear. Not for me. One day you will want to remember that there were people there.
> **{lord}:** Then when you are hungry, it is my fault. People forget that half.
> **{Hero}:** And when you are wrong, my lord?
> **{lord}:** Then it is yours, to tell me so. You have just said that you would. I did wonder whether you were listening.
> _Perrin swears after you, and Maud after him. Old Cuddy weeps, and blames the smoke._
> **{captain}:** There. That is a man of the household. He is still no use before noon, but he is ours.

**Reward:** 30d · 180 experience · 4 renown · a quest drop · flag `sworn`

## Act II: The Road

_Nothing comes through any more, and somebody wants it so._

### The Carter

A wagon from {town} never came.

1. See {captain}: something is wrong on the road `talk`
2. Search the road for the missing carter _(with Perrin, Old Cuddy)_ `reach`
3. Take the news to {merchant} in {town} `talk`
   - Hint: M opens the map; Enter walks you there by the road.

> **The Carter**
>
> **{captain}:** The carter is two days late from {town}. He is never late. He has a wife.
> **{Hero}:** Perhaps he stopped somewhere.
> **{captain}:** He stopped once, in the year of the flood. Otherwise you could set the church bell by him.
> **{captain}:** Take Perrin and Cuddy, and find out why.
> **Perrin:** Let me lend you a hand. I like a walk, and I am tired of the inside of this wall.
> **Old Cuddy:** I will come too. I know that road. I once slept in most of it. But only to the wagon and back, captain. My feet are not what they were, and they were never much.

> **Eleven Coins**
>
> _The wagon lies in the ditch, wheels up. The salt is gone. The carter sits in the hedge with a broken head, guarding a wheel._
> **{Hero}:** Who did this?
> **The Carter:** Five of them. Polite. One held the horses' heads so that they should not be frightened, and another one begged my pardon, and hit me.
> **Old Cuddy:** They left his purse. Who takes the salt and leaves the purse?
> **Perrin:** A stupid robber.
> **Old Cuddy:** Or one who has been paid already.
> _You set the carter on Cuddy's cloak and turn the wagon over between the three of you. He will not let go of the wheel. He says that it is the only thing he has ever finished paying for._
> **Old Cuddy:** We will see him home. You had better go on to {town}, and tell the man whose salt it was. He will take it better from somebody with a clean face.

> **The Price of Salt**
>
> **the merchant:** Eleven wagons since Candlemas. Salt has doubled, iron has doubled, and for once I am not the one growing rich on it.
> **{Hero}:** Eleven? And nobody has said anything?
> **the merchant:** I have said it every week, to everybody. They all agree with me. It is a very lonely feeling.
> **the merchant:** The king will send men to clear the roads, they say. And a tax, to pay for the men.
> **Maud:** So we are robbed twice, and the second time we get a receipt.
> **{Hero}:** Who gains by it, if you do not?
> **the merchant:** Now that is the question, young man. I have been asking it since the fourth wagon. Somebody is spending money to make us poor. In my trade we would call that an investment.

**Reward:** 24d · 150 experience · 3 renown

### Stand and Deliver

The robbers are still on the road between {seat} and {dest}.

1. Walk the road to {dest} until the highwaymen find you _(with Perrin, Maud)_ `fight`
2. Decide what becomes of the boy `choice`
3. Report to {captain} `talk`

> **Stand and Deliver**
>
> _It is over quickly, and the wood is very quiet afterwards. They were poor men with good new swords._
> **{Hero}:** Look at this. The edge has never been used.
> **Maud:** Two hundred coins each, for a sword like that. He has no soles to his shoes, and he has two hundred coins on his belt.
> **Perrin:** Perhaps he was saving on the shoes.

> **The Boy with the Horses**
>
> _One is left. He is perhaps fifteen. He has dropped his knife and is trying to look like somebody who was only passing._
> **{Hero}:** What is your name?
> **Jankin:** Jankin, sir. It is all right if you forget it. Most people do.
> **Perrin:** The law says hang him. There is even a tree.
> **Maud:** The law says a great many things. The law is not standing here looking at him.
> **Jankin:** I only hold the horses, sir. I do not even like the horses.
> _They have both stopped talking. They are waiting, and it comes to you slowly that they are waiting for you._
> - **Choice: Let him live: he can hold our horses now**
>   **Jankin:** You will not be sorry, sir. Or if you are, it will not be about the horses.
> - **Choice: Hang him: the law is the law**
>   _It takes longer than you had thought. Maud walks home in front, by herself._
>   **Perrin:** Somebody had to say it.

> **One More Mouth** _(if jankin.spare)_
>
> **{captain}:** I sent you out for robbers, and you have brought one home.
> **{Hero}:** He is fifteen.
> **{captain}:** So was I. Nobody hanged me either, and look at the trouble it has caused.
> **Jankin:** Former robber, sir.
> **{captain}:** He eats out of your bowl. And {hero}. Well. Never mind. Go and eat, while there is some.
> **{captain}:** You two, Perrin, Maud: back to the wall. You were on loan, and you are overdue.

> **Six**
>
> **{captain}:** I have hanged six men. I can still tell you what every one of them said.
> **{Hero}:** It was the law.
> **{captain}:** Yes. It always was.
> **{captain}:** Go and sleep, if you can.
> **{captain}:** Perrin and Maud have gone back to the wall. Maud asked for the far end of it. Leave her there for a day or two.

**Reward:** 30d · 200 experience · 4 renown

### The Sealed Writ

Is {dest} being robbed as well, or only {seat}?

1. Take the sealed writ from {lord} `talk`
2. Carry the writ to {dest} `reach`
3. Show the new coin to {lord} `talk`

> **The Sealed Writ**
>
> **{lord}:** This goes to the reeve of {dest}, under my seal. If the seal is broken when it gets there, so are you.
> **{Hero}:** May I ask what is in it, my lord?
> **{lord}:** You may ask.
> _He waits for a moment, to see whether you will. He seems pleased when you do not._
> **{captain}:** He wants to know who else is being robbed. Eyes open on the road, mouth shut in the alehouse.
> **{captain}:** You go alone this time. A man alone is a messenger. Four men are an argument.

> **A Little Crown**
>
> _The reeve of {dest} reads it and swears. "Robbed? They drink here. They are the only men in the shire who pay on time."_
> **{Hero}:** And nobody asked where the money came from?
> _He looks at you with something like pity. "Lad," he says, "we asked them whether they wanted beds."_
> _He shows you what they pay with: a silver coin so new that it is sharp. Under the cross somebody has struck a very small crown._
> _He lets you keep it. He says that he does not like having it in the house, and he wipes his fingers._

> **A Name**
>
> **{lord}:** A crown for a mint mark. {rival} has a mint, and thinks well of himself. He has wanted my water meadows since I was a boy.
> **{Hero}:** Is that enough to go on, my lord? One coin?
> **{lord}:** It is enough to be angry on. For the rest we shall want more of them.
> **{captain}:** Robbers kill the road, we starve, he buys the meadows cheap. It fits.
> **{Hero}:** Skilled men, new swords, new silver. It is a great deal of money for a water meadow.
> **{lord}:** You have never seen the meadow.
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
> **{captain}:** Riders on the road last night, and no lanterns. The beacon on the hill is yours tonight.
> **{Hero}:** All of it? By myself?
> **{captain}:** It is a pile of wood on a hill. It will not tell you to do anything difficult.
> **{captain}:** See them, light it. If they see you first, fight. Nobody ever lit a beacon from his grave.
> **{captain}:** Take bread, take water, and take a torch. It is a long night up there, and the wind has nothing else to do. If you want to sleep, sleep afterwards.

> **The Beacon Burns**
>
> _Two were robbers. The third had a soldier's haircut and a soldier's boots, and died giving orders._
> _You put the torch to the barrel. Far off a light answers on the next hill, and then another beyond it._
> **{Hero}:** I counted seven, before the hills got in the way. Seven fires. All those people awake, because of one man with a torch.

> **A Quiet Road**
>
> **{captain}:** Every door between here and the river was barred by midnight. They went home without so much as a cow.
> **{Hero}:** One of them was no robber. He had a sergeant's boots.
> **{captain}:** I have been to look at him. I know the cobbler. He is in {court}, and he is not cheap.
> **{captain}:** That is how a war is won, {hero}. Mostly nobody sees it.
> **Perrin:** Then how does anybody get a horse out of it?
> **{captain}:** He gets one by sitting still on the one he has. Go to bed, both of you.

**Reward:** 30d · 220 experience · 4 renown

### Wolf's Head

Somebody has found where the robbers sleep.

1. See {captain} about the robbers' camp `talk`
2. Clear the robbers' camp: {site} _(with Perrin, Maud, Old Cuddy)_ `clear`
3. Decide about the silver `choice`
4. Show {lord} the rolls of new silver `talk`

> **Wolf's Head**
>
> **{captain}:** We have found where they sleep. The camp has a ditch round it. Robbers do not dig ditches. Sergeants make people dig ditches.
> **{Hero}:** You think that they are soldiers.
> **{captain}:** I think that somebody told them where to put the latrine. It is a small thing. It has kept me awake.
> **{captain}:** Take all three of them. Burn it, and bring me anything worth reading.
> **Perrin:** All three? Then let us lend you a hand properly. I will take the left, Maud takes whoever is on the roof, and Cuddy takes a seat.
> **Old Cuddy:** I heard that. I still have the one ear.
> **{captain}:** For the camp, and no further. When it burns, they come home. I am not made of people.

> **Forty Coins**
>
> _In the biggest hut is a strongbox: forty new coins, still in the mint's paper. Every one has the little crown._
> **{Hero}:** Whose hand is this, on the wrapper?
> **Maud:** A clerk's. Look how small it is. Somebody sat at a desk and counted this out, forty at a time, and went home to his dinner.
> **Maud:** Robbers who have not had to rob anybody.
> **Perrin:** Forty. Nobody has counted them but us, you know.
> **Old Cuddy:** The birds have, lad. And I have. But I only count as far as my friends.

> **Nobody But Us**
>
> _Perrin says it lightly, the way he says everything. He is looking at the rolls and not at you._
> **Perrin:** I am only saying. One roll of it is a horse. Not a good horse. But I should not have to give it back to anybody.
> **Maud:** It is a wage for robbing carters, Perrin. Think about whose it is.
> **Perrin:** I am thinking about whose it is not.
> - **Choice: All of it goes to {lord}**
>   **Perrin:** Of course it does. I only said that nobody had counted.
> - **Choice: Let him have one roll: who would know?**
>   **Perrin:** You are a friend. I will not forget it.
>   _Maud says nothing, and goes on saying it for two days._

> **Wages**
>
> **{lord}:** Rolled, and never spent. This is not loot. It is a wage.
> **{Hero}:** There were stakes cut for twice as many men, my lord. They were expecting friends.
> **{captain}:** Then somebody is making war on us, and has been too polite to mention it.
> **{lord}:** What do you say, {hero}? You have been closer to them than I have.
> **{Hero}:** They were not hungry. I have never seen a robber before who was not hungry.
> **{lord}:** No. Nor have I. Send the other three back to their beds, captain, and shut the door. I want to think, and I do not do it well in front of people.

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
> **{lord}:** One man on every furlong of that road, and I should have nobody left to be robbed. So we ask the neighbours.
> **{Hero}:** I have never made a treaty, my lord.
> **{lord}:** It is quite easy. You say something pleasant about their hall. You let them talk about their father. Then you ask for one thing, and you do not fill the silence afterwards.
> **{lord}:** Go to two of them with a gift, and be civil. Safe conduct first: it costs them nothing. Then a share of the tolls, which does.
> **{captain}:** And keep what they pay you. One purse hires an archer, two hire a knight. That is all a great lord is, {hero}: a man with many purses.
> **{captain}:** And do not admire the daughter. I lost us a very good bridge like that.

> **Wax**
>
> **{lord}:** Two seals, and nobody shouted? I once came home from a treaty with a black eye.
> **{Hero}:** One of them asked after your eye, my lord.
> **{lord}:** Did he? He has a very long memory for a man who owes me a boat.
> **{lord}:** They pay by the week, for as long as you behave. Make trouble there and they burn the parchment first and ask afterwards.
> **{lord}:** You did that better than I should have. I am not sure that I like it. Sit down, and have some of the good cheese.

**Reward:** 60d · 260 experience · 5 renown

### Tom Skerry

The robbers' captain offers to settle it man to man.

1. Hear the challenge from {captain} `talk`
2. Meet Tom Skerry at the standing stone `duel`
3. Tell {lord} what Tom Skerry said `talk`

> **Tom Skerry**
>
> **{captain}:** The man who led that camp was out. Tom Skerry. A good sergeant once. I know, I stood next to him.
> **{Hero}:** You served together?
> **{captain}:** Two winters. He carried me out of a ditch at the end of the second one. I never found out why. I had never been pleasant to him.
> **{captain}:** He is at the standing stone, and will settle it with one of us, man to man. He was always fair.
> **Maud:** He robbed eleven wagons.
> **{captain}:** Very fairly, I expect.
> **{Hero}:** And if I lose?
> **{captain}:** Then he will be sorry about it, and buy you a drink if you can swallow. Mind his left. He leads with the right, and he means the left.

> **Clean Boots**
>
> **Tom Skerry:** Enough, lad, enough. Who taught you to go low?
> **{Hero}:** {captain}.
> **Tom Skerry:** He would. Well, you have earned something. You think {rival} pays us. So did I, until I met the man who brings the silver.
> **{Hero}:** Then who does pay you?
> **Tom Skerry:** I never asked. That should have worried me, should it not? You get to an age when you are only glad that it is Saturday.
> **Tom Skerry:** He had clean boots. Have you seen {rivalSeat}? Nobody in {rivalSeat} has clean boots.
> **Tom Skerry:** Tell the old man that his knee is a judgement on him. And tell him that I kept the spoon. He will know.
> _He limps away over the hill, and by the custom of such fights you let him go._

> **Somebody Who Has Seen It**
>
> **{lord}:** Clean boots. A man may wash his boots.
> **{captain}:** Skerry never lied to me. He robbed me once, but he was quite open about it.
> **{Hero}:** He said to tell you that he kept the spoon.
> _The captain looks at the wall for a while. "Did he," he says._
> **{lord}:** Then it is past thirty men. The king keeps the roads, so the king can mend them. Somebody must go to {court} and ask.
> _Everybody at the table looks at you. So does Perrin._
> **{lord}:** And Perrin, too. To carry things.
> **Perrin:** I shall carry them beautifully, my lord.

**Reward:** 60d · 350 experience · 8 renown · a horse of your own

## Act III: The Embassy

_To the king, to ask for justice._

### The King's Road

You ride to {court} with {lord}'s plea for justice.

1. Make ready: see {captain} `talk`
2. Ride to {court}, and go in by a gate _(with Perrin, Maud)_ `reach`
   - Hint: Your horse waits at home: F mounts. The wardens at a city gate take a levy: have a few coins on you.
3. Lay the silver before {king} `talk`

> **Rules for a City**
>
> **{captain}:** Rules for a city. Never drink with anyone who is paying. Keep your knife where you can reach it, and your opinions where you cannot.
> **{Hero}:** Is there anything else?
> **{captain}:** Yes. Somebody will be kind to you on the first day. Count your fingers afterwards.
> **Old Cuddy:** I went once. There was a man who ate fire. I think of him every day. If you see him, tell him.
> **{Hero}:** I will look for him, Cuddy.
> **Old Cuddy:** He had a yellow hat. He may have a different hat now. It is thirty years.
> **{captain}:** You have the loan of a horse each. Yours is better than you are. Bring her back.
> **Perrin:** I am lent to you as far as the king's door, and so is Maud. After that we are to stand about and look like a retinue. I have been practising. It is all in the chin.

> **{court}**
>
> _You see {court} an hour before you reach it, and smell it a little sooner. There are more people in one street than in all of {seat}, and not one looks up._
> **Maud:** Keep close. A boy has already had his hand in my quiver, and I think that he was disappointed.
> **Perrin:** I am never going home.
> **Maud:** You have been here for as long as it takes to boil an egg.
> **Perrin:** I know.
> **{Hero}:** We have a message to give, and then we are going home.
> **Perrin:** You have a message to give. I have only got a chin.

> **The Audience**
>
> _{king} sees you in a small room with a fire and a chessboard. It is a great honour, or the opposite._
> **{king}:** Sit down. Nobody ever does. They stand there and drip. You have come a long way, on a horse that is not yours, to tell me something that {lord} did not care to put in writing. Good. I like a man who can carry a thing in his head.
> **{king}:** Rolled silver. Show me.
> **{Hero}:** Forty in a roll, sire. There were men living on it, who had been soldiers once. {lord} asks for justice on the road.
> _You put the coin on the board. He turns it over once. He does not take it to the window._
> **{king}:** {rival}. How tiresome. But I cannot accuse a great lord on the word of one spearman. A man people had heard of, now...
> **{Hero}:** Not on one word, sire. Eleven wagons, and a carter with a broken head.
> **{king}:** Eleven. You counted. {lord} would have said, a great many.
> **{Hero}:** I came with a message, sire. Not to be looked at.
> **{king}:** Everybody says that. The lists open in the morning.

**Reward:** 350 experience · 6 renown

### The Lists

The king will listen to a man who has been looked at.

1. Win your first bout in the king's lists, outside {court} `duel`
2. Win the second bout, against the black shield `duel`

> **The Lists**
>
> _By noon they know your name. By evening it is in a song. The last man you beat carried a black shield, and would not say whose._
> **{Hero}:** He did not salute. All the others saluted.
> **Maud:** He was not there for the crowd. He was looking you over. I have looked at a good many geese like that.
> **Perrin:** I have ninety coins from people who thought you looked small. Half is yours. Well, a third.
> **{Hero}:** You bet against me?
> **Perrin:** I bet on you. They bet against you. It is the best thing about your face.

**Reward:** 120d · 450 experience · 12 renown · legend.hauteclere (knight), legend.tells_crossbow (archer), legend.ring_of_solomon (thief)

### The King's Forest

The king would like company.

1. Go back to {king} `talk`
2. Hunt boar in the king's wood outside {court} _(with Perrin)_ `fight`

> **Come and Kill Something**
>
> **{king}:** You ride well for a man who was walking a month ago. There are boar in my wood. Come and kill something with me.
> **{Hero}:** I have learned to stay on, sire. I should not call it riding.
> **{king}:** It is all that anybody does. Some of us have better hats.
> **{king}:** Bring your friend, the one with the chin. Let him lend you a hand with the boars. I should like to see what sort of man follows a man like you.

> **The Forester**
>
> _The boars are dead. There is not a leaf on the king's cloak. He is looking at the hills._
> **{Hero}:** You did not draw your sword, sire.
> **{king}:** I have you for that. It is the whole advantage of the position.
> **{king}:** Two packs of wolves live on that ridge. My foresters could kill them all in a winter. I do not let them.
> **{king}:** Two packs hunt each other. One pack hunts my deer. A good forester keeps two, and feeds whichever is the thinner.
> **{Hero}:** And the packs never find out who feeds them?
> **{king}:** They are wolves. They think that it is the weather.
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
> **{king}:** Now, the favour. {rival}'s steward left this morning in a carriage, with knights, and an iron box under the seat. The box is mine.
> **{Hero}:** Then why has he got it, sire?
> **{king}:** Because I lent it to him, and he has begun to read. It is a bad habit in a neighbour.
> **{king}:** You need not open it. It is dull. If the knights object, let them.
> **Perrin:** The king's own errand. Do you know what that is worth?
> **Maud:** It is worth exactly what it costs. We will lend you a hand with it, {hero}. But I do not like a job where the man who gives it tells you that it is dull.

> **The Iron Box**
>
> _The knights are down. The box is heavier than it looks, and its lock took a sword-cut and hangs by one pin._
> **Maud:** I am going to look at the horses. I am going to look at them for some time. I do not want to know which of you did what.
> **Perrin:** He said it was dull. Nobody has ever said that about a dull box.
> **{Hero}:** He asked for the box. He did not ask what I thought of it.
> - **Choice: Look inside**
>   _Letters, and an account book: sums, dates, villages you know. Beside every sum is stamped the same little crown._
>   **Perrin:** {rival}'s accounts, then. Shut it. Shut it, somebody is coming.
> - **Choice: Leave it shut: you said you would**
>   _You tie the lid down with your own belt. Perrin watches the box all the way back, and he watches you._
>   **Perrin:** You are a better man than I am. I do not mean it kindly.

> **Curious Swords** _(if box.open)_
>
> **{king}:** The lock is broken.
> _He turns the box round with one finger, so that the lock faces you._
> **{Hero}:** A sword did it, sire.
> **{king}:** Swords are so curious.
> _He feeds the papers to the fire. He does not read them. It seems that he knows them already._
> **{king}:** You are not a stupid man. It is a pity. A stupid man would have asked me what they were.
> **{king}:** Keep a vigil in my church tonight. In the morning, get up from it a knight.

> **Your Own Belt**
>
> **{king}:** Shut, and tied with your own belt. How very like {lord} you are.
> **{Hero}:** You asked me not to open it, sire.
> **{king}:** I ask a great many people a great many things. You would be surprised how often it is a waste of breath.
> _He feeds the papers to the fire. He does not read them. It seems that he knows them already._
> **{king}:** Keep a vigil in my church tonight. In the morning, get up from it a knight.

**Reward:** 240d · 600 experience · 8 renown

### The Vigil

One night on a stone floor.

1. Keep the vigil in a church of {court}, between dusk and dawn _(between 20:00 and 5:00)_ `vigil`
   - Hint: Press E on the church after dark. Z waits for nightfall.
2. Receive the accolade from {king} `talk`

> **The Vigil**
>
> _Cold stone, and your {arm} on the altar. About the third hour you stop feeling your knees, and think about who is not kneeling next to you._
> **Perrin:** I brought your cloak. It is cold in here.
> **{Hero}:** You should be asleep.
> **Perrin:** So should you. We are neither of us very good at it.
> **Perrin:** I asked the king's steward, you know. Whether there might be two. There is one.
> **{Hero}:** What did he say?
> **Perrin:** That I should be patient. It must be a thing that they teach them. Here, take the cloak. I am not cold.

> **The Accolade**
>
> _The king strikes you on the neck, hard enough to make your ears ring. It is the one blow a knight must take and never give back._
> **{king}:** Be brave, be true, be obedient. Most men manage two of them. Get up, Sir {hero}.
> **{Hero}:** Which one do they leave out, sire?
> **{king}:** It depends on what one is asking them to do.
> **{king}:** Tell {lord} that I shall see to his roads. There will have to be a small tax.
> _Maud is by the door, clapping like somebody beating a carpet. Perrin claps, too. He stops a little before everybody else does._

**Reward:** 500 experience · 15 renown · a great-quest drop · flag `knighted`

### Smoke

The road home.

1. Ride home to {seat} _(with Perrin, Maud)_ `reach`
2. Drive the black shields off the green of {seat} _(with Perrin, Maud)_ `fight`
3. Find {lord} `talk`

> **Smoke**
>
> _You see the smoke an hour before {seat}. Nobody says that it might be a chimney._
> **Perrin:** It could be the charcoal burners.
> **Maud:** It could.
> **Maud:** That is the mill. And that is the fold.
> _There are men on the green in good mail. Their shields are painted black, and they have not troubled to cover them._
> **{Hero}:** That is the shield from the lists.
> **Perrin:** Then he was looking us over. All right. Together, as at the fold. Backs together, and nobody runs.

> **The Wall of the Fold**
>
> _They break at last, and run. Old Cuddy sits against the wall of the fold with a hand pressed to his side._
> **Old Cuddy:** You took your time. Did you see the man who eats fire?
> **{Hero}:** No. I looked for him.
> **{Hero}:** Lie still. We will get you up to the hall.
> **Old Cuddy:** No, no. It is a good wall. I have sat on it a good deal. Mind the boy, he will be up a tree somewhere. Somebody ought to bring him his supper.
> **Old Cuddy:** Pity. I held the gate as long as there was a gate. Do not let {captain} say that I was asleep.
> _He was not asleep. You tell everybody that._
> _They put him in the churchyard on the south side, where it is warm. The captain digs. He will not let anybody help him, and it takes him all afternoon, with those knees._

> **Which of Us**
>
> **{lord}:** I asked a king for justice. He has sent me a tax, and {rival} has sent me this.
> **{Hero}:** He gave me a sword on the neck, my lord, and told me to say that he would see to it.
> **{lord}:** I am sure that he did. I am sure that he was very reasonable.
> **{lord}:** You went out my spearman and came back his knight. So which of us do you serve, Sir {hero}?
> **{Hero}:** You asked for the truth, even when you were shouting. You are not even shouting. I am your man.
> **{lord}:** Then God help {rival}.
> **{lord}:** Tell Perrin and Maud to get some sleep. They have lent you their hands from one end of the realm to the other, and I shall need them on that wall now. We are fewer than we were.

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
> **{lord}:** You did that well, and you did not enjoy it. Try to keep both.
> **{Hero}:** There was a man in the gateway, my lord. He was holding a bucket. I do not think that he had understood that it was a war.
> **{lord}:** They never have, the first ones. Did you speak to him?
> **{Hero}:** I gave him his bucket back.
> **{captain}:** The king's new tax was in the reeve's house, in a barrel. We gave it back. Some of them wept. One asked for a receipt.
> **Perrin:** So we take a place, and we give the people in it their own money. I only want to be sure that I have understood how one gets rich.

**Reward:** 80d · 600 experience · 10 renown

### A Horse for the War

The captain has watched you ride.

1. See {captain}: he has been watching you ride `talk`
2. Buy a better horse in a town `horse`
   - Hint: Press E on a stable or a market in a town or a city. Your old horse goes in part payment. A courser is quickest; a destrier wears a quilted coat.
3. Show her to {captain} `talk`

> **Something with Legs**
>
> **{captain}:** I watched you ride yesterday. It was like watching a man argue with a chair.
> **{Hero}:** We both got there.
> **{captain}:** You got there. The horse had been standing there for some time.
> **{captain}:** Here is money. Find a proper stable. A courser runs like a hare. A destrier is slower, but is still standing when the arrows stop. Come back on something with legs.
> **{Hero}:** And Dapple?
> **{captain}:** Dapple has earned her grass. Nobody is going to ask her to charge anything. I would not dare.

> **A Horse for the War**
>
> **{captain}:** Now that is a horse. Look at her. She is thinking of killing me.
> **{Hero}:** She stood on the dealer's foot. I took it for a recommendation.
> **Perrin:** It is faster than my cousin's.
> **{Hero}:** Your turn will come, Perrin.
> **Perrin:** Everybody says so. I have begun to write down who.

**Reward:** 400 experience · 5 renown

### A Company of Lances

You are to raise and pay your own men.

1. Sign {lord}'s indenture `talk`
2. Hire men of your own `retinue`
   - Hint: Press E on a tavern or an alehouse.
3. Show Maud the company on the green `talk`

> **A Company of Lances**
>
> **{lord}:** Wars are won by men who are paid on Saturday. Here is an indenture, cut in two: half for you, half for me. When the halves fit, so does the money.
> **{Hero}:** And if the halves do not fit?
> **{lord}:** Then one of us has been at it with a knife, and we shall have a very sad conversation.
> **{lord}:** Raise me a company. Try the taverns. You want men too poor to say no and too proud to run.
> **{captain}:** Pay them on the day, to the hour. And pay for their drill as well: a man who has been taught is worth two who have only been bought. There is always some old sergeant who will do it for coin.
> **{Hero}:** And friends? Can one hire those?
> **{captain}:** No. They come by themselves, three or four in a whole life if you are lucky, and mostly when you have done something for nothing. You will know it when it happens. It is very awkward.

> **Three Sellswords and a Drum**
>
> **Maud:** Three sellswords and a drum. People have conquered more with less. I have the archers, by the way. I am not asking.
> **{Hero}:** I did not think that they would follow me.
> **Maud:** They are following the drum. You are walking in front of it. It will do, to begin with.
> **Perrin:** And what have I got?
> **{Hero}:** You have got the wagons, Perrin. Nobody else can count.
> **Perrin:** The wagons. Yes. Thank you.
> _It is a fair question, and it stays in the air after the drum has stopped._

**Reward:** 60d · 500 experience · 8 renown

### A Cup with Perrin

Perrin wants to talk.

1. Sit down with Perrin on the green `talk`
2. Answer Perrin `choice`

> **A Cup with Perrin**
>
> _Perrin has a jug and two cups, and he has not waited for you._
> **{Hero}:** Is there something to celebrate?
> **Perrin:** It is Thursday. Sit down. You used to sit down without being asked.
> **Perrin:** Whichever of us gets on first pulls the other one up. I have a good memory, and no horse. {lord} told me to be patient.
> **Perrin:** My cousin was patient. The horse came home by itself.
> **Perrin:** I am not complaining. I have scoured your mail, and carried your spear, and clapped. I am good at clapping. I only want to know whether you remember what we said, in the grass.
> - **Choice: Half of the first land I am given is yours**
>   **Perrin:** Half. And you mean it. That is the worst thing about you.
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
> **{lord}:** {rival} feeds his host from the farms round {rivalSeat}. No barns, no host. I do not like the order, so you need not either.
> **{Hero}:** There are people in those farms, my lord.
> **{lord}:** I know. I have been trying to give this order since breakfast, and you will notice that it is nearly dark.
> **{captain}:** Burn the barns, drive off the beasts, and keep out of the church. That is how men get hanged.
> **{captain}:** Perrin and Maud ride with you, there and back. If anybody asks you afterwards who gave the order, it was him. If they ask who carried it out, it was you. Think about that on the way.

> **Eleven Barns**
>
> _Eleven barns along the lane, full to the doors. A woman is standing in front of the first of them with a hay fork._
> **The Woman with the Hay Fork:** I have buried a husband out of this lane, and two of my sons are standing in his army because he came and took them. I have not got anything left that you can take, except this. So come on.
> **Perrin:** Orders.
> **Maud:** It is barley, {hero}. You know what it costs.
> **Perrin:** If we do not, somebody else will. And he will get the horse for it.
> - **Choice: Burn them**
>   _Barley burns with a sound like rain. The woman does not shout. She looks at you the way one does to remember a face._
> - **Choice: Take the carts and the mules. Leave the barns**
>   _Perrin throws his torch into the ditch, and says nothing all the way home. That is not like him._

> **Forty Mules** _(if barns.leave)_
>
> **{lord}:** You left the barns.
> **{Hero}:** I brought you forty mules.
> **{lord}:** Disobeyed, with forty mules. Very well. I find that I shall sleep.
> **{Hero}:** His host will eat for another month.
> **{lord}:** It will. And there will be somebody left in that country who does not spit when she hears my name. I never know what that is worth. I have never had any.

> **It Will Shorten the War**
>
> **{lord}:** It is done, then. It will shorten the war. My father said that about every one of his.
> **{Hero}:** Did it?
> **{lord}:** No. But it was a comfort to him to say so. Go and wash. It does not come out of the clothes. Burn those as well.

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
> **{lord}:** Two places taken, and {rival} is still behind his walls. My word, in front of all of you: the next one is not yours to guard. It is yours.
> **{Hero}:** My lord, there are men here who have served you for longer.
> **{lord}:** There are. And each of them has told me so. You are the first who has said it about somebody else.
> _They cheer until the dogs start. Perrin is by the door, clapping, too. When you look again there is only the door._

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
> **{captain}:** {rival}'s cook will sell us the count of his host, down to the last kettle. In the sunken lane. You are to come alone.
> **{Hero}:** Why should a cook sell us anything?
> **{captain}:** He says that the pay is late and that the lord throws spoons. I found the spoons convincing.
> **{Hero}:** That is a trap.
> **{captain}:** Very likely. It is also the count of the host. Four of us know: you, I, {lord}, and Perrin, who has saddled your horse.
> **{Hero}:** If I am not back by dark?
> **{captain}:** Then I shall say that I told you so, and I shall come and look for you. In that order.

> **An Ordinary Day**
>
> _Up here it is an ordinary day. A boy with two buckets looks at you, puts them down very gently, and goes back the way he came._
> **{Hero}:** What day is it?
> **The Boy with the Buckets:** Market day, sir. Were you somewhere?
> _You had forgotten how much sky there is._
> _There is a stream by the road. You drink out of it until your teeth hurt, and then you wash your face, and then you sit down next to it, because there is nobody to tell you to get up._

> **Four People**
>
> _They have been laying your place at the table. {captain} has a list of your armor in front of him, and turns it over when you come in._
> **{Hero}:** Is that my good helmet you have got there?
> **{captain}:** I was going to give it to somebody who had looked after his things. There were no candidates.
> **{captain}:** Your horse came home by itself. One has to write these things down. Sit. Eat.
> **{Hero}:** They were in the lane before I was. They knew the day. Four people knew the day.
> **{captain}:** I can count, {hero}. I have been trying not to.
> **{lord}:** We looked for you. He will not tell you so. He had the whole garrison along that lane on their hands and knees.
> **Maud:** Perrin was sick in the straw when the mare came in without you. I thought, well, he is fond of you.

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
> **{captain}:** Wat Sedge went into {drain} with a load of onions, to count their garrison. He has not come back.
> **{Hero}:** Why did he take onions?
> **{captain}:** I told him to look like a man with a reason to be there. He is very thorough.
> **{Hero}:** Dead?
> **{captain}:** Their kitchen sends down one bowl more than it did. They do not feed the dead.
> **{captain}:** They watch the gates. Nobody with a nose watches the drain. Go in by the bank, and come up in the street like a turnip.
> **{Hero}:** I have been in one of those places before.
> **{captain}:** I know. That is why I am not ordering you. You will have noticed that I am looking at the floor.

> **Like a Turnip**
>
> _The grating lifts. A woman with a basket looks at you, and at the grating, and decides that she has seen nothing at all._
> **The Woman with the Basket:** It is the second time this year. If you are going to do that every time, somebody ought to put in a step.

> **One Bowl Fewer**
>
> _He has been scratching days into the wall. He got as far as nineteen, lost his place, and began again._
> **Wat Sedge:** You are late. No, that is all right. I only mean that I had you down for the twelfth. I had you down for the thirteenth as well.
> **{Hero}:** Can you walk?
> _He says that he can run, if somebody will point him at it._

> **Onions**
>
> _Wat Sedge is home before you, asleep in somebody's cart. He counted forty-one men. Two of them are his cousins._
> _He has eaten four eggs and half of a loaf, and has asked, quite seriously, whether anybody ever paid for the onions._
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
> **{captain}:** Somebody goes over the wall at night and is back before morning. I do not want to say who, because then I shall have said it.
> **{Hero}:** You know who it is.
> **{captain}:** I know who I hope that it is not. It comes to the same thing.
> **{captain}:** Sleep in your boots. Better, do not sleep. Walk round the green after dark.
> **{Hero}:** What do I do, if I find him?
> **{captain}:** Ask him why. I should like to know. I have been over it and over it, and I taught him to tie his boots.

> **The Open Gate**
>
> _Nobody forced the postern. The bar is laid neatly along the foot of the wall, the way Old Cuddy taught every one of you._
> **{Hero}:** He might have been carried off.
> **Maud:** He made his bed, {hero}. He has never once made his bed.
> **Maud:** Perrin's bed is cold. He has left you this.
> _It is a rag for scouring mail, stiff with old sand._
> **{Hero}:** A month of scouring mail.
> **Maud:** He was still doing it, did you know? The month was over years ago. I think that he liked having something of yours to be angry at.

> **A List** _(if jankin.spare)_
>
> **{lord}:** He sat at my fire.
> **Jankin:** I saw him on the north road, my lord, with a man on a grey horse. The man had clean boots.
> **{lord}:** You are the one who held the horses.
> **Jankin:** Yes, my lord. I still do. One hears a good deal. Nobody ever looks to see who is holding the horse.
> _{rival}'s country lies to the east. The north road goes to {court}, and nowhere else. Nobody says so._
> **{lord}:** {rival} must have friends in the city. Is that what it means?
> **{Hero}:** I do not know, my lord. I am making a list.

> **A List**
>
> **{lord}:** He sat at my fire.
> **{Hero}:** He asked us for something, and we told him to be patient.
> **{lord}:** You are making excuses for him.
> **{Hero}:** No, my lord. I am making a list.
> **{lord}:** Then put me on it, near the top. And come and eat something. We have a wall to mend, and it seems that we shall have to do it ourselves.

**Reward:** 800 experience · 8 renown

### The Battle at the Ford

{rival} is coming, and you are to command.

1. Plan the battle with {captain} `talk`
2. Call out the men of {seat} `command`
   - Hint: C opens the war map. Press Call them out beside their name: they gather before the gate, and go where you send them.
3. Hold the ford with {lord}'s men _(with Maud)_ `fight`

> **Two Knees**
>
> **{captain}:** {rival} is coming to finish it, and he has to get his feet wet to do it. You will command. Do not make a fuss.
> **{Hero}:** How many?
> **{captain}:** More than us. It is always more than us. I have never been in a battle where somebody came in and said, good news, there are only a few of them.
> **{Hero}:** You are the captain.
> **{captain}:** I have two bad knees, and I know exactly what I would do. So does he. Go and do something else.
> **{Hero}:** Then we do not stand on the bank. We let them get as far as the middle.
> **{captain}:** That is what I hoped that you would say. It is not at all what I should have done.
> **{captain}:** Here, take this. It is the map of the march. The blue ones like us, the red ones do not, and all the others are waiting to see who wins.
> **{Hero}:** And the little flags?
> **{captain}:** Those are men. With a map one forgets that. Call them out, and say where they are to go. From today they will go there, if it is you who says it. Now go and tell them, before you start to think about it.

> **The Battle at the Ford**
>
> _They came into the water in good order and went out of it in none. Men you have never spoken to are shouting your name._
> **{Hero}:** Is it over? How does one know?
> **{captain}:** You can hear the river again.
> **{captain}:** Enjoy it until supper. After supper go round the wounded, and learn theirs.
> _You go round with a bucket and a cup. There are thirty-one of them. It takes until midnight, and you do not remember all of the names in the morning, but you remember most._

**Reward:** 150d · 1000 experience · 20 renown

### From Under the Floor

{lord} wants a city. He has not got a host that could take one.

1. Go to {lord}: he has been looking at a map `talk`
2. Take {prize} from beneath: the drain, the cells, the armory, the hall `stroke`
3. Bring {lord} the keys of {prize} `talk`

> **A Map of {prize}**
>
> **{lord}:** Nobody has got over the walls of {prize} since my grandfather. He was drunk, and he fell off on the inside.
> **{Hero}:** The drain comes up in their dungeon.
> **{captain}:** And half of the men in it are ours. Put a blade in every hand down there and you have a garrison, on the wrong side of the door.
> **{Hero}:** And if they do not come up the stairs with me?
> **{captain}:** You will be standing there with the keys. In my experience people are very fond of the man with the keys.
> **{lord}:** Then open the cells, find the arms, and go up the stairs. Bring me the man in the chair. Alive, if he will allow it.

> **Up the Stairs**
>
> _They come up into the hall behind you, blinking, in other men's helmets. One of them tries the great chair. It is not as comfortable as you would think._
> **{Hero}:** Has anybody hurt the cook?
> **One of the Prisoners:** Nobody has touched the cook, sir. We have been thinking about that kitchen for two years.
> _In the streets of {prize} people open their shutters to find out who they belong to this morning._

> **The Keys of {prize}**
>
> **{lord}:** It is heavier than I thought it would be.
> **{captain}:** Nineteen keys, my lord. One is for a pantry.
> **{Hero}:** The old man in the chair says that he would like his slippers sent on.
> **{lord}:** Then send them. I hope that somebody will do as much for me.
> **{lord}:** You went in with what you stood up in, and came out with a city. The next place we take is going to be yours.

**Reward:** 200d · 1400 experience · 25 renown · 1 skill point

### Homage

The third place you take is to be yours.

1. Take a third place with {lord}'s host: it will be yours `march`
   - Hint: Tell {lord} you are ready (E), or open your story (U).
2. Do homage to {lord} for {held} `talk`

> **Homage**
>
> **{lord}:** {held}. The roof leaks, the mill owes the priest, and two of the families have not spoken since the old king's time. It is yours.
> **{Hero}:** What did they quarrel about, my lord?
> **{lord}:** A ladder. Do not take sides. I took sides in the year of the comet, and I still cannot buy an egg there.
> **{Hero}:** I become your man for the lands I hold of you, and I will keep faith.
> **{lord}:** Then I will keep you against anybody who may live or die. There. It is very old, that sentence. I have always liked the sound of it.
> **{lord}:** Twice now you have knelt to me on a wet floor. I have a feeling there will not be a third time.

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
> **{Hero}:** It is a little crooked.
> **Maud:** So are you. Nobody will see it from in front, and I should like to think that nobody will see it from behind.
> **Maud:** It is a good device. It is also easy to sew.
> **{captain}:** {lord} says that I am lent to you. I say that I have been stolen.
> **{Hero}:** What does he do without you?
> **{captain}:** He shouts at people himself. The doctor says that it is good for him.
> _You are the head of a house. So far the house is the three of you, and a roof that leaks._

**Reward:** 700 experience · 20 renown

### The Charter

The people of {held} have something to ask their new lord.

1. Hear the petition of {held} from {merchant} in {town} `talk`
2. Let the clerk write it out fair (a day) `wait`
   - Hint: Z sleeps.
3. Seal the charter, or tax {held} `choice`

> **The Burgesses**
>
> **the merchant:** The people of {held} would like a charter, lord. A market, a fair, a reeve they choose, and one rent once a year instead of a toll at every gate.
> **{Hero}:** What would they do with it, if they had it?
> **the merchant:** Hang it on a wall, lord, and look at it. And then, I think, they would mend the bridge. People do mend a thing, when they are fairly sure that it is theirs.
> **the merchant:** Or you could simply take what you need. They would pay. People do pay, once.
> **{Hero}:** And the second time?
> **the merchant:** The second time they have moved to {town}. I should be sorry. No. I should be delighted, but I should be sorry for you.

> **The Charter**
>
> _There is a space at the foot for your seal. Most of {held} has found some reason to be in the yard._
> **{Hero}:** What is this at the bottom, about the ladder?
> **the merchant:** Both families asked for it, lord. It was the only thing that they could agree on.
> - **Choice: Seal it**
>   **the merchant:** God keep you, lord. The rent will be on your table the morning it is due.
>   _They ring the church bell. Two families who have not spoken since the old king's time are seen to nod._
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
> **the herald:** A city is quite simple. {city} has a council. The council has two ends, and at each end there is a family.
> **{Hero}:** Which of the families is in the right?
> **the herald:** Oh, both of them. They have both got documents.
> **the herald:** They may not fight in the open, because of the peace. So they need somebody who is nobody in particular.
> **{Hero}:** I am getting tired of being nobody in particular.
> **the herald:** Then do one of them a service. Look for young men who stand at corners.
> **the herald:** And do not go to the wrong wedding. There are two on Saturday. One of them is a trap, and the other one has musicians.

> **One End of the Table**
>
> **the herald:** You were seen in {city}, and they have already discussed it at the other end of the table.
> **{Hero}:** Is that good?
> **the herald:** It is Tuesday. Next week the other end will want you, and pay better. Remember which of them opens a gate.
> **{Hero}:** Do they never get tired of it?
> **the herald:** I asked an old lady about that once, in the red house. She said that it was that or cards.

**Reward:** 60d · 900 experience · 10 renown

### Captain of the March

Nine lords, and not one will follow any of the others.

1. Go to {lord}: he has had letters `talk`
2. Fill up your own company `retinue`
   - Hint: Press E on a tavern or an alehouse.
3. Inspect the host with {captain} `talk`
4. Send a host somewhere `command`
   - Hint: C opens the war map. Call out one of the lords, choose his host, and click a place: one of yours to guard, or one of theirs to take.

> **Nobody's Cousin**
>
> **{lord}:** Nine lords want an end to {rival}. They agree about nothing else, except that none of them will serve under any of the others.
> **{lord}:** So they will serve under you. You are nobody's cousin. I had never thought of it as a strength before.
> **{Hero}:** And what do I say to nine lords?
> **{lord}:** As little as you can. Look at each of them as if you had heard something good about him. It is what I do. Some of them I have been looking at for forty years.
> **{captain}:** Captain of the March. It means that when it goes wrong, they all know where to look. Fill up your company.

> **Captain of the March**
>
> **{captain}:** They are not good, but they know where to stand, and they know your name. I have seen kings with less.
> **{Hero}:** One of them called me sir, and then he asked me who I was.
> **{captain}:** That is as it should be. By the end of the week he will know. By the end of the war he will tell everybody that he knew at once.
> **{captain}:** The lords will send you their men as well now, if you ask. Look at the map first. And do not put two of them in the same camp. They will only talk about who sits where.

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
> **{Hero}:** Is anybody hurt?
> **{lord}:** An old man, who went back for a pig. They have both got through it.
> **Maud:** He picked the two that you had mended yourself.
> **{Hero}:** He carried the roof tiles for them. He knew which ones they were.
> **{captain}:** Then we all go to {rivalSeat}, and we do not come back until it is finished.

> **The Black Shields**
>
> _{rivalSeat} opens its gates at noon. The black shields lie in a heap, and children are already playing with them._
> **{Hero}:** Where is {rival}?
> **Maud:** Gone out by the kitchen, with one shoe on. The cook gave us the count of the host after all. She says that it is a little out of date.
> _Perrin is not here. He never stayed longer than a night, they say. He was always riding north._
> **{Hero}:** North. That is {court}.
> _In the lord's chamber the hearth is still warm. Beside it stands an iron box, the twin of one that you have carried._

> **The Other Half** _(if box.open)_
>
> _Letters, and an account book. You held the other half of it once, on the road, in a bad light._
> _"To T. Skerry, for the roads about {seat}, forty coins the month." And: "When {lord} grows strong, pay {rival}. When {rival} grows strong, send {lord} a knight."_
> **Maud:** It is the same clerk. Look at the hand. I saw it on the wrappers, in that camp. He has very small sevens.
> **Maud:** Send him a knight. {hero}. That is you.
> _The little crown was never {rival}'s mint mark. It is the king's._

> **The Twin Box**
>
> _Letters, and an account book. You tied the lid of the other half down with your own belt, and gave it back to the man who wrote it._
> _"To T. Skerry, for the roads about {seat}, forty coins the month." And: "When {lord} grows strong, pay {rival}. When {rival} grows strong, send {lord} a knight."_
> **Maud:** It is the same clerk. Look at the hand. I saw it on the wrappers, in that camp. He has very small sevens.
> **Maud:** Send him a knight. {hero}. That is you.
> _The little crown was never {rival}'s mint mark. It is the king's._
> **{Hero}:** He told me that it was dull. I tied it up for him.

**Reward:** 300d · 2400 experience · 40 renown · flag `rivalFallen`

### The Thinner Pack

Somebody has to tell {lord}.

1. Read the letters to {lord} `talk`
2. Decide what to do about the king `choice`

> **The Thinner Pack**
>
> _{lord} reads it twice. Then he asks you to read it to him, as if it might say something else aloud._
> **{lord}:** Thirty years. I named a son for him. What did he say to you, about the wolves?
> **{Hero}:** He told me himself. He told me the whole of it, on a horse, on a fine day, and I thought that he was talking about wolves.
> **{Hero}:** That a good forester keeps two packs, and feeds whichever is the thinner.
> **{lord}:** How many did we bury?
> _You do not know. Maud does. She has kept the number from the first day, and she says it._
> **{lord}:** All those evenings. I hated {rival} so well. I was so good at it. And he will have sat over there, doing the same.

> **What Will You Do?**
>
> **{lord}:** I swore to him, and I shall not break it. But you are sworn only to me, and I let you go. Do you hear? What will you do?
> **{Hero}:** You would let me go?
> **{lord}:** I should be a poor sort of lord if I only kept you for the good weather. Think. Take your time. We have been thirty years about it already.
> - **Choice: Go to {court} and ask him to his face**
>   **{lord}:** He will be very reasonable. Be careful of that. He was always at his most reasonable just before.
> - **Choice: Send him back his forty coins, in their rolls**
>   _They come back within the week, with a summons folded round them. "The king would be glad of a word." So you go to {court} after all._

**Reward:** 700 experience · 5 renown

### The High Seat

The host is his. The men are yours.

1. Settle it with {lord}: whose host is it? `choice`
2. Fight {lord} for his chair _(only if highSeat.challenge)_ `duel`
   - Hint: On the green of {seat}. It is to the death, and he knows it.
3. His household will not have it _(only if highSeat.challenge; with Maud)_ `fight`

> **The High Seat**
>
> **{lord}:** Go to {court} with my men behind you, or go alone and be hanged. And I cannot give you my men. I swore. So here we are.
> **{Hero}:** There must be another way, my lord.
> **{lord}:** Tell me what it is. I have been sitting here since midnight, looking for it. I thought that you might have brought it with you.
> **{captain}:** He has won you every yard you have, my lord. They would follow him. I only say what they say.
> **{lord}:** I know what they say. I am old, not deaf.
> - **Choice: Leave him his chair, and ask him for his blessing**
>   **{lord}:** Then I shall look out of the window for a month. If some of my men should happen to be somewhere else, I shall not have counted them.
>   _He looks out of the window. It is the bravest thing that you ever saw him do._
> - **Choice: Tell him that the chair is yours, and that he knows it**
>   _Nobody in the hall breathes. The odd thing is that he seems relieved._
>   **{lord}:** I took it from a man too. He was asleep. You might at least let me get my sword.
>   **{captain}:** On the green, then. In the daylight, where they can all see it.

> **His Chair**
>
> _He does not yield. You had thought that he might. He gets up twice, and the second time he has forgotten the sword._
> **{Hero}:** Stay down. My lord. Please, stay down.
> **The old lord:** Wolves. Mind the... two packs. Tell him that I...
> _Then he is only an old man lying on the grass at {seat}._
> _Somebody has begun to ring the bell, and then has thought better of it._
> **{captain}:** The lord is dead. Long live... You will want to sit down, my lord. It is that one. The one with the arms.

> **The Household**
>
> _Four of them had eaten at his table for twenty years, and could not have done anything else. You have them buried beside him._
> **{captain}:** I taught two of them. I am not saying that to you for any reason. I am only saying it.
> **Maud:** You could have asked him again.
> **{Hero}:** I did ask him.
> _The host is yours. In the morning it stands in the yard, very quiet, to find out what happens next._
> **{Hero}:** What do I tell them?
> **Maud:** Tell them what you are going to do with it. And then do that. There is not anything else, is there?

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
> **{Hero}:** Forty coins a month.
> **{king}:** It buys ten robbers and a sergeant. Do you know what a siege costs? I could show you. I have it written down, somewhere, in small sevens.
> **{king}:** It is cheap. I have seen a real war. I was nine. So I keep a small one, in the March, and the rest of the realm gets its harvest in.
> **{Hero}:** There was a man called Cuddy. He held a gate. He is in the churchyard on the south side.
> **{king}:** I am sorry. I am, you know. I am sorry about all of them. I do not see what that has to do with it.
> **{Hero}:** And the sheep, sire?
> **{king}:** You remembered. I could use a man who remembers things. No? Then I shall use one who wants it more.
> _The man who steps out from behind the king's chair has the king's colours and very clean boots. It is Perrin._

> **Wolf's Head**
>
> _You cut your way to the horses. Behind you they are already nailing a writ to the gate: any man may kill you who can._
> **{Hero}:** Any man? That is a great many men.
> **Maud:** They have spelled your name wrong.
> **{Hero}:** How have they spelled it?
> **Maud:** With a g. I do not even know where they have put it. Ride.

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
> **the merchant:** The towns have paid for those roads twice: once to the robbers, once to be rid of them. We can add, Sir {hero}. It is more or less all that we can do.
> **{Hero}:** If we lose, he will hang you for it.
> **the merchant:** He is hanging us already, Sir {hero}. It is only that he does it a little at a time, and sends us the bill for the rope.
> **the merchant:** You shall have silver. Old silver. We have scraped the new sort off our hands.

> **Under the Lead**
>
> **{hermit}:** The king gave us a roof. I have been up to look, and every sheet of the lead has a little crown on it.
> **{Hero}:** You went up on the roof? At your age?
> **{hermit}:** I had a ladder, and a grievance. It is astonishing how high one gets.
> **{hermit}:** I shall pray for both of you. But I shall leave the gate open, with forty beds made up, and I shall not remember why.
> **{Hero}:** Forty beds is a lot of beds to forget.
> **{hermit}:** I am very old. Nobody is ever surprised.

> **Who Would Be King**
>
> **the herald:** Nine lords have read your copies. Eight will ride. The ninth wants to know who would be king afterwards.
> **{Hero}:** All nine have read them?
> **the herald:** I read it aloud to three of them. One of those three cannot read. I have promised not to say which, and I notice that you are all looking at the same man.
> **{Hero}:** I have not thought about it.
> **the herald:** That is what I told him. He said that in that case he would ride, too.

> **Old Sellswords**
>
> **{captain}:** Half of these fought against you last year. I asked one why he had come. He wanted to be on the side that learns people's names.
> **{Hero}:** What is his name?
> **{captain}:** There. You see? It is Piers. He has got a bad tooth and a wife in {town}. I knew that you would ask, so I found out.

**Reward:** 260d · 1300 experience · 20 renown

### Bread for a Host

An army is a town with no fields.

1. Buy sixty cartloads of bread and bacon in {town} (1,440 coins) `reach`
2. Bring the carts to {captain} `talk`

> **Bread for a Host**
>
> _Sixty carts. {captain} goes along the line with a tally stick, as happy as you have ever seen him._
> **{Hero}:** You have counted that cart twice.
> **{captain}:** I have counted all of them twice. It is the happiest day of my life. Leave me alone.
> **{captain}:** They sing about the charge. Nobody sings about the bacon. Nobody ever won without the bacon.

**Reward:** 600 experience · 8 renown

### The King's Host

They have been told that you are robbers.

1. Meet the king's host in the open, on the road to {court} _(with Maud)_ `fight`

> **The King's Host**
>
> _They were better armed, and there were more of them. By evening the king's host is a great many men walking home._
> **{Hero}:** Let them go. They have been told that we are robbers. Let them walk home and say what we were like.
> **{captain}:** I am perfectly all right. It is the other knee, now.
> **{Hero}:** Sit down, before you fall down.
> **{captain}:** If I sit down I shall have to be carried, and there is nobody here that I trust to do it. The last one kept my spoon.
> **Maud:** The bridge is held. It is Perrin, and he is alone. He says that he will talk to you, and nobody else.

**Reward:** 2200 experience · 30 renown · myth.clarent (knight), myth.bow_of_the_fisher_king (archer), myth.knife_of_morgan_le_fay (thief)

### Whichever of Us

One man is holding the bridge.

1. Go and talk to Perrin at the bridge `talk`
2. Fight Perrin `duel`
3. Perrin is down `choice`

> **Half** _(if cup.promise)_
>
> **Perrin:** You got on in the world first. I have been waiting for the hand up.
> **Perrin:** Half, you said. Half a village, and a mill that owes a priest. He offered me the March.
> **Perrin:** I cannot go back, and I cannot let you by. So it will have to be staves again.

> **A Friend's Wages** _(if cup.silver)_
>
> **Perrin:** You got on in the world first. I have been waiting for the hand up.
> **Perrin:** You gave me your wages. I would have forgiven you if you had spent them on yourself.
> **Perrin:** I cannot go back, and I cannot let you by. So it will have to be staves again.

> **Very Patient**
>
> **Perrin:** You got on in the world first. I have been waiting for the hand up.
> **Perrin:** Be patient, you said. You can see how far it has got me. I am at the end of a bridge.
> **Perrin:** I cannot go back, and I cannot let you by. So it will have to be staves again.

> **Whichever of Us**
>
> _He sits down in the road, as he once sat down in the grass at {seat}. He is not laughing this time._
> **{Hero}:** I thought about you every day, down in that hole. I thought, at least Perrin is all right.
> **Perrin:** Do not. I can manage it all, if you will only not be nice about it.
> **Perrin:** Go on, then. A month of scouring mail, was it?
> - **Choice: Give him your hand**
>   _He looks at it for a long time. Then he takes it, and you pull him up after you._
>   **Perrin:** There is a postern by the tannery. I have the keeping of the bar.
> - **Choice: Finish it**
>   _It is quick. You were both taught to be quick, by the same people. Maud puts her cloak over him._
>   **Maud:** He was always cold in the mornings.

**Reward:** 1800 experience · 15 renown

### The Walls of {court}

There is only the city left.

1. Lead your host against {court}, and take it `own`
   - Hint: Give {captain} the word (E), or open your story (U). If the walls hold, fall back to a camp: E there sends you in by the drain, to lift the bar of a gate from inside.

> **The Postern by the Tannery** _(if perrinEnd.spare)_
>
> _The postern is open. The bar has been laid neatly along the foot of the wall._
> **Perrin:** I oiled the hinges. It seemed the least that I could do. No, it is not the least. I have done a good deal less than that.
> **Maud:** So he did learn something.
> _By noon a spear on a green field is flying over {court}. Nobody in the street looks up, and then, one after another, they do._

> **The Walls of {court}**
>
> _It takes all day, and it takes people whose names you learned at the ford._
> **Maud:** Piers is over the wall! Did you see? With that tooth!
> _By evening a spear on a green field is flying over {court}. Nobody in the street looks up, and then, one after another, they do._

**Reward:** 3500 experience · 50 renown · 2 skill points

### The Crown

A small room, a fire, and a chessboard.

1. Find {king} in {court} _(with Maud)_ `reach`
2. The crown _(only if highSeat.challenge)_ `choice`
3. The crown _(only if highSeat.challenge)_ `choice`

> **The Small Room**
>
> _{king} is in the small room. There is a fire, and a chessboard, and nobody else._
> **{Hero}:** You did not run.
> **{king}:** Where to? I have made quite sure that every road in the realm is full of robbers.
> **{king}:** Two packs. I always did forget the shepherd.
> **{Hero}:** You will be looked after, sire. There is a roof at {abbey}. I am told that you paid for the lead.
> **{king}:** Is there a board? I do not mind about anything else very much. But I should like there to be a board.
> **{king}:** There it is, on the chair. It is a ridiculous object, but people become upset when nobody is wearing it.

> **The Crown**
>
> _The doors are open. Nine lords, the towns, the abbey, and a woman from {rivalSeat} who has brought her hay fork. They are all looking at you._
> **the herald:** They would like to know what they should shout. I said that I would ask.
> - **Choice: Put it on**
>   _It is heavier than the box was. {lord} comes up the hall on his bad leg and begins, with some difficulty, to kneel._
>   **{Hero}:** Not you, my lord.
>   **{lord}:** Why not? The floor is dry, at least.
> - **Choice: Leave it on the chair, and rule until the lords can choose**
>   **{Hero}:** I will sit next to it. When nobody is hungry on somebody's orders, you can decide who wears it.
>   **the herald:** The ninth lord says that this is why it will be you.
>   _It stays on the chair for a year. Then one morning they put it on you while you are busy with the accounts._

> **The Crown**
>
> _The doors are open. Nine lords, the towns, the abbey, and a woman with a hay fork. There is a gap where one of them ought to be._
> **the herald:** They would like to know what they should shout. I said that I would ask.
> - **Choice: Put it on**
>   _It is heavier than the box was. {captain} comes up the hall in his good coat and begins, with some difficulty, to kneel._
>   **{Hero}:** He would have made a joke about the floor.
>   **{captain}:** He would, my lord. It is dry, at least.
> - **Choice: Leave it on the chair, and rule until the lords can choose**
>   **{Hero}:** I have taken one chair already, and I have not had a night's sleep in it. You decide who wears that.
>   **the herald:** The ninth lord says that this is why it will be you.
>   _It stays on the chair for a year. Then one morning they put it on you while you are busy with the accounts._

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
> **{Hero}:** It is true. I had a spear that was taller than I was, and I had borrowed that.
> **{Hero}:** You see that field? I weeded it.
> **Maud:** He cried. I saw him.
> **{Hero}:** I did not cry.
> **Perrin:** He did. I will show you the place.

> **The Yard**
>
> _Spring. Four of them stand in the mud of the yard at {seat}: two farm boys, a carter's daughter, and a very small one with a borrowed spear._
> **{captain}:** You are not soldiers. You are four mouths the kitchen did not ask for.
> _The very small one is staring at you. He asks whether it is true that you began here._
> **{Hero}:** It is true. I had a spear that was taller than I was, and I had borrowed that.
> **{Hero}:** You see that field? I weeded it.
> **Maud:** He cried. I saw him.
> **{Hero}:** I did not cry.
> **{captain}:** On the green, the two of you. And lean those spears on the wall, before somebody loses an eye!

**Reward:** 1000 experience · 1 skill point

> **Here Ends the Tale**
>
> _Here ends the tale of {Hero}, who came to {seat} with a borrowed spear, and kept a realm as one keeps a field._
> _The road is open. The mill at {seat} has a new wheel, and the priest has been paid. On the south side of the churchyard, where it is warm, somebody always leaves a piece of cheese._
> _There are always more wolves, and somebody has to sit up with the sheep._

## Side quests

### The Shields of {shieldCity}

The captain has wanted one for thirty years, and has never been able to say so. Told by {captain}, from level 8 (sworn), after "your oath". _Source: The city guilds, and the marks they struck in their work: Cologne swords, Milanese harness, Bordeaux steel._

> **The Shields of {shieldCity}**
>
> **{captain}:** Show me yours. Hm. It will stop three blows from an axe, and the fourth will come in to see you.
> **{captain}:** At {shieldCity} they glue them in seven plies. My captain had one. He died in his bed at seventy, and it was hanging over the bed.
> **{Hero}:** Why did you never buy one?
> **{captain}:** First I never had the money, then I never had the time. You go. And when you come back, let me hold it for a moment.

1. Ride to {shieldCity}, where the great shields are made `reach`
2. Buy a piece of {shieldCity} work, and wear it `wear`
   - Hint: Press E on a forge or the market there. Each city is known for one kind of work: the Hero page (U) lists them under Bazaar.
3. Show it to {captain} `talk`

> **{shieldCity}**
>
> _You hear {shieldCity} before you see it. There are forges on both sides of every street, and the river comes out of the city a different colour from the one it went in._
> **The Gatekeeper:** Have a pull at it, if you like. Everybody does. It is a coin a go, and it pays for the paint.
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
> **the shepherd:** My dog went into the glen after the wolves last night, and he has not come back.
> **{Hero}:** How many wolves?
> **the shepherd:** I heard four. He will have thought that that was about right. He was never any good at sums.
> **the shepherd:** He is called Gelert, after the prince's dog in the tale. That one died of somebody not looking twice. Go and look twice.

1. Find Gelert in the glen, and the wolves `fight`
2. Bring Gelert home to {shepherd} `talk`

> **Gelert**
>
> _You find the dog in the bracken, torn about the shoulder, standing over a dead wolf. He wags his tail at you._
> **{Hero}:** Good dog. Come on. There is somebody at home who has not been to bed.

> **Home**
>
> **the shepherd:** Gelert! You old fool. Look at you.
> _The shepherd turns his back, and is busy for a time with something in the rafters. The dog lies down on his feet, so that he cannot go anywhere._
> **the shepherd:** I have no silver to give you, sir. Take the best of the cheese, and my thanks, which are worth more than they sound.

**Reward:** 20d · 160 experience · 3 renown

### The Holy Well

The smith's daughter has the fever. Told by the smith, from level 2. _Source: Holy wells of Britain; St Winefride's Well at Holywell._

> **The Holy Well**
>
> **the smith:** My girl has the fever. The priest says pray. The wise-woman says water from the holy well in the hills. I have prayed.
> **{Hero}:** How old is she?
> **the smith:** Six. She knows the name of every horse I have ever shod. She was telling them over in the night, and she got some of them wrong. That is how I know that it is bad.
> **the smith:** There are wolves on the hill path. Will you fetch it?

1. Fetch water from the holy well in the hills `fight`
2. Take the water to {smith} `talk`

> **The Fever Breaks**
>
> **the smith:** She drank it and slept, and the fever broke in the night. Holy water or the turn of the illness, I don't care which.
> **{Hero}:** Is she awake?
> **the smith:** She is asking who has been at her bread. It is the best thing that anybody has ever said to me.
> **the smith:** I will put an edge on anything of yours, for nothing, as long as I live.

**Reward:** 10d · 200 experience · 4 renown

### The Pilgrims' Road

Clear the road to {abbey} ahead of the pilgrims. Told by {priest}, from level 3. _Source: Pilgrimage to the shrines, and the pewter badges pilgrims brought home._

> **The Pilgrims' Road**
>
> **{priest}:** A party of pilgrims sets out for {abbey} at dawn, to pray at the shrine and come home with a pewter badge in their hats. Robbers wait on that road.
> **{Hero}:** Who is in it?
> **{priest}:** A miller, a widow on her fifth husband, two nuns, and a cook who ought not to be allowed near a chicken. They will talk all the way. You will hear them for a mile.
> **{priest}:** Clear it ahead of them, and God will see it, even if the pilgrims never do.

1. Clear the robbers from the road to {abbey} `fight`
2. See the road clear to {abbey} `reach`

> **At the Shrine**
>
> _The road is clear to {abbey}. The pilgrims will never know why their way was quiet. At the shrine a monk sells you a pewter badge, and you find you want one._
> **The Widow of Five Husbands:** Such a quiet road! I was just saying to the miller, I do not know what people are so afraid of.

**Reward:** 30d · 240 experience · 5 renown

### Eleven Coins

An old woman's son is in the cells for a debt he has paid twice. Told by the old woman, from level 5. _Source: Gaol delivery rolls: many a prisoner stayed in for the gaoler's fees after the debt was paid.._

> **Eleven Coins**
>
> **the old woman:** He owed eleven coins for a goose. He paid it. Then he owed eleven coins for the straw that he lay on while they found out that he had paid it.
> **{Hero}:** Have you told anybody?
> **the old woman:** I have told everybody. They tell me that it is a shame. I know that it is a shame, dear, I was there.
> **the old woman:** I have been to the clerk. The clerk says there is no such prisoner. I took him a loaf this morning, so there is.
> **{Hero}:** Which lord?
> **the old woman:** Does it matter, dear? They all buy the same locks.

1. Let somebody out of a lord's dungeon `under`
   - Hint: The hatch is by the great door in the castle yard. Pay the fine, take the gaoler's keys, or pick the lock.
2. Tell {lady} that he is out `talk`

> **And a Pig**
>
> **the old woman:** He came in at the door and asked what there was to eat. I hit him with the ladle. Then I cried a good deal.
> **{Hero}:** Is he well?
> **the old woman:** He is thin, and he has learned some words. He asked me to say thank you, but he is asleep, and I am not going to wake him for that.
> **the old woman:** Here. It is eleven coins. I want it to go to somebody who earned it, for once. And this was his grandfather's, and he is not to have it, he would only owe somebody for it.

**Reward:** 11d · 420 experience · 6 renown · a great-quest drop

### Wayland's Smithy

A coin on the capstone of the old barrow, and a better blade by morning. Told by the smith, from level 3. _Source: Wayland's Smithy, a long barrow on the Ridgeway, Oxfordshire._

> **Wayland's Smithy**
>
> **the smith:** The old barrow on the down? Wayland's Smithy. Leave your blade and a silver coin on the stone at night, and by morning it has an edge.
> **{Hero}:** Does anybody ever see him?
> **the smith:** My uncle sat up one night to look. He would never tell us what he saw. But he always left two coins after that.
> **the smith:** I do not believe it, mind. I have just never had the nerve to try.

1. Leave a silver coin on the capstone of the barrow at night _(between 20:00 and 5:00)_ `reach`
2. Leave it until another day `wait`
3. Go back to the barrow `reach`

> **A Coin on the Stone**
>
> _You lay your blade and a silver coin on the capstone and walk away without looking back, as the stories say you must._

> **Wayland's Work**
>
> _The coin is gone. Your blade lies where you left it, with a new edge. You would swear it is sharper than any edge a smith ever put on it._
> _Beside it in the wet grass is the mark of a very large bare foot, and only one of them._

**Reward:** 220 experience · the weapon in hand +3 levels

### The Stolen Relic

Robbers took the saint's finger-bone from the altar of {abbey}. Told by {hermit}, from level 4. _Source: Furta sacra, the holy thefts of relics (St Nicholas to Bari, 1087)._

> **The Stolen Relic**
>
> **{hermit}:** Thieves have the finger-bone of our saint. They wanted the gold box, not the finger, but they have both.
> **{Hero}:** Does it work miracles?
> **{hermit}:** It got forty monks up before dawn, every day for two hundred years. I do not know what you would call that.
> **{hermit}:** They are in the old quarry in the wood. Bring the saint home. All of him that we had.

1. Take back the relic from the robbers in the old quarry `fight`
2. Bring the relic to {hermit} `talk`

> **The Saint Comes Home**
>
> **{hermit}:** Our saint is home. The brothers will sing for you at every office for a year.
> **{Hero}:** One of them asked me whether it was true that he was cursed now.
> **{hermit}:** What did you say?
> **{Hero}:** I said that he should give up robbing, and see whether it helped.
> **{hermit}:** Take this. The reliquary's guardians left it in the quarry, and it is better in a knight's hands than a robber's.

**Reward:** 320 experience · 8 renown · a quest drop

### The Black Dog of the Moor

A black dog as big as a calf haunts the moor by night. Told by the tavern keeper, from level 5. _Source: Black Shuck of East Anglia (Bungay and Blythburgh, 1577)._

> **The Black Dog**
>
> **the tavern keeper:** Nobody crosses the moor after dark now. There is a black dog up there as big as a calf, with eyes like coals.
> **{Hero}:** Has anybody seen it close to?
> **the tavern keeper:** One man has. He says that it was as big as a house. But then he owes me for eleven jugs, and he had just drunk the twelfth.
> **the tavern keeper:** It is only a wolf, I tell them. A big one. Prove it, and I stand you ale for a month.

1. Hunt the black dog on the moor after dark _(between 20:00 and 5:00)_ `fight`
2. Tell {tavern} what you found `talk`

> **Only a Wolf**
>
> _It was a wolf: the biggest you have ever seen, black as pitch and grey at the muzzle, with its mate beside it. Its eyes were only eyes after all._
> **{Hero}:** All those people, afraid of the dark for a whole winter. I shall have to tell them that it was only a wolf. I do not think that they will thank me.

> **Ale on the House**
>
> **the tavern keeper:** A wolf! I told them so. Ale is on the house, and that's a promise. And here: the drovers took up a purse for whoever did it.
> **{Hero}:** You did not believe that it was a wolf.
> **the tavern keeper:** I did! In the daytime I believed it entirely.

**Reward:** 60d · 420 experience · 6 renown

### The Archer of the Greenwood

A merchant wants his silver back from an archer in Lincoln green. Told by the merchant, from level 7. _Source: The ballads of Robin Hood (A Gest of Robyn Hode, 15th century)._

> **The Archer of the Greenwood**
>
> **the merchant:** Outlaws took my silver and left me my life. Their leader split a willow wand at a hundred paces, to pass the time while they counted.
> **{Hero}:** He gave you your life?
> **the merchant:** He gave me my dinner, too. It was my own deer. I mean, it was the king's. You know what I mean.
> **the merchant:** They say he robs only the rich. I am rich. Bring me his head, or at least my silver.

1. Find the outlaw archers in the greenwood `reach`
2. The archer in green `choice`
3. Fight the outlaw archers _(only if robinMeet.fight)_ `fight`
4. Go back to {merchant} `talk`

> **In the Greenwood**
>
> _A dozen bows are drawn on you before you see a single man. A tall archer in green steps out of the trees._
> **The Archer in Green:** You have come for the merchant's silver. He squeezed it out of his tenants at one coin in every ten, and we gave it back to them. There's none left.
> **{Hero}:** He says that you stole it.
> **The Archer in Green:** Yes. I have it on very good authority. He told me so himself, at some length.
> **The Archer in Green:** Draw, if you must. Or sit down and eat the king's deer with us, and go home with a lighter heart and a better bow.
> - **Choice: Draw: the merchant paid for his silver**
>   **The Archer in Green:** So be it. Loose!
> - **Choice: Sit down and eat with them**
>   _The venison is good and the ale is better. In the morning the archer gives you a gift and a warning: the merchant will not thank you._

> **The Merchant** _(if robinMeet.fight)_
>
> **the merchant:** Dead, are they? Good. And the silver went to the peasants? Then the peasants can pay me again at Michaelmas.
> **{Hero}:** They had nothing. I looked in the pots.
> **the merchant:** Then what were they so cheerful about?

> **The Merchant**
>
> **the merchant:** You ate with them? I see. Well, I paid you for nothing, and I suppose that is my lesson.
> **{Hero}:** They asked me to give you this. It is a receipt.
> **the merchant:** He has very good handwriting. That is what I cannot forgive.

**Reward:** 500 experience · 6 renown
**If robinMeet.fight:** 120d
**If robinMeet.spare:** legend.the_locksley_bow (archer), legend.foukes_knife (thief), legend.courtain (knight)

### The Tournament

Two contests on the meadow at {town}, for a purse and a gold collar. Told by the herald, from level 8 (knighted). _Source: The tournaments of the 12th and 13th centuries; William Marshal._

> **The Tournament**
>
> **the herald:** Oyez, oyez! A tournament on the meadow at {town}: a purse of silver and a gold collar!
> **{Hero}:** Who is it for?
> **the herald:** The town. They have a new roof on the guildhall, and they would like as many people as possible to look at it.
> **the herald:** Two bouts, with blunted swords. Well, mostly blunted.

1. Win the first bout on the meadow at {town} `duel`
2. Win the second bout, against the champion `duel`

> **The Prize**
>
> **the herald:** The prize goes to Sir {hero}! The purse and the collar, and the ransoms of two knights besides!
> **the herald:** Would you mind turning round, sir, and waving? That side has paid as well.

**Reward:** 200d · 750 experience · 15 renown · legend.crown_helm_of_bouvines (knight), legend.cr_cy_war_bow (archer), legend.the_pardoners_blade (thief)

### A Knight's Ransom

Carry your lord's purse to {dest} and bring his nephew home. Told by {lord}, from level 9 (knighted). _Source: Ransom in war; the ransom of Richard I (1194)._

> **A Knight's Ransom**
>
> **{lord}:** My nephew Sir Odo was taken at the ford and is held at {dest}. Five hundred coins, which is cheap for him, and I have met him.
> **{Hero}:** Does he know that it is so little?
> **{lord}:** He wrote the letter himself. He asked me to offer less.
> **{lord}:** Take the purse, bring Odo back, and watch the road. Word of a purse travels faster than the purse.

1. Carry the ransom to {dest}: the road will be watched `fight`
2. Pay the ransom at {dest} `reach`
3. Bring Sir Odo home to {lord} `talk`

> **Counted Out**
>
> _The ransom is counted out coin by coin on a table in the hall at {dest}. Sir Odo, thinner and cheerful, is handed over with his horse._
> **Sir Odo:** Is that what it came to? I say. They have fed me for more than that. I had begun to think that I should have to buy them something.

> **Odo**
>
> **{lord}:** Odo! You look terrible. Sir {hero}, my thanks; and his too, when he remembers his manners.
> **Sir Odo:** They have a really excellent cook, uncle. I should not mind being taken there again.

**Reward:** 90d · 600 experience · 10 renown

### The Loathly Lady

An old woman of {town} has a riddle. Told by the old woman, from level 10. _Source: The Wedding of Sir Gawain and Dame Ragnelle (15th century)._

> **The Loathly Lady**
>
> **the old woman:** Sir knight! Yes, you. Answer me a riddle, and I will give you a gift fit for a king.
> **{Hero}:** And if I get it wrong?
> **the old woman:** Then you get it wrong, dear, and you come back when you have thought. I have been asking for four hundred years. I am in no hurry.
> **the old woman:** It once saved King Arthur's head, so take a moment over it.

1. Answer the riddle `choice`

> **The Riddle**
>
> **the old woman:** So, sir knight: what is it that women most desire?
> **{Hero}:** May I ask you something first? What do you want, yourself?
> **the old woman:** Oh, you are close. You are very close. No, I am not going to help you.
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
> **{priest}:** The verderers will not go into the old forest by night. They say Herne the Hunter rides there, with antlers on his head.
> **{Hero}:** You do not sound very sure about the ghosts.
> **{priest}:** I have not been asked to bury a ghost. I have been asked to bury four charcoal burners. Will you go?
> **{priest}:** I am a priest, and I do not believe in ghosts. I believe in wolves. Something is killing the forest folk.

1. Go into the old forest after dark and face the Wild Hunt _(between 21:00 and 4:00)_ `fight`

> **The Wild Hunt**
>
> _The hunt was a pack of wolves led by a grey old dog-wolf. But at the edge of your sight, for a moment, there was a rider among the oaks with antlers on his head._
> _Then there wasn't._
> **{Hero}:** I shall say that it was wolves. It was wolves.

**Reward:** 850 experience · 8 renown · myth.mantle_of_herne (archer) · a great-quest drop

### Merlin at the Stone

An old man at the standing stone asks for you by name. Told by {hermit}, from level 12, from act 4. _Source: Geoffrey of Monmouth: Vortigern's tower and the red and white dragons._

> **The Old Man at the Stone**
>
> **{hermit}:** There is an old man who sits at the standing stone on the hill on clear nights. He says his name is Myrddin: Merlin. He is either mad or he isn't.
> **{hermit}:** Either way, he asked for you by name.
> **{Hero}:** I have never told him my name.
> **{hermit}:** No. That was what I noticed, too.

1. Climb to the standing stone on the hill at night _(between 21:00 and 4:00)_ `reach`

> **Merlin**
>
> **Merlin:** When I was a boy a king wanted my blood to hold up his tower. I told him to dig instead. There were two dragons under it. There usually are.
> **{Hero}:** Under everything?
> **Merlin:** Under everything that keeps falling down. People will put up another tower. It is so much easier than looking.
> **Merlin:** Here is a prophecy, free: you will be remembered for one thing you did, and for nothing you meant. Go home. You are cold.
> _When you look back, the hilltop is empty. But you come down it knowing more than you did._

**Reward:** 300 experience · 1 skill point

### The Great Mortality

The pestilence is two valleys over. Told by {priest}, from level 4. _Source: The Black Death of 1348-49; the Paris physicians' report of 1348._

> **The Great Mortality**
>
> **{priest}:** The pestilence is two valleys over. The masters of Paris blame Saturn. I blame nothing; I bury.
> **{Hero}:** Are you not afraid?
> **{priest}:** Very. I find that it goes better if one has something to carry.
> **{priest}:** The infirmarer of {abbey} has medicines. Bring back all he can spare, before it comes over the hill.

1. Ride to the infirmary of {abbey} for theriac `reach`
2. Bring the physic back to {priest} `talk`

> **The Infirmary**
>
> _The infirmarer of {abbey} fills your saddlebags with jars of treacle, vinegar and herbs, and a letter: "Burn the bedding. Bury deep. Pray."_
> **The Infirmarer:** There were nineteen brothers in this house at Christmas. There are seven, and we have all learned to cook. Take it. Take the big jar, too.

> **Before It Comes**
>
> **{priest}:** God reward you. Whether the theriac does any good I cannot tell you. The burning and the burying will.
> **{Hero}:** He sent you a letter as well.
> **{priest}:** Bury deep. Yes. We were at school together. He always did write the important thing in the middle.

**Reward:** 15d · 260 experience · 6 renown

### The Survey

The king's commissioners need an escort. Told by {lord}, from level 5. _Source: Domesday Book (1086) and the Anglo-Saxon Chronicle's complaint of it._

> **The Survey**
>
> **{lord}:** The king's clerks are come to write down the land: every plough, every mill, every pig. It is a shame to tell, and they will not stop asking.
> **{Hero}:** Generously, my lord?
> **{lord}:** When they count what I own, a great deal of it. When they count what I owe on it, very little. You will know which is which by his face.
> **{lord}:** Take them to {town} and {dest}. Stand behind them and look large. I want my land counted generously.

1. See the commissioners safe to {town} `reach`
2. And on to {dest} `reach`
3. Report to {lord} `talk`

> **Counted at {town}**
>
> _The clerks count the ploughs of {town} while the reeve sweats. You stand behind them looking large, and the count comes out fair._
> **The King's Clerk:** Pigs. There were ninety pigs in this town at noon. I have counted sixty. Would somebody please open that church?

> **Written Down**
>
> **{lord}:** Written down and sealed. What is in the king's book is the king's, and what is not is nobody's; so I am pleased to find so much of it is mine.
> **{Hero}:** They wrote me down as well, my lord. One man, with a horse.
> **{lord}:** Did they put a value on it?
> **{Hero}:** They asked me. I said that they had better ask you.

**Reward:** 80d · 320 experience · 4 renown

### King John's Treasure

An iron-bound chest on the river flats at low tide. Told by the tavern keeper, from level 6. _Source: King John's baggage train lost in the Wash, October 1216._

> **King John's Treasure**
>
> **the tavern keeper:** King John sent his baggage across the sands at low tide, to save a day. The tide was not told. The crown jewels are still in there.
> **{Hero}:** Has nobody looked?
> **the tavern keeper:** A good many have looked. It is their boots that we find.
> **the tavern keeper:** A fisher saw an iron-bound chest on the flats. Go at dawn, and take a friend: he has been telling every alehouse.

1. Go out on the river flats at dawn, at low water _(between 4:00 and 8:00)_ `reach`
2. Keep the chest from the men who followed you `fight`

> **On the Flats**
>
> _Black mud, the smell of salt, and an iron corner sticking out of the sand. As you dig, you hear boots squelching up behind you._

> **The Chest**
>
> _Not the crown of England. But silver coins of King John's, a great many of them, and a cup of an old fashion that has lain in the mud for a long time._
> **{Hero}:** All that way for a cup, and it has got a dent in it.

**Reward:** 160d · 420 experience · a great-quest drop

### The Knight of the Fountain

A spring in the forest that calls up a storm, and a knight. Told by {captain}, from level 9 (knighted). _Source: Chrétien de Troyes, Yvain, the Knight of the Lion (c. 1180); the Welsh Owain._

> **The Knight of the Fountain**
>
> **{captain}:** Seven years ago I found a spring under a pine, with a basin on a chain. I poured water on the stone. I do not know why. One does.
> **{Hero}:** You have never told anybody?
> **{captain}:** I said that I fell off. I have been the man who fell off for seven years. You have no idea how much I have been made to eat of it.
> **{captain}:** The sky went black, it hailed, and a knight in red knocked me off my horse without a word. Go and do better.

1. Find the spring under the pine in the forest `reach`
2. The stone by the spring `choice`
3. Fight the knight of the fountain _(only if fountainBasin.pour)_ `duel`

> **The Spring under the Pine**
>
> _The spring is cold enough to hurt. The basin on its chain is gold, or looks it. The stone beside the spring is an emerald, or looks it._
> _It is so quiet here that you can hear your horse thinking. There is a dent in the turf, about the size of a captain._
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
> **{lord}:** The villeins have thrown down their tools over the new tax. They are on the common with bows and bills, and a priest to tell them they are right.
> **{Hero}:** Are they right, my lord?
> **{lord}:** What a very uncomfortable question. Go and ask them. And then do not tell me, unless you have to.
> **{lord}:** Disperse them, or talk them home. I do not much care which, so long as the fields are worked on Monday.

1. Ride to the common where the villeins are camped `reach`
2. The commons' captain `choice`
3. Break the commons on the field _(only if commonsMeet.charge)_ `fight`
4. Report to {lord} `talk`

> **On the Common**
>
> _Two hundred men and women on the common, sullen, most of them with nothing sharper than a hayfork. A man with a bill steps out to speak for them._
> **{Hero}:** Who takes double?
> **The Commons' Captain:** Ask anybody. Ask her. She has paid for the same pig three times, and it died at Easter.
> **The Commons' Captain:** We will pay what our fathers paid. Not a coin more for a war we never chose. Will you hear us, sir, or ride us down?
> - **Choice: Hear them, and carry their grievance to your lord**
>   _You hear them out: the tax, the reeve who takes double, the mill that grinds the lord's corn first. They go home with your word that their lord will hear it._
> - **Choice: Ride them down**
>   **The Commons' Captain:** Then God judge between us. Bows!

> **The Common Cleared** _(if commonsMeet.charge)_
>
> **{lord}:** Cleared, and the ringleaders dead. The fields will be worked on Monday. Not well, mind; but worked.
> **{Hero}:** There was a woman there with a pig's bill in her hand, my lord. She only wanted somebody to read it.
> **{lord}:** I did not ask you to tell me that.

> **A Word Kept**
>
> **{lord}:** The reeve takes double? I will have his hand. And the tax stays as it was this year.
> **{Hero}:** I gave them your word, my lord. I ought to have asked you first.
> **{lord}:** You ought. It is a very good word, and I do not take it out often enough.
> **{lord}:** King Richard promised the commons everything at Mile End and hanged them after. I would rather have my fields worked than my gallows full.

**Reward:** 650 experience
**If commonsMeet.hear:** 12 renown
**If commonsMeet.charge:** 160d

### The Last of the Wake

The sheriff's men hunt an old fenman on the marsh. Told by {hermit}, from level 12. _Source: Hereward the Wake and the siege of Ely (1070-71); the Gesta Herewardi._

> **The Last of the Wake**
>
> **{hermit}:** Hereward the Wake held the fens against the Conqueror for a year, and then walked into the reeds. Some say he is there still. He would be damp.
> **{Hero}:** All this over some eels?
> **{hermit}:** They are the sheriff's eels. The eels do not know that. It is the whole of the quarrel.
> **{hermit}:** An old fenman on the marsh keeps his stories, and the sheriff's men are hunting him over some eels. See that they do not find him.

1. Find the old fenman on the marsh before the sheriff's men do `fight`

> **In the Reeds**
>
> _The sheriff's men will not be telling anyone what happened on the causeway. The old fenman pushes a blade into your hands, wrapped in oilcloth._
> **The Fenman:** Come in out of the wet. Well, it is wet in here, too. But it is my wet.
> **The Fenman:** Hereward's, so my grandfather said. Maybe it was. Take it; I cannot eat it.

**Reward:** 700 experience · 6 renown · legend.herewards_seax (thief), legend.the_saints_shield (knight) · a quest drop

### The Questing Beast

Thirty couple of hounds, baying in the deep forest. Told by the herald, from level 14, from act 4. _Source: Malory, Le Morte d'Arthur: King Pellinore and the Beast Glatisant._

> **The Questing Beast**
>
> **the herald:** The Questing Beast: head of a serpent, body of a leopard, feet of a hart, and a noise in its belly like sixty hounds. King Pellinore hunted it all his life.
> **{Hero}:** All his life? Did he ever catch it?
> **the herald:** He came very near to it once, and then he slowed down. I have always liked him for that.
> **the herald:** The foresters have heard it in the deep wood. It will be boars, I expect. Big ones.

1. Hunt the Questing Beast in the deep forest at dusk _(between 17:00 and 21:00)_ `fight`

> **Thirty Couple of Hounds**
>
> _Boars, as the herald said, and big ones. But as the last of them falls you hear it, deep in the forest: thirty couple of hounds, questing, going away._
> **{Hero}:** Go on, then. Run. I have not seen you.

**Reward:** 1100 experience · 8 renown · myth.rhongomyniad (knight) · a great-quest drop

### The Knight with Two Swords

An island where a knight must fight all comers. Told by {hermit}, from level 15, from act 4. _Source: Malory, Le Morte d'Arthur, Book II: Balin and Balan._

> **The Knight with Two Swords**
>
> **{hermit}:** There is an island where a knight must fight all comers. It is the custom, and no one remembers who made it.
> **{Hero}:** Then why does anybody go?
> **{hermit}:** Because the last man did. I have heard worse reasons, but only from kings.
> **{hermit}:** Two brothers once killed each other there, because neither would lift his visor. Break the custom. And before the last blow, look at whom you are striking.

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
> **{priest}:** The silver cup and the paten, gone in the night! And the poor-box, which will disappoint them.
> **{Hero}:** What was in the poor-box?
> **{priest}:** A button. We have all been wondering whose it is.
> **{priest}:** Two men with a sack were seen wading the ford at dusk. If we do not catch them, the whole hundred pays. Follow them!

1. Run the church thieves down at the ford `fight`
2. Bring the altar plate back to {priest} `talk`

> **At the Ford**
>
> _The thieves made their stand in the reeds of the ford, the sack between them. The cup is dented. The paten is not._
> **{Hero}:** Why the church? There is a rich man in every street.
> **The Elder Thief:** The rich man has a dog.

> **The Plate Restored**
>
> **{priest}:** Bless you. The hundred will not pay twice for the same cup, and I will not have to say Mass out of a wooden bowl.
> **{Hero}:** One of them had a button missing.
> **{priest}:** Did he? Did he really? Then he had put something in. Oh, dear. That does make it more difficult.
> **{priest}:** I shall mention your name at the altar. God hears; so, more usefully, does your lord.

**Reward:** 30d · 220 experience · 5 renown · a quest drop

### The Judgement of God

A widow of {seat} needs a champion. Told by {priest}, from level 6 (knighted), until rivalFallen. _Source: Trial by combat in English law, from 1066._

> **The Judgement of God**
>
> **{priest}:** A widow is accused of moving a boundary stone, by a man of {rivalSeat} who wants her field. He demands trial by combat.
> **{Hero}:** Did she move it?
> **{priest}:** It is the size of an ox. She is the size of a hen.
> **{priest}:** She is sixty and has a bad hip. The law allows her a champion. His is already on the green. Will you stand for her?
> **The Widow:** I shall not ask you, sir. I have only come to stand here. But if you do it, stand to his left. He has a stiff neck. I watched him eat.

1. Fight {rival}'s champion on the green of {seat} `duel`
2. Tell {lord} the verdict `talk`

> **The Verdict**
>
> _The champion yields with your blade at his throat. The crowd on the green roars and the widow weeps._
> _Whether God gave the verdict or your {arm} did, the boundary stone stays where it is._
> **The Widow:** There is a pie. I made it this morning, before I knew. I thought that somebody would be hungry, whichever way it went.

> **Mark It**
>
> **{lord}:** {rival} sends hired champions to steal widows' fields. Mark that, Sir {hero}. A man who will do that will do anything.
> **{Hero}:** It was only one field, my lord.
> **{lord}:** It is always only one field. That is how one eats a country.

**Reward:** 80d · 400 experience · 12 renown

### The Honourable Pass

A knight holds the bridge on the pilgrims' road against all comers. Told by the herald, from level 7 (knighted). _Source: Suero de Quiñones and the Paso Honroso, 1434._

> **The Honourable Pass**
>
> **the herald:** Hear the challenge! A knight holds the bridge on the pilgrims' road, and nobody crosses without breaking a lance or leaving a glove.
> **{Hero}:** Ought not somebody to tell her?
> **the herald:** We have discussed it. It was felt that it would spoil it.
> **the herald:** It is for a lady. She has not been told. Two bouts, sir knight: win both, and the pass is yours.

1. Break lances on the bridge: the first bout `duel`
2. The second bout, against the keeper of the pass `duel`

> **The Pass Is Won**
>
> _The second knight yields on the planks of the bridge, and the heralds cry your name to the pilgrims on the road._
> **{Hero}:** And the lady?
> **the herald:** She crossed by it this morning, with a basket. She asked whether there had been an accident.
> **the herald:** The keeper of the pass leaves his glove on the parapet, and his collar with it. He says it is lighter to lose than to wear.

**Reward:** 90d · 550 experience · 14 renown · a great-quest drop

### The Green Knight

A stranger in green asks a game of the season. Told by {priest}, from level 8 (knighted). _Source: Sir Gawain and the Green Knight (late 14th century)._

> **The Green Knight**
>
> _The feast is half eaten when a knight rides into the hall. His horse is green. So is his beard, and so is the rest of him._
> **The Green Knight:** A game. One of you strikes me a blow with this axe, and when the season turns I return it.
> **{Hero}:** And if the blow is a good one?
> **The Green Knight:** Oh, I do hope so. It is so dull when they tickle.
> _Everybody studies the tablecloth. {lord} studies you._
> **{Hero}:** I will play.
> _Your blow takes his head clean off. The body walks over and picks it up by the hair, and the head opens its eyes._
> **{lord}:** You might have hit him gently. No. I suppose that I should have done the same. Eat something. Somebody has to finish the goose.
> **The Green Knight:** The Green Chapel, Sir {hero}. Do not make me come looking for you.

1. Wait for the season to turn (2 days) `wait`
2. On the road: the lady's gift `choice`
3. Seek the Green Chapel and keep your bargain `duel`

> **The Green Girdle**
>
> _On the road you lodge at a castle whose lord is out hunting. In the morning his lady comes to you with a gift: a girdle of green silk worked with gold._
> **{Hero}:** Lady, I am on my way to have my head cut off. I am not sure that I am good company.
> **The Lady of the Castle:** On the contrary. It is so restful, to meet a man who has no plans.
> **The Lady of the Castle:** Whoever wears this cannot be slain by any blow. Take it. Tell no one; least of all my husband.
> - **Choice: Take the girdle, and keep it secret**
>   _You knot it under your surcoat. It is very light. It does not feel like cheating, quite._
> - **Choice: Refuse it: you will face the axe as you are**
>   **The Lady of the Castle:** Then you are either very brave or very foolish. My husband will be pleased with you either way.

> **The Green Chapel** _(if girdle.refuse)_
>
> **The Green Knight:** Enough. You have paid your blow. And you refused my wife's girdle: oh yes, I sent her.
> **{Hero}:** You sent her?
> **The Green Knight:** It was her idea. Most of the good ones are.
> **The Green Knight:** I have tested many knights. You are the truest of them. Take this instead.
> _He laughs, and goes back into the hill as if it were a door._

> **The Green Chapel**
>
> **The Green Knight:** Enough. You have paid your blow, and you wore the girdle my wife gave you. I sent her to test you.
> **{Hero}:** I am ashamed of it.
> **The Green Knight:** Good. I was only going to nick your neck. That will have hurt a great deal more.
> **The Green Knight:** You loved your life a little too well to be honest about it. That is a small fault in a knight. Keep the girdle, and let it remind you.
> _He laughs, and goes back into the hill as if it were a door._

**Reward:** 600 experience · 20 renown · myth.galatine (knight), legend.bow_of_the_grey_goose (archer), legend.cloak_of_eustace_the_monk (thief)

### The King of Boars

A holy man of {abbey} has a tale of a round table, and it begins with a boar. Told by {hermit}, from level 10 (knighted). _Source: Culhwch and Olwen: Arthur hunts the boar Twrch Trwyth._

> **The Hermit**
>
> **{hermit}:** You have the look of a man who has heard of the Round Table and does not believe in it.
> **{Hero}:** I have been hungry on too many roads to believe in a table.
> **{hermit}:** That is a very good answer. I must remember it.
> **{hermit}:** It stands at {court}. One seat is always empty: the wrong man dies in it, and the right one finds his name there in gold.
> **{hermit}:** Three things first. Kill the king of boars, take a sword from the Lady of the Lake, and come out of the Chapel Perilous alive.
> **{Hero}:** And then?
> **{hermit}:** Then go to {court}, sit down, and find out.

1. Hunt Twrch Trwyth, the king of boars, and his young in the forest `fight`

> **The King of Boars**
>
> _In the old Welsh tale, Arthur hunted the boar Twrch Trwyth from Ireland across all Wales to the Severn, to take the comb and shears that lay between its ears._
> **{Hero}:** He was tired. I think that he had been waiting for somebody to get it over with.
> _Your boar has no comb between its ears, only an old spear-head grown over with bristle. You take its tusks for the hermit, and something else, carved bone, tangled in its mane._

**Reward:** 900 experience · 12 renown · myth.horn_of_bran_galed (any) · flag `twrch`

### The Lady of the Lake

Go to the water at dusk or dawn. Told by {hermit}, from level 10 (twrch), after "The King of Boars". _Source: Malory, Le Morte d'Arthur, Book I: the sword from the lake._

> **The Water at Dusk**
>
> **{hermit}:** The boar's tusks, and the king's comb. Good. That is the hunt done. Now you must be given something, and that is harder than taking it.
> **{Hero}:** What does she want for it?
> **{hermit}:** She lends. She does not sell. It is a distinction that has escaped a great many kings.
> **{hermit}:** Go to the shore of the mere between dusk and dawn, and wait. If she comes, do not talk. You are not at your best when you talk.

1. Go to the shore of the mere between dusk and dawn _(between 18:00 and 7:00)_ `reach`

> **The Lady of the Lake**
>
> _Mist lies on the water. Out in the middle the surface stirs, and an arm rises from it, clothed in white samite._
> _In its hand is a weapon. You wade out, though the water is cold enough to stop your heart, and take it. The arm sinks without a ripple._
> **{Hero}:** Why me?
> **The Lady of the Lake:** You waited, and you did not talk. I can tell that it was difficult for you.
> **The Lady of the Lake:** Take it, and use it well. When you can use it no longer, give it back to the water.

**Reward:** 900 experience · myth.excalibur (knight), myth.quiver_of_avalon (archer), myth.carnwennan (thief) · flag `lady`

### The Chapel Perilous

Come out of the Chapel Perilous alive. Told by {hermit}, from level 13 (lady), after "The Lady of the Lake". _Source: Malory, Book VI: Lancelot in the Chapel Perilous._

> **The Third Thing**
>
> **{hermit}:** A sword from the water. Then there is only the chapel left. Black knights keep it, and what they keep it from I have never been able to learn.
> **{Hero}:** And if they do not let me by?
> **{hermit}:** Then you will be in very good company. It is a full churchyard.

1. Fight your way into {site}, the Chapel Perilous `clear`

> **The Chapel Perilous**
>
> _In the old book, Lancelot found a chapel guarded by thirty knights in black, who gave way before him; inside, a dead knight lay under a silk cloth._
> _Here the black knights did not give way. You had to cut a road through them. In the chapel there is only cold ash on the altar, and a smell of old blood._
> **{Hero}:** Is that all? Ash?
> _Nobody answers. You had not really thought that they would. But you stay for a while, and sweep the altar with your sleeve, before you go._

**Reward:** 1400 experience · 20 renown · flag `perilous`

### The Siege Perilous

One seat at the table is always empty. Told by {hermit}, from level 13 (perilous), after "The Chapel Perilous". _Source: The Siege Perilous of the Round Table (Robert de Boron, c. 1200)._

> **An Empty Seat**
>
> **{hermit}:** The boar, the lake and the chapel. There is a hall at {court} with a round table in it that nobody has sat at for a hundred years. Go in and look at the seats.
> **{Hero}:** Only look?
> **{hermit}:** You will find that you want to sit down. Everybody does. It is only that most of them have been wrong.

1. Find the hall of the round table at {court} `reach`

> **The Siege Perilous**
>
> _The hall is locked, and the key is in the lock. The table fills half of it: oak, painted in segments like a wheel, with a name in gold on every seat. One seat is blank._
> **{Hero}:** Kay. Bors. Gareth. I had thought that somebody made them up.
> _You sit down in it. Nothing happens. Then letters of gold rise in the wood under your hand, one at a time, and spell your name._
> **A Voice at the Door:** There you are. We had begun to think that nobody would dare to look.
> **{Hero}:** Who are you?
> **A Voice at the Door:** Somebody who dusts. You have no idea how long it takes to dust a table that size.

**Reward:** 2000 experience · 30 renown · 2 skill points · myth.shield_of_galahad (knight), myth.failnaught (archer), myth.mantle_of_arthur (thief) · flag `roundTable`

### Camlann

A usurper claims {rivalSeat} by blood. Told by the herald, from level 14 (rivalFallen), after "The Black Shields". _Source: The Annales Cambriae: the strife of Camlann, in which Arthur and Medraut fell._

> **The Usurper**
>
> **the herald:** Lord, a kinsman of {rival}'s has gathered every man that lost a farm to you, and named himself lord of {rivalSeat}.
> **{Hero}:** Has he a claim?
> **the herald:** His mother was a cousin. But it is not the mother that they follow, lord. It is the farms. I am sorry. You did ask.
> **the herald:** They are camped on a field by the river, and he has had a banner made. He seems quite serious.

1. Meet the usurper's host on the field by the river _(with Maud)_ `fight`
2. Fight the usurper `duel`
3. Tell {lord} of the field `talk`

> **The Field**
>
> _The first rush breaks on your shields. Behind it, on a black horse, the usurper waits with his sword drawn and his visor down._
> **Maud:** He has put all of his farmers in the front. I will shoot over them, if you will only get to him quickly.

> **The Sword of Peace**
>
> _The usurper goes down at last and does not rise. His sword is a strange old blade with a golden hilt, the kind that hangs in a treasury and is carried in processions._
> **{Hero}:** Tell the others that they can go home. Tell them that they have still got one.
> _In the old romance Mordred stole such a sword, Clarent, the sword of peace, and killed his king with it. Not this time._

> **After Camlann**
>
> **{lord}:** Arthur fell at Camlann and was carried to Avalon. You walked off your field. That is the better story.
> **{Hero}:** I gave the farms back, my lord.
> **{lord}:** I heard. It will cost you a great deal, and you will be glad of it when you are my age, which is a thing that I cannot say about most of what I bought.
> **{lord}:** No one will dispute {rivalSeat} with you now. Look higher.

**Reward:** 2400 experience · 30 renown · a great-quest drop

### The Fisher King

A wounded king fishes by a river far away. Told by {hermit}, from level 15 (roundTable), after "The Siege Perilous". _Source: Chrétien de Troyes, Perceval, the Story of the Grail (c. 1190)._

> **One Question**
>
> **{hermit}:** You have sat at the table, so I may tell you this. Far from here a king with a wound fishes in a river, because it is the only thing he can do. His land is as sick as he is.
> **{Hero}:** Why does nobody help him?
> **{hermit}:** Everybody is very sorry for him. They bow, and they say nothing, and they go home. It is what good manners are for.
> **{hermit}:** You will see something pass through his hall. When you do, ask about it. Perceval did not, and he was sorry for the rest of his life.

1. Seek the Fisher King's hall by the river, far from {seat} `reach`
2. In the Fisher King's hall `choice`

> **The Fisher King**
>
> _A crippled king sits fishing by the river, because fishing is the only thing his wound allows him. He takes you up to his hall._
> _A procession passes through the hall: a lance that bleeds from its point, a silver dish, and a maiden carrying a cup that shines brighter than all the candles._
> _Nobody at the tables says a word about it. They are looking at their plates. The king is looking at you._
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
> **{Hero}:** She said that I might keep it for as long as I had a use for it.
> **{hermit}:** Yes. I wonder whether you will agree with each other, about how long that is.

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
