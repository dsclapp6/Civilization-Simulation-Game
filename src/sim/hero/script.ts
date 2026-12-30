// The story of a hero run (docs/STORY.md): "From Spear to Crown". A trainee with a borrowed spear works his lord's land, stands
// against wolves and then against robbers, goes to the king's city with his lord's plea, is knighted there, rides in his lord's
// wars, raises a banner of his own and in the end takes the crown from the king who kept the war alive. Six acts and an epilogue
// of main chapters, all one plot; and side quests from the Matter of Britain, English and Welsh folklore and the real Middle Ages,
// set in the open world around the tasks of the hero pass (missions, the lord's wars, tavern sellswords, the townsfolk's troubles).
//
// Pure data: no imports but types, so tools/storydoc.mjs can read it with node and print the whole script. The engine is
// story.ts. Text is templated: {hero} (first name), {Hero} ("Sir" once knighted), {lord}, {seat}, {captain}, {priest},
// {hermit}, {abbey}, {rival}, {rivalSeat}, {king}, {court}, {dest}, {town}, {held}, {heldList}, {city}, {site}.
import type { GearSlot, HeroClass } from './types';

/** People the story is told through, bound to real people of the world when the story begins (story.ts castOf). */
export type Role = 'lord' | 'captain' | 'priest' | 'hermit' | 'rival' | 'king' | 'smith' | 'shepherd' | 'tavern' | 'merchant' | 'herald' | 'lady' | Band;
/** The companions the tale makes itself: they stand about the green of the seat, and go with the hero on the steps that name them. */
export type Band = 'perrin' | 'maud' | 'cuddy';
/** Places in the wild found for the story (story.ts spots). */
export type SpotId = 'den' | 'green' | 'chapel' | 'boar' | 'lake' | 'stone' | 'barrow' | 'moor' | 'herne' | 'glen' | 'relic' | 'road' | 'robin' | 'tourney' | 'ambush' | 'lane' | 'well' | 'fisher'
  | 'beacon' | 'ford' | 'bridge' | 'raid' | 'field' | 'fountain' | 'isle' | 'beast' | 'wash' | 'commons' | 'fen'
  | 'fold' | 'barley' | 'chase' | 'ditch' | 'lists' | 'kingswood' | 'kingsway' | 'hostfield' | 'crossing';
/** Settlements the story names. */
/** `drain`: the nearest walled city of others with a sewer under its wall (and, where there is one, a dungeon). */
export type PlaceId = 'dest' | 'town' | 'abbey' | 'court' | 'rivalSeat' | 'city' | 'held' | 'seat' | 'shields' | 'drain' | 'prize';

/** `by`: how it goes when the hero is of that calling (an archer was never asked to cross staves). */
export interface Line { who: Role | 'narrator' | 'you' | string; text: string; by?: Partial<Record<HeroClass, string>> }
export interface Choice { id: string; text: string; reply?: Line[] }
export interface Scene { id: string; title: string; lines: Line[]; choices?: Choice[] }
/** A scene that depends on a choice made before ("girdle.take"), the first that matches; the last is the default. */
export type SceneRef = string | Array<{ flag?: string; scene: string }>;

export interface FoeSpec {
  career: 'knight' | 'man_at_arms' | 'archer' | 'outlaw' | 'soldier';
  n: number;
  /** Levels above (or below) the hero's. */
  lvl: number;
  /** Outlaws with a bow (one in three if not every one). */
  bow?: boolean;
  /** A named foe: his first name and byname ("Bertilak", "the Green Knight"). */
  first?: string;
  byname?: string;
}

interface StepBase {
  /** The objective line in the journal. */
  text: string;
  /** How it is done, when that is not obvious (the card shows it under the line). */
  hint?: string;
  /** The companions who go with the hero on this step (a talk or a choice without a word about it keeps those of the step before). */
  band?: Band[];
  /** Shown when the step is done. */
  scene?: SceneRef;
  /** What is put into his hands when the step is done: a piece by class (at his own level), goods into the bag, a horse of at least this kind (mounts.ts). */
  gain?: { items?: Partial<Record<HeroClass | 'any', string>>; /** A plain weapon of another calling, beside it. */ side?: Partial<Record<HeroClass, string>>; goods?: Record<string, number>; horse?: number; pence?: number; /** The lord is dead by his hand, and what was his is the hero's (usurp.ts). */ highSeat?: boolean };
  /** Only when a choice was made ("robin.fight"), or not made (`not`). */
  when?: { flag: string; not?: boolean };
  /** How the step goes for a hero of that calling: what is written here takes the place of the step's own (story.ts stepsFor). */
  by?: Partial<Record<HeroClass, Step | { text?: string; hint?: string; warn?: string; label?: string }>>;
}
export type Step = StepBase & (
  /** `at`: where he waits (a companion; else the green of the seat). `give`: what is handed over. */
  | { k: 'talk'; who: Role; label: string; at?: SpotId; give?: { goods: string[]; n: number } }
  /** `inside`: well within the walls, not only before them. `wreck`: a wagon lies there with its wheels in the air. */
  | { k: 'reach'; at: SpotId | PlaceId; hours?: [number, number]; pay?: number; inside?: boolean; wreck?: boolean }
  /** So many jobs done (action ids by their beginning), on the lord's strips or anywhere else there is work. */
  | { k: 'work'; n: number; acts: string[] }
  /** So much of a good in the bag; `hunt`: and from a wild beast killed since. */
  | { k: 'bring'; goods: string[]; n: number; hunt?: boolean }
  /** A carriage from there with knights about it, met on the road and robbed. */
  | { k: 'carriage'; from: PlaceId; label: string }
  | { k: 'fight'; at: SpotId; foes?: FoeSpec[]; beasts?: { kind: 'wolf' | 'boar'; n: number }; faction: string; warn: string; hours?: [number, number]; /** Men of the hero's side who wait there. */ allies?: FoeSpec[] }
  /** Set upon by far more than he can beat, and carried off to a dungeon of {rival}'s, whatever he does (docs/INTERIORS.md §Taken). */
  | { k: 'taken'; at: SpotId; foes: FoeSpec[]; warn: string }
  /** Out of that dungeon, on his own feet and with his arms. */
  | { k: 'escape' }
  /** `who`: against someone of the tale. `friendly`: a bout, not a killing; both are whole again after it. */
  | { k: 'duel'; at: SpotId; foe?: FoeSpec; who?: Role; warn: string; friendly?: boolean }
  /** A shooting match at straw targets (butts.ts), against someone of the tale (`who`) or a man raised for it: `arrows` each from `dist` metres,
   *  and how far from the middle his go by and large (`aim`, m). */
  | { k: 'shoot'; at: SpotId; foe?: FoeSpec; who?: Role; warn: string; arrows: number; dist: number; aim: number }
  | { k: 'clear'; site: 'camp' | 'cache' }
  | { k: 'march'; n: number }
  | { k: 'retinue'; n: number }
  | { k: 'level'; n: number }
  | { k: 'wait'; days: number }
  | { k: 'vigil'; label: string; hours: [number, number]; seconds: number; at?: PlaceId }
  | { k: 'choice'; scene: string }
  | { k: 'found' }
  /** Something better than training gear worn in the slot; `made`: and made in that place. */
  | { k: 'wear'; slot: GearSlot; made?: PlaceId }
  /** The birds (post.ts): a letter sent to his lord with one, or the answer in his hand and read. */
  | { k: 'post'; how: 'send' | 'read' }
  /** Up on a horse. */
  | { k: 'mount' }
  /** A horse of at least this kind of his own (mounts.ts). */
  | { k: 'horse'; tier: number }
  /** So many treaties with other places (treaties.ts). */
  | { k: 'treaty'; n: number }
  /** The war map (marshal.ts): hosts called out, or sent somewhere. */
  | { k: 'command'; what: 'call' | 'send'; n: number }
  | { k: 'own'; target: 'rivalSeat' | 'city' | 'court' }
  /** Under the ground (below.ts): in by the drain of {drain} and up on the inside of its wall; or somebody let out of a cell, there or anywhere. */
  | { k: 'under'; how: 'drain' | 'free'; at?: 'drain' }
  /** The first city taken for his lord, from under its floor (stroke.ts). */
  | { k: 'stroke'; at: 'prize' }
  /** So many errands done for the noble houses of a city (wilds/nobles.ts), in that place. */
  | { k: 'favour'; at: PlaceId; n: number }
);

export interface Reward {
  pence?: number;
  xp?: number;
  renown?: number;
  /** Skill points. */
  points?: number;
  /** A named piece by class ('any' for all); if it is already found, a great-task piece instead. */
  items?: Partial<Record<HeroClass | 'any', string>>;
  loot?: 'quest' | 'great-quest';
  flag?: string;
  /** Wayland's gift: the weapon in hand gains levels (to the hero's level + 3 at most). */
  sharpen?: number;
  /** A horse in the hero's own name. */
  horse?: boolean;
  /** The crown of the king's realm. */
  crown?: boolean;
  /** What a place thinks of him afterwards. */
  standing?: { at: PlaceId; by: number; why: string };
}

export interface Chapter {
  id: string;
  act: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  title: string;
  blurb: string;
  steps: Step[];
  reward: Reward;
  /** Rewards for a choice made in the chapter (flag → reward), on top of `reward`. */
  choiceRewards?: Record<string, Reward>;
  /** Shown when the chapter is done. */
  end?: SceneRef;
}

export interface SideQuest {
  id: string;
  title: string;
  blurb: string;
  /** Who asks it (E on them: the tale is told, the quest taken). */
  giver: Role;
  /** `until`: not after this flag. `after`: what the flag stands for, for the journal. */
  gate: { level: number; act?: number; flag?: string; until?: string; after?: string };
  offer: string;
  steps: Step[];
  reward: Reward;
  choiceRewards?: Record<string, Reward>;
  end?: SceneRef;
  /** Where the tale comes from (the journal shows it). */
  source: string;
}

export const ACTS: Record<number, { title: string; blurb: string }> = {
  1: { title: 'Act I: The Yard', blurb: 'A trainee with a borrowed spear.' },
  2: { title: 'Act II: The Road', blurb: 'Nothing comes through any more, and somebody wants it so.' },
  3: { title: 'Act III: The Embassy', blurb: 'To the king, to ask for justice.' },
  4: { title: 'Act IV: The March', blurb: 'Your lord goes to war, and you ride at his side.' },
  5: { title: 'Act V: The Banner', blurb: 'Land of your own, and a name to march under.' },
  6: { title: 'Act VI: The Crown', blurb: 'One question, and a host behind it.' },
  7: { title: 'Epilogue: The Yard', blurb: 'Spring again.' },
};

export const STORY_TITLE = 'From Spear to Crown';

// ---------------------------------------------------------------------------------------------
// Scenes
// ---------------------------------------------------------------------------------------------

const SCENE_LIST: Scene[] = [
  // ---- Act I: The Yard ----
  { id: 'yardFirst', title: 'The Yard', lines: [
    { who: 'narrator', text: 'Spring. Four of you stand in the mud of the yard at {seat}: two farm boys, a fletcher\'s daughter, and you, with a borrowed spear that is a good deal taller than you would like.' },
    { who: 'you', text: 'I walked two days to get here, captain. My mother thinks that I am already a knight.' },
    { who: 'captain', text: 'Then write to her slowly.' },
    { who: 'captain', text: 'I am {captain}. You are not soldiers. You are four mouths the kitchen did not ask for. Lean those spears on the wall before somebody loses an eye. Here you begin with wood.' },
    { who: 'narrator', text: 'He puts {wood} in your hand. It has belonged to a great many people, and none of them were gentle with it.' },
    { who: 'Maud', text: 'I am Maud. I make arrows. If you borrow one, you bring it back, and you wipe it first.' },
    { who: 'Perrin', text: 'He says that every year. My cousin was a mouth for two winters. Now he has a horse.' },
    { who: 'Old Cuddy', text: 'Your cousin has a horse because the man in front of him had an arrow. Stand up straight, lad.' },
    { who: 'Old Cuddy', text: 'And I am Cuddy. I had two eyes when I started, so take that as advice. Watch the shoulders, not the hands. The hands tell lies.' },
    { who: 'captain', text: '{hero}, Perrin. On the green. Whoever sits down first scours the other one\'s mail for a month.', by: { archer: '{hero}, Perrin. There is straw set up in the open. Five arrows each, and the worse shot scours the other one\'s mail for a month. Mind the geese.' } },
    { who: 'captain', text: 'Nobody dies in my yard. It makes a mess and I have to write it down. Get up when you are knocked over, say well struck, and do it again. That is the whole of the art. The rest is weather.' },
  ] },
  { id: 'yardBout', title: 'Wood', lines: [
    { who: 'narrator', text: 'Perrin sits in the grass and laughs until he has to hold his ribs. He is the first friend you make at {seat}.', by: { archer: 'Perrin looks at your straw, and then at his own. Then he sits down in the grass and laughs until he has to hold his ribs. He is the first friend you make at {seat}.' } },
    { who: 'you', text: 'You let me win.' },
    { who: 'Perrin', text: 'I did not! Do I look like a man who scours mail for pleasure?' },
    { who: 'Perrin', text: 'A month of scouring mail. Listen. Whichever of us gets on in the world first, he pulls the other one up after him. Agreed?' },
    { who: 'you', text: 'Agreed.' },
    { who: 'captain', text: 'You have a pair of arms, {hero}, and now and then they do what you tell them. I have started with less. Go and see {smith} before I change my mind.' },
    { who: 'Old Cuddy', text: 'I have one eye, and I saw that. I have seen it before, too.' },
    { who: 'you', text: 'Seen it before? What happened to them?' },
    { who: 'Old Cuddy', text: 'One of them did very well. Ask me another day.' },
  ] },
  { id: 'armoury', title: 'The Armory', lines: [
    { who: 'smith', text: 'So you are the one who sat Perrin down. The captain says you may have steel. He says it as if it were his.', by: { archer: 'So you are the one who out-shot Perrin. The captain says you may have a bow with some life left in it. He says it as if it were his.' } },
    { who: 'you', text: 'He said it to you as well?' },
    { who: 'smith', text: 'He says it every spring. Then he comes round after dark and asks me whether the new ones have been fed. You did not hear that from me.' },
    { who: 'narrator', text: '{smith} goes along the rack with a finger, past the good ones, past the fair ones, and stops at the end.' },
    { who: 'smith', text: 'This. It is plain, it is straight, and it has never belonged to anybody important. Bring it back when it is dull and I will put the edge on again. Bring it back in two pieces and I will put you on again.', by: { archer: 'This. It is plain, it is straight, and it has never belonged to anybody important. Keep the string dry and it will do as it is told. Bring it back in two pieces and I will string you in its place.' } },
    { who: 'you', text: 'What do I owe you?' },
    { who: 'smith', text: 'Nothing, today. {lord} pays for the first. After that I am a poor man with a hungry forge: two hundred coins for a plain sword, forty for a spear, and a loaf is still three. So you see what a sword is worth. It is worth seventy dinners.' },
    { who: 'smith', text: 'And take this one as well. It is not your trade and you will never be good with it. But the day will come when what you do well is no use, and you will be glad of something you do badly. Tab puts either in your hand.' },
    { who: 'smith', text: 'Village work, mind. I make an honest blade. If you ever want a great one you must go to the cities. Each of them is proud of something. They say a shield of {shieldCity} has never been split by one man in one day.' },
    { who: 'smith', text: 'One more thing. The better it is, and the fewer there are of it, the more they will ask. If a man offers you a famous blade cheap, look at the hilt, and then look behind you.' },
  ] },
  { id: 'dapple', title: 'Old Dapple', lines: [
    { who: 'captain', text: 'Better noise than the wood made. Now, about that horse of yours.', by: { archer: 'Better voice than the old one. Now, about that horse of yours.' } },
    { who: 'narrator', text: 'She is grey, wide and asleep. She pulled the plough for eleven years, then stopped, and nobody has changed her mind since.' },
    { who: 'you', text: 'Does she bite?' },
    { who: 'captain', text: 'That would mean waking up.' },
    { who: 'captain', text: 'Nobody else would have her, so she is yours. I have written it down.' },
    { who: 'captain', text: 'Hang your bags on her. She will carry your tent, your bread and your bad decisions, and she will eat grass wherever you leave her. Whistle, and she comes. Not fast. But she comes.' },
    { who: 'Perrin', text: 'My cousin\'s horse is faster.' },
    { who: 'Old Cuddy', text: 'Your cousin\'s horse is not here.' },
    { who: 'narrator', text: 'The mare opens one eye, looks you over from your boots to your hair, and shuts it again. It is not a refusal.' },
  ] },
  { id: 'tavernFirst', title: 'The Bench by the Fire', lines: [
    { who: 'tavern', text: 'New blade? Sit. Everybody sits there in the end, and most of them owe me for it.' },
    { who: 'you', text: 'The captain sent me to learn something.' },
    { who: 'tavern', text: 'Did he? He sat there himself once, thinner than you, with a face like a wet Sunday. He burned his supper, too.' },
    { who: 'tavern', text: 'Here: raw meat and firewood. Eat it raw and be sorry all night, or make a fire and be a cook.' },
    { who: 'tavern', text: 'What you have cooked goes in your bag, and it keeps for days. A hot dinner is worth two cold ones. And drink. Every stream in the country is free, and I say that as a woman who sells ale.' },
    { who: 'tavern', text: 'That is the last meat you get for nothing. The next has legs.' },
    { who: 'tavern', text: 'If you run short on the road, look for a stall. There is hardly a village now without bread and water and clean linen for a cut. A few coins, that is all. Do not be proud about it. Proud men come in here feet first.' },
  ] },
  { id: 'tavernFed', title: 'A Cook of Sorts', lines: [
    { who: 'tavern', text: 'Black on one side, red on the other. I have been paid for worse.' },
    { who: 'you', text: 'It was hot. I counted that as a victory.' },
    { who: 'tavern', text: 'So did the captain, in his day.' },
    { who: 'tavern', text: 'Now those two birds in your cage. Tell your lord you are alive: it saves him asking me.' },
    { who: 'tavern', text: 'Hot food mends you. Honest folk by the road will share their fire. The other kind ask what is in your purse first.' },
    { who: 'tavern', text: 'You have a kind face, so I will tell you how the world goes. A labourer makes sixteen coins on a good day. If somebody offers you two hundred for an easy morning, it is not going to be an easy morning.' },
  ] },
  { id: 'acresGive', title: 'The Lord\'s Acres', lines: [
    { who: 'lord', text: 'The new one. Good. I have thirty men, two hundred acres, and a cook I am afraid of.' },
    { who: 'you', text: 'I came to learn the sword, my lord.' },
    { who: 'lord', text: 'And you will. But I have seen a great many men who could cut a field to pieces, and very few who could grow one. You will do the harder thing first.' },
    { who: 'lord', text: 'Three jobs on my land, then a hood of berries for her. Do not come back without the berries.' },
    { who: 'captain', text: 'Say yes, my lord.' },
    { who: 'you', text: 'Yes, my lord.' },
  ] },
  { id: 'acresDone', title: 'Blisters', lines: [
    { who: 'captain', text: 'Blisters. Goose fat on them, and do not let Maud see you cry.' },
    { who: 'you', text: 'I have not cried.' },
    { who: 'Maud', text: 'Too late. He still did better than Perrin. Perrin told the ox a story.' },
    { who: 'captain', text: 'Now when somebody burns a field, you will know what he burned.' },
    { who: 'you', text: 'Is that why he sends us all out there?' },
    { who: 'captain', text: 'He does it because the weeds do not pull themselves. But he picks who goes. I noticed that after about ten years.' },
  ] },
  { id: 'huntAsk', title: 'Meat for the Hall', lines: [
    { who: 'Maud', text: 'The cook has turnips. Only turnips. She has started talking to them.' },
    { who: 'you', text: 'And what do they say?' },
    { who: 'Maud', text: 'That they would like some company.' },
    { who: 'Maud', text: 'Deer in the wood, boar under the oaks. Go slowly: run at a deer and you learn how fast a deer is. And no cows. They all have names.' },
    { who: 'Maud', text: 'I will come along and lend you a hand with this one. Only this one, mind: I have forty shafts to fletch by Sunday. You do the walking, and I will tell you what you are doing wrong.' },
  ] },
  { id: 'huntDone', title: 'Forty Fed', lines: [
    { who: 'narrator', text: 'The hall eats as if it were Christmas. {lord} sends a jug down from the high table. It reaches you empty, but it is the thought.' },
    { who: 'Maud', text: 'That was not bad. You breathe like a bellows, but that was not bad. I am back to my feathers now. Shout if you need me, and I will see whether I hear it.' },
    { who: 'captain', text: 'Forty fed, and both hands still on you. Tomorrow we try the other end of that spear.' },
    { who: 'you', text: 'The other end of the spear?' },
    { who: 'captain', text: 'So far you have only met things that run away.' },
  ] },
  { id: 'foldAsk', title: 'Wolves at the Fold', lines: [
    { who: 'shepherd', text: 'Six ewes in a fortnight. Then the old ram, and he fought them.' },
    { who: 'you', text: 'Was he a good ram?' },
    { who: 'shepherd', text: 'He was a terrible ram. He put me in the pond twice. I miss him every morning.' },
    { who: 'shepherd', text: 'Two wolves, up in the wood. I can count higher than two, so that is the good news.' },
    { who: 'Perrin', text: 'Two wolves, three of us. One each, and one to carry the purse.' },
    { who: 'you', text: 'Three of us? You are coming?' },
    { who: 'Perrin', text: 'Let me lend you a hand. The captain said I might, as long as I am back to scour that mail by evening. Your mail. I have not forgotten.' },
    { who: 'Maud', text: 'And I am coming to see that somebody hits something. Up to the wood and home again. After that you are on your own feet, like everybody else.' },
    { who: 'shepherd', text: 'They do not run from people any more. They come straight at you, low and quiet, and there is always one that you have not seen.' },
  ] },
  { id: 'wolvesDone', title: 'Two Pelts', lines: [
    { who: 'lord', text: 'Two pelts. My grandfather would have talked of nothing else. We buried him in his.' },
    { who: 'you', text: 'There are more of them, my lord. We heard them, further up.' },
    { who: 'lord', text: 'There are always more of them. One does what one can reach.' },
    { who: 'narrator', text: 'The captain says nothing at all, which is the nicest thing he has said to you so far.' },
    { who: 'Perrin', text: 'That is me done, then. I have a bucket of sand and a very long evening in front of me. You were all right up there, you know. You stood in the right place.' },
    { who: 'Maud', text: 'He means that he stood behind you.' },
  ] },
  { id: 'nightAsk', title: 'The Long Night', lines: [
    { who: 'captain', text: 'You killed the bold ones. The rest came last night. The shepherd\'s boy is up a tree and has asked for his supper there.' },
    { who: 'you', text: 'Is he hurt?' },
    { who: 'captain', text: 'He is bored. It is a good sign in a boy.' },
    { who: 'captain', text: 'After dark, at the fold. Backs together, and nobody runs. Wolves cannot count, but they know running.' },
    { who: 'captain', text: 'Take Perrin, Maud and Cuddy with you. They are lent, not given: I want all three on that wall again by breakfast, and I want them the same shape.' },
    { who: 'Old Cuddy', text: 'I will come. I sleep badly, and I have had worse company than wolves.' },
    { who: 'Perrin', text: 'I will hold the lantern. No? Then I will hold the spear, and somebody else can be cheerful.' },
  ] },
  { id: 'nightDone', title: 'Before Cockcrow', lines: [
    { who: 'narrator', text: 'Dawn. Old Cuddy sits down on the wall and asks whether anybody thought to bring cheese.' },
    { who: 'Maud', text: 'I brought cheese. I am the only one of you who ever thinks.' },
    { who: 'Old Cuddy', text: 'You stood. I have seen belted knights who did not. The rest is only sharpening.' },
    { who: 'you', text: 'I was frightened the whole time.' },
    { who: 'Old Cuddy', text: 'Of course you were. So were they. That is the only fair part of it.' },
    { who: 'Perrin', text: 'I stood, too.' },
    { who: 'Old Cuddy', text: 'You did. You looked round to see who was watching, but you stood.' },
    { who: 'narrator', text: 'They go back down the hill to their own work, one after another: Maud to her feathers, Perrin to his bucket, and Cuddy to his bed. The boy is still up his tree. He says that he has got used to it.' },
  ] },
  { id: 'oath', title: 'The Oath', lines: [
    { who: 'lord', text: 'The barley is safe, the fold is safe, and the cook has smiled at me. Kneel, {hero}. Be quick, the floor is wet.' },
    { who: 'narrator', text: 'They have put down fresh rushes. It has not helped. Half the household has found something to do in the hall, and the cook is standing on a bench to see better.' },
    { who: 'lord', text: 'Will you keep my peace, hold my walls, and tell me the truth even when I am shouting?' },
    { who: 'you', text: 'I will.' },
    { who: 'lord', text: 'Say it so that the ones at the back can hear. Not for me. One day you will want to remember that there were people there.' },
    { who: 'lord', text: 'Then when you are hungry, it is my fault. People forget that half.' },
    { who: 'you', text: 'And when you are wrong, my lord?' },
    { who: 'lord', text: 'Then it is yours, to tell me so. You have just said that you would. I did wonder whether you were listening.' },
    { who: 'narrator', text: 'Perrin swears after you, and Maud after him. Old Cuddy weeps, and blames the smoke.' },
    { who: 'captain', text: 'There. That is a man of the household. He is still no use before noon, but he is ours.' },
  ] },
  // ---- Act II: The Road ----
  { id: 'carterAsk', title: 'The Carter', lines: [
    { who: 'captain', text: 'The carter is two days late from {town}. He is never late. He has a wife.' },
    { who: 'you', text: 'Perhaps he stopped somewhere.' },
    { who: 'captain', text: 'He stopped once, in the year of the flood. Otherwise you could set the church bell by him.' },
    { who: 'captain', text: 'Take Perrin and Cuddy, and find out why.' },
    { who: 'Perrin', text: 'Let me lend you a hand. I like a walk, and I am tired of the inside of this wall.' },
    { who: 'Old Cuddy', text: 'I will come too. I know that road. I once slept in most of it. But only to the wagon and back, captain. My feet are not what they were, and they were never much.' },
  ] },
  { id: 'carterFound', title: 'Eleven Coins', lines: [
    { who: 'narrator', text: 'The wagon lies in the ditch, wheels up. The salt is gone. The carter sits in the hedge with a broken head, guarding a wheel.' },
    { who: 'you', text: 'Who did this?' },
    { who: 'The Carter', text: 'Five of them. Polite. One held the horses\' heads so that they should not be frightened, and another one begged my pardon, and hit me.' },
    { who: 'Old Cuddy', text: 'They left his purse. Who takes the salt and leaves the purse?' },
    { who: 'Perrin', text: 'A stupid robber.' },
    { who: 'Old Cuddy', text: 'Or one who has been paid already.' },
    { who: 'narrator', text: 'You set the carter on Cuddy\'s cloak and turn the wagon over between the three of you. He will not let go of the wheel. He says that it is the only thing he has ever finished paying for.' },
    { who: 'Old Cuddy', text: 'We will see him home. You had better go on to {town}, and tell the man whose salt it was. He will take it better from somebody with a clean face.' },
  ] },
  { id: 'carterTale', title: 'The Price of Salt', lines: [
    { who: 'merchant', text: 'Eleven wagons since Candlemas. Salt has doubled, iron has doubled, and for once I am not the one growing rich on it.' },
    { who: 'you', text: 'Eleven? And nobody has said anything?' },
    { who: 'merchant', text: 'I have said it every week, to everybody. They all agree with me. It is a very lonely feeling.' },
    { who: 'merchant', text: 'The king will send men to clear the roads, they say. And a tax, to pay for the men.' },
    { who: 'Maud', text: 'So we are robbed twice, and the second time we get a receipt.' },
    { who: 'you', text: 'Who gains by it, if you do not?' },
    { who: 'merchant', text: 'Now that is the question, young man. I have been asking it since the fourth wagon. Somebody is spending money to make us poor. In my trade we would call that an investment.' },
  ] },
  { id: 'highDone', title: 'Stand and Deliver', lines: [
    { who: 'narrator', text: 'It is over quickly, and the wood is very quiet afterwards. They were poor men with good new swords.' },
    { who: 'you', text: 'Look at this. The edge has never been used.' },
    { who: 'Maud', text: 'Two hundred coins each, for a sword like that. He has no soles to his shoes, and he has two hundred coins on his belt.' },
    { who: 'Perrin', text: 'Perhaps he was saving on the shoes.' },
  ] },
  { id: 'jankin', title: 'The Boy with the Horses', lines: [
    { who: 'narrator', text: 'One is left. He is perhaps fifteen. He has dropped his knife and is trying to look like somebody who was only passing.' },
    { who: 'you', text: 'What is your name?' },
    { who: 'Jankin', text: 'Jankin, sir. It is all right if you forget it. Most people do.' },
    { who: 'Perrin', text: 'The law says hang him. There is even a tree.' },
    { who: 'Maud', text: 'The law says a great many things. The law is not standing here looking at him.' },
    { who: 'Jankin', text: 'I only hold the horses, sir. I do not even like the horses.' },
    { who: 'narrator', text: 'They have both stopped talking. They are waiting, and it comes to you slowly that they are waiting for you.' },
  ], choices: [
    { id: 'spare', text: 'Let him live: he can hold our horses now', reply: [
      { who: 'Jankin', text: 'You will not be sorry, sir. Or if you are, it will not be about the horses.' },
    ] },
    { id: 'hang', text: 'Hang him: the law is the law', reply: [
      { who: 'narrator', text: 'It takes longer than you had thought. Maud walks home in front, by herself.' },
      { who: 'Perrin', text: 'Somebody had to say it.' },
    ] },
  ] },
  { id: 'highSpared', title: 'One More Mouth', lines: [
    { who: 'captain', text: 'I sent you out for robbers, and you have brought one home.' },
    { who: 'you', text: 'He is fifteen.' },
    { who: 'captain', text: 'So was I. Nobody hanged me either, and look at the trouble it has caused.' },
    { who: 'Jankin', text: 'Former robber, sir.' },
    { who: 'captain', text: 'He eats out of your bowl. And {hero}. Well. Never mind. Go and eat, while there is some.' },
    { who: 'captain', text: 'You two, Perrin, Maud: back to the wall. You were on loan, and you are overdue.' },
  ] },
  { id: 'highHanged', title: 'Six', lines: [
    { who: 'captain', text: 'I have hanged six men. I can still tell you what every one of them said.' },
    { who: 'you', text: 'It was the law.' },
    { who: 'captain', text: 'Yes. It always was.' },
    { who: 'captain', text: 'Go and sleep, if you can.' },
    { who: 'captain', text: 'Perrin and Maud have gone back to the wall. Maud asked for the far end of it. Leave her there for a day or two.' },
  ] },
  { id: 'letterGive', title: 'The Sealed Writ', lines: [
    { who: 'lord', text: 'This goes to the reeve of {dest}, under my seal. If the seal is broken when it gets there, so are you.' },
    { who: 'you', text: 'May I ask what is in it, my lord?' },
    { who: 'lord', text: 'You may ask.' },
    { who: 'narrator', text: 'He waits for a moment, to see whether you will. He seems pleased when you do not.' },
    { who: 'captain', text: 'He wants to know who else is being robbed. Eyes open on the road, mouth shut in the alehouse.' },
    { who: 'captain', text: 'You go alone this time. A man alone is a messenger. Four men are an argument.' },
  ] },
  { id: 'letterRead', title: 'A Little Crown', lines: [
    { who: 'narrator', text: 'The reeve of {dest} reads it and swears. "Robbed? They drink here. They are the only men in the shire who pay on time."' },
    { who: 'you', text: 'And nobody asked where the money came from?' },
    { who: 'narrator', text: 'He looks at you with something like pity. "Lad," he says, "we asked them whether they wanted beds."' },
    { who: 'narrator', text: 'He shows you what they pay with: a silver coin so new that it is sharp. Under the cross somebody has struck a very small crown.' },
    { who: 'narrator', text: 'He lets you keep it. He says that he does not like having it in the house, and he wipes his fingers.' },
  ] },
  { id: 'letterBack', title: 'A Name', lines: [
    { who: 'lord', text: 'A crown for a mint mark. {rival} has a mint, and thinks well of himself. He has wanted my water meadows since I was a boy.' },
    { who: 'you', text: 'Is that enough to go on, my lord? One coin?' },
    { who: 'lord', text: 'It is enough to be angry on. For the rest we shall want more of them.' },
    { who: 'captain', text: 'Robbers kill the road, we starve, he buys the meadows cheap. It fits.' },
    { who: 'you', text: 'Skilled men, new swords, new silver. It is a great deal of money for a water meadow.' },
    { who: 'lord', text: 'You have never seen the meadow.' },
    { who: 'narrator', text: 'It is a good answer. It will be a long time before you find out that it was the wrong one.' },
  ] },
  { id: 'beaconCall', title: 'Watch and Ward', lines: [
    { who: 'captain', text: 'Riders on the road last night, and no lanterns. The beacon on the hill is yours tonight.' },
    { who: 'you', text: 'All of it? By myself?' },
    { who: 'captain', text: 'It is a pile of wood on a hill. It will not tell you to do anything difficult.' },
    { who: 'captain', text: 'See them, light it. If they see you first, fight. Nobody ever lit a beacon from his grave.' },
    { who: 'captain', text: 'Take bread, take water, and take a torch. It is a long night up there, and the wind has nothing else to do. If you want to sleep, sleep afterwards.' },
  ] },
  { id: 'beaconFire', title: 'The Beacon Burns', lines: [
    { who: 'narrator', text: 'Two were robbers. The third had a soldier\'s haircut and a soldier\'s boots, and died giving orders.' },
    { who: 'narrator', text: 'You put the torch to the barrel. Far off a light answers on the next hill, and then another beyond it.' },
    { who: 'you', text: 'I counted seven, before the hills got in the way. Seven fires. All those people awake, because of one man with a torch.' },
  ] },
  { id: 'beaconDone', title: 'A Quiet Road', lines: [
    { who: 'captain', text: 'Every door between here and the river was barred by midnight. They went home without so much as a cow.' },
    { who: 'you', text: 'One of them was no robber. He had a sergeant\'s boots.' },
    { who: 'captain', text: 'I have been to look at him. I know the cobbler. He is in {court}, and he is not cheap.' },
    { who: 'captain', text: 'That is how a war is won, {hero}. Mostly nobody sees it.' },
    { who: 'Perrin', text: 'Then how does anybody get a horse out of it?' },
    { who: 'captain', text: 'He gets one by sitting still on the one he has. Go to bed, both of you.' },
  ] },
  { id: 'campAsk', title: 'Wolf\'s Head', lines: [
    { who: 'captain', text: 'We have found where they sleep. The camp has a ditch round it. Robbers do not dig ditches. Sergeants make people dig ditches.' },
    { who: 'you', text: 'You think that they are soldiers.' },
    { who: 'captain', text: 'I think that somebody told them where to put the latrine. It is a small thing. It has kept me awake.' },
    { who: 'captain', text: 'Take all three of them. Burn it, and bring me anything worth reading.' },
    { who: 'Perrin', text: 'All three? Then let us lend you a hand properly. I will take the left, Maud takes whoever is on the roof, and Cuddy takes a seat.' },
    { who: 'Old Cuddy', text: 'I heard that. I still have the one ear.' },
    { who: 'captain', text: 'For the camp, and no further. When it burns, they come home. I am not made of people.' },
  ] },
  { id: 'campFound', title: 'Forty Coins', lines: [
    { who: 'narrator', text: 'In the biggest hut is a strongbox: forty new coins, still in the mint\'s paper. Every one has the little crown.' },
    { who: 'you', text: 'Whose hand is this, on the wrapper?' },
    { who: 'Maud', text: 'A clerk\'s. Look how small it is. Somebody sat at a desk and counted this out, forty at a time, and went home to his dinner.' },
    { who: 'Maud', text: 'Robbers who have not had to rob anybody.' },
    { who: 'Perrin', text: 'Forty. Nobody has counted them but us, you know.' },
    { who: 'Old Cuddy', text: 'The birds have, lad. And I have. But I only count as far as my friends.' },
  ] },
  { id: 'pennies', title: 'Nobody But Us', lines: [
    { who: 'narrator', text: 'Perrin says it lightly, the way he says everything. He is looking at the rolls and not at you.' },
    { who: 'Perrin', text: 'I am only saying. One roll of it is a horse. Not a good horse. But I should not have to give it back to anybody.' },
    { who: 'Maud', text: 'It is a wage for robbing carters, Perrin. Think about whose it is.' },
    { who: 'Perrin', text: 'I am thinking about whose it is not.' },
  ], choices: [
    { id: 'give', text: 'All of it goes to {lord}', reply: [
      { who: 'Perrin', text: 'Of course it does. I only said that nobody had counted.' },
    ] },
    { id: 'share', text: 'Let him have one roll: who would know?', reply: [
      { who: 'Perrin', text: 'You are a friend. I will not forget it.' },
      { who: 'narrator', text: 'Maud says nothing, and goes on saying it for two days.' },
    ] },
  ] },
  { id: 'campLord', title: 'Wages', lines: [
    { who: 'lord', text: 'Rolled, and never spent. This is not loot. It is a wage.' },
    { who: 'you', text: 'There were stakes cut for twice as many men, my lord. They were expecting friends.' },
    { who: 'captain', text: 'Then somebody is making war on us, and has been too polite to mention it.' },
    { who: 'lord', text: 'What do you say, {hero}? You have been closer to them than I have.' },
    { who: 'you', text: 'They were not hungry. I have never seen a robber before who was not hungry.' },
    { who: 'lord', text: 'No. Nor have I. Send the other three back to their beds, captain, and shut the door. I want to think, and I do not do it well in front of people.' },
  ] },
  { id: 'sealsGive', title: 'Hands and Seals', lines: [
    { who: 'lord', text: 'One man on every furlong of that road, and I should have nobody left to be robbed. So we ask the neighbours.' },
    { who: 'you', text: 'I have never made a treaty, my lord.' },
    { who: 'lord', text: 'It is quite easy. You say something pleasant about their hall. You let them talk about their father. Then you ask for one thing, and you do not fill the silence afterwards.' },
    { who: 'lord', text: 'Go to two of them with a gift, and be civil. Safe conduct first: it costs them nothing. Then a share of the tolls, which does.' },
    { who: 'captain', text: 'And keep what they pay you. One purse hires an archer, two hire a knight. That is all a great lord is, {hero}: a man with many purses.' },
    { who: 'captain', text: 'And do not admire the daughter. I lost us a very good bridge like that.' },
  ] },
  { id: 'sealsDone', title: 'Wax', lines: [
    { who: 'lord', text: 'Two seals, and nobody shouted? I once came home from a treaty with a black eye.' },
    { who: 'you', text: 'One of them asked after your eye, my lord.' },
    { who: 'lord', text: 'Did he? He has a very long memory for a man who owes me a boat.' },
    { who: 'lord', text: 'They pay by the week, for as long as you behave. Make trouble there and they burn the parchment first and ask afterwards.' },
    { who: 'lord', text: 'You did that better than I should have. I am not sure that I like it. Sit down, and have some of the good cheese.' },
  ] },
  { id: 'skerryAsk', title: 'Tom Skerry', lines: [
    { who: 'captain', text: 'The man who led that camp was out. Tom Skerry. A good sergeant once. I know, I stood next to him.' },
    { who: 'you', text: 'You served together?' },
    { who: 'captain', text: 'Two winters. He carried me out of a ditch at the end of the second one. I never found out why. I had never been pleasant to him.' },
    { who: 'captain', text: 'He is at the standing stone, and will settle it with one of us, man to man. He was always fair.', by: { archer: 'He is at the standing stone with a bow and two bales of straw, and will settle it with our best shot. He was always fair.' } },
    { who: 'Maud', text: 'He robbed eleven wagons.' },
    { who: 'captain', text: 'Very fairly, I expect.' },
    { who: 'you', text: 'And if I lose?' },
    { who: 'captain', text: 'Then he will be sorry about it, and buy you a drink if you can swallow. Mind his left. He leads with the right, and he means the left.', by: { archer: 'Then he will be sorry about it, and buy you a drink. Do not look at his straw. That is how he wins: people look at his straw.' } },
  ] },
  { id: 'skerryDown', title: 'Clean Boots', lines: [
    { who: 'Tom Skerry', text: 'Enough, lad, enough. Who taught you to go low?', by: { archer: 'Enough, lad, enough. Who taught you to wait for the wind?' } },
    { who: 'you', text: '{captain}.' },
    { who: 'Tom Skerry', text: 'He would. Well, you have earned something. You think {rival} pays us. So did I, until I met the man who brings the silver.' },
    { who: 'you', text: 'Then who does pay you?' },
    { who: 'Tom Skerry', text: 'I never asked. That should have worried me, should it not? You get to an age when you are only glad that it is Saturday.' },
    { who: 'Tom Skerry', text: 'He had clean boots. Have you seen {rivalSeat}? Nobody in {rivalSeat} has clean boots.' },
    { who: 'Tom Skerry', text: 'Tell the old man that his knee is a judgement on him. And tell him that I kept the spoon. He will know.' },
    { who: 'narrator', text: 'He limps away over the hill, and by the custom of such fights you let him go.', by: { archer: 'He unstrings his bow and walks away over the hill, and by the custom of such matches you let him go.' } },
  ] },
  { id: 'skerryLord', title: 'Somebody Who Has Seen It', lines: [
    { who: 'lord', text: 'Clean boots. A man may wash his boots.' },
    { who: 'captain', text: 'Skerry never lied to me. He robbed me once, but he was quite open about it.' },
    { who: 'you', text: 'He said to tell you that he kept the spoon.' },
    { who: 'narrator', text: 'The captain looks at the wall for a while. "Did he," he says.' },
    { who: 'lord', text: 'Then it is past thirty men. The king keeps the roads, so the king can mend them. Somebody must go to {court} and ask.' },
    { who: 'narrator', text: 'Everybody at the table looks at you. So does Perrin.' },
    { who: 'lord', text: 'And Perrin, too. To carry things.' },
    { who: 'Perrin', text: 'I shall carry them beautifully, my lord.' },
  ] },
  // ---- Act III: The Embassy ----
  { id: 'readyScene', title: 'Rules for a City', lines: [
    { who: 'captain', text: 'Rules for a city. Never drink with anyone who is paying. Keep your knife where you can reach it, and your opinions where you cannot.' },
    { who: 'you', text: 'Is there anything else?' },
    { who: 'captain', text: 'Yes. Somebody will be kind to you on the first day. Count your fingers afterwards.' },
    { who: 'Old Cuddy', text: 'I went once. There was a man who ate fire. I think of him every day. If you see him, tell him.' },
    { who: 'you', text: 'I will look for him, Cuddy.' },
    { who: 'Old Cuddy', text: 'He had a yellow hat. He may have a different hat now. It is thirty years.' },
    { who: 'captain', text: 'You have the loan of a horse each. Yours is better than you are. Bring her back.' },
    { who: 'Perrin', text: 'I am lent to you as far as the king\'s door, and so is Maud. After that we are to stand about and look like a retinue. I have been practising. It is all in the chin.' },
  ] },
  { id: 'courtGate', title: '{court}', lines: [
    { who: 'narrator', text: 'You see {court} an hour before you reach it, and smell it a little sooner. There are more people in one street than in all of {seat}, and not one looks up.' },
    { who: 'Maud', text: 'Keep close. A boy has already had his hand in my quiver, and I think that he was disappointed.' },
    { who: 'Perrin', text: 'I am never going home.' },
    { who: 'Maud', text: 'You have been here for as long as it takes to boil an egg.' },
    { who: 'Perrin', text: 'I know.' },
    { who: 'you', text: 'We have a message to give, and then we are going home.' },
    { who: 'Perrin', text: 'You have a message to give. I have only got a chin.' },
  ] },
  { id: 'audience', title: 'The Audience', lines: [
    { who: 'narrator', text: '{king} sees you in a small room with a fire and a chessboard. It is a great honour, or the opposite.' },
    { who: 'king', text: 'Sit down. Nobody ever does. They stand there and drip. You have come a long way, on a horse that is not yours, to tell me something that {lord} did not care to put in writing. Good. I like a man who can carry a thing in his head.' },
    { who: 'king', text: 'Rolled silver. Show me.' },
    { who: 'you', text: 'Forty in a roll, sire. There were men living on it, who had been soldiers once. {lord} asks for justice on the road.' },
    { who: 'narrator', text: 'You put the coin on the board. He turns it over once. He does not take it to the window.' },
    { who: 'king', text: '{rival}. How tiresome. But I cannot accuse a great lord on the word of one spearman. A man people had heard of, now...' },
    { who: 'you', text: 'Not on one word, sire. Eleven wagons, and a carter with a broken head.' },
    { who: 'king', text: 'Eleven. You counted. {lord} would have said, a great many.' },
    { who: 'you', text: 'I came with a message, sire. Not to be looked at.' },
    { who: 'king', text: 'Everybody says that. The lists open in the morning.' },
  ] },
  { id: 'listsWon', title: 'The Lists', lines: [
    { who: 'narrator', text: 'By noon they know your name. By evening it is in a song. The last man you beat carried a black shield, and would not say whose.', by: { archer: 'By noon they know your name. By evening it is in a song. The last man you beat had a black shield on his back, and would not say whose.' } },
    { who: 'you', text: 'He did not salute. All the others saluted.' },
    { who: 'Maud', text: 'He was not there for the crowd. He was looking you over. I have looked at a good many geese like that.' },
    { who: 'Perrin', text: 'I have ninety coins from people who thought you looked small. Half is yours. Well, a third.' },
    { who: 'you', text: 'You bet against me?' },
    { who: 'Perrin', text: 'I bet on you. They bet against you. It is the best thing about your face.' },
  ] },
  { id: 'huntKing', title: 'Come and Kill Something', lines: [
    { who: 'king', text: 'You ride well for a man who was walking a month ago. There are boar in my wood. Come and kill something with me.' },
    { who: 'you', text: 'I have learned to stay on, sire. I should not call it riding.' },
    { who: 'king', text: 'It is all that anybody does. Some of us have better hats.' },
    { who: 'king', text: 'Bring your friend, the one with the chin. Let him lend you a hand with the boars. I should like to see what sort of man follows a man like you.' },
  ] },
  { id: 'forester', title: 'The Forester', lines: [
    { who: 'narrator', text: 'The boars are dead. There is not a leaf on the king\'s cloak. He is looking at the hills.' },
    { who: 'you', text: 'You did not draw your sword, sire.' },
    { who: 'king', text: 'I have you for that. It is the whole advantage of the position.' },
    { who: 'king', text: 'Two packs of wolves live on that ridge. My foresters could kill them all in a winter. I do not let them.' },
    { who: 'king', text: 'Two packs hunt each other. One pack hunts my deer. A good forester keeps two, and feeds whichever is the thinner.' },
    { who: 'you', text: 'And the packs never find out who feeds them?' },
    { who: 'king', text: 'They are wolves. They think that it is the weather.' },
    { who: 'you', text: 'And the sheep, sire?' },
    { who: 'king', text: 'What about the sheep?' },
  ] },
  { id: 'errandGive', title: 'A Small Favour', lines: [
    { who: 'king', text: 'Now, the favour. {rival}\'s steward left this morning in a carriage, with knights, and an iron box under the seat. The box is mine.' },
    { who: 'you', text: 'Then why has he got it, sire?' },
    { who: 'king', text: 'Because I lent it to him, and he has begun to read. It is a bad habit in a neighbour.' },
    { who: 'king', text: 'You need not open it. It is dull. If the knights object, let them.' },
    { who: 'Perrin', text: 'The king\'s own errand. Do you know what that is worth?' },
    { who: 'Maud', text: 'It is worth exactly what it costs. We will lend you a hand with it, {hero}. But I do not like a job where the man who gives it tells you that it is dull.' },
  ] },
  { id: 'box', title: 'The Iron Box', lines: [
    { who: 'narrator', text: 'The knights are down. The box is heavier than it looks, and its lock took a sword-cut and hangs by one pin.' },
    { who: 'Maud', text: 'I am going to look at the horses. I am going to look at them for some time. I do not want to know which of you did what.' },
    { who: 'Perrin', text: 'He said it was dull. Nobody has ever said that about a dull box.' },
    { who: 'you', text: 'He asked for the box. He did not ask what I thought of it.' },
  ], choices: [
    { id: 'open', text: 'Look inside', reply: [
      { who: 'narrator', text: 'Letters, and an account book: sums, dates, villages you know. Beside every sum is stamped the same little crown.' },
      { who: 'Perrin', text: '{rival}\'s accounts, then. Shut it. Shut it, somebody is coming.' },
    ] },
    { id: 'shut', text: 'Leave it shut: you said you would', reply: [
      { who: 'narrator', text: 'You tie the lid down with your own belt. Perrin watches the box all the way back, and he watches you.' },
      { who: 'Perrin', text: 'You are a better man than I am. I do not mean it kindly.' },
    ] },
  ] },
  { id: 'errandOpened', title: 'Curious Swords', lines: [
    { who: 'king', text: 'The lock is broken.' },
    { who: 'narrator', text: 'He turns the box round with one finger, so that the lock faces you.' },
    { who: 'you', text: 'A sword did it, sire.' },
    { who: 'king', text: 'Swords are so curious.' },
    { who: 'narrator', text: 'He feeds the papers to the fire. He does not read them. It seems that he knows them already.' },
    { who: 'king', text: 'You are not a stupid man. It is a pity. A stupid man would have asked me what they were.' },
    { who: 'king', text: 'Keep a vigil in my church tonight. In the morning, get up from it a knight.' },
  ] },
  { id: 'errandShut', title: 'Your Own Belt', lines: [
    { who: 'king', text: 'Shut, and tied with your own belt. How very like {lord} you are.' },
    { who: 'you', text: 'You asked me not to open it, sire.' },
    { who: 'king', text: 'I ask a great many people a great many things. You would be surprised how often it is a waste of breath.' },
    { who: 'narrator', text: 'He feeds the papers to the fire. He does not read them. It seems that he knows them already.' },
    { who: 'king', text: 'Keep a vigil in my church tonight. In the morning, get up from it a knight.' },
  ] },
  { id: 'courtVigil', title: 'The Vigil', lines: [
    { who: 'narrator', text: 'Cold stone, and your {arm} on the altar. About the third hour you stop feeling your knees, and think about who is not kneeling next to you.' },
    { who: 'Perrin', text: 'I brought your cloak. It is cold in here.' },
    { who: 'you', text: 'You should be asleep.' },
    { who: 'Perrin', text: 'So should you. We are neither of us very good at it.' },
    { who: 'Perrin', text: 'I asked the king\'s steward, you know. Whether there might be two. There is one.' },
    { who: 'you', text: 'What did he say?' },
    { who: 'Perrin', text: 'That I should be patient. It must be a thing that they teach them. Here, take the cloak. I am not cold.' },
  ] },
  { id: 'accolade', title: 'The Accolade', lines: [
    { who: 'narrator', text: 'The king strikes you on the neck, hard enough to make your ears ring. It is the one blow a knight must take and never give back.' },
    { who: 'king', text: 'Be brave, be true, be obedient. Most men manage two of them. Get up, Sir {hero}.' },
    { who: 'you', text: 'Which one do they leave out, sire?' },
    { who: 'king', text: 'It depends on what one is asking them to do.' },
    { who: 'king', text: 'Tell {lord} that I shall see to his roads. There will have to be a small tax.' },
    { who: 'narrator', text: 'Maud is by the door, clapping like somebody beating a carpet. Perrin claps, too. He stops a little before everybody else does.' },
  ] },
  { id: 'smoke', title: 'Smoke', lines: [
    { who: 'narrator', text: 'You see the smoke an hour before {seat}. Nobody says that it might be a chimney.' },
    { who: 'Perrin', text: 'It could be the charcoal burners.' },
    { who: 'Maud', text: 'It could.' },
    { who: 'Maud', text: 'That is the mill. And that is the fold.' },
    { who: 'narrator', text: 'There are men on the green in good mail. Their shields are painted black, and they have not troubled to cover them.' },
    { who: 'you', text: 'That is the shield from the lists.' },
    { who: 'Perrin', text: 'Then he was looking us over. All right. Together, as at the fold. Backs together, and nobody runs.' },
  ] },
  { id: 'cuddyDead', title: 'The Wall of the Fold', lines: [
    { who: 'narrator', text: 'They break at last, and run. Old Cuddy sits against the wall of the fold with a hand pressed to his side.' },
    { who: 'Old Cuddy', text: 'You took your time. Did you see the man who eats fire?' },
    { who: 'you', text: 'No. I looked for him.' },
    { who: 'you', text: 'Lie still. We will get you up to the hall.' },
    { who: 'Old Cuddy', text: 'No, no. It is a good wall. I have sat on it a good deal. Mind the boy, he will be up a tree somewhere. Somebody ought to bring him his supper.' },
    { who: 'Old Cuddy', text: 'Pity. I held the gate as long as there was a gate. Do not let {captain} say that I was asleep.' },
    { who: 'narrator', text: 'He was not asleep. You tell everybody that.' },
    { who: 'narrator', text: 'They put him in the churchyard on the south side, where it is warm. The captain digs. He will not let anybody help him, and it takes him all afternoon, with those knees.' },
  ] },
  { id: 'smokeLord', title: 'Which of Us', lines: [
    { who: 'lord', text: 'I asked a king for justice. He has sent me a tax, and {rival} has sent me this.' },
    { who: 'you', text: 'He gave me a sword on the neck, my lord, and told me to say that he would see to it.' },
    { who: 'lord', text: 'I am sure that he did. I am sure that he was very reasonable.' },
    { who: 'lord', text: 'You went out my spearman and came back his knight. So which of us do you serve, Sir {hero}?' },
    { who: 'you', text: 'You asked for the truth, even when you were shouting. You are not even shouting. I am your man.' },
    { who: 'lord', text: 'Then God help {rival}.' },
    { who: 'lord', text: 'Tell Perrin and Maud to get some sleep. They have lent you their hands from one end of the realm to the other, and I shall need them on that wall now. We are fewer than we were.' },
  ] },
  // ---- Act IV: The March ----
  { id: 'firstBlood', title: 'First Blood', lines: [
    { who: 'lord', text: 'You did that well, and you did not enjoy it. Try to keep both.' },
    { who: 'you', text: 'There was a man in the gateway, my lord. He was holding a bucket. I do not think that he had understood that it was a war.' },
    { who: 'lord', text: 'They never have, the first ones. Did you speak to him?' },
    { who: 'you', text: 'I gave him his bucket back.' },
    { who: 'captain', text: 'The king\'s new tax was in the reeve\'s house, in a barrel. We gave it back. Some of them wept. One asked for a receipt.' },
    { who: 'Perrin', text: 'So we take a place, and we give the people in it their own money. I only want to be sure that I have understood how one gets rich.' },
  ] },
  { id: 'horseAsk', title: 'Something with Legs', lines: [
    { who: 'captain', text: 'I watched you ride yesterday. It was like watching a man argue with a chair.' },
    { who: 'you', text: 'We both got there.' },
    { who: 'captain', text: 'You got there. The horse had been standing there for some time.' },
    { who: 'captain', text: 'Here is money. Find a proper stable. A courser runs like a hare. A destrier is slower, but is still standing when the arrows stop. Come back on something with legs.' },
    { who: 'you', text: 'And Dapple?' },
    { who: 'captain', text: 'Dapple has earned her grass. Nobody is going to ask her to charge anything. I would not dare.' },
  ] },
  { id: 'horseDone', title: 'A Horse for the War', lines: [
    { who: 'captain', text: 'Now that is a horse. Look at her. She is thinking of killing me.' },
    { who: 'you', text: 'She stood on the dealer\'s foot. I took it for a recommendation.' },
    { who: 'Perrin', text: 'It is faster than my cousin\'s.' },
    { who: 'you', text: 'Your turn will come, Perrin.' },
    { who: 'Perrin', text: 'Everybody says so. I have begun to write down who.' },
  ] },
  { id: 'indenture', title: 'A Company of Lances', lines: [
    { who: 'lord', text: 'Wars are won by men who are paid on Saturday. Here is an indenture, cut in two: half for you, half for me. When the halves fit, so does the money.' },
    { who: 'you', text: 'And if the halves do not fit?' },
    { who: 'lord', text: 'Then one of us has been at it with a knife, and we shall have a very sad conversation.' },
    { who: 'lord', text: 'Raise me a company. Try the taverns. You want men too poor to say no and too proud to run.' },
    { who: 'captain', text: 'Pay them on the day, to the hour. And pay for their drill as well: a man who has been taught is worth two who have only been bought. There is always some old sergeant who will do it for coin.' },
    { who: 'you', text: 'And friends? Can one hire those?' },
    { who: 'captain', text: 'No. They come by themselves, three or four in a whole life if you are lucky, and mostly when you have done something for nothing. You will know it when it happens. It is very awkward.' },
  ] },
  { id: 'companyDone', title: 'Three Sellswords and a Drum', lines: [
    { who: 'Maud', text: 'Three sellswords and a drum. People have conquered more with less. I have the archers, by the way. I am not asking.' },
    { who: 'you', text: 'I did not think that they would follow me.' },
    { who: 'Maud', text: 'They are following the drum. You are walking in front of it. It will do, to begin with.' },
    { who: 'Perrin', text: 'And what have I got?' },
    { who: 'you', text: 'You have got the wagons, Perrin. Nobody else can count.' },
    { who: 'Perrin', text: 'The wagons. Yes. Thank you.' },
    { who: 'narrator', text: 'It is a fair question, and it stays in the air after the drum has stopped.' },
  ] },
  { id: 'cup', title: 'A Cup with Perrin', lines: [
    { who: 'narrator', text: 'Perrin has a jug and two cups, and he has not waited for you.' },
    { who: 'you', text: 'Is there something to celebrate?' },
    { who: 'Perrin', text: 'It is Thursday. Sit down. You used to sit down without being asked.' },
    { who: 'Perrin', text: 'Whichever of us gets on first pulls the other one up. I have a good memory, and no horse. {lord} told me to be patient.' },
    { who: 'Perrin', text: 'My cousin was patient. The horse came home by itself.' },
    { who: 'Perrin', text: 'I am not complaining. I have scoured your mail, and carried your spear, and clapped. I am good at clapping. I only want to know whether you remember what we said, in the grass.' },
  ], choices: [
    { id: 'promise', text: 'Half of the first land I am given is yours', reply: [
      { who: 'Perrin', text: 'Half. And you mean it. That is the worst thing about you.' },
    ] },
    { id: 'silver', text: 'Take my share of the pay', reply: [
      { who: 'narrator', text: 'He takes it. Then he counts it, which he never used to do.' },
      { who: 'Perrin', text: 'Thank you, Sir {hero}.' },
    ] },
    { id: 'wait', text: 'Be patient. It will come', reply: [
      { who: 'Perrin', text: 'That is what he said. It is word for word what he said.' },
    ] },
  ] },
  { id: 'raidOrder', title: 'The Great Raid', lines: [
    { who: 'lord', text: '{rival} feeds his host from the farms round {rivalSeat}. No barns, no host. I do not like the order, so you need not either.' },
    { who: 'you', text: 'There are people in those farms, my lord.' },
    { who: 'lord', text: 'I know. I have been trying to give this order since breakfast, and you will notice that it is nearly dark.' },
    { who: 'captain', text: 'Burn the barns, drive off the beasts, and keep out of the church. That is how men get hanged.' },
    { who: 'captain', text: 'Perrin and Maud ride with you, there and back. If anybody asks you afterwards who gave the order, it was him. If they ask who carried it out, it was you. Think about that on the way.' },
  ] },
  { id: 'barns', title: 'Eleven Barns', lines: [
    { who: 'narrator', text: 'Eleven barns along the lane, full to the doors. A woman is standing in front of the first of them with a hay fork.' },
    { who: 'The Woman with the Hay Fork', text: 'I have buried a husband out of this lane, and two of my sons are standing in his army because he came and took them. I have not got anything left that you can take, except this. So come on.' },
    { who: 'Perrin', text: 'Orders.' },
    { who: 'Maud', text: 'It is barley, {hero}. You know what it costs.' },
    { who: 'Perrin', text: 'If we do not, somebody else will. And he will get the horse for it.' },
  ], choices: [
    { id: 'burn', text: 'Burn them', reply: [
      { who: 'narrator', text: 'Barley burns with a sound like rain. The woman does not shout. She looks at you the way one does to remember a face.' },
    ] },
    { id: 'leave', text: 'Take the carts and the mules. Leave the barns', reply: [
      { who: 'narrator', text: 'Perrin throws his torch into the ditch, and says nothing all the way home. That is not like him.' },
    ] },
  ] },
  { id: 'raidBurned', title: 'It Will Shorten the War', lines: [
    { who: 'lord', text: 'It is done, then. It will shorten the war. My father said that about every one of his.' },
    { who: 'you', text: 'Did it?' },
    { who: 'lord', text: 'No. But it was a comfort to him to say so. Go and wash. It does not come out of the clothes. Burn those as well.' },
  ] },
  { id: 'raidSpared', title: 'Forty Mules', lines: [
    { who: 'lord', text: 'You left the barns.' },
    { who: 'you', text: 'I brought you forty mules.' },
    { who: 'lord', text: 'Disobeyed, with forty mules. Very well. I find that I shall sleep.' },
    { who: 'you', text: 'His host will eat for another month.' },
    { who: 'lord', text: 'It will. And there will be somebody left in that country who does not spit when she hears my name. I never know what that is worth. I have never had any.' },
  ] },
  { id: 'second', title: 'A Promise', lines: [
    { who: 'lord', text: 'Two places taken, and {rival} is still behind his walls. My word, in front of all of you: the next one is not yours to guard. It is yours.' },
    { who: 'you', text: 'My lord, there are men here who have served you for longer.' },
    { who: 'lord', text: 'There are. And each of them has told me so. You are the first who has said it about somebody else.' },
    { who: 'narrator', text: 'They cheer until the dogs start. Perrin is by the door, clapping, too. When you look again there is only the door.' },
  ] },
  { id: 'laneAsk', title: 'A Man in the Sunken Lane', lines: [
    { who: 'captain', text: '{rival}\'s cook will sell us the count of his host, down to the last kettle. In the sunken lane. You are to come alone.' },
    { who: 'you', text: 'Why should a cook sell us anything?' },
    { who: 'captain', text: 'He says that the pay is late and that the lord throws spoons. I found the spoons convincing.' },
    { who: 'you', text: 'That is a trap.' },
    { who: 'captain', text: 'Very likely. It is also the count of the host. Four of us know: you, I, {lord}, and Perrin, who has saddled your horse.' },
    { who: 'you', text: 'If I am not back by dark?' },
    { who: 'captain', text: 'Then I shall say that I told you so, and I shall come and look for you. In that order.' },
  ] },
  { id: 'laneOut', title: 'An Ordinary Day', lines: [
    { who: 'narrator', text: 'Up here it is an ordinary day. A boy with two buckets looks at you, puts them down very gently, and goes back the way he came.' },
    { who: 'you', text: 'What day is it?' },
    { who: 'The Boy with the Buckets', text: 'Market day, sir. Were you somewhere?' },
    { who: 'narrator', text: 'You had forgotten how much sky there is.' },
    { who: 'narrator', text: 'There is a stream by the road. You drink out of it until your teeth hurt, and then you wash your face, and then you sit down next to it, because there is nobody to tell you to get up.' },
  ] },
  { id: 'laneBack', title: 'Four People', lines: [
    { who: 'narrator', text: 'They have been laying your place at the table. {captain} has a list of your armor in front of him, and turns it over when you come in.' },
    { who: 'you', text: 'Is that my good helmet you have got there?' },
    { who: 'captain', text: 'I was going to give it to somebody who had looked after his things. There were no candidates.' },
    { who: 'captain', text: 'Your horse came home by itself. One has to write these things down. Sit. Eat.' },
    { who: 'you', text: 'They were in the lane before I was. They knew the day. Four people knew the day.' },
    { who: 'captain', text: 'I can count, {hero}. I have been trying not to.' },
    { who: 'lord', text: 'We looked for you. He will not tell you so. He had the whole garrison along that lane on their hands and knees.' },
    { who: 'Maud', text: 'Perrin was sick in the straw when the mare came in without you. I thought, well, he is fond of you.' },
  ] },
  { id: 'gateAsk', title: 'Boots On', lines: [
    { who: 'captain', text: 'Somebody goes over the wall at night and is back before morning. I do not want to say who, because then I shall have said it.' },
    { who: 'you', text: 'You know who it is.' },
    { who: 'captain', text: 'I know who I hope that it is not. It comes to the same thing.' },
    { who: 'captain', text: 'Sleep in your boots. Better, do not sleep. Walk round the green after dark.' },
    { who: 'you', text: 'What do I do, if I find him?' },
    { who: 'captain', text: 'Ask him why. I should like to know. I have been over it and over it, and I taught him to tie his boots.' },
  ] },
  { id: 'gateOpen', title: 'The Open Gate', lines: [
    { who: 'narrator', text: 'Nobody forced the postern. The bar is laid neatly along the foot of the wall, the way Old Cuddy taught every one of you.' },
    { who: 'you', text: 'He might have been carried off.' },
    { who: 'Maud', text: 'He made his bed, {hero}. He has never once made his bed.' },
    { who: 'Maud', text: 'Perrin\'s bed is cold. He has left you this.' },
    { who: 'narrator', text: 'It is a rag for scouring mail, stiff with old sand.' },
    { who: 'you', text: 'A month of scouring mail.' },
    { who: 'Maud', text: 'He was still doing it, did you know? The month was over years ago. I think that he liked having something of yours to be angry at.' },
  ] },
  { id: 'gateLord', title: 'A List', lines: [
    { who: 'lord', text: 'He sat at my fire.' },
    { who: 'you', text: 'He asked us for something, and we told him to be patient.' },
    { who: 'lord', text: 'You are making excuses for him.' },
    { who: 'you', text: 'No, my lord. I am making a list.' },
    { who: 'lord', text: 'Then put me on it, near the top. And come and eat something. We have a wall to mend, and it seems that we shall have to do it ourselves.' },
  ] },
  { id: 'gateJankin', title: 'A List', lines: [
    { who: 'lord', text: 'He sat at my fire.' },
    { who: 'Jankin', text: 'I saw him on the north road, my lord, with a man on a grey horse. The man had clean boots.' },
    { who: 'lord', text: 'You are the one who held the horses.' },
    { who: 'Jankin', text: 'Yes, my lord. I still do. One hears a good deal. Nobody ever looks to see who is holding the horse.' },
    { who: 'narrator', text: '{rival}\'s country lies to the east. The north road goes to {court}, and nowhere else. Nobody says so.' },
    { who: 'lord', text: '{rival} must have friends in the city. Is that what it means?' },
    { who: 'you', text: 'I do not know, my lord. I am making a list.' },
  ] },
  { id: 'fordPlan', title: 'Two Knees', lines: [
    { who: 'captain', text: '{rival} is coming to finish it, and he has to get his feet wet to do it. You will command. Do not make a fuss.' },
    { who: 'you', text: 'How many?' },
    { who: 'captain', text: 'More than us. It is always more than us. I have never been in a battle where somebody came in and said, good news, there are only a few of them.' },
    { who: 'you', text: 'You are the captain.' },
    { who: 'captain', text: 'I have two bad knees, and I know exactly what I would do. So does he. Go and do something else.' },
    { who: 'you', text: 'Then we do not stand on the bank. We let them get as far as the middle.' },
    { who: 'captain', text: 'That is what I hoped that you would say. It is not at all what I should have done.' },
    { who: 'captain', text: 'Here, take this. It is the map of the march. The blue ones like us, the red ones do not, and all the others are waiting to see who wins.' },
    { who: 'you', text: 'And the little flags?' },
    { who: 'captain', text: 'Those are men. With a map one forgets that. Call them out, and say where they are to go. From today they will go there, if it is you who says it. Now go and tell them, before you start to think about it.' },
  ] },
  { id: 'fordWon', title: 'The Battle at the Ford', lines: [
    { who: 'narrator', text: 'They came into the water in good order and went out of it in none. Men you have never spoken to are shouting your name.' },
    { who: 'you', text: 'Is it over? How does one know?' },
    { who: 'captain', text: 'You can hear the river again.' },
    { who: 'captain', text: 'Enjoy it until supper. After supper go round the wounded, and learn theirs.' },
    { who: 'narrator', text: 'You go round with a bucket and a cup. There are thirty-one of them. It takes until midnight, and you do not remember all of the names in the morning, but you remember most.' },
  ] },
  { id: 'homage', title: 'Homage', lines: [
    { who: 'lord', text: '{held}. The roof leaks, the mill owes the priest, and two of the families have not spoken since the old king\'s time. It is yours.' },
    { who: 'you', text: 'What did they quarrel about, my lord?' },
    { who: 'lord', text: 'A ladder. Do not take sides. I took sides in the year of the comet, and I still cannot buy an egg there.' },
    { who: 'you', text: 'I become your man for the lands I hold of you, and I will keep faith.' },
    { who: 'lord', text: 'Then I will keep you against anybody who may live or die. There. It is very old, that sentence. I have always liked the sound of it.' },
    { who: 'lord', text: 'Twice now you have knelt to me on a wet floor. I have a feeling there will not be a third time.' },
  ] },
  // ---- Act V: The Banner ----
  { id: 'bannerScene', title: 'A Banner of Your Own', lines: [
    { who: 'narrator', text: 'A spear, upright, on a green field. The cloth was Maud\'s second-best sheet.' },
    { who: 'you', text: 'It is a little crooked.' },
    { who: 'Maud', text: 'So are you. Nobody will see it from in front, and I should like to think that nobody will see it from behind.' },
    { who: 'Maud', text: 'It is a good device. It is also easy to sew.' },
    { who: 'captain', text: '{lord} says that I am lent to you. I say that I have been stolen.' },
    { who: 'you', text: 'What does he do without you?' },
    { who: 'captain', text: 'He shouts at people himself. The doctor says that it is good for him.' },
    { who: 'narrator', text: 'You are the head of a house. So far the house is the three of you, and a roof that leaks.' },
  ] },
  { id: 'charterAsk', title: 'The Burgesses', lines: [
    { who: 'merchant', text: 'The people of {held} would like a charter, lord. A market, a fair, a reeve they choose, and one rent once a year instead of a toll at every gate.' },
    { who: 'you', text: 'What would they do with it, if they had it?' },
    { who: 'merchant', text: 'Hang it on a wall, lord, and look at it. And then, I think, they would mend the bridge. People do mend a thing, when they are fairly sure that it is theirs.' },
    { who: 'merchant', text: 'Or you could simply take what you need. They would pay. People do pay, once.' },
    { who: 'you', text: 'And the second time?' },
    { who: 'merchant', text: 'The second time they have moved to {town}. I should be sorry. No. I should be delighted, but I should be sorry for you.' },
  ] },
  { id: 'charter', title: 'The Charter', lines: [
    { who: 'narrator', text: 'There is a space at the foot for your seal. Most of {held} has found some reason to be in the yard.' },
    { who: 'you', text: 'What is this at the bottom, about the ladder?' },
    { who: 'merchant', text: 'Both families asked for it, lord. It was the only thing that they could agree on.' },
  ], choices: [
    { id: 'grant', text: 'Seal it', reply: [
      { who: 'merchant', text: 'God keep you, lord. The rent will be on your table the morning it is due.' },
      { who: 'narrator', text: 'They ring the church bell. Two families who have not spoken since the old king\'s time are seen to nod.' },
    ] },
    { id: 'tallage', text: 'Take a heavy tax instead, and give no charter', reply: [
      { who: 'narrator', text: 'They pay in silence. The silence follows you through the streets for a long time afterwards.' },
    ] },
  ] },
  { id: 'hostLord', title: 'Nobody\'s Cousin', lines: [
    { who: 'lord', text: 'Nine lords want an end to {rival}. They agree about nothing else, except that none of them will serve under any of the others.' },
    { who: 'lord', text: 'So they will serve under you. You are nobody\'s cousin. I had never thought of it as a strength before.' },
    { who: 'you', text: 'And what do I say to nine lords?' },
    { who: 'lord', text: 'As little as you can. Look at each of them as if you had heard something good about him. It is what I do. Some of them I have been looking at for forty years.' },
    { who: 'captain', text: 'Captain of the March. It means that when it goes wrong, they all know where to look. Fill up your company.' },
  ] },
  { id: 'hostReady', title: 'Captain of the March', lines: [
    { who: 'captain', text: 'They are not good, but they know where to stand, and they know your name. I have seen kings with less.' },
    { who: 'you', text: 'One of them called me sir, and then he asked me who I was.' },
    { who: 'captain', text: 'That is as it should be. By the end of the week he will know. By the end of the war he will tell everybody that he knew at once.' },
    { who: 'captain', text: 'The lords will send you their men as well now, if you ask. Look at the map first. And do not put two of them in the same camp. They will only talk about who sits where.' },
  ] },
  { id: 'warCall', title: 'Two Farms', lines: [
    { who: 'lord', text: '{rival} has burned two farms at {held}. It is not war, it is spite. And it was Perrin who led them there.' },
    { who: 'you', text: 'Is anybody hurt?' },
    { who: 'lord', text: 'An old man, who went back for a pig. They have both got through it.' },
    { who: 'Maud', text: 'He picked the two that you had mended yourself.' },
    { who: 'you', text: 'He carried the roof tiles for them. He knew which ones they were.' },
    { who: 'captain', text: 'Then we all go to {rivalSeat}, and we do not come back until it is finished.' },
  ] },
  { id: 'rivalFalls', title: 'The Black Shields', lines: [
    { who: 'narrator', text: '{rivalSeat} opens its gates at noon. The black shields lie in a heap, and children are already playing with them.' },
    { who: 'you', text: 'Where is {rival}?' },
    { who: 'Maud', text: 'Gone out by the kitchen, with one shoe on. The cook gave us the count of the host after all. She says that it is a little out of date.' },
    { who: 'narrator', text: 'Perrin is not here. He never stayed longer than a night, they say. He was always riding north.' },
    { who: 'you', text: 'North. That is {court}.' },
    { who: 'narrator', text: 'In the lord\'s chamber the hearth is still warm. Beside it stands an iron box, the twin of one that you have carried.' },
  ] },
  { id: 'mintOpened', title: 'The Other Half', lines: [
    { who: 'narrator', text: 'Letters, and an account book. You held the other half of it once, on the road, in a bad light.' },
    { who: 'narrator', text: '"To T. Skerry, for the roads about {seat}, forty coins the month." And: "When {lord} grows strong, pay {rival}. When {rival} grows strong, send {lord} a knight."' },
    { who: 'Maud', text: 'It is the same clerk. Look at the hand. I saw it on the wrappers, in that camp. He has very small sevens.' },
    { who: 'Maud', text: 'Send him a knight. {hero}. That is you.' },
    { who: 'narrator', text: 'The little crown was never {rival}\'s mint mark. It is the king\'s.' },
  ] },
  { id: 'mintShut', title: 'The Twin Box', lines: [
    { who: 'narrator', text: 'Letters, and an account book. You tied the lid of the other half down with your own belt, and gave it back to the man who wrote it.' },
    { who: 'narrator', text: '"To T. Skerry, for the roads about {seat}, forty coins the month." And: "When {lord} grows strong, pay {rival}. When {rival} grows strong, send {lord} a knight."' },
    { who: 'Maud', text: 'It is the same clerk. Look at the hand. I saw it on the wrappers, in that camp. He has very small sevens.' },
    { who: 'Maud', text: 'Send him a knight. {hero}. That is you.' },
    { who: 'narrator', text: 'The little crown was never {rival}\'s mint mark. It is the king\'s.' },
    { who: 'you', text: 'He told me that it was dull. I tied it up for him.' },
  ] },
  { id: 'truthLord', title: 'The Thinner Pack', lines: [
    { who: 'narrator', text: '{lord} reads it twice. Then he asks you to read it to him, as if it might say something else aloud.' },
    { who: 'lord', text: 'Thirty years. I named a son for him. What did he say to you, about the wolves?' },
    { who: 'you', text: 'He told me himself. He told me the whole of it, on a horse, on a fine day, and I thought that he was talking about wolves.' },
    { who: 'you', text: 'That a good forester keeps two packs, and feeds whichever is the thinner.' },
    { who: 'lord', text: 'How many did we bury?' },
    { who: 'narrator', text: 'You do not know. Maud does. She has kept the number from the first day, and she says it.' },
    { who: 'lord', text: 'All those evenings. I hated {rival} so well. I was so good at it. And he will have sat over there, doing the same.' },
  ] },
  { id: 'answer', title: 'What Will You Do?', lines: [
    { who: 'lord', text: 'I swore to him, and I shall not break it. But you are sworn only to me, and I let you go. Do you hear? What will you do?' },
    { who: 'you', text: 'You would let me go?' },
    { who: 'lord', text: 'I should be a poor sort of lord if I only kept you for the good weather. Think. Take your time. We have been thirty years about it already.' },
  ], choices: [
    { id: 'ask', text: 'Go to {court} and ask him to his face', reply: [
      { who: 'lord', text: 'He will be very reasonable. Be careful of that. He was always at his most reasonable just before.' },
    ] },
    { id: 'send', text: 'Send him back his forty coins, in their rolls', reply: [
      { who: 'narrator', text: 'They come back within the week, with a summons folded round them. "The king would be glad of a word." So you go to {court} after all.' },
    ] },
  ] },
  // ---- Act VI: The Crown ----
  { id: 'wallAsk', title: 'Somebody Is Eating', lines: [
    { who: 'captain', text: 'Wat Sedge went into {drain} with a load of onions, to count their garrison. He has not come back.' },
    { who: 'you', text: 'Why did he take onions?' },
    { who: 'captain', text: 'I told him to look like a man with a reason to be there. He is very thorough.' },
    { who: 'you', text: 'Dead?' },
    { who: 'captain', text: 'Their kitchen sends down one bowl more than it did. They do not feed the dead.' },
    { who: 'captain', text: 'They watch the gates. Nobody with a nose watches the drain. Go in by the bank, and come up in the street like a turnip.' },
    { who: 'you', text: 'I have been in one of those places before.' },
    { who: 'captain', text: 'I know. That is why I am not ordering you. You will have noticed that I am looking at the floor.' },
  ] },
  { id: 'wallUp', title: 'Like a Turnip', lines: [
    { who: 'narrator', text: 'The grating lifts. A woman with a basket looks at you, and at the grating, and decides that she has seen nothing at all.' },
    { who: 'The Woman with the Basket', text: 'It is the second time this year. If you are going to do that every time, somebody ought to put in a step.' },
  ] },
  { id: 'wallOut', title: 'One Bowl Fewer', lines: [
    { who: 'narrator', text: 'He has been scratching days into the wall. He got as far as nineteen, lost his place, and began again.' },
    { who: 'Wat Sedge', text: 'You are late. No, that is all right. I only mean that I had you down for the twelfth. I had you down for the thirteenth as well.' },
    { who: 'you', text: 'Can you walk?' },
    { who: 'narrator', text: 'He says that he can run, if somebody will point him at it.' },
  ] },
  { id: 'wallBack', title: 'Onions', lines: [
    { who: 'narrator', text: 'Wat Sedge is home before you, asleep in somebody\'s cart. He counted forty-one men. Two of them are his cousins.' },
    { who: 'narrator', text: 'He has eaten four eggs and half of a loaf, and has asked, quite seriously, whether anybody ever paid for the onions.' },
    { who: 'captain', text: 'You went into that place a second time. On purpose. For Wat.' },
    { who: 'you', text: 'He would have done it for the onions.' },
  ] },
  { id: 'floorAsk', title: 'A Map of {prize}', lines: [
    { who: 'lord', text: 'Nobody has got over the walls of {prize} since my grandfather. He was drunk, and he fell off on the inside.' },
    { who: 'you', text: 'The drain comes up in their dungeon.' },
    { who: 'captain', text: 'And half of the men in it are ours. Put a blade in every hand down there and you have a garrison, on the wrong side of the door.' },
    { who: 'you', text: 'And if they do not come up the stairs with me?' },
    { who: 'captain', text: 'You will be standing there with the keys. In my experience people are very fond of the man with the keys.' },
    { who: 'lord', text: 'Then open the cells, find the arms, and go up the stairs. Bring me the man in the chair. Alive, if he will allow it.' },
  ] },
  { id: 'floorTaken', title: 'Up the Stairs', lines: [
    { who: 'narrator', text: 'They come up into the hall behind you, blinking, in other men\'s helmets. One of them tries the great chair. It is not as comfortable as you would think.' },
    { who: 'you', text: 'Has anybody hurt the cook?' },
    { who: 'One of the Prisoners', text: 'Nobody has touched the cook, sir. We have been thinking about that kitchen for two years.' },
    { who: 'narrator', text: 'In the streets of {prize} people open their shutters to find out who they belong to this morning.' },
  ] },
  { id: 'floorDone', title: 'The Keys of {prize}', lines: [
    { who: 'lord', text: 'It is heavier than I thought it would be.' },
    { who: 'captain', text: 'Nineteen keys, my lord. One is for a pantry.' },
    { who: 'you', text: 'The old man in the chair says that he would like his slippers sent on.' },
    { who: 'lord', text: 'Then send them. I hope that somebody will do as much for me.' },
    { who: 'lord', text: 'You went in with what you stood up in, and came out with a city. The next place we take is going to be yours.' },
  ] },
  { id: 'housesAsk', title: 'Two Tables', lines: [
    { who: 'herald', text: 'A city is quite simple. {city} has a council. The council has two ends, and at each end there is a family.' },
    { who: 'you', text: 'Which of the families is in the right?' },
    { who: 'herald', text: 'Oh, both of them. They have both got documents.' },
    { who: 'herald', text: 'They may not fight in the open, because of the peace. So they need somebody who is nobody in particular.' },
    { who: 'you', text: 'I am getting tired of being nobody in particular.' },
    { who: 'herald', text: 'Then do one of them a service. Look for young men who stand at corners.' },
    { who: 'herald', text: 'And do not go to the wrong wedding. There are two on Saturday. One of them is a trap, and the other one has musicians.' },
  ] },
  { id: 'housesDone', title: 'One End of the Table', lines: [
    { who: 'herald', text: 'You were seen in {city}, and they have already discussed it at the other end of the table.' },
    { who: 'you', text: 'Is that good?' },
    { who: 'herald', text: 'It is Tuesday. Next week the other end will want you, and pay better. Remember which of them opens a gate.' },
    { who: 'you', text: 'Do they never get tired of it?' },
    { who: 'herald', text: 'I asked an old lady about that once, in the red house. She said that it was that or cards.' },
  ] },
  { id: 'highSeat', title: 'The High Seat', lines: [
    { who: 'lord', text: 'Go to {court} with my men behind you, or go alone and be hanged. And I cannot give you my men. I swore. So here we are.' },
    { who: 'you', text: 'There must be another way, my lord.' },
    { who: 'lord', text: 'Tell me what it is. I have been sitting here since midnight, looking for it. I thought that you might have brought it with you.' },
    { who: 'captain', text: 'He has won you every yard you have, my lord. They would follow him. I only say what they say.' },
    { who: 'lord', text: 'I know what they say. I am old, not deaf.' },
  ], choices: [
    { id: 'kneel', text: 'Leave him his chair, and ask him for his blessing', reply: [
      { who: 'lord', text: 'Then I shall look out of the window for a month. If some of my men should happen to be somewhere else, I shall not have counted them.' },
      { who: 'narrator', text: 'He looks out of the window. It is the bravest thing that you ever saw him do.' },
    ] },
    { id: 'challenge', text: 'Tell him that the chair is yours, and that he knows it', reply: [
      { who: 'narrator', text: 'Nobody in the hall breathes. The odd thing is that he seems relieved.' },
      { who: 'lord', text: 'I took it from a man too. He was asleep. You might at least let me get my sword.' },
      { who: 'captain', text: 'On the green, then. In the daylight, where they can all see it.' },
    ] },
  ] },
  { id: 'seatWon', title: 'His Chair', lines: [
    { who: 'narrator', text: 'He does not yield. You had thought that he might. He gets up twice, and the second time he has forgotten the sword.' },
    { who: 'you', text: 'Stay down. My lord. Please, stay down.' },
    { who: 'The old lord', text: 'Wolves. Mind the... two packs. Tell him that I...' },
    { who: 'narrator', text: 'Then he is only an old man lying on the grass at {seat}.' },
    { who: 'narrator', text: 'Somebody has begun to ring the bell, and then has thought better of it.' },
    { who: 'captain', text: 'The lord is dead. Long live... You will want to sit down, my lord. It is that one. The one with the arms.' },
  ] },
  { id: 'seatMen', title: 'The Household', lines: [
    { who: 'narrator', text: 'Four of them had eaten at his table for twenty years, and could not have done anything else. You have them buried beside him.' },
    { who: 'captain', text: 'I taught two of them. I am not saying that to you for any reason. I am only saying it.' },
    { who: 'Maud', text: 'You could have asked him again.' },
    { who: 'you', text: 'I did ask him.' },
    { who: 'narrator', text: 'The host is yours. In the morning it stands in the yard, very quiet, to find out what happens next.' },
    { who: 'you', text: 'What do I tell them?' },
    { who: 'Maud', text: 'Tell them what you are going to do with it. And then do that. There is not anything else, is there?' },
  ] },
  { id: 'question', title: 'The Question', lines: [
    { who: 'king', text: 'You have read my letters. I did tell you that they were dull.' },
    { who: 'you', text: 'Forty coins a month.' },
    { who: 'king', text: 'It buys ten robbers and a sergeant. Do you know what a siege costs? I could show you. I have it written down, somewhere, in small sevens.' },
    { who: 'king', text: 'It is cheap. I have seen a real war. I was nine. So I keep a small one, in the March, and the rest of the realm gets its harvest in.' },
    { who: 'you', text: 'There was a man called Cuddy. He held a gate. He is in the churchyard on the south side.' },
    { who: 'king', text: 'I am sorry. I am, you know. I am sorry about all of them. I do not see what that has to do with it.' },
    { who: 'you', text: 'And the sheep, sire?' },
    { who: 'king', text: 'You remembered. I could use a man who remembers things. No? Then I shall use one who wants it more.' },
    { who: 'narrator', text: 'The man who steps out from behind the king\'s chair has the king\'s colours and very clean boots. It is Perrin.' },
  ] },
  { id: 'outlawed', title: 'Wolf\'s Head', lines: [
    { who: 'narrator', text: 'You cut your way to the horses. Behind you they are already nailing a writ to the gate: any man may kill you who can.' },
    { who: 'you', text: 'Any man? That is a great many men.' },
    { who: 'Maud', text: 'They have spelled your name wrong.' },
    { who: 'you', text: 'How have they spelled it?' },
    { who: 'Maud', text: 'With a g. I do not even know where they have put it. Ride.' },
  ] },
  { id: 'friendsTowns', title: 'Old Silver', lines: [
    { who: 'merchant', text: 'The towns have paid for those roads twice: once to the robbers, once to be rid of them. We can add, Sir {hero}. It is more or less all that we can do.' },
    { who: 'you', text: 'If we lose, he will hang you for it.' },
    { who: 'merchant', text: 'He is hanging us already, Sir {hero}. It is only that he does it a little at a time, and sends us the bill for the rope.' },
    { who: 'merchant', text: 'You shall have silver. Old silver. We have scraped the new sort off our hands.' },
  ] },
  { id: 'friendsChurch', title: 'Under the Lead', lines: [
    { who: 'hermit', text: 'The king gave us a roof. I have been up to look, and every sheet of the lead has a little crown on it.' },
    { who: 'you', text: 'You went up on the roof? At your age?' },
    { who: 'hermit', text: 'I had a ladder, and a grievance. It is astonishing how high one gets.' },
    { who: 'hermit', text: 'I shall pray for both of you. But I shall leave the gate open, with forty beds made up, and I shall not remember why.' },
    { who: 'you', text: 'Forty beds is a lot of beds to forget.' },
    { who: 'hermit', text: 'I am very old. Nobody is ever surprised.' },
  ] },
  { id: 'friendsLords', title: 'Who Would Be King', lines: [
    { who: 'herald', text: 'Nine lords have read your copies. Eight will ride. The ninth wants to know who would be king afterwards.' },
    { who: 'you', text: 'All nine have read them?' },
    { who: 'herald', text: 'I read it aloud to three of them. One of those three cannot read. I have promised not to say which, and I notice that you are all looking at the same man.' },
    { who: 'you', text: 'I have not thought about it.' },
    { who: 'herald', text: 'That is what I told him. He said that in that case he would ride, too.' },
  ] },
  { id: 'hostGrown', title: 'Old Sellswords', lines: [
    { who: 'captain', text: 'Half of these fought against you last year. I asked one why he had come. He wanted to be on the side that learns people\'s names.' },
    { who: 'you', text: 'What is his name?' },
    { who: 'captain', text: 'There. You see? It is Piers. He has got a bad tooth and a wife in {town}. I knew that you would ask, so I found out.' },
  ] },
  { id: 'breadDone', title: 'Bread for a Host', lines: [
    { who: 'narrator', text: 'Sixty carts. {captain} goes along the line with a tally stick, as happy as you have ever seen him.' },
    { who: 'you', text: 'You have counted that cart twice.' },
    { who: 'captain', text: 'I have counted all of them twice. It is the happiest day of my life. Leave me alone.' },
    { who: 'captain', text: 'They sing about the charge. Nobody sings about the bacon. Nobody ever won without the bacon.' },
  ] },
  { id: 'fieldWon', title: 'The King\'s Host', lines: [
    { who: 'narrator', text: 'They were better armed, and there were more of them. By evening the king\'s host is a great many men walking home.' },
    { who: 'you', text: 'Let them go. They have been told that we are robbers. Let them walk home and say what we were like.' },
    { who: 'captain', text: 'I am perfectly all right. It is the other knee, now.' },
    { who: 'you', text: 'Sit down, before you fall down.' },
    { who: 'captain', text: 'If I sit down I shall have to be carried, and there is nobody here that I trust to do it. The last one kept my spoon.' },
    { who: 'Maud', text: 'The bridge is held. It is Perrin, and he is alone. He says that he will talk to you, and nobody else.' },
  ] },
  { id: 'bridgePromise', title: 'Half', lines: [
    { who: 'Perrin', text: 'You got on in the world first. I have been waiting for the hand up.' },
    { who: 'Perrin', text: 'Half, you said. Half a village, and a mill that owes a priest. He offered me the March.' },
    { who: 'Perrin', text: 'I cannot go back, and I cannot let you by. So it will have to be staves again.', by: { archer: 'I cannot go back, and I cannot let you by. So it is the two of us again, and no straw this time. You will want your thirty paces. I remember.', thief: 'I cannot go back, and I cannot let you by. So it will have to be the green again, only without the wood.' } },
  ] },
  { id: 'bridgeSilver', title: 'A Friend\'s Wages', lines: [
    { who: 'Perrin', text: 'You got on in the world first. I have been waiting for the hand up.' },
    { who: 'Perrin', text: 'You gave me your wages. I would have forgiven you if you had spent them on yourself.' },
    { who: 'Perrin', text: 'I cannot go back, and I cannot let you by. So it will have to be staves again.', by: { archer: 'I cannot go back, and I cannot let you by. So it is the two of us again, and no straw this time. You will want your thirty paces. I remember.', thief: 'I cannot go back, and I cannot let you by. So it will have to be the green again, only without the wood.' } },
  ] },
  { id: 'bridgeWait', title: 'Very Patient', lines: [
    { who: 'Perrin', text: 'You got on in the world first. I have been waiting for the hand up.' },
    { who: 'Perrin', text: 'Be patient, you said. You can see how far it has got me. I am at the end of a bridge.' },
    { who: 'Perrin', text: 'I cannot go back, and I cannot let you by. So it will have to be staves again.', by: { archer: 'I cannot go back, and I cannot let you by. So it is the two of us again, and no straw this time. You will want your thirty paces. I remember.', thief: 'I cannot go back, and I cannot let you by. So it will have to be the green again, only without the wood.' } },
  ] },
  { id: 'perrinEnd', title: 'Whichever of Us', lines: [
    { who: 'narrator', text: 'He sits down in the road, as he once sat down in the grass at {seat}. He is not laughing this time.' },
    { who: 'you', text: 'I thought about you every day, down in that hole. I thought, at least Perrin is all right.' },
    { who: 'Perrin', text: 'Do not. I can manage it all, if you will only not be nice about it.' },
    { who: 'Perrin', text: 'Go on, then. A month of scouring mail, was it?' },
  ], choices: [
    { id: 'spare', text: 'Give him your hand', reply: [
      { who: 'narrator', text: 'He looks at it for a long time. Then he takes it, and you pull him up after you.' },
      { who: 'Perrin', text: 'There is a postern by the tannery. I have the keeping of the bar.' },
    ] },
    { id: 'kill', text: 'Finish it', reply: [
      { who: 'narrator', text: 'It is quick. You were both taught to be quick, by the same people. Maud puts her cloak over him.' },
      { who: 'Maud', text: 'He was always cold in the mornings.' },
    ] },
  ] },
  { id: 'wallsPerrin', title: 'The Postern by the Tannery', lines: [
    { who: 'narrator', text: 'The postern is open. The bar has been laid neatly along the foot of the wall.' },
    { who: 'Perrin', text: 'I oiled the hinges. It seemed the least that I could do. No, it is not the least. I have done a good deal less than that.' },
    { who: 'Maud', text: 'So he did learn something.' },
    { who: 'narrator', text: 'By noon a spear on a green field is flying over {court}. Nobody in the street looks up, and then, one after another, they do.' },
  ] },
  { id: 'wallsTaken', title: 'The Walls of {court}', lines: [
    { who: 'narrator', text: 'It takes all day, and it takes people whose names you learned at the ford.' },
    { who: 'Maud', text: 'Piers is over the wall! Did you see? With that tooth!' },
    { who: 'narrator', text: 'By evening a spear on a green field is flying over {court}. Nobody in the street looks up, and then, one after another, they do.' },
  ] },
  { id: 'chess', title: 'The Small Room', lines: [
    { who: 'narrator', text: '{king} is in the small room. There is a fire, and a chessboard, and nobody else.' },
    { who: 'you', text: 'You did not run.' },
    { who: 'king', text: 'Where to? I have made quite sure that every road in the realm is full of robbers.' },
    { who: 'king', text: 'Two packs. I always did forget the shepherd.' },
    { who: 'you', text: 'You will be looked after, sire. There is a roof at {abbey}. I am told that you paid for the lead.' },
    { who: 'king', text: 'Is there a board? I do not mind about anything else very much. But I should like there to be a board.' },
    { who: 'king', text: 'There it is, on the chair. It is a ridiculous object, but people become upset when nobody is wearing it.' },
  ] },
  { id: 'crown', title: 'The Crown', lines: [
    { who: 'narrator', text: 'The doors are open. Nine lords, the towns, the abbey, and a woman from {rivalSeat} who has brought her hay fork. They are all looking at you.' },
    { who: 'herald', text: 'They would like to know what they should shout. I said that I would ask.' },
  ], choices: [
    { id: 'take', text: 'Put it on', reply: [
      { who: 'narrator', text: 'It is heavier than the box was. {lord} comes up the hall on his bad leg and begins, with some difficulty, to kneel.' },
      { who: 'you', text: 'Not you, my lord.' },
      { who: 'lord', text: 'Why not? The floor is dry, at least.' },
    ] },
    { id: 'trust', text: 'Leave it on the chair, and rule until the lords can choose', reply: [
      { who: 'you', text: 'I will sit next to it. When nobody is hungry on somebody\'s orders, you can decide who wears it.' },
      { who: 'herald', text: 'The ninth lord says that this is why it will be you.' },
      { who: 'narrator', text: 'It stays on the chair for a year. Then one morning they put it on you while you are busy with the accounts.' },
    ] },
  ] },
  { id: 'crownAlone', title: 'The Crown', lines: [
    { who: 'narrator', text: 'The doors are open. Nine lords, the towns, the abbey, and a woman with a hay fork. There is a gap where one of them ought to be.' },
    { who: 'herald', text: 'They would like to know what they should shout. I said that I would ask.' },
  ], choices: [
    { id: 'take', text: 'Put it on', reply: [
      { who: 'narrator', text: 'It is heavier than the box was. {captain} comes up the hall in his good coat and begins, with some difficulty, to kneel.' },
      { who: 'you', text: 'He would have made a joke about the floor.' },
      { who: 'captain', text: 'He would, my lord. It is dry, at least.' },
    ] },
    { id: 'trust', text: 'Leave it on the chair, and rule until the lords can choose', reply: [
      { who: 'you', text: 'I have taken one chair already, and I have not had a night\'s sleep in it. You decide who wears that.' },
      { who: 'herald', text: 'The ninth lord says that this is why it will be you.' },
      { who: 'narrator', text: 'It stays on the chair for a year. Then one morning they put it on you while you are busy with the accounts.' },
    ] },
  ] },
  { id: 'yardAgain', title: 'The Yard', lines: [
    { who: 'narrator', text: 'Spring. Four of them stand in the mud of the yard at {seat}: two farm boys, a carter\'s daughter, and a very small one with a borrowed spear.' },
    { who: 'captain', text: 'You are not soldiers. You are four mouths the kitchen did not ask for.' },
    { who: 'narrator', text: 'The very small one is staring at you. He asks whether it is true that you began here.' },
    { who: 'you', text: 'It is true. I had a spear that was taller than I was, and I had borrowed that.' },
    { who: 'you', text: 'You see that field? I weeded it.' },
    { who: 'Maud', text: 'He cried. I saw him.' },
    { who: 'you', text: 'I did not cry.' },
    { who: 'captain', text: 'On the green, the two of you. And lean those spears on the wall, before somebody loses an eye!' },
  ] },
  { id: 'yardAgainPerrin', title: 'The Yard', lines: [
    { who: 'narrator', text: 'Spring. Four of them stand in the mud of the yard at {seat}: two farm boys, a carter\'s daughter, and a very small one with a borrowed spear.' },
    { who: 'captain', text: 'You are not soldiers. You are four mouths the kitchen did not ask for.' },
    { who: 'Perrin', text: 'He says that every year. Staves, on the green, the two of you. And whichever of you gets on in the world first, remember the other one.', by: { archer: 'He says that every year. Five arrows each, the two of you, and mind the geese. And whichever of you gets on in the world first, remember the other one.', thief: 'He says that every year. Wood, on the green, the two of you. And whichever of you gets on in the world first, remember the other one.' } },
    { who: 'narrator', text: 'The very small one is staring at you. He asks whether it is true that you began here.' },
    { who: 'you', text: 'It is true. I had a spear that was taller than I was, and I had borrowed that.' },
    { who: 'you', text: 'You see that field? I weeded it.' },
    { who: 'Maud', text: 'He cried. I saw him.' },
    { who: 'you', text: 'I did not cry.' },
    { who: 'Perrin', text: 'He did. I will show you the place.' },
  ] },
  { id: 'finale', title: 'Here Ends the Tale', lines: [
    { who: 'narrator', text: 'Here ends the tale of {Hero}, who came to {seat} with a borrowed spear, and kept a realm as one keeps a field.' },
    { who: 'narrator', text: 'The road is open. The mill at {seat} has a new wheel, and the priest has been paid. On the south side of the churchyard, where it is warm, somebody always leaves a piece of cheese.' },
    { who: 'narrator', text: 'There are always more wolves, and somebody has to sit up with the sheep.' },
  ] },
  // ---- the Round Table: offers of the quests that were told in the first script's main line ----
  { id: 'ladyOffer', title: 'The Water at Dusk', lines: [
    { who: 'hermit', text: 'The boar\'s tusks, and the king\'s comb. Good. That is the hunt done. Now you must be given something, and that is harder than taking it.' },
    { who: 'you', text: 'What does she want for it?' },
    { who: 'hermit', text: 'She lends. She does not sell. It is a distinction that has escaped a great many kings.' },
    { who: 'hermit', text: 'Go to the shore of the mere between dusk and dawn, and wait. If she comes, do not talk. You are not at your best when you talk.' },
  ] },
  { id: 'perilousOffer', title: 'The Third Thing', lines: [
    { who: 'hermit', text: 'A sword from the water. Then there is only the chapel left. Black knights keep it, and what they keep it from I have never been able to learn.' },
    { who: 'you', text: 'And if they do not let me by?' },
    { who: 'hermit', text: 'Then you will be in very good company. It is a full churchyard.' },
  ] },
  { id: 'siegeOffer', title: 'An Empty Seat', lines: [
    { who: 'hermit', text: 'The boar, the lake and the chapel. There is a hall at {court} with a round table in it that nobody has sat at for a hundred years. Go in and look at the seats.' },
    { who: 'you', text: 'Only look?' },
    { who: 'hermit', text: 'You will find that you want to sit down. Everybody does. It is only that most of them have been wrong.' },
  ] },
  { id: 'roundTable', title: 'The Siege Perilous', lines: [
    { who: 'narrator', text: 'The hall is locked, and the key is in the lock. The table fills half of it: oak, painted in segments like a wheel, with a name in gold on every seat. One seat is blank.' },
    { who: 'you', text: 'Kay. Bors. Gareth. I had thought that somebody made them up.' },
    { who: 'narrator', text: 'You sit down in it. Nothing happens. Then letters of gold rise in the wood under your hand, one at a time, and spell your name.' },
    { who: 'A Voice at the Door', text: 'There you are. We had begun to think that nobody would dare to look.' },
    { who: 'you', text: 'Who are you?' },
    { who: 'A Voice at the Door', text: 'Somebody who dusts. You have no idea how long it takes to dust a table that size.' },
  ] },
  { id: 'grailOffer', title: 'One Question', lines: [
    { who: 'hermit', text: 'You have sat at the table, so I may tell you this. Far from here a king with a wound fishes in a river, because it is the only thing he can do. His land is as sick as he is.' },
    { who: 'you', text: 'Why does nobody help him?' },
    { who: 'hermit', text: 'Everybody is very sorry for him. They bow, and they say nothing, and they go home. It is what good manners are for.' },
    { who: 'hermit', text: 'You will see something pass through his hall. When you do, ask about it. Perceval did not, and he was sorry for the rest of his life.' },
  ] },
  { id: 'avalonOffer', title: 'What the Lake Lends', lines: [
    { who: 'hermit', text: 'There was a light on the mere last night, and a boat with nobody rowing it. I think that somebody has come for something she lent you.' },
    { who: 'you', text: 'She said that I might keep it for as long as I had a use for it.' },
    { who: 'hermit', text: 'Yes. I wonder whether you will agree with each other, about how long that is.' },
  ] },
  // ---- side quests ----
  { id: 'trialCall', title: 'The Judgement of God', lines: [
    { who: 'priest', text: 'A widow is accused of moving a boundary stone, by a man of {rivalSeat} who wants her field. He demands trial by combat.' },
    { who: 'you', text: 'Did she move it?' },
    { who: 'priest', text: 'It is the size of an ox. She is the size of a hen.' },
    { who: 'priest', text: 'She is sixty and has a bad hip. The law allows her a champion. His is already on the green. Will you stand for her?' },
    { who: 'The Widow', text: 'I shall not ask you, sir. I have only come to stand here. But if you do it, stand to his left. He has a stiff neck. I watched him eat.' },
  ] },
  { id: 'trialWon', title: 'The Verdict', lines: [
    { who: 'narrator', text: 'The champion yields with your blade at his throat. The crowd on the green roars and the widow weeps.', by: { archer: 'The champion yields, with your arrow on the string and its head a yard from his visor. The crowd on the green roars and the widow weeps.' } },
    { who: 'narrator', text: 'Whether God gave the verdict or your {arm} did, the boundary stone stays where it is.' },
    { who: 'The Widow', text: 'There is a pie. I made it this morning, before I knew. I thought that somebody would be hungry, whichever way it went.' },
  ] },
  { id: 'trialLord', title: 'Mark It', lines: [
    { who: 'lord', text: '{rival} sends hired champions to steal widows\' fields. Mark that, Sir {hero}. A man who will do that will do anything.' },
    { who: 'you', text: 'It was only one field, my lord.' },
    { who: 'lord', text: 'It is always only one field. That is how one eats a country.' },
  ] },
  { id: 'greenHall', title: 'The Green Knight', lines: [
    { who: 'narrator', text: 'The feast is half eaten when a knight rides into the hall. His horse is green. So is his beard, and so is the rest of him.' },
    { who: 'The Green Knight', text: 'A game. One of you strikes me a blow with this axe, and when the season turns I return it.' },
    { who: 'you', text: 'And if the blow is a good one?' },
    { who: 'The Green Knight', text: 'Oh, I do hope so. It is so dull when they tickle.' },
    { who: 'narrator', text: 'Everybody studies the tablecloth. {lord} studies you.' },
    { who: 'you', text: 'I will play.' },
    { who: 'narrator', text: 'Your blow takes his head clean off. The body walks over and picks it up by the hair, and the head opens its eyes.' },
    { who: 'lord', text: 'You might have hit him gently. No. I suppose that I should have done the same. Eat something. Somebody has to finish the goose.' },
    { who: 'The Green Knight', text: 'The Green Chapel, Sir {hero}. Do not make me come looking for you.' },
  ] },
  { id: 'girdle', title: 'The Green Girdle', lines: [
    { who: 'narrator', text: 'On the road you lodge at a castle whose lord is out hunting. In the morning his lady comes to you with a gift: a girdle of green silk worked with gold.' },
    { who: 'you', text: 'Lady, I am on my way to have my head cut off. I am not sure that I am good company.' },
    { who: 'The Lady of the Castle', text: 'On the contrary. It is so restful, to meet a man who has no plans.' },
    { who: 'The Lady of the Castle', text: 'Whoever wears this cannot be slain by any blow. Take it. Tell no one; least of all my husband.' },
  ], choices: [
    { id: 'take', text: 'Take the girdle, and keep it secret', reply: [{ who: 'narrator', text: 'You knot it under your surcoat. It is very light. It does not feel like cheating, quite.' }] },
    { id: 'refuse', text: 'Refuse it: you will face the axe as you are', reply: [{ who: 'The Lady of the Castle', text: 'Then you are either very brave or very foolish. My husband will be pleased with you either way.' }] },
  ] },
  { id: 'greenEndRefused', title: 'The Green Chapel', lines: [
    { who: 'The Green Knight', text: 'Enough. You have paid your blow. And you refused my wife\'s girdle: oh yes, I sent her.' },
    { who: 'you', text: 'You sent her?' },
    { who: 'The Green Knight', text: 'It was her idea. Most of the good ones are.' },
    { who: 'The Green Knight', text: 'I have tested many knights. You are the truest of them. Take this instead.' },
    { who: 'narrator', text: 'He laughs, and goes back into the hill as if it were a door.' },
  ] },
  { id: 'greenEndGirdle', title: 'The Green Chapel', lines: [
    { who: 'The Green Knight', text: 'Enough. You have paid your blow, and you wore the girdle my wife gave you. I sent her to test you.' },
    { who: 'you', text: 'I am ashamed of it.' },
    { who: 'The Green Knight', text: 'Good. I was only going to nick your neck. That will have hurt a great deal more.' },
    { who: 'The Green Knight', text: 'You loved your life a little too well to be honest about it. That is a small fault in a knight. Keep the girdle, and let it remind you.' },
    { who: 'narrator', text: 'He laughs, and goes back into the hill as if it were a door.' },
  ] },
  { id: 'hermitTale', title: 'The Hermit', lines: [
    { who: 'hermit', text: 'You have the look of a man who has heard of the Round Table and does not believe in it.' },
    { who: 'you', text: 'I have been hungry on too many roads to believe in a table.' },
    { who: 'hermit', text: 'That is a very good answer. I must remember it.' },
    { who: 'hermit', text: 'It stands at {court}. One seat is always empty: the wrong man dies in it, and the right one finds his name there in gold.' },
    { who: 'hermit', text: 'Three things first. Kill the king of boars, take a sword from the Lady of the Lake, and come out of the Chapel Perilous alive.' },
    { who: 'you', text: 'And then?' },
    { who: 'hermit', text: 'Then go to {court}, sit down, and find out.' },
  ] },
  { id: 'twrchDone', title: 'The King of Boars', lines: [
    { who: 'narrator', text: 'In the old Welsh tale, Arthur hunted the boar Twrch Trwyth from Ireland across all Wales to the Severn, to take the comb and shears that lay between its ears.' },
    { who: 'you', text: 'He was tired. I think that he had been waiting for somebody to get it over with.' },
    { who: 'narrator', text: 'Your boar has no comb between its ears, only an old spear-head grown over with bristle. You take its tusks for the hermit, and something else, carved bone, tangled in its mane.' },
  ] },
  { id: 'ladyScene', title: 'The Lady of the Lake', lines: [
    { who: 'narrator', text: 'Mist lies on the water. Out in the middle the surface stirs, and an arm rises from it, clothed in white samite.' },
    { who: 'narrator', text: 'In its hand is a weapon. You wade out, though the water is cold enough to stop your heart, and take it. The arm sinks without a ripple.' },
    { who: 'you', text: 'Why me?' },
    { who: 'The Lady of the Lake', text: 'You waited, and you did not talk. I can tell that it was difficult for you.' },
    { who: 'The Lady of the Lake', text: 'Take it, and use it well. When you can use it no longer, give it back to the water.' },
  ] },
  { id: 'perilousDone', title: 'The Chapel Perilous', lines: [
    { who: 'narrator', text: 'In the old book, Lancelot found a chapel guarded by thirty knights in black, who gave way before him; inside, a dead knight lay under a silk cloth.' },
    { who: 'narrator', text: 'Here the black knights did not give way. You had to cut a road through them. In the chapel there is only cold ash on the altar, and a smell of old blood.' },
    { who: 'you', text: 'Is that all? Ash?' },
    { who: 'narrator', text: 'Nobody answers. You had not really thought that they would. But you stay for a while, and sweep the altar with your sleeve, before you go.' },
  ] },
  { id: 'grail', title: 'The Fisher King', lines: [
    { who: 'narrator', text: 'A crippled king sits fishing by the river, because fishing is the only thing his wound allows him. He takes you up to his hall.' },
    { who: 'narrator', text: 'A procession passes through the hall: a lance that bleeds from its point, a silver dish, and a maiden carrying a cup that shines brighter than all the candles.' },
    { who: 'narrator', text: 'Nobody at the tables says a word about it. They are looking at their plates. The king is looking at you.' },
    { who: 'narrator', text: 'Perceval saw this once and said nothing, because he had been taught that a knight does not ask questions. The land stayed waste for his silence.' },
  ], choices: [
    { id: 'ask', text: 'Ask: "Whom does the Grail serve?"', reply: [
      { who: 'The Fisher King', text: 'At last. At last someone asks.' },
      { who: 'narrator', text: 'The king stands, healed. Outside, they say, the fields of his land turned green again that same night.' },
    ] },
    { id: 'silent', text: 'Say nothing, as a courteous knight should', reply: [
      { who: 'narrator', text: 'The procession passes and the hall goes dark. In the morning the castle is gone, and you are alone by the river.' },
      { who: 'narrator', text: 'Some questions have to be asked while they can be.' },
    ] },
  ] },
  { id: 'debtorOffer', title: 'Eleven Coins', lines: [
    { who: 'lady', text: 'He owed eleven coins for a goose. He paid it. Then he owed eleven coins for the straw that he lay on while they found out that he had paid it.' },
    { who: 'you', text: 'Have you told anybody?' },
    { who: 'lady', text: 'I have told everybody. They tell me that it is a shame. I know that it is a shame, dear, I was there.' },
    { who: 'lady', text: 'I have been to the clerk. The clerk says there is no such prisoner. I took him a loaf this morning, so there is.' },
    { who: 'you', text: 'Which lord?' },
    { who: 'lady', text: 'Does it matter, dear? They all buy the same locks.' },
  ] },
  { id: 'debtorDone', title: 'And a Pig', lines: [
    { who: 'lady', text: 'He came in at the door and asked what there was to eat. I hit him with the ladle. Then I cried a good deal.' },
    { who: 'you', text: 'Is he well?' },
    { who: 'lady', text: 'He is thin, and he has learned some words. He asked me to say thank you, but he is asleep, and I am not going to wake him for that.' },
    { who: 'lady', text: 'Here. It is eleven coins. I want it to go to somebody who earned it, for once. And this was his grandfather\'s, and he is not to have it, he would only owe somebody for it.' },
  ] },
  { id: 'waylandOffer', title: 'Wayland\'s Smithy', lines: [
    { who: 'smith', text: 'The old barrow on the down? Wayland\'s Smithy. Leave your blade and a silver coin on the stone at night, and by morning it has an edge.' },
    { who: 'you', text: 'Does anybody ever see him?' },
    { who: 'smith', text: 'My uncle sat up one night to look. He would never tell us what he saw. But he always left two coins after that.' },
    { who: 'smith', text: 'I do not believe it, mind. I have just never had the nerve to try.' },
  ] },
  { id: 'waylandLeave', title: 'A Coin on the Stone', lines: [
    { who: 'narrator', text: 'You lay your blade and a silver coin on the capstone and walk away without looking back, as the stories say you must.' },
  ] },
  { id: 'waylandBack', title: 'Wayland\'s Work', lines: [
    { who: 'narrator', text: 'The coin is gone. Your blade lies where you left it, with a new edge. You would swear it is sharper than any edge a smith ever put on it.' },
    { who: 'narrator', text: 'Beside it in the wet grass is the mark of a very large bare foot, and only one of them.' },
  ] },
  { id: 'shieldsOffer', title: 'The Shields of {shieldCity}', lines: [
    { who: 'captain', text: 'Show me yours. Hm. It will stop three blows from an axe, and the fourth will come in to see you.' },
    { who: 'captain', text: 'At {shieldCity} they glue them in seven plies. My captain had one. He died in his bed at seventy, and it was hanging over the bed.' },
    { who: 'you', text: 'Why did you never buy one?' },
    { who: 'captain', text: 'First I never had the money, then I never had the time. You go. And when you come back, let me hold it for a moment.' },
  ] },
  { id: 'shieldsCity', title: '{shieldCity}', lines: [
    { who: 'narrator', text: 'You hear {shieldCity} before you see it. There are forges on both sides of every street, and the river comes out of the city a different colour from the one it went in.' },
    { who: 'The Gatekeeper', text: 'Have a pull at it, if you like. Everybody does. It is a coin a go, and it pays for the paint.' },
    { who: 'narrator', text: 'A shield hangs over the gate. There is an axe in it. The gatekeeper says that the axe has been there for a hundred years, because nobody can get it out.' },
  ] },
  { id: 'shieldsHome', title: 'For a Moment', lines: [
    { who: 'narrator', text: '{captain} turns it over, and finds the mark on the inside with a thumb. The captain puts an arm through the straps and stands there, in the yard, with the rain coming on.' },
    { who: 'captain', text: 'Lighter than I thought.' },
    { who: 'Old Cuddy', text: 'Everything is, by the time you get it.' },
    { who: 'captain', text: 'Take it back. Take it back, before I forget whose it is. And lift it in time. The best shield in the world is no use at your knee.' },
  ] },
  { id: 'gelertOffer', title: 'The Faithful Hound', lines: [
    { who: 'shepherd', text: 'My dog went into the glen after the wolves last night, and he has not come back.' },
    { who: 'you', text: 'How many wolves?' },
    { who: 'shepherd', text: 'I heard four. He will have thought that that was about right. He was never any good at sums.' },
    { who: 'shepherd', text: 'He is called Gelert, after the prince\'s dog in the tale. That one died of somebody not looking twice. Go and look twice.' },
  ] },
  { id: 'gelertFound', title: 'Gelert', lines: [
    { who: 'narrator', text: 'You find the dog in the bracken, torn about the shoulder, standing over a dead wolf. He wags his tail at you.' },
    { who: 'you', text: 'Good dog. Come on. There is somebody at home who has not been to bed.' },
  ] },
  { id: 'gelertHome', title: 'Home', lines: [
    { who: 'shepherd', text: 'Gelert! You old fool. Look at you.' },
    { who: 'narrator', text: 'The shepherd turns his back, and is busy for a time with something in the rafters. The dog lies down on his feet, so that he cannot go anywhere.' },
    { who: 'shepherd', text: 'I have no silver to give you, sir. Take the best of the cheese, and my thanks, which are worth more than they sound.' },
  ] },
  { id: 'shuckOffer', title: 'The Black Dog', lines: [
    { who: 'tavern', text: 'Nobody crosses the moor after dark now. There is a black dog up there as big as a calf, with eyes like coals.' },
    { who: 'you', text: 'Has anybody seen it close to?' },
    { who: 'tavern', text: 'One man has. He says that it was as big as a house. But then he owes me for eleven jugs, and he had just drunk the twelfth.' },
    { who: 'tavern', text: 'It is only a wolf, I tell them. A big one. Prove it, and I stand you ale for a month.' },
  ] },
  { id: 'shuckDone', title: 'Only a Wolf', lines: [
    { who: 'narrator', text: 'It was a wolf: the biggest you have ever seen, black as pitch and grey at the muzzle, with its mate beside it. Its eyes were only eyes after all.' },
    { who: 'you', text: 'All those people, afraid of the dark for a whole winter. I shall have to tell them that it was only a wolf. I do not think that they will thank me.' },
  ] },
  { id: 'shuckPaid', title: 'Ale on the House', lines: [
    { who: 'tavern', text: 'A wolf! I told them so. Ale is on the house, and that\'s a promise. And here: the drovers took up a purse for whoever did it.' },
    { who: 'you', text: 'You did not believe that it was a wolf.' },
    { who: 'tavern', text: 'I did! In the daytime I believed it entirely.' },
  ] },
  { id: 'robinOffer', title: 'The Archer of the Greenwood', lines: [
    { who: 'merchant', text: 'Outlaws took my silver and left me my life. Their leader split a willow wand at a hundred paces, to pass the time while they counted.' },
    { who: 'you', text: 'He gave you your life?' },
    { who: 'merchant', text: 'He gave me my dinner, too. It was my own deer. I mean, it was the king\'s. You know what I mean.' },
    { who: 'merchant', text: 'They say he robs only the rich. I am rich. Bring me his head, or at least my silver.' },
  ] },
  { id: 'robinMeet', title: 'In the Greenwood', lines: [
    { who: 'narrator', text: 'A dozen bows are drawn on you before you see a single man. A tall archer in green steps out of the trees.' },
    { who: 'The Archer in Green', text: 'You have come for the merchant\'s silver. He squeezed it out of his tenants at one coin in every ten, and we gave it back to them. There\'s none left.' },
    { who: 'you', text: 'He says that you stole it.' },
    { who: 'The Archer in Green', text: 'Yes. I have it on very good authority. He told me so himself, at some length.' },
    { who: 'The Archer in Green', text: 'Draw, if you must. Or sit down and eat the king\'s deer with us, and go home with a lighter heart and a better bow.' },
  ], choices: [
    { id: 'fight', text: 'Draw: the merchant paid for his silver', reply: [{ who: 'The Archer in Green', text: 'So be it. Loose!' }] },
    { id: 'spare', text: 'Sit down and eat with them', reply: [{ who: 'narrator', text: 'The venison is good and the ale is better. In the morning the archer gives you a gift and a warning: the merchant will not thank you.' }] },
  ] },
  { id: 'robinBackFight', title: 'The Merchant', lines: [
    { who: 'merchant', text: 'Dead, are they? Good. And the silver went to the peasants? Then the peasants can pay me again at Michaelmas.' },
    { who: 'you', text: 'They had nothing. I looked in the pots.' },
    { who: 'merchant', text: 'Then what were they so cheerful about?' },
  ] },
  { id: 'robinBackSpare', title: 'The Merchant', lines: [
    { who: 'merchant', text: 'You ate with them? I see. Well, I paid you for nothing, and I suppose that is my lesson.' },
    { who: 'you', text: 'They asked me to give you this. It is a receipt.' },
    { who: 'merchant', text: 'He has very good handwriting. That is what I cannot forgive.' },
  ] },
  { id: 'relicOffer', title: 'The Stolen Relic', lines: [
    { who: 'hermit', text: 'Thieves have the finger-bone of our saint. They wanted the gold box, not the finger, but they have both.' },
    { who: 'you', text: 'Does it work miracles?' },
    { who: 'hermit', text: 'It got forty monks up before dawn, every day for two hundred years. I do not know what you would call that.' },
    { who: 'hermit', text: 'They are in the old quarry in the wood. Bring the saint home. All of him that we had.' },
  ] },
  { id: 'relicHome', title: 'The Saint Comes Home', lines: [
    { who: 'hermit', text: 'Our saint is home. The brothers will sing for you at every office for a year.' },
    { who: 'you', text: 'One of them asked me whether it was true that he was cursed now.' },
    { who: 'hermit', text: 'What did you say?' },
    { who: 'you', text: 'I said that he should give up robbing, and see whether it helped.' },
    { who: 'hermit', text: 'Take this. The reliquary\'s guardians left it in the quarry, and it is better in a knight\'s hands than a robber\'s.' },
  ] },
  { id: 'merlinOffer', title: 'The Old Man at the Stone', lines: [
    { who: 'hermit', text: 'There is an old man who sits at the standing stone on the hill on clear nights. He says his name is Myrddin: Merlin. He is either mad or he isn\'t.' },
    { who: 'hermit', text: 'Either way, he asked for you by name.' },
    { who: 'you', text: 'I have never told him my name.' },
    { who: 'hermit', text: 'No. That was what I noticed, too.' },
  ] },
  { id: 'merlinScene', title: 'Merlin', lines: [
    { who: 'Merlin', text: 'When I was a boy a king wanted my blood to hold up his tower. I told him to dig instead. There were two dragons under it. There usually are.' },
    { who: 'you', text: 'Under everything?' },
    { who: 'Merlin', text: 'Under everything that keeps falling down. People will put up another tower. It is so much easier than looking.' },
    { who: 'Merlin', text: 'Here is a prophecy, free: you will be remembered for one thing you did, and for nothing you meant. Go home. You are cold.' },
    { who: 'narrator', text: 'When you look back, the hilltop is empty. But you come down it knowing more than you did.' },
  ] },
  { id: 'ragnelleOffer', title: 'The Loathly Lady', lines: [
    { who: 'lady', text: 'Sir knight! Yes, you. Answer me a riddle, and I will give you a gift fit for a king.' },
    { who: 'you', text: 'And if I get it wrong?' },
    { who: 'lady', text: 'Then you get it wrong, dear, and you come back when you have thought. I have been asking for four hundred years. I am in no hurry.' },
    { who: 'lady', text: 'It once saved King Arthur\'s head, so take a moment over it.' },
  ] },
  { id: 'ragnelleRiddle', title: 'The Riddle', lines: [
    { who: 'lady', text: 'So, sir knight: what is it that women most desire?' },
    { who: 'you', text: 'May I ask you something first? What do you want, yourself?' },
    { who: 'lady', text: 'Oh, you are close. You are very close. No, I am not going to help you.' },
  ], choices: [
    { id: 'beauty', text: 'To be fair of face, and young', reply: [{ who: 'lady', text: 'Wrong, and you should be glad it costs you nothing. Arthur would have lost his head.' }] },
    { id: 'riches', text: 'Riches, and fine clothes', reply: [{ who: 'lady', text: 'Wrong, and you should be glad it costs you nothing. Arthur would have lost his head.' }] },
    { id: 'lover', text: 'A handsome lover', reply: [{ who: 'lady', text: 'Ha! Wrong. Arthur would have lost his head.' }] },
    { id: 'sovereignty', text: 'Sovereignty: to have their own way', reply: [
      { who: 'lady', text: 'Sovereignty. Their own way. The answer that saved a king\'s neck.' },
      { who: 'lady', text: 'Here is your gift. It belonged to a lady who knew how to keep a knight hidden from his enemies.' },
    ] },
  ] },
  { id: 'tourneyOffer', title: 'The Tournament', lines: [
    { who: 'herald', text: 'Oyez, oyez! A tournament on the meadow at {town}: a purse of silver and a gold collar!' },
    { who: 'you', text: 'Who is it for?' },
    { who: 'herald', text: 'The town. They have a new roof on the guildhall, and they would like as many people as possible to look at it.' },
    { who: 'herald', text: 'Two bouts, with blunted swords. Well, mostly blunted.', by: { archer: 'Two matches at the straw, five arrows each. The geese have been moved. Well, mostly moved.' } },
  ] },
  { id: 'tourneyWon', title: 'The Prize', lines: [
    { who: 'herald', text: 'The prize goes to Sir {hero}! The purse and the collar, and the ransoms of two knights besides!', by: { archer: 'The prize goes to Sir {hero}! The purse and the collar, and an arrow with a silver shaft besides!' } },
    { who: 'herald', text: 'Would you mind turning round, sir, and waving? That side has paid as well.' },
  ] },
  { id: 'herneOffer', title: 'Herne\'s Oak', lines: [
    { who: 'priest', text: 'The verderers will not go into the old forest by night. They say Herne the Hunter rides there, with antlers on his head.' },
    { who: 'you', text: 'You do not sound very sure about the ghosts.' },
    { who: 'priest', text: 'I have not been asked to bury a ghost. I have been asked to bury four charcoal burners. Will you go?' },
    { who: 'priest', text: 'I am a priest, and I do not believe in ghosts. I believe in wolves. Something is killing the forest folk.' },
  ] },
  { id: 'herneDone', title: 'The Wild Hunt', lines: [
    { who: 'narrator', text: 'The hunt was a pack of wolves led by a grey old dog-wolf. But at the edge of your sight, for a moment, there was a rider among the oaks with antlers on his head.' },
    { who: 'narrator', text: 'Then there wasn\'t.' },
    { who: 'you', text: 'I shall say that it was wolves. It was wolves.' },
  ] },
  { id: 'pilgrimsOffer', title: 'The Pilgrims\' Road', lines: [
    { who: 'priest', text: 'A party of pilgrims sets out for {abbey} at dawn, to pray at the shrine and come home with a pewter badge in their hats. Robbers wait on that road.' },
    { who: 'you', text: 'Who is in it?' },
    { who: 'priest', text: 'A miller, a widow on her fifth husband, two nuns, and a cook who ought not to be allowed near a chicken. They will talk all the way. You will hear them for a mile.' },
    { who: 'priest', text: 'Clear it ahead of them, and God will see it, even if the pilgrims never do.' },
  ] },
  { id: 'pilgrimsDone', title: 'At the Shrine', lines: [
    { who: 'narrator', text: 'The road is clear to {abbey}. The pilgrims will never know why their way was quiet. At the shrine a monk sells you a pewter badge, and you find you want one.' },
    { who: 'The Widow of Five Husbands', text: 'Such a quiet road! I was just saying to the miller, I do not know what people are so afraid of.' },
  ] },
  { id: 'wellOffer', title: 'The Holy Well', lines: [
    { who: 'smith', text: 'My girl has the fever. The priest says pray. The wise-woman says water from the holy well in the hills. I have prayed.' },
    { who: 'you', text: 'How old is she?' },
    { who: 'smith', text: 'Six. She knows the name of every horse I have ever shod. She was telling them over in the night, and she got some of them wrong. That is how I know that it is bad.' },
    { who: 'smith', text: 'There are wolves on the hill path. Will you fetch it?' },
  ] },
  { id: 'wellHome', title: 'The Fever Breaks', lines: [
    { who: 'smith', text: 'She drank it and slept, and the fever broke in the night. Holy water or the turn of the illness, I don\'t care which.' },
    { who: 'you', text: 'Is she awake?' },
    { who: 'smith', text: 'She is asking who has been at her bread. It is the best thing that anybody has ever said to me.' },
    { who: 'smith', text: 'I will put an edge on anything of yours, for nothing, as long as I live.' },
  ] },
  { id: 'ransomOffer', title: 'A Knight\'s Ransom', lines: [
    { who: 'lord', text: 'My nephew Sir Odo was taken at the ford and is held at {dest}. Five hundred coins, which is cheap for him, and I have met him.' },
    { who: 'you', text: 'Does he know that it is so little?' },
    { who: 'lord', text: 'He wrote the letter himself. He asked me to offer less.' },
    { who: 'lord', text: 'Take the purse, bring Odo back, and watch the road. Word of a purse travels faster than the purse.' },
  ] },
  { id: 'ransomPaid', title: 'Counted Out', lines: [
    { who: 'narrator', text: 'The ransom is counted out coin by coin on a table in the hall at {dest}. Sir Odo, thinner and cheerful, is handed over with his horse.' },
    { who: 'Sir Odo', text: 'Is that what it came to? I say. They have fed me for more than that. I had begun to think that I should have to buy them something.' },
  ] },
  { id: 'ransomHome', title: 'Odo', lines: [
    { who: 'lord', text: 'Odo! You look terrible. Sir {hero}, my thanks; and his too, when he remembers his manners.' },
    { who: 'Sir Odo', text: 'They have a really excellent cook, uncle. I should not mind being taken there again.' },
  ] },
  { id: 'hueCall', title: 'The Hue and Cry', lines: [
    { who: 'priest', text: 'The silver cup and the paten, gone in the night! And the poor-box, which will disappoint them.' },
    { who: 'you', text: 'What was in the poor-box?' },
    { who: 'priest', text: 'A button. We have all been wondering whose it is.' },
    { who: 'priest', text: 'Two men with a sack were seen wading the ford at dusk. If we do not catch them, the whole hundred pays. Follow them!' },
  ] },
  { id: 'hueCaught', title: 'At the Ford', lines: [
    { who: 'narrator', text: 'The thieves made their stand in the reeds of the ford, the sack between them. The cup is dented. The paten is not.' },
    { who: 'you', text: 'Why the church? There is a rich man in every street.' },
    { who: 'The Elder Thief', text: 'The rich man has a dog.' },
  ] },
  { id: 'hueDone', title: 'The Plate Restored', lines: [
    { who: 'priest', text: 'Bless you. The hundred will not pay twice for the same cup, and I will not have to say Mass out of a wooden bowl.' },
    { who: 'you', text: 'One of them had a button missing.' },
    { who: 'priest', text: 'Did he? Did he really? Then he had put something in. Oh, dear. That does make it more difficult.' },
    { who: 'priest', text: 'I shall mention your name at the altar. God hears; so, more usefully, does your lord.' },
  ] },
  { id: 'pasCall', title: 'The Honourable Pass', lines: [
    { who: 'herald', text: 'Hear the challenge! A knight holds the bridge on the pilgrims\' road, and nobody crosses without breaking a lance or leaving a glove.' },
    { who: 'you', text: 'Ought not somebody to tell her?' },
    { who: 'herald', text: 'We have discussed it. It was felt that it would spoil it.' },
    { who: 'herald', text: 'It is for a lady. She has not been told. Two bouts, sir knight: win both, and the pass is yours.' },
  ] },
  { id: 'pasWon', title: 'The Pass Is Won', lines: [
    { who: 'narrator', text: 'The second knight yields on the planks of the bridge, and the heralds cry your name to the pilgrims on the road.' },
    { who: 'you', text: 'And the lady?' },
    { who: 'herald', text: 'She crossed by it this morning, with a basket. She asked whether there had been an accident.' },
    { who: 'herald', text: 'The keeper of the pass leaves his glove on the parapet, and his collar with it. He says it is lighter to lose than to wear.' },
  ] },
  { id: 'usurperNews', title: 'The Usurper', lines: [
    { who: 'herald', text: 'Lord, a kinsman of {rival}\'s has gathered every man that lost a farm to you, and named himself lord of {rivalSeat}.' },
    { who: 'you', text: 'Has he a claim?' },
    { who: 'herald', text: 'His mother was a cousin. But it is not the mother that they follow, lord. It is the farms. I am sorry. You did ask.' },
    { who: 'herald', text: 'They are camped on a field by the river, and he has had a banner made. He seems quite serious.' },
  ] },
  { id: 'camlannField', title: 'The Field', lines: [
    { who: 'narrator', text: 'The first rush breaks on your shields. Behind it, on a black horse, the usurper waits with his sword drawn and his visor down.' },
    { who: 'Maud', text: 'He has put all of his farmers in the front. I will shoot over them, if you will only get to him quickly.' },
  ] },
  { id: 'usurperDown', title: 'The Sword of Peace', lines: [
    { who: 'narrator', text: 'The usurper goes down at last and does not rise. His sword is a strange old blade with a golden hilt, the kind that hangs in a treasury and is carried in processions.' },
    { who: 'you', text: 'Tell the others that they can go home. Tell them that they have still got one.' },
    { who: 'narrator', text: 'In the old romance Mordred stole such a sword, Clarent, the sword of peace, and killed his king with it. Not this time.' },
  ] },
  { id: 'camlannDone', title: 'After Camlann', lines: [
    { who: 'lord', text: 'Arthur fell at Camlann and was carried to Avalon. You walked off your field. That is the better story.' },
    { who: 'you', text: 'I gave the farms back, my lord.' },
    { who: 'lord', text: 'I heard. It will cost you a great deal, and you will be glad of it when you are my age, which is a thing that I cannot say about most of what I bought.' },
    { who: 'lord', text: 'No one will dispute {rivalSeat} with you now. Look higher.' },
  ] },
  { id: 'avalon', title: 'The Barge to Avalon', lines: [
    { who: 'narrator', text: 'At dusk a black barge comes across the mere with three queens in it, hooded, and no one at the oars.' },
    { who: 'narrator', text: 'When Arthur lay dying, he bade Sir Bedivere throw Excalibur into the water. Twice Bedivere hid it, because it was too fine to lose. The third time he threw it, and an arm in white samite caught it, brandished it three times and drew it under.' },
    { who: 'The Queen of the Barge', text: 'What the lake lends, the lake takes back, in the end. Will you give, sir knight, or keep?' },
  ], choices: [
    { id: 'return', text: 'Give your best blade to the water', reply: [
      { who: 'narrator', text: 'An arm in white samite rises out of the mere, catches it by the hilt, brandishes it three times, and is gone.' },
      { who: 'The Queen of the Barge', text: 'Then you will be remembered as Bedivere was not: the first time.' },
    ] },
    { id: 'keep', text: 'Keep it: a lord needs his sword', reply: [
      { who: 'The Queen of the Barge', text: 'So said Bedivere, twice. Keep it, then, and this besides. You will need them both.' },
      { who: 'narrator', text: 'Something is left on the shore where the barge touched: arms of an older make than any you have seen.' },
    ] },
  ] },
  { id: 'fountainOffer', title: 'The Knight of the Fountain', lines: [
    { who: 'captain', text: 'Seven years ago I found a spring under a pine, with a basin on a chain. I poured water on the stone. I do not know why. One does.' },
    { who: 'you', text: 'You have never told anybody?' },
    { who: 'captain', text: 'I said that I fell off. I have been the man who fell off for seven years. You have no idea how much I have been made to eat of it.' },
    { who: 'captain', text: 'The sky went black, it hailed, and a knight in red knocked me off my horse without a word. Go and do better.' },
  ] },
  { id: 'fountainBasin', title: 'The Spring under the Pine', lines: [
    { who: 'narrator', text: 'The spring is cold enough to hurt. The basin on its chain is gold, or looks it. The stone beside the spring is an emerald, or looks it.' },
    { who: 'narrator', text: 'It is so quiet here that you can hear your horse thinking. There is a dent in the turf, about the size of a captain.' },
  ], choices: [
    { id: 'pour', text: 'Pour a basin of water on the stone', reply: [
      { who: 'narrator', text: 'Thunder. Hail. The pines bend and crack. Then silence, and birdsong, and hoofbeats.' },
      { who: 'Esclados the Red', text: 'Who has broken my forest? You will answer for every tree.' },
    ] },
    { id: 'leave', text: 'Leave the stone alone', reply: [
      { who: 'narrator', text: 'You drink, and ride on. Some doors are best left shut; though you will never know what was behind this one.' },
    ] },
  ] },
  { id: 'fountainWon', title: 'The Fountain Kept', lines: [
    { who: 'narrator', text: 'The red knight yields, and rides back into the forest towards a castle you cannot see from here.' },
    { who: 'narrator', text: 'When you tell {captain}, he swears for a while. Seven years, and all it wanted was a bigger horse.', by: { archer: 'When you tell {captain}, he swears for a while. Seven years, and all it wanted was somebody who did not ride up to him.' } },
  ] },
  { id: 'balinOffer', title: 'The Knight with Two Swords', lines: [
    { who: 'hermit', text: 'There is an island where a knight must fight all comers. It is the custom, and no one remembers who made it.' },
    { who: 'you', text: 'Then why does anybody go?' },
    { who: 'hermit', text: 'Because the last man did. I have heard worse reasons, but only from kings.' },
    { who: 'hermit', text: 'Two brothers once killed each other there, because neither would lift his visor. Break the custom. And before the last blow, look at whom you are striking.' },
  ] },
  { id: 'balinHelm', title: 'The Custom of the Isle', lines: [
    { who: 'narrator', text: 'The knight of the isle is down, his sword out of reach, his breath loud inside the helm.' },
  ], choices: [
    { id: 'unlace', text: 'Unlace his helm before you do anything else', reply: [
      { who: 'narrator', text: 'A young face, frightened and furious. He is somebody\'s brother; he was set here by men who have since died.' },
      { who: 'The Knight of the Isle', text: 'Balin and Balan were buried in one tomb because neither would lift a visor. I am glad you did. The custom is broken.' },
    ] },
    { id: 'strike', text: 'Finish it: that is the custom', reply: [
      { who: 'narrator', text: 'You keep the custom of the isle. Later, the hermit asks you whom you killed, and you cannot tell him.' },
    ] },
  ] },
  { id: 'questingOffer', title: 'The Questing Beast', lines: [
    { who: 'herald', text: 'The Questing Beast: head of a serpent, body of a leopard, feet of a hart, and a noise in its belly like sixty hounds. King Pellinore hunted it all his life.' },
    { who: 'you', text: 'All his life? Did he ever catch it?' },
    { who: 'herald', text: 'He came very near to it once, and then he slowed down. I have always liked him for that.' },
    { who: 'herald', text: 'The foresters have heard it in the deep wood. It will be boars, I expect. Big ones.' },
  ] },
  { id: 'questingDone', title: 'Thirty Couple of Hounds', lines: [
    { who: 'narrator', text: 'Boars, as the herald said, and big ones. But as the last of them falls you hear it, deep in the forest: thirty couple of hounds, questing, going away.' },
    { who: 'you', text: 'Go on, then. Run. I have not seen you.' },
  ] },
  { id: 'washOffer', title: 'King John\'s Treasure', lines: [
    { who: 'tavern', text: 'King John sent his baggage across the sands at low tide, to save a day. The tide was not told. The crown jewels are still in there.' },
    { who: 'you', text: 'Has nobody looked?' },
    { who: 'tavern', text: 'A good many have looked. It is their boots that we find.' },
    { who: 'tavern', text: 'A fisher saw an iron-bound chest on the flats. Go at dawn, and take a friend: he has been telling every alehouse.' },
  ] },
  { id: 'washFound', title: 'On the Flats', lines: [
    { who: 'narrator', text: 'Black mud, the smell of salt, and an iron corner sticking out of the sand. As you dig, you hear boots squelching up behind you.' },
  ] },
  { id: 'washDone', title: 'The Chest', lines: [
    { who: 'narrator', text: 'Not the crown of England. But silver coins of King John\'s, a great many of them, and a cup of an old fashion that has lain in the mud for a long time.' },
    { who: 'you', text: 'All that way for a cup, and it has got a dent in it.' },
  ] },
  { id: 'commonsOffer', title: 'The Commons Rise', lines: [
    { who: 'lord', text: 'The villeins have thrown down their tools over the new tax. They are on the common with bows and bills, and a priest to tell them they are right.' },
    { who: 'you', text: 'Are they right, my lord?' },
    { who: 'lord', text: 'What a very uncomfortable question. Go and ask them. And then do not tell me, unless you have to.' },
    { who: 'lord', text: 'Disperse them, or talk them home. I do not much care which, so long as the fields are worked on Monday.' },
  ] },
  { id: 'commonsMeet', title: 'On the Common', lines: [
    { who: 'narrator', text: 'Two hundred men and women on the common, sullen, most of them with nothing sharper than a hayfork. A man with a bill steps out to speak for them.' },
    { who: 'you', text: 'Who takes double?' },
    { who: 'The Commons\' Captain', text: 'Ask anybody. Ask her. She has paid for the same pig three times, and it died at Easter.' },
    { who: 'The Commons\' Captain', text: 'We will pay what our fathers paid. Not a coin more for a war we never chose. Will you hear us, sir, or ride us down?' },
  ], choices: [
    { id: 'hear', text: 'Hear them, and carry their grievance to your lord', reply: [
      { who: 'narrator', text: 'You hear them out: the tax, the reeve who takes double, the mill that grinds the lord\'s corn first. They go home with your word that their lord will hear it.' },
    ] },
    { id: 'charge', text: 'Ride them down', reply: [
      { who: 'The Commons\' Captain', text: 'Then God judge between us. Bows!' },
    ] },
  ] },
  { id: 'commonsHeard', title: 'A Word Kept', lines: [
    { who: 'lord', text: 'The reeve takes double? I will have his hand. And the tax stays as it was this year.' },
    { who: 'you', text: 'I gave them your word, my lord. I ought to have asked you first.' },
    { who: 'lord', text: 'You ought. It is a very good word, and I do not take it out often enough.' },
    { who: 'lord', text: 'King Richard promised the commons everything at Mile End and hanged them after. I would rather have my fields worked than my gallows full.' },
  ] },
  { id: 'commonsBroken', title: 'The Common Cleared', lines: [
    { who: 'lord', text: 'Cleared, and the ringleaders dead. The fields will be worked on Monday. Not well, mind; but worked.' },
    { who: 'you', text: 'There was a woman there with a pig\'s bill in her hand, my lord. She only wanted somebody to read it.' },
    { who: 'lord', text: 'I did not ask you to tell me that.' },
  ] },
  { id: 'plagueOffer', title: 'The Great Mortality', lines: [
    { who: 'priest', text: 'The pestilence is two valleys over. The masters of Paris blame Saturn. I blame nothing; I bury.' },
    { who: 'you', text: 'Are you not afraid?' },
    { who: 'priest', text: 'Very. I find that it goes better if one has something to carry.' },
    { who: 'priest', text: 'The infirmarer of {abbey} has medicines. Bring back all he can spare, before it comes over the hill.' },
  ] },
  { id: 'plagueAbbey', title: 'The Infirmary', lines: [
    { who: 'narrator', text: 'The infirmarer of {abbey} fills your saddlebags with jars of treacle, vinegar and herbs, and a letter: "Burn the bedding. Bury deep. Pray."' },
    { who: 'The Infirmarer', text: 'There were nineteen brothers in this house at Christmas. There are seven, and we have all learned to cook. Take it. Take the big jar, too.' },
  ] },
  { id: 'plagueHome', title: 'Before It Comes', lines: [
    { who: 'priest', text: 'God reward you. Whether the theriac does any good I cannot tell you. The burning and the burying will.' },
    { who: 'you', text: 'He sent you a letter as well.' },
    { who: 'priest', text: 'Bury deep. Yes. We were at school together. He always did write the important thing in the middle.' },
  ] },
  { id: 'herewardOffer', title: 'The Last of the Wake', lines: [
    { who: 'hermit', text: 'Hereward the Wake held the fens against the Conqueror for a year, and then walked into the reeds. Some say he is there still. He would be damp.' },
    { who: 'you', text: 'All this over some eels?' },
    { who: 'hermit', text: 'They are the sheriff\'s eels. The eels do not know that. It is the whole of the quarrel.' },
    { who: 'hermit', text: 'An old fenman on the marsh keeps his stories, and the sheriff\'s men are hunting him over some eels. See that they do not find him.' },
  ] },
  { id: 'herewardDone', title: 'In the Reeds', lines: [
    { who: 'narrator', text: 'The sheriff\'s men will not be telling anyone what happened on the causeway. The old fenman pushes a blade into your hands, wrapped in oilcloth.' },
    { who: 'The Fenman', text: 'Come in out of the wet. Well, it is wet in here, too. But it is my wet.' },
    { who: 'The Fenman', text: 'Hereward\'s, so my grandfather said. Maybe it was. Take it; I cannot eat it.' },
  ] },
  { id: 'domesdayOffer', title: 'The Survey', lines: [
    { who: 'lord', text: 'The king\'s clerks are come to write down the land: every plough, every mill, every pig. It is a shame to tell, and they will not stop asking.' },
    { who: 'you', text: 'Generously, my lord?' },
    { who: 'lord', text: 'When they count what I own, a great deal of it. When they count what I owe on it, very little. You will know which is which by his face.' },
    { who: 'lord', text: 'Take them to {town} and {dest}. Stand behind them and look large. I want my land counted generously.' },
  ] },
  { id: 'domesdayTown', title: 'Counted at {town}', lines: [
    { who: 'narrator', text: 'The clerks count the ploughs of {town} while the reeve sweats. You stand behind them looking large, and the count comes out fair.' },
    { who: 'The King\'s Clerk', text: 'Pigs. There were ninety pigs in this town at noon. I have counted sixty. Would somebody please open that church?' },
  ] },
  { id: 'domesdayDone', title: 'Written Down', lines: [
    { who: 'lord', text: 'Written down and sealed. What is in the king\'s book is the king\'s, and what is not is nobody\'s; so I am pleased to find so much of it is mine.' },
    { who: 'you', text: 'They wrote me down as well, my lord. One man, with a horse.' },
    { who: 'lord', text: 'Did they put a value on it?' },
    { who: 'you', text: 'They asked me. I said that they had better ask you.' },
  ] },
];
export const SCENES: ReadonlyMap<string, Scene> = new Map(SCENE_LIST.map((s) => [s.id, s]));

// ---------------------------------------------------------------------------------------------
// The main story
// ---------------------------------------------------------------------------------------------

export const CHAPTERS: readonly Chapter[] = [
  // ---- Act I: The Yard ----
  { id: 'muster', act: 1, title: 'The Trainee', blurb: 'You have been taken on at {seat}, on trial. The captain wants you in the yard.',
    steps: [
      { k: 'talk', who: 'captain', label: 'Report for training', text: 'Report to {captain}, the captain of the garrison', hint: 'Walk to the gold marker and press E.', scene: 'yardFirst' },
      { k: 'duel', at: 'green', who: 'perrin', friendly: true, warn: 'Perrin grins and raises his stick!', text: 'Cross wooden blades with Perrin on the green', hint: 'Left button strikes, right button guards, Space rolls. Lift your guard on the side the blow comes from.', scene: 'yardBout',
        by: {
          archer: { k: 'shoot', at: 'green', who: 'perrin', arrows: 5, dist: 22, aim: 0.5, warn: 'Perrin licks a finger, holds it up to the wind, and looks wise.', text: 'Shoot against Perrin at the straw' },
          thief: { warn: 'Perrin grins, and changes his wooden knife to the other hand!', hint: 'Left button cuts, Space steps out of the way. Let him miss, get round behind him, and cut there.' },
        } },
    ],
    reward: { xp: 50 } },
  { id: 'armoury', act: 1, title: 'Steel', blurb: 'Wood is for the yard. The smith of {seat} has something for you.',
    steps: [
      { k: 'talk', who: 'smith', label: 'Ask for steel', text: 'Go to {smith} at the forge', hint: 'The gold marker shows the way.', scene: 'armoury', by: { archer: { label: 'Ask for a better bow' } },
        gain: { items: { knight: 'knight_arming_sword.3', archer: 'archer_short_bow.3', thief: 'thief_dagger.3' }, side: { knight: 'archer_short_bow.1', archer: 'knight_arming_sword.1', thief: 'archer_short_bow.1' } } },
      { k: 'wear', slot: 'main', text: 'Put away the wood, and take up the steel', hint: 'U opens your Hero page: under Gear, press Wear on it.', by: { archer: { text: 'Put away the old bow, and take up the new one' } } },
      { k: 'talk', who: 'captain', label: 'Show him the blade', text: 'Show it to {captain}', scene: 'dapple', gain: { horse: 0 }, by: { archer: { label: 'Show him the bow' } } },
      { k: 'mount', text: 'Get up on Old Dapple', hint: 'Press X to whistle: she comes to you from anywhere. F beside her puts you in the saddle; F again gets you down.' },
    ],
    reward: { xp: 40 } },
  { id: 'hearth', act: 1, title: 'The Bench by the Fire', blurb: 'There is a bench in every tavern where men with blades sit.',
    steps: [
      { k: 'talk', who: 'tavern', label: 'Sit down by the fire', text: 'Find {tavern}, who keeps the tavern', scene: 'tavernFirst', gain: { goods: { meat: 3, firewood: 2 } } },
      { k: 'work', n: 1, acts: ['wilds.fire'], text: 'Make a campfire in the open', hint: 'Go a few steps clear of the houses, hold E on nothing in particular, and choose Make a campfire.' },
      { k: 'work', n: 1, acts: ['wilds.cook'], text: 'Roast the meat over it', hint: 'Press E on the fire. The raw meat in your bag (U) is what goes over it. If you have none left, {tavern} will cut you more: E on them.' },
      { k: 'talk', who: 'tavern', label: 'Show what you have made of it', text: 'Go back to {tavern}', scene: 'tavernFed' },
    ],
    reward: { xp: 60, pence: 8 } },
  { id: 'birds', act: 1, title: 'Word by Wing', blurb: 'There are pigeons under the eaves of the tavern, and two in a cage on your belt.',
    steps: [
      { k: 'post', how: 'send', text: 'Send a bird to {lord}', hint: 'U, then Letters: press Ask for news. The bird goes from wherever you stand. Taverns and dovecotes have more.' },
      { k: 'post', how: 'read', text: 'Wait for the answer, and read it', hint: 'Stay in the open: the bird comes down on your shoulder. When "+ letter" shows, press U, then Letters.' },
    ],
    reward: { xp: 40 } },
  { id: 'acres', act: 1, title: 'The Lord\'s Acres', blurb: 'A spearman in training works the land like everybody else.',
    steps: [
      { k: 'talk', who: 'lord', label: 'Ask what he wants of you', text: 'Present yourself to {lord}', scene: 'acresGive' },
      { k: 'work', n: 3, acts: ['farm.', 'stock.', 'garden.', 'wood.', 'yard.'], text: 'Do three jobs on the land of {seat}', hint: 'Stand on a field strip, at a garden, by a beast or a tree and press E. Hold E to see every job.' },
      { k: 'bring', goods: ['berries'], n: 5, text: 'Pick berries for the kitchen', hint: 'Bushes with fruit on them grow along the roads: press E on one.' },
      { k: 'talk', who: 'captain', label: 'Hand over the berries', text: 'Take the berries to {captain}', give: { goods: ['berries'], n: 5 }, scene: 'acresDone' },
    ],
    reward: { xp: 70, pence: 6 } },
  { id: 'hunt', act: 1, title: 'Meat for the Hall', blurb: 'Maud knows how to use a bow. You know how to carry things.',
    steps: [
      { k: 'talk', who: 'maud', label: 'Go hunting with Maud', text: 'Find Maud on the green', scene: 'huntAsk' },
      { k: 'bring', goods: ['meat'], n: 3, hunt: true, band: ['maud'], text: 'Hunt wild game, and take the meat', hint: 'Deer and boar keep to the woods, hares to the fields. Kill one and press E on it.' },
      { k: 'talk', who: 'captain', label: 'Hand over the meat', text: 'Bring the meat to {captain}', give: { goods: ['meat'], n: 3 }, scene: 'huntDone' },
    ],
    reward: { xp: 90, pence: 12 } },
  { id: 'wolves', act: 1, title: 'Wolves at the Fold', blurb: 'Something is killing the ewes of {seat}.',
    steps: [
      { k: 'talk', who: 'shepherd', label: 'Ask about the ewes', text: 'Ask {shepherd} about the dead ewes', scene: 'foldAsk' },
      { k: 'fight', at: 'den', beasts: { kind: 'wolf', n: 2 }, band: ['perrin', 'maud'], faction: 'wolves', warn: 'Wolves break out of the bracken!', text: 'Kill the two wolves in the wood above {seat}', hint: 'Perrin and Maud come with you.' },
      { k: 'talk', who: 'lord', label: 'Bring the pelts', text: 'Bring the pelts to {lord}', scene: 'wolvesDone' },
    ],
    reward: { pence: 24, xp: 100, renown: 2 } },
  { id: 'nightfold', act: 1, title: 'The Long Night', blurb: 'The rest of the pack comes down to the fold after dark.',
    steps: [
      { k: 'talk', who: 'captain', label: 'Take the night watch', text: 'Take the night watch from {captain}', scene: 'nightAsk' },
      { k: 'fight', at: 'fold', beasts: { kind: 'wolf', n: 5 }, hours: [20, 5], band: ['perrin', 'maud', 'cuddy'], faction: 'wolves', warn: 'Eyes in the dark, all along the wall of the fold!', text: 'Hold the fold against the pack, between dusk and dawn', hint: 'Z waits for nightfall.', scene: 'nightDone' },
    ],
    reward: { pence: 20, xp: 160, renown: 3 } },
  { id: 'oath', act: 1, title: 'The Oath', blurb: 'Boars are in the barley, and the trial is nearly over.',
    steps: [
      { k: 'fight', at: 'barley', beasts: { kind: 'boar', n: 2 }, band: ['perrin'], faction: 'boars', warn: 'The barley moves, and it is not the wind!', text: 'Drive the boars out of {lord}\'s barley' },
      { k: 'talk', who: 'lord', label: 'Stand before your lord', text: 'Go to {lord}: your trial is over', scene: 'oath' },
    ],
    reward: { pence: 30, xp: 180, renown: 4, loot: 'quest', flag: 'sworn' } },
  // ---- Act II: The Road ----
  { id: 'carter', act: 2, title: 'The Carter', blurb: 'A wagon from {town} never came.',
    steps: [
      { k: 'talk', who: 'captain', label: 'Ask about the carter', text: 'See {captain}: something is wrong on the road', scene: 'carterAsk' },
      { k: 'reach', at: 'ditch', wreck: true, band: ['perrin', 'cuddy'], text: 'Search the road for the missing carter', scene: 'carterFound' },
      { k: 'talk', who: 'merchant', label: 'Tell him about the wagon', band: [], text: 'Take the news to {merchant} in {town}', hint: 'M opens the map; Enter walks you there by the road.', scene: 'carterTale' },
    ],
    reward: { pence: 24, xp: 150, renown: 3 } },
  { id: 'highwaymen', act: 2, title: 'Stand and Deliver', blurb: 'The robbers are still on the road between {seat} and {dest}.',
    steps: [
      { k: 'fight', at: 'ambush', foes: [{ career: 'outlaw', n: 3, lvl: 0 }], band: ['perrin', 'maud'], faction: 'bandits', warn: 'Men step out of the trees on both sides of the road!', text: 'Walk the road to {dest} until the highwaymen find you', scene: 'highDone' },
      { k: 'choice', scene: 'jankin', text: 'Decide what becomes of the boy' },
      { k: 'talk', who: 'captain', label: 'Report the fight', text: 'Report to {captain}', scene: [{ flag: 'jankin.spare', scene: 'highSpared' }, { scene: 'highHanged' }] },
    ],
    reward: { pence: 30, xp: 200, renown: 4 } },
  { id: 'letter', act: 2, title: 'The Sealed Writ', blurb: 'Is {dest} being robbed as well, or only {seat}?',
    steps: [
      { k: 'talk', who: 'lord', label: 'Take the writ', text: 'Take the sealed writ from {lord}', scene: 'letterGive' },
      { k: 'reach', at: 'dest', text: 'Carry the writ to {dest}', scene: 'letterRead' },
      { k: 'talk', who: 'lord', label: 'Show him the coin', text: 'Show the new coin to {lord}', scene: 'letterBack' },
    ],
    reward: { pence: 30, xp: 180, renown: 3 } },
  { id: 'beacon', act: 2, title: 'Watch and Ward', blurb: 'Riders without lanterns have been seen on the road.',
    steps: [
      { k: 'talk', who: 'captain', label: 'Take the watch', text: 'Take the beacon watch from {captain}', scene: 'beaconCall' },
      { k: 'fight', at: 'beacon', foes: [{ career: 'outlaw', n: 2, lvl: 0 }, { career: 'soldier', n: 1, lvl: 0 }], hours: [20, 5], faction: 'bandits', warn: 'Shadows on the hill, and they are going for the beacon!', text: 'Keep the beacon on the hill between dusk and dawn', hint: 'Z waits for nightfall.', scene: 'beaconFire' },
      { k: 'talk', who: 'captain', label: 'Report the raiders', text: 'Report to {captain}', scene: 'beaconDone' },
    ],
    reward: { pence: 30, xp: 220, renown: 4 } },
  { id: 'greenwood', act: 2, title: 'Wolf\'s Head', blurb: 'Somebody has found where the robbers sleep.',
    steps: [
      { k: 'talk', who: 'captain', label: 'Hear about the camp', text: 'See {captain} about the robbers\' camp', scene: 'campAsk' },
      { k: 'clear', site: 'camp', band: ['perrin', 'maud', 'cuddy'], text: 'Clear the robbers\' camp: {site}', scene: 'campFound' },
      { k: 'choice', scene: 'pennies', text: 'Decide about the silver' },
      { k: 'talk', who: 'lord', label: 'Show him the rolls', text: 'Show {lord} the rolls of new silver', scene: 'campLord' },
    ],
    reward: { pence: 40, xp: 280, renown: 5, loot: 'quest' },
    choiceRewards: { 'pennies.give': { renown: 3 }, 'pennies.share': { pence: 10 } } },
  { id: 'seals', act: 2, title: 'Hands and Seals', blurb: '{lord} would like to have friends along the road, and has nobody else to send.',
    steps: [
      { k: 'talk', who: 'lord', label: 'Ask about the neighbours', text: 'See {lord} about the neighbours', scene: 'sealsGive' },
      { k: 'treaty', n: 2, text: 'Seal a treaty with two other places', hint: 'Go to the hall of a place that is not your lord\'s and press E at its door. The Hero page (U) shows your treaties under War.' },
      { k: 'talk', who: 'lord', label: 'Show him the seals', text: 'Bring the seals to {lord}', scene: 'sealsDone' },
    ],
    reward: { pence: 60, xp: 260, renown: 5 } },
  { id: 'skerry', act: 2, title: 'Tom Skerry', blurb: 'The robbers\' captain offers to settle it man to man.',
    steps: [
      { k: 'talk', who: 'captain', label: 'Hear the challenge', text: 'Hear the challenge from {captain}', scene: 'skerryAsk' },
      { k: 'duel', at: 'stone', foe: { career: 'outlaw', n: 1, lvl: 2, first: 'Tom', byname: 'Skerry' }, friendly: true, warn: 'Tom Skerry takes off his hat, puts it down carefully, and comes at you!', text: 'Meet Tom Skerry at the standing stone', scene: 'skerryDown',
        by: { archer: { k: 'shoot', at: 'stone', foe: { career: 'archer', n: 1, lvl: 2, first: 'Tom', byname: 'Skerry' }, arrows: 5, dist: 30, aim: 0.46, warn: 'Tom Skerry takes off his hat, hangs it on the standing stone, and strings his bow.', text: 'Out-shoot Tom Skerry at the standing stone' } } },
      { k: 'talk', who: 'lord', label: 'Tell him what Skerry said', text: 'Tell {lord} what Tom Skerry said', scene: 'skerryLord' },
    ],
    reward: { pence: 60, xp: 350, renown: 8, horse: true } },
  // ---- Act III: The Embassy ----
  { id: 'embassy', act: 3, title: 'The King\'s Road', blurb: 'You ride to {court} with {lord}\'s plea for justice.',
    steps: [
      { k: 'talk', who: 'captain', label: 'Make ready', text: 'Make ready: see {captain}', scene: 'readyScene' },
      { k: 'reach', at: 'court', inside: true, band: ['perrin', 'maud'], text: 'Ride to {court}, and go in by a gate', hint: 'Your horse waits at home: F mounts. The wardens at a city gate take a levy: have a few coins on you.', scene: 'courtGate' },
      { k: 'talk', who: 'king', label: 'Ask for justice', text: 'Lay the silver before {king}', scene: 'audience' },
    ],
    reward: { xp: 350, renown: 6 } },
  { id: 'lists', act: 3, title: 'The Lists', blurb: 'The king will listen to a man who has been looked at.',
    steps: [
      { k: 'duel', at: 'lists', foe: { career: 'man_at_arms', n: 1, lvl: 0, first: 'Aymer', byname: 'of the Gate' }, friendly: true, warn: 'Aymer of the Gate salutes the crowd, and then you!', text: 'Win your first bout in the king\'s lists, outside {court}',
        by: { archer: { k: 'shoot', at: 'lists', foe: { career: 'archer', n: 1, lvl: 0, first: 'Aymer', byname: 'of the Gate' }, arrows: 5, dist: 34, aim: 0.46, warn: 'Aymer of the Gate bows to the crowd, and then to you.', text: 'Win your first match at the king\'s butts, outside {court}' } } },
      { k: 'duel', at: 'lists', foe: { career: 'knight', n: 1, lvl: 1, first: 'Rolf', byname: 'the Black Shield' }, friendly: true, warn: 'A knight with a black shield comes on without a salute!', text: 'Win the second bout, against the black shield', scene: 'listsWon',
        by: { archer: { k: 'shoot', at: 'lists', foe: { career: 'archer', n: 1, lvl: 1, first: 'Rolf', byname: 'the Black Shield' }, arrows: 5, dist: 38, aim: 0.4, warn: 'A man with a black shield on his back takes the other mark, and says nothing.', text: 'Win the second match, against the man with the black shield' } } },
    ],
    reward: { pence: 120, xp: 450, renown: 12, items: { knight: 'legend.hauteclere', archer: 'legend.tells_crossbow', thief: 'legend.ring_of_solomon' } } },
  { id: 'kingshunt', act: 3, title: 'The King\'s Forest', blurb: 'The king would like company.',
    steps: [
      { k: 'talk', who: 'king', label: 'Ride out with the king', text: 'Go back to {king}', scene: 'huntKing' },
      { k: 'fight', at: 'kingswood', beasts: { kind: 'boar', n: 3 }, band: ['perrin'], faction: 'boars', warn: 'The beaters shout: boar, boar!', text: 'Hunt boar in the king\'s wood outside {court}', scene: 'forester' },
    ],
    reward: { xp: 400, renown: 5 } },
  { id: 'errand', act: 3, title: 'A Small Favour', blurb: 'The king has lost a box.',
    steps: [
      { k: 'talk', who: 'king', label: 'Hear the favour', text: 'Hear what {king} wants of you', scene: 'errandGive' },
      { k: 'carriage', from: 'rivalSeat', band: ['perrin', 'maud'], label: '{rival}\'s steward, with an iron box', text: 'Find the steward\'s carriage on the road, beat its knights, and take the iron box', hint: 'Ride a road outside the city and the carriage will come. Strike its guards, then press E on the carriage.' },
      { k: 'choice', scene: 'box', text: 'The iron box' },
      { k: 'talk', who: 'king', label: 'Give him the box', text: 'Take the box back to {king}', scene: [{ flag: 'box.open', scene: 'errandOpened' }, { scene: 'errandShut' }] },
    ],
    reward: { pence: 240, xp: 600, renown: 8 } },
  { id: 'vigil', act: 3, title: 'The Vigil', blurb: 'One night on a stone floor.',
    steps: [
      { k: 'vigil', at: 'court', label: 'Keep the vigil of arms', hours: [20, 5], seconds: 24, text: 'Keep the vigil in a church of {court}, between dusk and dawn', hint: 'Press E on the church after dark. Z waits for nightfall.', scene: 'courtVigil' },
      { k: 'talk', who: 'king', label: 'Receive the accolade', text: 'Receive the accolade from {king}', scene: 'accolade' },
    ],
    reward: { xp: 500, renown: 15, loot: 'great-quest', flag: 'knighted' } },
  { id: 'smoke', act: 3, title: 'Smoke', blurb: 'The road home.',
    steps: [
      { k: 'reach', at: 'seat', band: ['perrin', 'maud'], text: 'Ride home to {seat}', scene: 'smoke' },
      { k: 'fight', at: 'green', foes: [{ career: 'soldier', n: 4, lvl: 0 }, { career: 'man_at_arms', n: 1, lvl: 1 }, { career: 'archer', n: 1, lvl: 0 }], allies: [{ career: 'soldier', n: 3, lvl: 0 }], band: ['perrin', 'maud'], faction: 'bandits', warn: 'The black shields turn round and see you!', text: 'Drive the black shields off the green of {seat}', scene: 'cuddyDead' },
      { k: 'talk', who: 'lord', label: 'Stand before your lord', text: 'Find {lord}', scene: 'smokeLord' },
    ],
    reward: { xp: 600, renown: 10 } },
  // ---- Act IV: The March ----
  { id: 'firstblood', act: 4, title: 'First Blood', blurb: '{lord} goes to war, and you with him.',
    steps: [
      { k: 'march', n: 1, text: 'Ride with {lord}\'s host and take a village', hint: 'Tell {lord} you are ready (E), or open your story (U).' },
      { k: 'talk', who: 'lord', label: 'Report the village taken', text: 'Report to {lord}', scene: 'firstBlood' },
    ],
    reward: { pence: 80, xp: 600, renown: 10 } },
  { id: 'warhorse', act: 4, title: 'A Horse for the War', blurb: 'The captain has watched you ride.',
    steps: [
      { k: 'talk', who: 'captain', label: 'Ask what he is looking at', text: 'See {captain}: he has been watching you ride', scene: 'horseAsk', gain: { pence: 300 } },
      { k: 'horse', tier: 2, text: 'Buy a better horse in a town', hint: 'Press E on a stable or a market in a town or a city. Your old horse goes in part payment. A courser is quickest; a destrier wears a quilted coat.' },
      { k: 'talk', who: 'captain', label: 'Let him look at her', text: 'Show her to {captain}', scene: 'horseDone' },
    ],
    reward: { xp: 400, renown: 5 } },
  { id: 'company', act: 4, title: 'A Company of Lances', blurb: 'You are to raise and pay your own men.',
    steps: [
      { k: 'talk', who: 'lord', label: 'Sign the indenture', text: 'Sign {lord}\'s indenture', scene: 'indenture' },
      { k: 'retinue', n: 3, text: 'Hire men of your own', hint: 'Press E on a tavern or an alehouse.' },
      { k: 'talk', who: 'maud', label: 'Show her the company', text: 'Show Maud the company on the green', scene: 'companyDone' },
    ],
    reward: { xp: 500, renown: 8, pence: 60 } },
  { id: 'cup', act: 4, title: 'A Cup with Perrin', blurb: 'Perrin wants to talk.',
    steps: [
      { k: 'talk', who: 'perrin', label: 'Sit down with Perrin', text: 'Sit down with Perrin on the green' },
      { k: 'choice', scene: 'cup', text: 'Answer Perrin' },
    ],
    reward: { xp: 250 },
    choiceRewards: { 'cup.silver': { pence: -40 } } },
  { id: 'chevauchee', act: 4, title: 'The Great Raid', blurb: 'No barns, no host.',
    steps: [
      { k: 'talk', who: 'lord', label: 'Take your orders', text: 'Take your orders from {lord}', scene: 'raidOrder' },
      { k: 'fight', at: 'raid', foes: [{ career: 'soldier', n: 3, lvl: 0 }, { career: 'archer', n: 2, lvl: 0 }, { career: 'man_at_arms', n: 1, lvl: 1 }], band: ['perrin', 'maud'], faction: 'bandits', warn: '{rival}\'s men ride out to stop you!', text: 'Ride to the farms of {rivalSeat} and beat the men sent to stop you' },
      { k: 'choice', scene: 'barns', text: 'The barns' },
      { k: 'talk', who: 'lord', label: 'Report the raid', text: 'Report to {lord}', scene: [{ flag: 'barns.leave', scene: 'raidSpared' }, { scene: 'raidBurned' }] },
    ],
    reward: { pence: 120, xp: 800, renown: 12, items: { knight: 'legend.black_princes_mace', archer: 'legend.fletcher_kings_quiver', thief: 'legend.gloves_of_the_cutpurse_king' } },
    choiceRewards: { 'barns.burn': { renown: 6, standing: { at: 'rivalSeat', by: -25, why: 'you burned their barley' } }, 'barns.leave': { standing: { at: 'rivalSeat', by: 18, why: 'you left them their barley' } } } },
  { id: 'secondvillage', act: 4, title: 'A Promise', blurb: 'A second place for {lord}.',
    steps: [
      { k: 'march', n: 2, text: 'Take a second place with {lord}\'s host', hint: 'Tell {lord} you are ready (E), or open your story (U).' },
      { k: 'talk', who: 'lord', label: 'Report to your lord', text: 'Report to {lord}', scene: 'second' },
    ],
    reward: { pence: 120, xp: 800, renown: 12 } },
  { id: 'taken', act: 4, title: 'The Sunken Lane', blurb: 'Somebody has something to sell, and will sell it only to you.',
    steps: [
      { k: 'talk', who: 'captain', label: 'Ask about the letter', text: 'See {captain}: a letter has come for you', scene: 'laneAsk' },
      { k: 'taken', at: 'lane', foes: [{ career: 'man_at_arms', n: 7, lvl: 3 }, { career: 'soldier', n: 8, lvl: 2 }, { career: 'knight', n: 1, lvl: 4 }], warn: 'They come over both banks at once. There is no end of them!', text: 'Go alone to the sunken lane, and meet the man', hint: 'The gold marker shows the way. Your company stays at home for this one.' },
      { k: 'escape', text: 'Get out of the dungeon, and not without your arms', scene: 'laneOut' },
      { k: 'talk', who: 'captain', label: 'Come in and sit down', text: 'Go home to {captain} at {seat}', scene: 'laneBack' },
    ],
    reward: { xp: 900, renown: 10, pence: 60 } },
  { id: 'underwall', act: 4, title: 'Under the Wall', blurb: 'One bowl more than there was.',
    steps: [
      { k: 'talk', who: 'captain', label: 'Ask who is missing', text: 'See {captain}: a man has not come back', scene: 'wallAsk' },
      { k: 'under', how: 'drain', at: 'drain', text: 'Go in by the drain under the wall of {drain}', hint: 'The grating is in the bank outside the wall: press E there. Then along the channel to the far end, and up the ladder. Some people live down in the middle of it.', scene: 'wallUp' },
      { k: 'under', how: 'free', at: 'drain', text: 'Let a prisoner out of the dungeon of {drain}', hint: 'The hatch is by the great door in the castle yard. The gaoler has the keys.', scene: 'wallOut' },
      { k: 'talk', who: 'captain', label: 'Tell him about the bowl', text: 'Go home to {captain} at {seat}', scene: 'wallBack' },
    ],
    reward: { xp: 900, renown: 10, pence: 70 } },
  { id: 'opengate', act: 4, title: 'The Open Gate', blurb: 'Somebody has been going over the wall at night.',
    steps: [
      { k: 'talk', who: 'captain', label: 'Ask what is wrong', text: 'Ask {captain} what is wrong', scene: 'gateAsk' },
      { k: 'fight', at: 'green', foes: [{ career: 'man_at_arms', n: 3, lvl: 1 }, { career: 'soldier', n: 3, lvl: 0 }], allies: [{ career: 'soldier', n: 3, lvl: 0 }], hours: [20, 5], band: ['maud'], faction: 'bandits', warn: 'Black shields on the green, inside the walls!', text: 'Walk round the green of {seat} after dark', hint: 'Z waits for nightfall.', scene: 'gateOpen' },
      { k: 'talk', who: 'lord', label: 'Tell him who it was', text: 'Tell {lord} who lifted the bar', scene: [{ flag: 'jankin.spare', scene: 'gateJankin' }, { scene: 'gateLord' }] },
    ],
    reward: { xp: 800, renown: 8 } },
  { id: 'ford', act: 4, title: 'The Battle at the Ford', blurb: '{rival} is coming, and you are to command.',
    steps: [
      { k: 'talk', who: 'captain', label: 'Plan the battle', text: 'Plan the battle with {captain}', scene: 'fordPlan' },
      { k: 'command', what: 'call', n: 1, text: 'Call out the men of {seat}', hint: 'C opens the war map. Press Call them out beside their name: they gather before the gate, and go where you send them.' },
      { k: 'fight', at: 'ford', foes: [{ career: 'soldier', n: 4, lvl: 0 }, { career: 'man_at_arms', n: 3, lvl: 1 }, { career: 'archer', n: 2, lvl: 0 }, { career: 'knight', n: 1, lvl: 2 }], allies: [{ career: 'soldier', n: 5, lvl: 0 }, { career: 'archer', n: 3, lvl: 0 }], band: ['maud'], faction: 'bandits', warn: 'They are in the water. Now!', text: 'Hold the ford with {lord}\'s men', scene: 'fordWon' },
    ],
    reward: { pence: 150, xp: 1000, renown: 20 } },
  { id: 'floorboards', act: 4, title: 'From Under the Floor', blurb: '{lord} wants a city. He has not got a host that could take one.',
    steps: [
      { k: 'talk', who: 'lord', label: 'Ask about {prize}', text: 'Go to {lord}: he has been looking at a map', scene: 'floorAsk' },
      { k: 'stroke', at: 'prize', text: 'Take {prize} from beneath: the drain, the cells, the armory, the hall', scene: 'floorTaken' },
      { k: 'talk', who: 'lord', label: 'Give him the keys', text: 'Bring {lord} the keys of {prize}', scene: 'floorDone' },
    ],
    reward: { xp: 1400, renown: 25, pence: 200, points: 1 } },
  { id: 'lands', act: 4, title: 'Homage', blurb: 'The third place you take is to be yours.',
    steps: [
      { k: 'march', n: 3, text: 'Take a third place with {lord}\'s host: it will be yours', hint: 'Tell {lord} you are ready (E), or open your story (U).' },
      { k: 'talk', who: 'lord', label: 'Do homage', text: 'Do homage to {lord} for {held}', scene: 'homage' },
    ],
    reward: { xp: 1000, renown: 20, pence: 120 } },
  // ---- Act V: The Banner ----
  { id: 'banner', act: 5, title: 'A Banner of Your Own', blurb: 'A house needs a sign over the door.',
    steps: [{ k: 'found', text: 'Raise your banner in {held}', hint: 'Stand in {held}, open your story (U) and press the button.', scene: 'bannerScene' }],
    reward: { xp: 700, renown: 20 } },
  { id: 'charter', act: 5, title: 'The Charter', blurb: 'The people of {held} have something to ask their new lord.',
    steps: [
      { k: 'talk', who: 'merchant', label: 'Hear the petition', text: 'Hear the petition of {held} from {merchant} in {town}', scene: 'charterAsk' },
      { k: 'wait', days: 1, text: 'Let the clerk write it out fair (a day)', hint: 'Z sleeps.' },
      { k: 'choice', scene: 'charter', text: 'Seal the charter, or tax {held}' },
    ],
    reward: { xp: 600 },
    choiceRewards: { 'charter.grant': { renown: 20, pence: 120, standing: { at: 'held', by: 25, why: 'you gave them their charter' } }, 'charter.tallage': { pence: 450, standing: { at: 'held', by: -25, why: 'you taxed them and gave nothing' } } } },
  { id: 'twohouses', act: 5, title: 'Two Tables', blurb: '{city} has a council, and the council has two ends.',
    steps: [
      { k: 'talk', who: 'herald', label: 'Ask how a city is run', text: 'Ask {herald} how a city is run', scene: 'housesAsk' },
      { k: 'reach', at: 'city', inside: true, text: 'Walk the streets of {city}', hint: 'A place at war asks questions at its gate: give your word, pay, or stand with its men.' },
      { k: 'favour', at: 'city', n: 1, text: 'Do a service for one of the noble houses of {city}', hint: 'Go about on foot. Their page will find you.' },
      { k: 'talk', who: 'herald', label: 'Tell him which end you took', text: 'Go back to {herald}', scene: 'housesDone' },
    ],
    reward: { xp: 900, renown: 10, pence: 60 } },
  { id: 'captain', act: 5, title: 'Captain of the March', blurb: 'Nine lords, and not one will follow any of the others.',
    steps: [
      { k: 'talk', who: 'lord', label: 'Hear the nine letters', text: 'Go to {lord}: he has had letters', scene: 'hostLord' },
      { k: 'retinue', n: 6, text: 'Fill up your own company', hint: 'Press E on a tavern or an alehouse.' },
      { k: 'talk', who: 'captain', label: 'Inspect the host', text: 'Inspect the host with {captain}', scene: 'hostReady' },
      { k: 'command', what: 'send', n: 1, text: 'Send a host somewhere', hint: 'C opens the war map. Call out one of the lords, choose his host, and click a place: one of yours to guard, or one of theirs to take.' },
    ],
    reward: { xp: 900, renown: 20, pence: 100 } },
  { id: 'blackknight', act: 5, title: 'The Black Shields', blurb: '{rival} burns your farms. This war is yours.',
    steps: [
      { k: 'talk', who: 'lord', label: 'Hear the news', text: 'Go to {lord}: there is news from {held}', scene: 'warCall' },
      { k: 'own', target: 'rivalSeat', text: 'Lead your host against {rivalSeat}, and take it', hint: 'Give {captain} the word (E), or open your story (U).', scene: 'rivalFalls' },
      { k: 'reach', at: 'rivalSeat', band: ['maud'], text: 'Open the iron box in {rival}\'s chamber at {rivalSeat}', scene: [{ flag: 'box.open', scene: 'mintOpened' }, { scene: 'mintShut' }] },
    ],
    reward: { xp: 2400, renown: 40, pence: 300, flag: 'rivalFallen' } },
  { id: 'truth', act: 5, title: 'The Thinner Pack', blurb: 'Somebody has to tell {lord}.',
    steps: [
      { k: 'talk', who: 'lord', label: 'Read him the letters', text: 'Read the letters to {lord}', scene: 'truthLord' },
      { k: 'choice', scene: 'answer', text: 'Decide what to do about the king' },
    ],
    reward: { xp: 700, renown: 5 } },
  { id: 'highseat', act: 5, title: 'The High Seat', blurb: 'The host is his. The men are yours.',
    steps: [
      { k: 'choice', scene: 'highSeat', text: 'Settle it with {lord}: whose host is it?' },
      { k: 'duel', at: 'green', who: 'lord', warn: 'He salutes, the way they used to, and comes on!', text: 'Fight {lord} for his chair', hint: 'On the green of {seat}. It is to the death, and he knows it.', when: { flag: 'highSeat.challenge' }, scene: 'seatWon', gain: { highSeat: true } },
      { k: 'fight', at: 'green', foes: [{ career: 'knight', n: 1, lvl: 1 }, { career: 'man_at_arms', n: 3, lvl: 0 }], band: ['maud'], faction: 'bandits', warn: 'Four of his household come down the steps with their swords out!', text: 'His household will not have it', when: { flag: 'highSeat.challenge' }, scene: 'seatMen' },
    ],
    reward: { xp: 900, renown: 10 },
    choiceRewards: { 'highSeat.challenge': { points: 1 } } },
  // ---- Act VI: The Crown ----
  { id: 'question', act: 6, title: 'The Question', blurb: 'The king would be glad of a word.',
    steps: [
      { k: 'reach', at: 'court', band: ['maud'], text: 'Ride to {court}' },
      { k: 'talk', who: 'king', label: 'Ask him why', text: 'Ask {king} why', scene: 'question' },
      { k: 'fight', at: 'lists', foes: [{ career: 'man_at_arms', n: 3, lvl: 0 }, { career: 'soldier', n: 2, lvl: 0 }, { career: 'archer', n: 1, lvl: 0 }], band: ['maud'], faction: 'bandits', warn: 'The king\'s men are waiting by the horses!', text: 'Cut your way out: the horses are by the lists, outside {court}', scene: 'outlawed' },
    ],
    reward: { xp: 1300, renown: 10, flag: 'outlawed' } },
  { id: 'friends', act: 6, title: 'Nine Lords', blurb: 'A wolf\'s head needs a great many friends.',
    steps: [
      { k: 'talk', who: 'merchant', label: 'Ask the towns for help', text: 'Ask the towns for help: {merchant}', scene: 'friendsTowns' },
      { k: 'talk', who: 'hermit', label: 'Ask the Church for help', text: 'Ask the Church for help: {hermit}', scene: 'friendsChurch' },
      { k: 'talk', who: 'herald', label: 'Hear what the lords say', text: 'Hear from {herald} what the lords say', scene: 'friendsLords' },
      { k: 'retinue', n: 8, text: 'Fill up your own company again', hint: 'Press E on a tavern or an alehouse.' },
      { k: 'talk', who: 'captain', label: 'Count heads', text: 'Count heads with {captain}', scene: 'hostGrown' },
    ],
    reward: { xp: 1300, renown: 20, pence: 260 } },
  { id: 'bread', act: 6, title: 'Bread for a Host', blurb: 'An army is a town with no fields.',
    steps: [
      { k: 'reach', at: 'town', pay: 180, text: 'Buy sixty cartloads of bread and bacon in {town} (1,440 coins)' },
      { k: 'talk', who: 'captain', label: 'Hand over the carts', text: 'Bring the carts to {captain}', scene: 'breadDone' },
    ],
    reward: { xp: 600, renown: 8 } },
  { id: 'kingshost', act: 6, title: 'The King\'s Host', blurb: 'They have been told that you are robbers.',
    steps: [
      { k: 'fight', at: 'hostfield', foes: [{ career: 'soldier', n: 4, lvl: 0 }, { career: 'man_at_arms', n: 4, lvl: 1 }, { career: 'archer', n: 3, lvl: 0 }, { career: 'knight', n: 2, lvl: 2 }], allies: [{ career: 'soldier', n: 5, lvl: 0 }, { career: 'man_at_arms', n: 2, lvl: 1 }, { career: 'archer', n: 3, lvl: 0 }, { career: 'knight', n: 1, lvl: 1 }], band: ['maud'], faction: 'bandits', warn: 'The king\'s host comes on across the field!', text: 'Meet the king\'s host in the open, on the road to {court}', scene: 'fieldWon' },
    ],
    reward: { xp: 2200, renown: 30, items: { knight: 'myth.clarent', archer: 'myth.bow_of_the_fisher_king', thief: 'myth.knife_of_morgan_le_fay' } } },
  { id: 'whichever', act: 6, title: 'Whichever of Us', blurb: 'One man is holding the bridge.',
    steps: [
      { k: 'talk', who: 'perrin', at: 'crossing', label: 'Talk to Perrin', text: 'Go and talk to Perrin at the bridge', scene: [{ flag: 'cup.promise', scene: 'bridgePromise' }, { flag: 'cup.silver', scene: 'bridgeSilver' }, { scene: 'bridgeWait' }] },
      { k: 'duel', at: 'crossing', who: 'perrin', friendly: true, warn: 'Perrin raises his sword the way he once raised a staff!', text: 'Fight Perrin',
        by: {
          archer: { warn: 'Perrin turns round, puts up his shield, and comes back at you!', hint: 'He walks off thirty paces, and then he comes. Draw when he turns, and give ground between one arrow and the next.' },
          thief: { warn: 'Perrin raises his sword the way he once raised a wooden knife!' },
        } },
      { k: 'choice', scene: 'perrinEnd', text: 'Perrin is down' },
    ],
    reward: { xp: 1800, renown: 15 } },
  { id: 'walls', act: 6, title: 'The Walls of {court}', blurb: 'There is only the city left.',
    steps: [
      { k: 'own', target: 'court', text: 'Lead your host against {court}, and take it', hint: 'Give {captain} the word (E), or open your story (U). If the walls hold, fall back to a camp: E there sends you in by the drain, to lift the bar of a gate from inside.', scene: [{ flag: 'perrinEnd.spare', scene: 'wallsPerrin' }, { scene: 'wallsTaken' }] },
    ],
    reward: { xp: 3500, renown: 50, points: 2 } },
  { id: 'crown', act: 6, title: 'The Crown', blurb: 'A small room, a fire, and a chessboard.',
    steps: [
      { k: 'reach', at: 'court', band: ['maud'], text: 'Find {king} in {court}', scene: 'chess' },
      { k: 'choice', scene: 'crown', text: 'The crown', when: { flag: 'highSeat.challenge', not: true } },
      { k: 'choice', scene: 'crownAlone', text: 'The crown', when: { flag: 'highSeat.challenge' } },
    ],
    reward: { xp: 2000, renown: 60, crown: true } },
  // ---- Epilogue ----
  { id: 'yard', act: 7, title: 'The Yard', blurb: 'Spring, at {seat}.',
    steps: [{ k: 'reach', at: 'seat', band: ['maud'], text: 'Go home to {seat}', scene: [{ flag: 'perrinEnd.spare', scene: 'yardAgainPerrin' }, { scene: 'yardAgain' }] }],
    reward: { xp: 1000, points: 1 },
    end: 'finale' },
];

// ---------------------------------------------------------------------------------------------
// Side quests
// ---------------------------------------------------------------------------------------------

export const SIDE_QUESTS: readonly SideQuest[] = [
  { id: 'shields', title: 'The Shields of {shieldCity}', blurb: 'The captain has wanted one for thirty years, and has never been able to say so.', giver: 'captain', gate: { level: 8, flag: 'sworn', after: 'your oath' }, offer: 'shieldsOffer',
    source: 'The city guilds, and the marks they struck in their work: Cologne swords, Milanese harness, Bordeaux steel',
    steps: [
      { k: 'reach', at: 'shields', text: 'Ride to {shieldCity}, where the great shields are made', scene: 'shieldsCity' },
      { k: 'wear', slot: 'off', made: 'shields', text: 'Buy a piece of {shieldCity} work, and wear it', hint: 'Press E on a forge or the market there. Each city is known for one kind of work: the Hero page (U) lists them under Bazaar.' },
      { k: 'talk', who: 'captain', label: 'Let him hold it', text: 'Show it to {captain}', scene: 'shieldsHome' },
    ],
    reward: { pence: 120, xp: 700, renown: 10, points: 1 } },
  { id: 'gelert', title: 'The Faithful Hound', blurb: 'A shepherd\'s dog went after the wolves and did not come back.', giver: 'shepherd', gate: { level: 2 }, offer: 'gelertOffer',
    source: 'Welsh legend: Gelert, Llywelyn\'s hound, at Beddgelert',
    steps: [
      { k: 'fight', at: 'glen', beasts: { kind: 'wolf', n: 2 }, faction: 'wolves', warn: 'Wolves in the glen, and a dog barking!', text: 'Find Gelert in the glen, and the wolves', scene: 'gelertFound' },
      { k: 'talk', who: 'shepherd', label: 'Bring Gelert home', text: 'Bring Gelert home to {shepherd}', scene: 'gelertHome' },
    ],
    reward: { pence: 20, xp: 160, renown: 3 } },
  { id: 'well', title: 'The Holy Well', blurb: 'The smith\'s daughter has the fever.', giver: 'smith', gate: { level: 2 }, offer: 'wellOffer',
    source: 'Holy wells of Britain; St Winefride\'s Well at Holywell',
    steps: [
      { k: 'fight', at: 'well', beasts: { kind: 'wolf', n: 2 }, faction: 'wolves', warn: 'Wolves at the well!', text: 'Fetch water from the holy well in the hills' },
      { k: 'talk', who: 'smith', label: 'Give him the holy water', text: 'Take the water to {smith}', scene: 'wellHome' },
    ],
    reward: { pence: 10, xp: 200, renown: 4 } },
  { id: 'pilgrims', title: 'The Pilgrims\' Road', blurb: 'Clear the road to {abbey} ahead of the pilgrims.', giver: 'priest', gate: { level: 3 }, offer: 'pilgrimsOffer',
    source: 'Pilgrimage to the shrines, and the pewter badges pilgrims brought home',
    steps: [
      { k: 'fight', at: 'road', foes: [{ career: 'outlaw', n: 3, lvl: 0 }], faction: 'bandits', warn: 'Robbers on the pilgrims\' road!', text: 'Clear the robbers from the road to {abbey}' },
      { k: 'reach', at: 'abbey', text: 'See the road clear to {abbey}', scene: 'pilgrimsDone' },
    ],
    reward: { pence: 30, xp: 240, renown: 5 } },
  { id: 'debtor', title: 'Eleven Coins', blurb: 'An old woman\'s son is in the cells for a debt he has paid twice.', giver: 'lady', gate: { level: 5 }, offer: 'debtorOffer',
    steps: [
      { k: 'under', how: 'free', text: 'Let somebody out of a lord\'s dungeon', hint: 'The hatch is by the great door in the castle yard. Pay the fine, take the gaoler\'s keys, or pick the lock.' },
      { k: 'talk', who: 'lady', label: 'Tell her that he is out', text: 'Tell {lady} that he is out', scene: 'debtorDone' },
    ],
    reward: { pence: 11, xp: 420, renown: 6, loot: 'great-quest' }, source: 'Gaol delivery rolls: many a prisoner stayed in for the gaoler\'s fees after the debt was paid.' },
  { id: 'wayland', title: 'Wayland\'s Smithy', blurb: 'A coin on the capstone of the old barrow, and a better blade by morning.', giver: 'smith', gate: { level: 3 }, offer: 'waylandOffer',
    source: 'Wayland\'s Smithy, a long barrow on the Ridgeway, Oxfordshire',
    steps: [
      { k: 'reach', at: 'barrow', hours: [20, 5], pay: 1, text: 'Leave a silver coin on the capstone of the barrow at night', scene: 'waylandLeave' },
      { k: 'wait', days: 1, text: 'Leave it until another day' },
      { k: 'reach', at: 'barrow', text: 'Go back to the barrow', scene: 'waylandBack' },
    ],
    reward: { xp: 220, sharpen: 3 } },
  { id: 'relic', title: 'The Stolen Relic', blurb: 'Robbers took the saint\'s finger-bone from the altar of {abbey}.', giver: 'hermit', gate: { level: 4 }, offer: 'relicOffer',
    source: 'Furta sacra, the holy thefts of relics (St Nicholas to Bari, 1087)',
    steps: [
      { k: 'fight', at: 'relic', foes: [{ career: 'outlaw', n: 4, lvl: 1 }], faction: 'bandits', warn: 'The relic-thieves reach for their weapons!', text: 'Take back the relic from the robbers in the old quarry' },
      { k: 'talk', who: 'hermit', label: 'Bring the saint home', text: 'Bring the relic to {hermit}', scene: 'relicHome' },
    ],
    reward: { xp: 320, renown: 8, loot: 'quest' } },
  { id: 'shuck', title: 'The Black Dog of the Moor', blurb: 'A black dog as big as a calf haunts the moor by night.', giver: 'tavern', gate: { level: 5 }, offer: 'shuckOffer',
    source: 'Black Shuck of East Anglia (Bungay and Blythburgh, 1577)',
    steps: [
      { k: 'fight', at: 'moor', beasts: { kind: 'wolf', n: 2 }, hours: [20, 5], faction: 'wolves', warn: 'Out of the dark comes something black and huge!', text: 'Hunt the black dog on the moor after dark', scene: 'shuckDone' },
      { k: 'talk', who: 'tavern', label: 'Tell him it was a wolf', text: 'Tell {tavern} what you found', scene: 'shuckPaid' },
    ],
    reward: { pence: 60, xp: 420, renown: 6 } },
  { id: 'robin', title: 'The Archer of the Greenwood', blurb: 'A merchant wants his silver back from an archer in Lincoln green.', giver: 'merchant', gate: { level: 7 }, offer: 'robinOffer',
    source: 'The ballads of Robin Hood (A Gest of Robyn Hode, 15th century)',
    steps: [
      { k: 'reach', at: 'robin', text: 'Find the outlaw archers in the greenwood' },
      { k: 'choice', scene: 'robinMeet', text: 'The archer in green' },
      { k: 'fight', at: 'robin', foes: [{ career: 'outlaw', n: 5, lvl: 1, bow: true }], faction: 'bandits', warn: 'Bows bend all round you!', text: 'Fight the outlaw archers', when: { flag: 'robinMeet.fight' } },
      { k: 'talk', who: 'merchant', label: 'Tell the merchant', text: 'Go back to {merchant}', scene: [{ flag: 'robinMeet.fight', scene: 'robinBackFight' }, { scene: 'robinBackSpare' }] },
    ],
    reward: { xp: 500, renown: 6 },
    choiceRewards: {
      'robinMeet.fight': { pence: 120 },
      'robinMeet.spare': { items: { archer: 'legend.the_locksley_bow', thief: 'legend.foukes_knife', knight: 'legend.courtain' } },
    } },
  { id: 'tourney', title: 'The Tournament', blurb: 'Two contests on the meadow at {town}, for a purse and a gold collar.', giver: 'herald', gate: { level: 8, flag: 'knighted' }, offer: 'tourneyOffer',
    source: 'The tournaments of the 12th and 13th centuries; William Marshal',
    steps: [
      { k: 'duel', at: 'tourney', foe: { career: 'knight', n: 1, lvl: 1, byname: 'of the Lists' }, warn: 'The first knight salutes you!', text: 'Win the first bout on the meadow at {town}',
        by: { archer: { k: 'shoot', at: 'tourney', foe: { career: 'archer', n: 1, lvl: 1, byname: 'of the Long Meadow' }, arrows: 5, dist: 36, aim: 0.42, warn: 'The first of them nods to you, and to the crowd, and to somebody in the crowd.', text: 'Win the first match on the meadow at {town}' } } },
      { k: 'duel', at: 'tourney', foe: { career: 'knight', n: 1, lvl: 3, byname: 'the Champion of the Lists' }, warn: 'The champion of the lists comes on!', text: 'Win the second bout, against the champion', scene: 'tourneyWon',
        by: { archer: { k: 'shoot', at: 'tourney', foe: { career: 'archer', n: 1, lvl: 3, byname: 'the Champion of the Butts' }, arrows: 5, dist: 40, aim: 0.36, warn: 'The champion of the butts looks at your bow for longer than is polite.', text: 'Win the second match, against the champion' } } },
    ],
    reward: { pence: 200, xp: 750, renown: 15, items: { knight: 'legend.crown_helm_of_bouvines', archer: 'legend.cr_cy_war_bow', thief: 'legend.the_pardoners_blade' } } },
  { id: 'ransom', title: 'A Knight\'s Ransom', blurb: 'Carry your lord\'s purse to {dest} and bring his nephew home.', giver: 'lord', gate: { level: 9, flag: 'knighted' }, offer: 'ransomOffer',
    source: 'Ransom in war; the ransom of Richard I (1194)',
    steps: [
      { k: 'fight', at: 'ambush', foes: [{ career: 'outlaw', n: 2, lvl: 1, bow: true }, { career: 'soldier', n: 1, lvl: 2 }], faction: 'bandits', warn: 'An ambush! They know about the purse!', text: 'Carry the ransom to {dest}: the road will be watched' },
      { k: 'reach', at: 'dest', text: 'Pay the ransom at {dest}', scene: 'ransomPaid' },
      { k: 'talk', who: 'lord', label: 'Bring Sir Odo home', text: 'Bring Sir Odo home to {lord}', scene: 'ransomHome' },
    ],
    reward: { pence: 90, xp: 600, renown: 10 } },
  { id: 'ragnelle', title: 'The Loathly Lady', blurb: 'An old woman of {town} has a riddle.', giver: 'lady', gate: { level: 10 }, offer: 'ragnelleOffer',
    source: 'The Wedding of Sir Gawain and Dame Ragnelle (15th century)',
    steps: [{ k: 'choice', scene: 'ragnelleRiddle', text: 'Answer the riddle' }],
    reward: { xp: 60 },
    choiceRewards: { 'ragnelleRiddle.sovereignty': { xp: 400, renown: 8, items: { any: 'myth.ring_of_lunete' } } } },
  { id: 'herne', title: 'Herne\'s Oak', blurb: 'Something hunts the old forest by night.', giver: 'priest', gate: { level: 11 }, offer: 'herneOffer',
    source: 'Herne the Hunter of Windsor Forest; the Wild Hunt',
    steps: [{ k: 'fight', at: 'herne', beasts: { kind: 'wolf', n: 4 }, hours: [21, 4], faction: 'wolves', warn: 'Howling all round you: the hounds of the Wild Hunt!', text: 'Go into the old forest after dark and face the Wild Hunt', scene: 'herneDone' }],
    reward: { xp: 850, renown: 8, items: { archer: 'myth.mantle_of_herne' }, loot: 'great-quest' } },
  { id: 'merlin', title: 'Merlin at the Stone', blurb: 'An old man at the standing stone asks for you by name.', giver: 'hermit', gate: { level: 12, act: 4 }, offer: 'merlinOffer',
    source: 'Geoffrey of Monmouth: Vortigern\'s tower and the red and white dragons',
    steps: [{ k: 'reach', at: 'stone', hours: [21, 4], text: 'Climb to the standing stone on the hill at night', scene: 'merlinScene' }],
    reward: { xp: 300, points: 1 } },
  { id: 'plague', title: 'The Great Mortality', blurb: 'The pestilence is two valleys over.', giver: 'priest', gate: { level: 4 }, offer: 'plagueOffer',
    source: 'The Black Death of 1348-49; the Paris physicians\' report of 1348',
    steps: [
      { k: 'reach', at: 'abbey', text: 'Ride to the infirmary of {abbey} for theriac', scene: 'plagueAbbey' },
      { k: 'talk', who: 'priest', label: 'Bring the physic', text: 'Bring the physic back to {priest}', scene: 'plagueHome' },
    ],
    reward: { xp: 260, renown: 6, pence: 15 } },
  { id: 'domesday', title: 'The Survey', blurb: 'The king\'s commissioners need an escort.', giver: 'lord', gate: { level: 5 }, offer: 'domesdayOffer',
    source: 'Domesday Book (1086) and the Anglo-Saxon Chronicle\'s complaint of it',
    steps: [
      { k: 'reach', at: 'town', text: 'See the commissioners safe to {town}', scene: 'domesdayTown' },
      { k: 'reach', at: 'dest', text: 'And on to {dest}' },
      { k: 'talk', who: 'lord', label: 'Report the survey', text: 'Report to {lord}', scene: 'domesdayDone' },
    ],
    reward: { pence: 80, xp: 320, renown: 4 } },
  { id: 'wash', title: 'King John\'s Treasure', blurb: 'An iron-bound chest on the river flats at low tide.', giver: 'tavern', gate: { level: 6 }, offer: 'washOffer',
    source: 'King John\'s baggage train lost in the Wash, October 1216',
    steps: [
      { k: 'reach', at: 'wash', hours: [4, 8], text: 'Go out on the river flats at dawn, at low water', scene: 'washFound' },
      { k: 'fight', at: 'wash', foes: [{ career: 'outlaw', n: 3, lvl: 1 }], faction: 'bandits', warn: 'Treasure-hunters, and they want the chest!', text: 'Keep the chest from the men who followed you', scene: 'washDone' },
    ],
    reward: { pence: 160, xp: 420, loot: 'great-quest' } },
  { id: 'fountain', title: 'The Knight of the Fountain', blurb: 'A spring in the forest that calls up a storm, and a knight.', giver: 'captain', gate: { level: 9, flag: 'knighted' }, offer: 'fountainOffer',
    source: 'Chrétien de Troyes, Yvain, the Knight of the Lion (c. 1180); the Welsh Owain',
    steps: [
      { k: 'reach', at: 'fountain', text: 'Find the spring under the pine in the forest' },
      { k: 'choice', scene: 'fountainBasin', text: 'The stone by the spring' },
      { k: 'duel', at: 'fountain', foe: { career: 'knight', n: 1, lvl: 2, first: 'Esclados', byname: 'the Red' }, warn: 'The red knight of the fountain charges!', text: 'Fight the knight of the fountain', when: { flag: 'fountainBasin.pour' }, scene: 'fountainWon' },
    ],
    reward: { xp: 200 },
    choiceRewards: { 'fountainBasin.pour': { xp: 600, renown: 10, items: { knight: 'legend.almace', archer: 'legend.mantle_of_sherwood', thief: 'legend.foukes_knife' } } } },
  { id: 'commons', title: 'The Commons Rise', blurb: 'The villeins of the march are camped on the common.', giver: 'lord', gate: { level: 10, flag: 'knighted' }, offer: 'commonsOffer',
    source: 'The Peasants\' Revolt of 1381: John Ball, Wat Tyler, Mile End',
    steps: [
      { k: 'reach', at: 'commons', text: 'Ride to the common where the villeins are camped' },
      { k: 'choice', scene: 'commonsMeet', text: 'The commons\' captain' },
      { k: 'fight', at: 'commons', foes: [{ career: 'outlaw', n: 5, lvl: 0, bow: true }], faction: 'bandits', warn: 'Bills and bows: the commons stand!', text: 'Break the commons on the field', when: { flag: 'commonsMeet.charge' } },
      { k: 'talk', who: 'lord', label: 'Report to your lord', text: 'Report to {lord}', scene: [{ flag: 'commonsMeet.charge', scene: 'commonsBroken' }, { scene: 'commonsHeard' }] },
    ],
    reward: { xp: 650 },
    choiceRewards: { 'commonsMeet.hear': { renown: 12 }, 'commonsMeet.charge': { pence: 160 } } },
  { id: 'hereward', title: 'The Last of the Wake', blurb: 'The sheriff\'s men hunt an old fenman on the marsh.', giver: 'hermit', gate: { level: 12 }, offer: 'herewardOffer',
    source: 'Hereward the Wake and the siege of Ely (1070-71); the Gesta Herewardi',
    steps: [
      { k: 'fight', at: 'fen', foes: [{ career: 'soldier', n: 3, lvl: 1 }, { career: 'archer', n: 1, lvl: 1 }], faction: 'bandits', warn: 'The sheriff\'s men on the causeway!', text: 'Find the old fenman on the marsh before the sheriff\'s men do', scene: 'herewardDone' },
    ],
    reward: { xp: 700, renown: 6, items: { thief: 'legend.herewards_seax', knight: 'legend.the_saints_shield' }, loot: 'quest' } },
  { id: 'questing', title: 'The Questing Beast', blurb: 'Thirty couple of hounds, baying in the deep forest.', giver: 'herald', gate: { level: 14, act: 4 }, offer: 'questingOffer',
    source: 'Malory, Le Morte d\'Arthur: King Pellinore and the Beast Glatisant',
    steps: [
      { k: 'fight', at: 'beast', beasts: { kind: 'boar', n: 3 }, hours: [17, 21], faction: 'boars', warn: 'Something huge crashes through the undergrowth!', text: 'Hunt the Questing Beast in the deep forest at dusk', scene: 'questingDone' },
    ],
    reward: { xp: 1100, renown: 8, items: { knight: 'myth.rhongomyniad' }, loot: 'great-quest' } },
  { id: 'balin', title: 'The Knight with Two Swords', blurb: 'An island where a knight must fight all comers.', giver: 'hermit', gate: { level: 15, act: 4 }, offer: 'balinOffer',
    source: 'Malory, Le Morte d\'Arthur, Book II: Balin and Balan',
    steps: [
      { k: 'reach', at: 'isle', text: 'Ride to the isle in the river' },
      { k: 'duel', at: 'isle', foe: { career: 'knight', n: 1, lvl: 3, byname: 'of the Isle' }, warn: 'The knight of the isle rides out to keep the custom!', text: 'Joust with the knight of the isle', by: { archer: { text: 'Fight the knight of the isle' }, thief: { text: 'Fight the knight of the isle' } } },
      { k: 'choice', scene: 'balinHelm', text: 'The fallen knight' },
    ],
    reward: { xp: 1200, loot: 'great-quest' },
    choiceRewards: { 'balinHelm.unlace': { points: 1, renown: 10 }, 'balinHelm.strike': { renown: 2 } } },
  // ---- tales that stood in the first script's main line, told on their own since the main tale became one plot ----
  { id: 'hue', title: 'The Hue and Cry', blurb: 'Thieves have robbed the church of {seat}.', giver: 'priest', gate: { level: 3 }, offer: 'hueCall',
    source: 'The Statute of Winchester, 1285: the hue and cry',
    steps: [
      { k: 'fight', at: 'ford', foes: [{ career: 'outlaw', n: 2, lvl: 1, bow: true }], faction: 'bandits', warn: 'The thieves turn at the ford!', text: 'Run the church thieves down at the ford', scene: 'hueCaught' },
      { k: 'talk', who: 'priest', label: 'Bring back the plate', text: 'Bring the altar plate back to {priest}', scene: 'hueDone' },
    ],
    reward: { pence: 30, xp: 220, renown: 5, loot: 'quest' } },
  { id: 'trial', title: 'The Judgement of God', blurb: 'A widow of {seat} needs a champion.', giver: 'priest', gate: { level: 6, flag: 'knighted', until: 'rivalFallen' }, offer: 'trialCall',
    source: 'Trial by combat in English law, from 1066',
    steps: [
      { k: 'duel', at: 'green', foe: { career: 'knight', n: 1, lvl: 2, byname: 'the Champion' }, warn: 'The champion salutes and comes on!', text: 'Fight {rival}\'s champion on the green of {seat}', scene: 'trialWon' },
      { k: 'talk', who: 'lord', label: 'Tell him of the trial', text: 'Tell {lord} the verdict', scene: 'trialLord' },
    ],
    reward: { pence: 80, xp: 400, renown: 12 } },
  { id: 'pas', title: 'The Honourable Pass', blurb: 'A knight holds the bridge on the pilgrims\' road against all comers.', giver: 'herald', gate: { level: 7, flag: 'knighted' }, offer: 'pasCall',
    source: 'Suero de Quiñones and the Paso Honroso, 1434',
    steps: [
      { k: 'duel', at: 'bridge', foe: { career: 'knight', n: 1, lvl: 1, byname: 'of the Bridge' }, warn: 'A knight of the pass lowers his lance!', text: 'Break lances on the bridge: the first bout', by: { archer: { text: 'Win the bridge from its knights: the first bout' }, thief: { text: 'Win the bridge from its knights: the first bout' } } },
      { k: 'duel', at: 'bridge', foe: { career: 'knight', n: 1, lvl: 2, byname: 'the Keeper of the Pass' }, warn: 'The keeper of the pass rides out himself!', text: 'The second bout, against the keeper of the pass', scene: 'pasWon' },
    ],
    reward: { pence: 90, xp: 550, renown: 14, loot: 'great-quest' } },
  { id: 'greenknight', title: 'The Green Knight', blurb: 'A stranger in green asks a game of the season.', giver: 'priest', gate: { level: 8, flag: 'knighted' }, offer: 'greenHall',
    source: 'Sir Gawain and the Green Knight (late 14th century)',
    steps: [
      { k: 'wait', days: 2, text: 'Wait for the season to turn (2 days)' },
      { k: 'choice', scene: 'girdle', text: 'On the road: the lady\'s gift' },
      { k: 'duel', at: 'chapel', foe: { career: 'knight', n: 1, lvl: 3, first: 'Bertilak', byname: 'the Green Knight' }, warn: 'The Green Knight steps out of the hill, axe on his shoulder!', text: 'Seek the Green Chapel and keep your bargain',
        scene: [{ flag: 'girdle.refuse', scene: 'greenEndRefused' }, { scene: 'greenEndGirdle' }] },
    ],
    reward: { xp: 600, renown: 20, items: { knight: 'myth.galatine', archer: 'legend.bow_of_the_grey_goose', thief: 'legend.cloak_of_eustace_the_monk' } } },
  { id: 'twrch', title: 'The King of Boars', blurb: 'A holy man of {abbey} has a tale of a round table, and it begins with a boar.', giver: 'hermit', gate: { level: 10, flag: 'knighted' }, offer: 'hermitTale',
    source: 'Culhwch and Olwen: Arthur hunts the boar Twrch Trwyth',
    steps: [{ k: 'fight', at: 'boar', beasts: { kind: 'boar', n: 3 }, faction: 'boars', warn: 'The king of boars breaks cover, his young about him!', text: 'Hunt Twrch Trwyth, the king of boars, and his young in the forest', scene: 'twrchDone' }],
    reward: { xp: 900, renown: 12, flag: 'twrch', items: { any: 'myth.horn_of_bran_galed' } } },
  { id: 'lady', title: 'The Lady of the Lake', blurb: 'Go to the water at dusk or dawn.', giver: 'hermit', gate: { level: 10, flag: 'twrch', after: 'The King of Boars' }, offer: 'ladyOffer',
    source: 'Malory, Le Morte d\'Arthur, Book I: the sword from the lake',
    steps: [{ k: 'reach', at: 'lake', hours: [18, 7], text: 'Go to the shore of the mere between dusk and dawn', scene: 'ladyScene' }],
    reward: { xp: 900, flag: 'lady', items: { knight: 'myth.excalibur', archer: 'myth.quiver_of_avalon', thief: 'myth.carnwennan' } } },
  { id: 'perilous', title: 'The Chapel Perilous', blurb: 'Come out of the Chapel Perilous alive.', giver: 'hermit', gate: { level: 13, flag: 'lady', after: 'The Lady of the Lake' }, offer: 'perilousOffer',
    source: 'Malory, Book VI: Lancelot in the Chapel Perilous',
    steps: [{ k: 'clear', site: 'cache', text: 'Fight your way into {site}, the Chapel Perilous', scene: 'perilousDone' }],
    reward: { xp: 1400, renown: 20, flag: 'perilous' } },
  { id: 'siege', title: 'The Siege Perilous', blurb: 'One seat at the table is always empty.', giver: 'hermit', gate: { level: 13, flag: 'perilous', after: 'The Chapel Perilous' }, offer: 'siegeOffer',
    source: 'The Siege Perilous of the Round Table (Robert de Boron, c. 1200)',
    steps: [{ k: 'reach', at: 'court', text: 'Find the hall of the round table at {court}', scene: 'roundTable' }],
    reward: { xp: 2000, renown: 30, points: 2, flag: 'roundTable', items: { knight: 'myth.shield_of_galahad', archer: 'myth.failnaught', thief: 'myth.mantle_of_arthur' } } },
  { id: 'camlann', title: 'Camlann', blurb: 'A usurper claims {rivalSeat} by blood.', giver: 'herald', gate: { level: 14, flag: 'rivalFallen', after: 'The Black Shields' }, offer: 'usurperNews',
    source: 'The Annales Cambriae: the strife of Camlann, in which Arthur and Medraut fell',
    steps: [
      { k: 'fight', at: 'field', foes: [{ career: 'man_at_arms', n: 3, lvl: 1 }, { career: 'archer', n: 2, lvl: 0 }, { career: 'knight', n: 1, lvl: 2 }], band: ['maud'], faction: 'bandits', warn: 'The usurper\'s host comes on across the field!', text: 'Meet the usurper\'s host on the field by the river', scene: 'camlannField' },
      { k: 'duel', at: 'field', foe: { career: 'knight', n: 1, lvl: 3, first: 'Medraut', byname: 'the Usurper' }, warn: 'The usurper spurs his black horse at you!', text: 'Fight the usurper', scene: 'usurperDown' },
      { k: 'talk', who: 'lord', label: 'Tell him of the field', text: 'Tell {lord} of the field', scene: 'camlannDone' },
    ],
    reward: { xp: 2400, renown: 30, loot: 'great-quest' } },
  { id: 'grail', title: 'The Fisher King', blurb: 'A wounded king fishes by a river far away.', giver: 'hermit', gate: { level: 15, flag: 'roundTable', after: 'The Siege Perilous' }, offer: 'grailOffer',
    source: 'Chrétien de Troyes, Perceval, the Story of the Grail (c. 1190)',
    steps: [
      { k: 'reach', at: 'fisher', text: 'Seek the Fisher King\'s hall by the river, far from {seat}' },
      { k: 'choice', scene: 'grail', text: 'In the Fisher King\'s hall' },
    ],
    reward: { xp: 2200, flag: 'grail' },
    choiceRewards: { 'grail.ask': { items: { any: 'myth.scabbard_of_excalibur' }, renown: 30 } } },
  { id: 'avalon', title: 'The Barge to Avalon', blurb: 'What the lake lends, the lake takes back.', giver: 'hermit', gate: { level: 15, flag: 'grail', after: 'The Fisher King' }, offer: 'avalonOffer',
    source: 'Malory, Book XXI: Bedivere and the sword',
    steps: [
      { k: 'reach', at: 'lake', hours: [18, 7], text: 'Go down to the mere at dusk, one last time' },
      { k: 'choice', scene: 'avalon', text: 'At the water\'s edge' },
    ],
    reward: { xp: 2000 },
    choiceRewards: { 'avalon.return': { points: 2, renown: 40 }, 'avalon.keep': { items: { knight: 'myth.pridwen', archer: 'legend.mantle_of_sherwood', thief: 'legend.eleanors_pendant' } } } },
];

export const CHAPTER_BY_ID: ReadonlyMap<string, Chapter> = new Map(CHAPTERS.map((c) => [c.id, c]));
export const SIDE_BY_ID: ReadonlyMap<string, SideQuest> = new Map(SIDE_QUESTS.map((q) => [q.id, q]));
