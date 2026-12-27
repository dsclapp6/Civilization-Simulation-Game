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
  /** Up on a horse. */
  | { k: 'mount' }
  /** A horse of at least this kind of his own (mounts.ts). */
  | { k: 'horse'; tier: number }
  /** So many treaties with other places (treaties.ts). */
  | { k: 'treaty'; n: number }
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
    { who: 'captain', text: 'I am {captain}. You are not soldiers. You are four mouths the kitchen did not ask for. Lean those spears on the wall before somebody loses an eye. Here you begin with wood.' },
    { who: 'narrator', text: 'He puts {wood} in your hand. It has belonged to a great many people, and none of them were gentle with it.' },
    { who: 'Perrin', text: 'He says that every year. My cousin was a mouth for two winters. Now he has a horse.' },
    { who: 'Old Cuddy', text: 'Your cousin has a horse because the man in front of him had an arrow. Stand up straight, lad.' },
    { who: 'captain', text: '{hero}, Perrin. On the green. Whoever sits down first scours the other one\'s mail for a month.', by: { archer: '{hero}, Perrin. There is straw set up in the open. Five arrows each, and the worse shot scours the other one\'s mail for a month. Mind the geese.' } },
  ] },
  { id: 'yardBout', title: 'Wood', lines: [
    { who: 'narrator', text: 'Perrin sits in the grass and laughs until he has to hold his ribs. He is the first friend you make at {seat}.', by: { archer: 'Perrin looks at your straw, and then at his own. Then he sits down in the grass and laughs until he has to hold his ribs. He is the first friend you make at {seat}.' } },
    { who: 'Perrin', text: 'A month of scouring mail. Listen. Whichever of us gets on in the world first, he pulls the other one up after him. Agreed?' },
    { who: 'you', text: 'Agreed.' },
    { who: 'Old Cuddy', text: 'I have one eye, and I saw that. I have seen it before, too.' },
  ] },
  { id: 'armoury', title: 'The Armory', lines: [
    { who: 'smith', text: 'So you are the one who sat Perrin down. The captain says you may have steel. He says it as if it were his.', by: { archer: 'So you are the one who out-shot Perrin. The captain says you may have a bow with some life left in it. He says it as if it were his.' } },
    { who: 'narrator', text: '{smith} goes along the rack with a finger, past the good ones, past the fair ones, and stops at the end.' },
    { who: 'smith', text: 'This. It is plain, it is straight, and it has never belonged to anybody important. Bring it back when it is dull and I will put the edge on again. Bring it back in two pieces and I will put you on again.', by: { archer: 'This. It is plain, it is straight, and it has never belonged to anybody important. Keep the string dry and it will do as it is told. Bring it back in two pieces and I will string you in its place.' } },
    { who: 'smith', text: 'And take this one as well. It is not your trade and you will never be good with it. But the day will come when what you do well is no use, and you will be glad of something you do badly. Tab puts either in your hand.' },
    { who: 'smith', text: 'Village work, mind. I make an honest blade. If you ever want a great one you must go to the cities. Each of them is proud of something. They say a shield of {shieldCity} has never been split by one man in one day.' },
  ] },
  { id: 'dapple', title: 'Old Dapple', lines: [
    { who: 'captain', text: 'That is a better noise than the wood made. Now. About that horse of yours.', by: { archer: 'That has a better voice than the old one. Now. About that horse of yours.' } },
    { who: 'narrator', text: 'She is grey, and wide, and asleep. Her name is Dapple. She pulled the plough at {seat} for eleven years, and then she stopped, and nobody has been able to change her mind.' },
    { who: 'captain', text: 'Nobody else would have her, so she is yours, and I have written it down. She is slow, and she has a blanket where a war horse has mail. But she is a horse, and it is a long way to anywhere.' },
    { who: 'Perrin', text: 'My cousin\'s horse is faster than that.' },
    { who: 'Old Cuddy', text: 'Your cousin\'s horse is not here. When you have silver, {hero}, any stable will take her in part payment for something with legs.' },
  ] },
  { id: 'tavernFirst', title: 'The Bench by the Fire', lines: [
    { who: 'tavern', text: 'New one? Sit. Everybody who carries a blade in {seat} sits on that bench sooner or later, and most of them owe me for it.' },
    { who: 'tavern', text: 'Look well at who else sits here. Sellswords. One day you will want men behind you, and this is where they are kept. You will pay them, and they will come when you blow for them.' },
    { who: 'tavern', text: 'But you will be hungry before you are a captain. Here: three cuts of raw meat and some wood. Put them in your bag. You can eat the meat as it is, and be sorry all night. Or you can make a fire and learn something. There is no roast without meat to put over it, and nobody else will hand you any: after this you hunt for it, or you buy it.' },
  ] },
  { id: 'tavernFed', title: 'A Cook of Sorts', lines: [
    { who: 'tavern', text: 'Black on one side, red on the other. I have been paid for worse.' },
    { who: 'tavern', text: 'Now you will not starve on the road. A hot meal does you twice the good of a cold one, and mends you besides. Anybody camped by the way will let you use their fire, if they are honest. If they are not, you will know it by the second question.' },
  ] },
  { id: 'acresGive', title: 'The Lord\'s Acres', lines: [
    { who: 'lord', text: 'So you are the new one. I have thirty men and two hundred acres, and the acres come first. A man who will not bend his back for the barley will not bend it behind a shield either.' },
    { who: 'lord', text: 'Three honest jobs on my land. Then fill your hood with berries for the kitchen. The cook has opinions, and I am afraid of her.' },
  ] },
  { id: 'acresDone', title: 'Blisters', lines: [
    { who: 'captain', text: 'Blisters. Good. Put goose fat on them, and do not let Maud see you crying.' },
    { who: 'Maud', text: 'I saw him. He did better than Perrin. Perrin told the ox a story.' },
    { who: 'captain', text: 'Do you know why {lord} sends spearmen to the plough? So that when somebody comes to burn a field, you know what it cost.' },
  ] },
  { id: 'huntAsk', title: 'Meat for the Hall', lines: [
    { who: 'Maud', text: 'There is no meat in the hall. There are deer in the wood and boar under the oaks, and the cook says that if she has to boil one more turnip she will not answer for herself.' },
    { who: 'Maud', text: 'Go slowly. Run at a deer and you will learn how fast a deer is. Any wild beast will do, but not somebody\'s cow. They know every cow here by name, and by tonight they would know yours.' },
  ] },
  { id: 'huntDone', title: 'Forty Fed', lines: [
    { who: 'narrator', text: 'They eat in the hall that night as if it were Christmas. {lord} sends a jug down from the high table. It reaches your end empty, but it is the thought.' },
    { who: 'captain', text: 'You fed forty and brought both hands back. Tomorrow you may find out what the other end of that spear is for.' },
  ] },
  { id: 'foldAsk', title: 'Wolves at the Fold', lines: [
    { who: 'shepherd', text: 'Six ewes in a fortnight. And the old ram last night, and he fought them. You can see in the grass where he fought them.' },
    { who: 'shepherd', text: 'They lie up in the wood above the fold. I have counted two. I can count a good deal higher than two, so that is the good news.' },
    { who: 'Perrin', text: 'Two wolves and three of us. One each, and one to carry the purse.' },
  ] },
  { id: 'wolvesDone', title: 'Two Pelts', lines: [
    { who: 'lord', text: 'Two pelts. My grandfather would have sewn the tails on his cloak and never talked about anything else. We buried him in it.' },
    { who: 'narrator', text: 'He tosses you a purse. The captain says nothing at all, which is the nicest thing he has said to you so far.' },
  ] },
  { id: 'nightAsk', title: 'The Long Night', lines: [
    { who: 'captain', text: 'The two you killed were the bold ones. The rest came down to the fold last night, and the shepherd\'s boy is up a tree and will not come out of it.' },
    { who: 'Old Cuddy', text: 'I will sit up with them. I sleep badly, and wolves are good company next to some.' },
    { who: 'captain', text: 'After dark, then, at the fold outside the houses. Backs together, and nobody runs. A wolf cannot count, but it knows what running means.' },
  ] },
  { id: 'nightDone', title: 'Before Cockcrow', lines: [
    { who: 'narrator', text: 'Towards dawn it is over. Old Cuddy sits down on the wall of the fold and asks whether anybody thought to bring cheese.' },
    { who: 'Old Cuddy', text: 'You stood. I have seen belted knights who did not. That is all there is to it, you know. The rest is sharpening.' },
    { who: 'Perrin', text: 'I stood, too.' },
    { who: 'Old Cuddy', text: 'You did. You looked round to see who was watching, but you stood.' },
  ] },
  { id: 'oath', title: 'The Oath', lines: [
    { who: 'lord', text: 'The barley is safe, the fold is safe, and the cook has smiled at me. Kneel, {hero}. Not for long. The floor is wet.' },
    { who: 'lord', text: 'Will you keep my peace, and hold my walls, and tell me the truth even when I am shouting?' },
    { who: 'you', text: 'I will.' },
    { who: 'lord', text: 'Then you are my man and I am your lord, which means that when you are hungry it is my fault. People forget the second half.' },
    { who: 'narrator', text: 'The captain takes back the borrowed spear and puts a place at the table where it used to lean. Perrin is sworn after you, and Maud after him. Old Cuddy weeps and says it is the smoke.' },
  ] },
  // ---- Act II: The Road ----
  { id: 'carterAsk', title: 'The Carter', lines: [
    { who: 'captain', text: 'A carter is two days late from {town}. He is never late. He has a wife.' },
    { who: 'captain', text: 'Take Perrin and Cuddy and walk the road until you find out why.' },
  ] },
  { id: 'carterFound', title: 'Eleven Pence', lines: [
    { who: 'narrator', text: 'The wagon lies in the ditch with its wheels in the air. The salt is gone and the cloth is gone. The carter sits in the hedge with a broken head, guarding a wheel.' },
    { who: 'Old Cuddy', text: 'They left his purse. Look, eleven pence in it. What sort of robber takes the salt and leaves the purse?' },
    { who: 'Perrin', text: 'A stupid one.' },
    { who: 'Old Cuddy', text: 'Or one who has been paid already, and only wants the road empty.' },
  ] },
  { id: 'carterTale', title: 'The Price of Salt', lines: [
    { who: 'merchant', text: 'That makes eleven wagons since Candlemas. Nothing moves between here and {court} any more. Salt has doubled, iron has doubled, and for once in my life I am not the one growing rich on it.' },
    { who: 'merchant', text: 'They say the king will have to send men to clear the roads, and put a tax on us to pay for the men.' },
    { who: 'Maud', text: 'Then whoever it is, he has cost us twice.' },
  ] },
  { id: 'highDone', title: 'Stand and Deliver', lines: [
    { who: 'narrator', text: 'It is over very quickly, and you are surprised by how quiet a wood is afterwards. They were poor men with good new swords.' },
  ] },
  { id: 'jankin', title: 'The Boy with the Horses', lines: [
    { who: 'narrator', text: 'One of them is left. He is perhaps fifteen. He has dropped his knife and is trying to look like somebody who was only passing.' },
    { who: 'Perrin', text: 'The law says hang him. The law is quite clear. There is even a tree.' },
    { who: 'Jankin', text: 'I only hold the horses, sir. I do not even like the horses.' },
  ], choices: [
    { id: 'spare', text: 'Let him live: he can hold our horses now', reply: [
      { who: 'Jankin', text: 'You will not be sorry, sir. Well, you may be, but it will not be because of me.' },
      { who: 'narrator', text: 'He follows you home at ten paces, like a dog that has been kicked by experts.' },
    ] },
    { id: 'hang', text: 'Hang him: the law is the law', reply: [
      { who: 'narrator', text: 'It takes longer than you had thought, and nobody talks on the way home. Maud walks in front, by herself.' },
      { who: 'Perrin', text: 'Somebody had to say it.' },
    ] },
  ] },
  { id: 'highSpared', title: 'One More Mouth', lines: [
    { who: 'captain', text: 'I sent you out for robbers and you have brought one home.' },
    { who: 'Jankin', text: 'Former robber, sir.' },
    { who: 'captain', text: 'He sleeps in the stable with one eye open, and you feed him out of your own bowl. And {hero}. Well. Never mind. Go and eat.' },
  ] },
  { id: 'highHanged', title: 'Six', lines: [
    { who: 'captain', text: 'The law is the law. I have hanged six men in my life, and I can still tell you what every one of them said.' },
    { who: 'captain', text: 'Go and sleep, if you can.' },
  ] },
  { id: 'letterGive', title: 'The Sealed Writ', lines: [
    { who: 'lord', text: 'This goes to the reeve of {dest}, under my seal. If the seal is broken when it gets there, so are you.' },
    { who: 'captain', text: 'He wants to know whether {dest} is being robbed as well, or only us. Keep your eyes open on the road, and your mouth shut in the alehouse.' },
  ] },
  { id: 'letterRead', title: 'A Little Crown', lines: [
    { who: 'narrator', text: 'The reeve of {dest} breaks the seal at the door of his hall, reads, and swears. Then he goes in and comes back with something in his hand.' },
    { who: 'narrator', text: '"Robbed? They drink here. They are the only men in the shire who pay on time. Look at this, it is what they pay with."' },
    { who: 'narrator', text: 'It is a new silver penny, so new that it is sharp. Under the cross, so small that you have to take it to the window, somebody has struck a little crown.' },
  ] },
  { id: 'letterBack', title: 'A Name', lines: [
    { who: 'lord', text: 'A crown for a mint mark. {rival} has a mint at {rivalSeat}, and he thinks well of himself. He has wanted my water meadows since I was a boy.' },
    { who: 'captain', text: 'He hires robbers, the roads die, we starve, and he buys the meadows cheap. It fits.' },
    { who: 'narrator', text: 'It is a good answer. It will be a long time before you find out that it was the wrong one.' },
  ] },
  { id: 'beaconCall', title: 'Watch and Ward', lines: [
    { who: 'captain', text: 'Robbers are one thing. Last night there were riders on the road without lanterns. The beacon on the hill is yours tonight.' },
    { who: 'captain', text: 'Pitch and furze and a tar barrel on a pole. If you see riders, light it, and every beacon from here to the river lights after it.' },
    { who: 'captain', text: 'And if they see you first, fight. Nobody lights a beacon from his grave.' },
  ] },
  { id: 'beaconFire', title: 'The Beacon Burns', lines: [
    { who: 'narrator', text: 'They came for the beacon first, quiet as foxes. Two were robbers. The third had a soldier\'s haircut and a soldier\'s boots, and he died giving orders.' },
    { who: 'narrator', text: 'You put the torch to the barrel. Far off a point of light answers on the next hill, and then another beyond it.' },
  ] },
  { id: 'beaconDone', title: 'A Quiet Road', lines: [
    { who: 'captain', text: 'Every village between here and the river had its doors barred by midnight. They turned back without a cow.' },
    { who: 'captain', text: 'That is how a war is won, {hero}. Mostly nobody sees it.' },
    { who: 'Perrin', text: 'Then how does anybody get a horse out of it?' },
  ] },
  { id: 'campAsk', title: 'Wolf\'s Head', lines: [
    { who: 'captain', text: 'The boar hunters have found where they sleep. It is a proper camp, with a ditch. Robbers do not dig ditches. Sergeants make people dig ditches.' },
    { who: 'captain', text: 'Take all three of them with you. Burn it, and bring me whatever is worth reading.' },
  ] },
  { id: 'campFound', title: 'Forty Pence', lines: [
    { who: 'narrator', text: 'In the biggest hut there is a strongbox, and in the box are forty new pennies in paper rolls, just as they come from a mint. Not one of them has ever bought anything. Every one has the little crown.' },
    { who: 'Maud', text: 'Robbers who have not had to rob anybody.' },
    { who: 'Perrin', text: 'Forty pennies. Nobody has counted them but us, you know.' },
  ] },
  { id: 'pennies', title: 'Nobody But Us', lines: [
    { who: 'narrator', text: 'Perrin says it lightly, the way he says everything. He is looking at the rolls and not at you.' },
  ], choices: [
    { id: 'give', text: 'All of it goes to {lord}', reply: [
      { who: 'Perrin', text: 'Of course it does. I only said that nobody had counted.' },
    ] },
    { id: 'share', text: 'Let him have one roll: who would know?', reply: [
      { who: 'Perrin', text: 'You are a friend. I will not forget it.' },
      { who: 'narrator', text: 'He puts it inside his shirt. Maud looks at the fire. She does not say anything, and goes on not saying it for two days.' },
    ] },
  ] },
  { id: 'campLord', title: 'Wages', lines: [
    { who: 'lord', text: 'Rolled, and never spent. Nobody robs a man of rolled silver and leaves the paper on it. This is not loot, it is a wage.' },
    { who: 'captain', text: 'Then this is not thieving at all. Somebody is making war on us, and he has been too polite to mention it.' },
  ] },
  { id: 'sealsGive', title: 'Hands and Seals', lines: [
    { who: 'lord', text: 'I have been counting. I have so many men, and the road is so long. If I put one man on every furlong of it I should have nobody left to be robbed.' },
    { who: 'lord', text: 'So we shall ask the neighbours. Go to two of them, to the hall, with a gift, and be civil. Ask for safe conduct first. It costs them nothing. When they know you, ask for a share in the market tolls, and that will cost them something, and they will give it.' },
    { who: 'captain', text: 'And keep what they pay you. I mean it. A man with a purse can hire an archer. A man with two can hire a knight. That is all a great lord is, {hero}: a man whom a great many people pay a little.' },
  ] },
  { id: 'sealsDone', title: 'Wax', lines: [
    { who: 'lord', text: 'Two seals. And nobody shouted? I once came back from a treaty with a black eye.' },
    { who: 'lord', text: 'They will pay you by the week, for as long as you are welcome there. Do no harm in a place you have sealed with. They burn the parchment first and ask about it afterwards.' },
  ] },
  { id: 'skerryAsk', title: 'Tom Skerry', lines: [
    { who: 'captain', text: 'The man who led that camp was not in it. Tom Skerry. He was a sergeant once, and a good one. I know, because I was the sergeant who stood next to him.' },
    { who: 'captain', text: 'He has sent word. He is at the standing stone, and he will settle it with one of us, man to man, so that no more of his boys have to burn. He was always fair about that sort of thing.', by: { archer: 'He has sent word. He is at the standing stone with a bow and two bales of straw, and he will settle it with the best shot we have, so that no more of his boys have to burn. He was always fair about that sort of thing.' } },
    { who: 'Maud', text: 'He robbed eleven wagons.' },
    { who: 'captain', text: 'Very fairly, I expect.' },
  ] },
  { id: 'skerryDown', title: 'Clean Boots', lines: [
    { who: 'Tom Skerry', text: 'That is enough. That is enough, lad. Who taught you to go low?', by: { archer: 'That is enough. That is enough, lad. Who taught you to wait for the wind?' } },
    { who: 'you', text: '{captain}.' },
    { who: 'Tom Skerry', text: 'He would. Well, you have earned something. You think it is {rival} who pays us. So did I, for a year. Then I met the man who brings the silver.' },
    { who: 'Tom Skerry', text: 'He had clean boots. Have you ever been to {rivalSeat}? Nobody in {rivalSeat} has clean boots.' },
    { who: 'narrator', text: 'He will not say any more than that. He limps away over the hill, and by the custom of such fights you let him go.', by: { archer: 'He will not say any more than that. He unstrings his bow and walks away over the hill, and by the custom of such matches you let him go.' } },
  ] },
  { id: 'skerryLord', title: 'Somebody Who Has Seen It', lines: [
    { who: 'lord', text: 'Clean boots. A man may wash his boots.' },
    { who: 'captain', text: 'Skerry never lied to me. He robbed me once, but he was quite open about it.' },
    { who: 'lord', text: 'It is past what I can mend with thirty men. The king keeps the roads. That is what a king is for. I shall send to {court} and ask him for justice, and somebody must go who has held this silver in his hand.' },
    { who: 'narrator', text: 'Everyone at the table turns and looks at you, and so does Perrin.' },
    { who: 'lord', text: 'And Perrin, too. To carry things.' },
  ] },
  // ---- Act III: The Embassy ----
  { id: 'readyScene', title: 'Rules for a City', lines: [
    { who: 'captain', text: 'Rules for a city. Nobody there will say what they mean. Do not drink with anyone who is paying. Keep your knife where you can reach it and your opinions where you cannot.' },
    { who: 'Old Cuddy', text: 'I went once. There was a man who ate fire. I have thought about him every day since. If you see him, tell him.' },
    { who: 'captain', text: '{lord} has lent you a horse each, and yours is better than you are. Be back before the barley is in.' },
  ] },
  { id: 'courtGate', title: '{court}', lines: [
    { who: 'narrator', text: 'You see {court} an hour before you reach it, and smell it a little sooner. The road grows shops on both sides, and then walls. Inside the gate there are more people in one street than in all of {seat}, and not one of them looks up.' },
    { who: 'Perrin', text: 'I am never going home.' },
    { who: 'Maud', text: 'You have been here for as long as it takes to boil an egg.' },
    { who: 'Perrin', text: 'I know.' },
  ] },
  { id: 'audience', title: 'The Audience', lines: [
    { who: 'narrator', text: '{king} receives you in a small room and not in the big one. There is a fire, and a chessboard, and nobody else. That is either a great honour or the opposite.' },
    { who: 'king', text: 'Rolled silver. Show me.' },
    { who: 'narrator', text: 'You put the penny on the board between the pieces. The king turns it over once. He does not take it to the window.' },
    { who: 'king', text: '{rival}. How tiresome of him. But I cannot accuse a great lord on the word of one spearman. Now, if the spearman were a man people had heard of. If he had stood in my lists, say, and been looked at.' },
    { who: 'you', text: 'My lord sent me with a message, sire. Not to be looked at.' },
    { who: 'king', text: 'Everybody who comes here says that. The lists open in the morning.' },
  ] },
  { id: 'listsWon', title: 'The Lists', lines: [
    { who: 'narrator', text: 'By the second bout the crowd has learned your name, and by evening somebody has put it in a song. The last man you beat carried a black shield. He would not say whose.', by: { archer: 'By the second match the crowd has learned your name, and by evening somebody has put it in a song. The last man you beat had a black shield on his back. He would not say whose.' } },
    { who: 'narrator', text: 'Perrin has eleven shillings from people who had thought you looked small.' },
    { who: 'Perrin', text: 'Half of it is yours. Well, a third.' },
  ] },
  { id: 'huntKing', title: 'Come and Kill Something', lines: [
    { who: 'king', text: 'You ride well for a man who was walking a month ago. There are boar in my wood. Come and kill something with me.' },
  ] },
  { id: 'forester', title: 'The Forester', lines: [
    { who: 'narrator', text: 'The boars are dead. The king\'s cloak has not so much as a leaf on it. He is looking at the hills.' },
    { who: 'king', text: 'Do you see that ridge? There are two packs of wolves on it. My foresters could kill them all in one winter. I do not let them.' },
    { who: 'king', text: 'Two packs hunt each other. One pack hunts my deer. A good forester keeps two, and he feeds whichever is the thinner.' },
    { who: 'you', text: 'And the sheep, sire?' },
    { who: 'king', text: 'What about the sheep?' },
  ] },
  { id: 'errandGive', title: 'A Small Favour', lines: [
    { who: 'king', text: 'Now, the favour. A steward of {rival}\'s left this city this morning in a carriage, with knights about him and an iron box under the seat. The box is mine. I should like it back.' },
    { who: 'king', text: 'You need not open it. It is dull. If his knights object, let them object. You will be doing the king\'s work on the king\'s road.' },
    { who: 'Perrin', text: 'The king\'s own errand. Do you know what that is worth?' },
  ] },
  { id: 'box', title: 'The Iron Box', lines: [
    { who: 'narrator', text: 'The knights are down, and the carriage stands in the road with its door open. The iron box is heavier than it looks. Its lock took a sword-cut in the fight and hangs by one pin.' },
    { who: 'Perrin', text: 'He said it was dull. Nobody has ever said that about a dull box.' },
  ], choices: [
    { id: 'open', text: 'Look inside', reply: [
      { who: 'narrator', text: 'Letters, and an account book. The light is going, and you cannot make out much: sums, and dates, and the names of villages you know. Beside every sum is stamped the same little crown.' },
      { who: 'Perrin', text: '{rival}\'s accounts, then. Shut it. Shut it, somebody is coming.' },
    ] },
    { id: 'shut', text: 'Leave it shut: you said you would', reply: [
      { who: 'narrator', text: 'You tie the lid down with your own belt. Perrin watches the box all the way back to {court}, and he watches you.' },
      { who: 'Perrin', text: 'You are a better man than I am. I do not mean it kindly.' },
    ] },
  ] },
  { id: 'errandOpened', title: 'Curious Swords', lines: [
    { who: 'king', text: 'The lock is broken.' },
    { who: 'you', text: 'A sword did it, sire.' },
    { who: 'king', text: 'Swords are so curious.' },
    { who: 'narrator', text: 'He feeds the papers into the fire one at a time. He does not read them. It seems that he knows them already.' },
    { who: 'king', text: 'Tonight you will keep a vigil in my church. In the morning you will get up from it a knight. I like to have good men in the March.' },
  ] },
  { id: 'errandShut', title: 'Your Own Belt', lines: [
    { who: 'king', text: 'Shut, and tied with your own belt. How very like {lord} you are.' },
    { who: 'narrator', text: 'He feeds the papers into the fire one at a time. He does not read them. It seems that he knows them already.' },
    { who: 'king', text: 'Tonight you will keep a vigil in my church. In the morning you will get up from it a knight. I like to have good men in the March.' },
  ] },
  { id: 'courtVigil', title: 'The Vigil', lines: [
    { who: 'narrator', text: 'You kneel on cold stone with your {arm} on the altar. Somewhere about the third hour you stop feeling your knees. You think about a promise on the green at {seat}, and about who is not kneeling next to you.' },
    { who: 'Perrin', text: 'I brought your cloak, that is all. It is cold in here.' },
    { who: 'Perrin', text: 'I asked him, you know. The king\'s steward. I asked whether there might be two. There is one.' },
  ] },
  { id: 'accolade', title: 'The Accolade', lines: [
    { who: 'narrator', text: 'The king strikes you on the neck with his open hand, hard enough to make your ears ring. It is the one blow a knight must take and never give back.' },
    { who: 'king', text: 'Be brave, be true, and be obedient. Most men manage two of them. Get up, Sir {hero}.' },
    { who: 'king', text: 'Go home and tell {lord} that the king will see to his roads. There will have to be a small tax.' },
  ] },
  { id: 'smoke', title: 'Smoke', lines: [
    { who: 'narrator', text: 'You see the smoke an hour before {seat}, and nobody says that it might be a chimney.' },
    { who: 'Maud', text: 'That is the mill. And that is the fold.' },
    { who: 'narrator', text: 'There are men on the green in good mail. Their shields are painted black, and they have not troubled to cover them.' },
  ] },
  { id: 'cuddyDead', title: 'The Wall of the Fold', lines: [
    { who: 'narrator', text: 'They break at last, and run. Old Cuddy is sitting against the wall of the fold with one hand pressed to his side and his one eye open.' },
    { who: 'Old Cuddy', text: 'You took your time. Did you see the man who eats fire?' },
    { who: 'you', text: 'No. I looked for him.' },
    { who: 'Old Cuddy', text: 'Pity. Listen. I was at the gate. I held it as long as there was a gate. Do not let {captain} say that I was asleep.' },
    { who: 'narrator', text: 'He was not asleep. You tell everybody that.' },
  ] },
  { id: 'smokeLord', title: 'Which of Us', lines: [
    { who: 'lord', text: 'Black shields. I asked a king for justice. He has sent me a tax, and {rival} has sent me this.' },
    { who: 'lord', text: 'You went out of here my spearman with my message. You come back the king\'s knight with his. So which of us do you serve, Sir {hero}?' },
    { who: 'you', text: 'You asked me once to tell you the truth even when you were shouting. You are not even shouting. I am your man.' },
    { who: 'lord', text: 'Then God help {rival}.' },
  ] },
  // ---- Act IV: The March ----
  { id: 'firstBlood', title: 'First Blood', lines: [
    { who: 'lord', text: 'You did that well and you did not enjoy it. Try to keep both.' },
    { who: 'captain', text: 'The king\'s new tax was in a barrel in the reeve\'s house, counted and ready to go. We gave it back to the people it came from. Some of them wept. One of them asked for a receipt.' },
  ] },
  { id: 'horseAsk', title: 'Something with Legs', lines: [
    { who: 'captain', text: 'I watched you ride yesterday. It was like watching a man argue with a chair. A war is won by whoever is somewhere first.' },
    { who: 'captain', text: 'Here is money. Go to a town with a proper stable. A courser runs like a hare, and has nothing on her. A destrier in a quilted coat is slower, and will still be standing when the arrows stop. If ever you are rich, the cities have them in plate.' },
  ] },
  { id: 'horseDone', title: 'A Horse for the War', lines: [
    { who: 'captain', text: 'Ah. Now that is a horse. Look at her. She is thinking of killing me.' },
    { who: 'Perrin', text: 'It is faster than my cousin\'s.' },
  ] },
  { id: 'indenture', title: 'A Company of Lances', lines: [
    { who: 'lord', text: 'Wars are won by men who are paid on Saturday. Here is an indenture: one skin, cut in two along a crooked line. Half for you and half for me. When the two halves fit, so does the money.' },
    { who: 'lord', text: 'Raise me a company. Look in the taverns. You will want men who are too poor to say no and too proud to run.' },
  ] },
  { id: 'companyDone', title: 'Three Sellswords and a Drum', lines: [
    { who: 'Maud', text: 'Three sellswords and a drum. People have conquered more with less. I have the archers, by the way. I am not asking you, I am telling you.' },
    { who: 'Perrin', text: 'And what have I got?' },
    { who: 'narrator', text: 'It is a fair question, and it stays in the air after the drum has stopped.' },
  ] },
  { id: 'cup', title: 'A Cup with Perrin', lines: [
    { who: 'narrator', text: 'Perrin has a jug and two cups, and he has not waited for you.' },
    { who: 'Perrin', text: 'Whichever of us gets on first, he pulls the other one up after him. I have a good memory and no horse. I asked {lord} for a place. He told me to be patient.' },
    { who: 'Perrin', text: 'My cousin was patient. You remember my cousin. The horse came home by itself.' },
  ], choices: [
    { id: 'promise', text: 'Half of the first land I am given is yours', reply: [
      { who: 'Perrin', text: 'Half.' },
      { who: 'narrator', text: 'He looks at you for a long time.' },
      { who: 'Perrin', text: 'And you mean it. That is the worst thing about you. You always do.' },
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
    { who: 'lord', text: '{rival} feeds his host from the farms round {rivalSeat}. No barns, no host. I do not like the order. I am giving it all the same, so that you need not like it either.' },
    { who: 'captain', text: 'Burn the barns, drive off the beasts, and keep out of the church. That is how men get hanged.' },
  ] },
  { id: 'barns', title: 'Eleven Barns', lines: [
    { who: 'narrator', text: 'The men sent out to stop you are down. There are eleven barns along the lane, full to the doors, and a woman is standing in front of the first of them with a hay fork.' },
    { who: 'Perrin', text: 'Orders.' },
    { who: 'Maud', text: 'It is barley, {hero}. You know what it costs.' },
  ], choices: [
    { id: 'burn', text: 'Burn them', reply: [
      { who: 'narrator', text: 'Barley burns with a sound like rain. The woman does not shout. She looks at you carefully, the way one does to remember a face.' },
    ] },
    { id: 'leave', text: 'Take the carts and the mules. Leave the barns', reply: [
      { who: 'narrator', text: 'Perrin throws his torch into the ditch. He says nothing all the way home, and that is not like him.' },
    ] },
  ] },
  { id: 'raidBurned', title: 'It Will Shorten the War', lines: [
    { who: 'lord', text: 'It is done, then. It will shorten the war. My father said that about every one of his.' },
  ] },
  { id: 'raidSpared', title: 'Forty Mules', lines: [
    { who: 'lord', text: 'You left the barns.' },
    { who: 'you', text: 'I brought you forty mules.' },
    { who: 'lord', text: 'You have disobeyed me with forty mules. Very well. I find that I shall sleep.' },
  ] },
  { id: 'second', title: 'A Promise', lines: [
    { who: 'lord', text: 'Two places taken, and {rival} has not come out from behind his walls. So here is my word, in front of all of you. The next one is not mine to keep and yours to guard. It is yours.' },
    { who: 'narrator', text: 'They cheer you until the dogs start. Perrin is by the door. He is clapping, too. When you look again there is only the door.' },
  ] },
  { id: 'laneAsk', title: 'A Man in the Sunken Lane', lines: [
    { who: 'captain', text: 'There is a man who cooks for {rival}. He will sell us the count of the host, down to the last kettle. He will meet you in the sunken lane, and nobody else, and you are to come alone.' },
    { who: 'you', text: 'That is a trap.' },
    { who: 'captain', text: 'Very likely. It is also the count of the host. I have told nobody. You know it, I know it, {lord} knows it, and Perrin has saddled your horse.' },
  ] },
  { id: 'laneOut', title: 'An Ordinary Day', lines: [
    { who: 'narrator', text: 'Up here it is an ordinary day. A boy is carrying water across the yard. He looks at you, and at what you have in your hand, and he puts both buckets down very gently and goes back the way he came.' },
    { who: 'narrator', text: 'You had forgotten how much sky there is.' },
  ] },
  { id: 'laneBack', title: 'Four People', lines: [
    { who: 'narrator', text: 'They have been laying your place at the table. {captain} has a sheet of paper in front of him, with your armor on it in a list, and he turns it over when you come in.' },
    { who: 'captain', text: 'Your horse came home by itself. One has to write these things down. Sit. Eat something. Do not tell me about it yet.' },
    { who: 'you', text: 'They were waiting in the lane before I was. They knew the day. Four people knew the day.' },
    { who: 'captain', text: 'I can count, {hero}. I have been trying not to.' },
    { who: 'Maud', text: 'Perrin was sick in the straw when the mare came in without you. I held his head. I thought, well, he is fond of you.' },
  ] },
  { id: 'gateAsk', title: 'Boots On', lines: [
    { who: 'captain', text: 'Somebody has been going over the wall at night and coming back before morning. I do not want to say who, because I do not want to have said it.' },
    { who: 'captain', text: 'Sleep in your boots. Better still, do not sleep. Walk round the green after dark.' },
  ] },
  { id: 'gateOpen', title: 'The Open Gate', lines: [
    { who: 'narrator', text: 'The postern was never forced. The bar has been lifted out and laid neatly along the foot of the wall, the way Old Cuddy taught every one of you to do it.' },
    { who: 'Maud', text: 'Perrin\'s bed is cold and his things are gone. He has left you this.' },
    { who: 'narrator', text: 'It is a rag for scouring mail, stiff with old sand.' },
  ] },
  { id: 'gateLord', title: 'A List', lines: [
    { who: 'lord', text: 'He sat at my fire.' },
    { who: 'you', text: 'He asked us for something, and we told him to be patient.' },
    { who: 'lord', text: 'You are making excuses for him.' },
    { who: 'you', text: 'No, my lord. I am making a list.' },
  ] },
  { id: 'gateJankin', title: 'A List', lines: [
    { who: 'lord', text: 'He sat at my fire.' },
    { who: 'Jankin', text: 'I saw him on the north road, my lord. There was a man with him, on a grey horse. The man had clean boots.' },
    { who: 'narrator', text: 'Nobody says anything for a while. {rival}\'s country lies to the east. The north road goes to {court}, and to nowhere else.' },
    { who: 'lord', text: '{rival} must have friends in the city. Is that what it means?' },
    { who: 'you', text: 'I do not know, my lord. I am making a list.' },
  ] },
  { id: 'fordPlan', title: 'Two Knees', lines: [
    { who: 'captain', text: '{rival} is coming to finish it, and to do that he has to get his feet wet. I am going to say something now, and you are not to make a fuss. You will command.' },
    { who: 'you', text: 'You are the captain.' },
    { who: 'captain', text: 'I have thirty years and two bad knees, and I know exactly what I would do. So does he. He will be ready for it. Go and do something else.' },
  ] },
  { id: 'fordWon', title: 'The Battle at the Ford', lines: [
    { who: 'narrator', text: 'They came into the water in good order and went out of it in none. Men you have never spoken to are shouting your name.' },
    { who: 'captain', text: 'Do you hear that? Enjoy it until supper. After supper go round the wounded, and learn theirs.' },
  ] },
  { id: 'homage', title: 'Homage', lines: [
    { who: 'lord', text: '{held}. The roof leaks, the mill owes money to the priest, and two of the families have not spoken since the old king\'s time. It is yours.' },
    { who: 'you', text: 'I become your man for the lands I hold of you, and I will keep faith with you.' },
    { who: 'lord', text: 'That is twice you have knelt to me on a wet floor. I have a feeling there will not be a third time.' },
  ] },
  // ---- Act V: The Banner ----
  { id: 'bannerScene', title: 'A Banner of Your Own', lines: [
    { who: 'narrator', text: 'A spear, upright, on a green field. The cloth was Maud\'s second-best sheet.' },
    { who: 'Maud', text: 'It is a good device. It is also easy to sew.' },
    { who: 'captain', text: 'I have served {lord} for thirty years. He says that I am lent. I say that I have been stolen.' },
    { who: 'narrator', text: 'It goes up over {held}, and the wind takes it. You are the head of a house. So far the house is the three of you, and a roof that leaks.' },
  ] },
  { id: 'charterAsk', title: 'The Burgesses', lines: [
    { who: 'merchant', text: 'The people of {held} have asked me to speak for them, lord, because I have done this before. They would like a charter. A market every week, a fair in the autumn, their own reeve chosen by themselves, and one rent paid to you once a year instead of a toll at every gate.' },
    { who: 'merchant', text: 'Or you could simply take what you need, as they do elsewhere. They would pay. People do pay, once.' },
  ] },
  { id: 'charter', title: 'The Charter', lines: [
    { who: 'narrator', text: 'The clerk has it written out fair, with a space at the foot for your seal. Most of {held} has found some reason to be in the yard.' },
  ], choices: [
    { id: 'grant', text: 'Seal it', reply: [
      { who: 'merchant', text: 'God keep you, lord. The rent will be on your table the morning it is due.' },
      { who: 'narrator', text: 'They ring the church bell when it is read out. Two families who have not spoken since the old king\'s time are seen to nod.' },
    ] },
    { id: 'tallage', text: 'Take a heavy tax instead, and give no charter', reply: [
      { who: 'narrator', text: 'They pay in silence. The silence follows you through the streets for a long time afterwards.' },
    ] },
  ] },
  { id: 'hostLord', title: 'Nobody\'s Cousin', lines: [
    { who: 'lord', text: 'I have had letters from nine lords of the March. They want an end to {rival}, and they agree about nothing else, except that not one of them will serve under any of the others.' },
    { who: 'lord', text: 'So they will serve under you. You are nobody\'s cousin. I had never thought of it as a strength before.' },
    { who: 'captain', text: 'Captain of the March. It means that when it goes wrong, they will all know where to look. Fill up your company first.' },
  ] },
  { id: 'hostReady', title: 'Captain of the March', lines: [
    { who: 'captain', text: 'They are ready. They are not good, but they know where to stand, and they know your name. I have seen kings with less.' },
  ] },
  { id: 'warCall', title: 'Two Farms', lines: [
    { who: 'lord', text: '{rival} has burned two farms at {held}. It is not war, it is spite. And it was Perrin who led them there.' },
    { who: 'Maud', text: 'He knew which ones to burn. He picked the two that you had mended yourself.' },
    { who: 'captain', text: 'Then we go to {rivalSeat}, all of us, and we do not come back until it is finished.' },
  ] },
  { id: 'rivalFalls', title: 'The Black Shields', lines: [
    { who: 'narrator', text: '{rivalSeat} opens its gates at noon. The black shields lie in a heap in the market place, and children are already playing with them. Perrin is not among the prisoners. He was never here for longer than a night, they say. He was always riding north.' },
    { who: 'narrator', text: 'In the lord\'s chamber the hearth is still warm. Beside it stands an iron box, the twin of one that you have carried.' },
  ] },
  { id: 'mintOpened', title: 'The Other Half', lines: [
    { who: 'narrator', text: 'Letters, and an account book. {rival} kept his copies. You have held the other half of this book in your hands, once, on the road, in a bad light.' },
    { who: 'narrator', text: '"Paid to T. Skerry and his fellowship, for the roads about {seat}, forty pence the month. By order." And another: "When {lord} grows strong, pay {rival}. When {rival} grows strong, send {lord} a knight."' },
    { who: 'Maud', text: 'Send him a knight. {hero}. That is you.' },
    { who: 'narrator', text: 'The little crown was never {rival}\'s mint mark. It is the king\'s.' },
  ] },
  { id: 'mintShut', title: 'The Twin Box', lines: [
    { who: 'narrator', text: 'Letters, and an account book. {rival} kept his copies. You tied the lid of the other half of this book down with your own belt, and gave it back to the man who wrote it.' },
    { who: 'narrator', text: '"Paid to T. Skerry and his fellowship, for the roads about {seat}, forty pence the month. By order." And another: "When {lord} grows strong, pay {rival}. When {rival} grows strong, send {lord} a knight."' },
    { who: 'Maud', text: 'Send him a knight. {hero}. That is you.' },
    { who: 'narrator', text: 'The little crown was never {rival}\'s mint mark. It is the king\'s.' },
  ] },
  { id: 'truthLord', title: 'The Thinner Pack', lines: [
    { who: 'narrator', text: '{lord} reads it twice, and then he asks you to read it to him, as if it might say something else aloud.' },
    { who: 'lord', text: 'Thirty years. I named a son for him. What was it that he said to you, about the wolves?' },
    { who: 'you', text: 'That a good forester keeps two packs, and feeds whichever is the thinner.' },
    { who: 'lord', text: 'How many did we bury?' },
    { who: 'narrator', text: 'You do not know the number. Maud does. She has kept it, from the first day, and she says it.' },
  ] },
  { id: 'answer', title: 'What Will You Do?', lines: [
    { who: 'lord', text: 'I swore to him, and I shall not break it. But you are not sworn to anybody but me, and I let you go. I let you go, do you hear? What will you do?' },
  ], choices: [
    { id: 'ask', text: 'Go to {court} and ask him to his face', reply: [
      { who: 'lord', text: 'He will be very reasonable. Be careful of that. He was always at his most reasonable just before.' },
    ] },
    { id: 'send', text: 'Send him back his forty pence, in their rolls', reply: [
      { who: 'narrator', text: 'They come back within the week, still rolled, with a summons folded round them. "The king would be glad of a word." So you go to {court} after all.' },
    ] },
  ] },
  // ---- Act VI: The Crown ----
  { id: 'wallAsk', title: 'Somebody Is Eating', lines: [
    { who: 'captain', text: 'Wat Sedge has not come back from {drain}. He went in with a load of onions to count their garrison.' },
    { who: 'you', text: 'Dead?' },
    { who: 'captain', text: 'There is a man on the gate there who likes our ale. He says that the kitchen sends down one bowl more than it did. They do not feed the dead.' },
    { who: 'narrator', text: 'You have some experience of that bowl.' },
    { who: 'captain', text: 'They watch the gates. Nobody watches the drain. Nobody with a nose. You go in by the bank outside the wall, and you come up in the street like a turnip.' },
  ] },
  { id: 'wallUp', title: 'Like a Turnip', lines: [
    { who: 'narrator', text: 'The grating lifts. A woman with a basket looks at you, and at the grating, and at you, and decides that she has seen nothing at all.' },
  ] },
  { id: 'wallOut', title: 'One Bowl Fewer', lines: [
    { who: 'narrator', text: 'He has been scratching days into the wall. He got as far as nineteen and lost his place, and began again.' },
    { who: 'you', text: 'Can you walk?' },
    { who: 'narrator', text: 'He says that he can run, if somebody will point him at it.' },
  ] },
  { id: 'wallBack', title: 'Onions', lines: [
    { who: 'narrator', text: 'Wat Sedge has got home before you, by the road, asleep in the back of somebody\'s cart. He counted forty-one men, and two of them are cousins of his.' },
    { who: 'captain', text: 'You went into that place a second time. On purpose. For Wat.' },
    { who: 'you', text: 'He would have done it for the onions.' },
  ] },
  { id: 'floorAsk', title: 'A Map of {prize}', lines: [
    { who: 'lord', text: 'Every lord I ever envied had a city. {prize} has walls that nobody has got over since my grandfather\'s time, and he only got over them because he was drunk, and he fell off on the inside.' },
    { who: 'captain', text: 'We have the men to stand outside and shout, my lord.' },
    { who: 'you', text: 'I have been under a wall. The drain comes up in their dungeon.' },
    { who: 'captain', text: 'And who is in their dungeon? Ours, half of them. Taken on the road, waiting for somebody to pay. Put a blade in every hand down there and you have a garrison, on the wrong side of the door.' },
    { who: 'lord', text: 'Then open the cells, find where they keep the arms, and go up the stairs. Bring me the man in the chair. Alive, if he will allow it.' },
  ] },
  { id: 'floorTaken', title: 'Up the Stairs', lines: [
    { who: 'narrator', text: 'They come up into the hall behind you, blinking, in other men\'s helmets. One of them sits down in the great chair to see what it is like. He says that it is not as comfortable as you would think.' },
    { who: 'narrator', text: 'Down in the streets of {prize} people are opening their shutters to find out who they belong to this morning.' },
  ] },
  { id: 'floorDone', title: 'The Keys of {prize}', lines: [
    { who: 'lord', text: 'It is heavier than I thought it would be.' },
    { who: 'captain', text: 'There are nineteen keys on it, my lord. One is for a pantry.' },
    { who: 'lord', text: 'You went in with what you stood up in, and came out with a city and an army. I shall have to be careful how I thank you. The next place we take is going to be yours.' },
  ] },
  { id: 'housesAsk', title: 'Two Tables', lines: [
    { who: 'herald', text: 'You have land now, so you will want to know how a city is run. It is quite simple. {city} has a council, and the council has two ends, and at each end there is a family.' },
    { who: 'herald', text: 'They have not agreed since the year of the great wind. They cannot fight each other in the open, because of the peace. So they need people who are nobody in particular.' },
    { who: 'you', text: 'I am getting tired of being nobody in particular.' },
    { who: 'herald', text: 'Then do one of them a service, and be somebody. Walk about. They have very young men who stand at corners and look for swords.' },
  ] },
  { id: 'housesDone', title: 'One End of the Table', lines: [
    { who: 'herald', text: 'I hear that you were seen in {city}, and by whom, and what they said about it at the other end of the table.' },
    { who: 'you', text: 'Is that good?' },
    { who: 'herald', text: 'It is a city. It is Tuesday. Next week the other end will want you, and pay better. When you go to war one day, remember which of them opened a gate, and why.' },
  ] },
  { id: 'highSeat', title: 'The High Seat', lines: [
    { who: 'narrator', text: '{lord} sends the others out of the hall. The letters are on the table, under his hand.' },
    { who: 'lord', text: 'If you go to {court} you go with my men behind you, or you go alone and are hanged. And I cannot give you my men. I swore. So here we are.' },
    { who: 'captain', text: 'He has won you every yard you have, my lord. They would follow him. I only say what they say.' },
    { who: 'lord', text: 'I know what they say. I am old, not deaf.' },
  ], choices: [
    { id: 'kneel', text: 'Leave him his chair, and ask him for his blessing', reply: [
      { who: 'lord', text: 'Then I shall look out of the window for a month, and if some of my men should happen to be somewhere else, I shall not have counted them.' },
      { who: 'narrator', text: 'He looks out of the window. It is the bravest thing that you ever saw him do.' },
    ] },
    { id: 'challenge', text: 'Tell him that the chair is yours, and that he knows it', reply: [
      { who: 'narrator', text: 'Nobody in the hall breathes. The old man looks at you for a long time, and the odd thing is that he seems relieved.' },
      { who: 'lord', text: 'I took it from a man too. He was asleep. You might at least let me get my sword.' },
      { who: 'captain', text: 'On the green, then. In the daylight, where they can all see it.' },
    ] },
  ] },
  { id: 'seatWon', title: 'His Chair', lines: [
    { who: 'narrator', text: 'He does not yield. You had thought that he might. He gets up twice, and the second time he has forgotten the sword.' },
    { who: 'The old lord', text: 'Wolves. Mind the... two packs. Tell him that I...' },
    { who: 'narrator', text: 'Then he is only an old man lying on the grass at {seat}, and there is nobody to report to.' },
    { who: 'captain', text: 'Somebody has to say it. The lord is dead. Long live... You will want to sit down, my lord. It is that one. The one with the arms.' },
  ] },
  { id: 'seatMen', title: 'The Household', lines: [
    { who: 'narrator', text: 'Four of them had eaten at his table for twenty years, and could not have done anything else. You have them buried beside him.' },
    { who: 'Maud', text: 'You could have asked him again.' },
    { who: 'you', text: 'I did ask him.' },
    { who: 'narrator', text: 'The host is yours: every spear of it. In the morning they are drawn up in the yard, and it is very quiet, and they are all looking at you to find out what happens next.' },
  ] },
  { id: 'question', title: 'The Question', lines: [
    { who: 'king', text: 'You have read my letters. I did tell you that they were dull.' },
    { who: 'you', text: 'Forty pence a month.' },
    { who: 'king', text: 'Do you know what a real war costs? All the great lords at once, and their cousins? I have seen one. I was nine. So I keep a small war in the March. I have kept it small for twenty years, and the rest of the realm has got its harvest in.' },
    { who: 'you', text: 'And the sheep, sire?' },
    { who: 'king', text: 'You remembered that. I could use a man who remembers things. No? Then you will not mind if I use somebody who wants it more.' },
    { who: 'narrator', text: 'The man who steps out from behind the king\'s chair is wearing the king\'s colours and very clean boots. It is Perrin.' },
  ] },
  { id: 'outlawed', title: 'Wolf\'s Head', lines: [
    { who: 'narrator', text: 'You cut your way to the horses. Behind you they are already nailing a writ to the gate, with the nails held in somebody\'s teeth. It calls you a wolf\'s head: any man may kill you who can.' },
    { who: 'Maud', text: 'They have spelled your name wrong.' },
  ] },
  { id: 'friendsTowns', title: 'Old Silver', lines: [
    { who: 'merchant', text: 'The towns have paid for those roads twice. Once to the robbers, and once in tax to be rid of them. We can add, Sir {hero}. It is more or less all that we can do.' },
    { who: 'merchant', text: 'You shall have silver. Old silver. We have scraped the new sort off our hands.' },
  ] },
  { id: 'friendsChurch', title: 'Under the Lead', lines: [
    { who: 'hermit', text: 'The king has been generous to us. He gave us a roof. I have been up to look at it, and every sheet of the lead has a little crown on it.' },
    { who: 'hermit', text: 'I shall pray for both of you. But I shall have forty beds made up, and I shall leave the gate open, and I shall not be able to remember why.' },
  ] },
  { id: 'friendsLords', title: 'Who Would Be King', lines: [
    { who: 'herald', text: 'Nine lords have read your copies. Eight of them will ride. The ninth wants to know who would be king afterwards.' },
    { who: 'you', text: 'I have not thought about it.' },
    { who: 'herald', text: 'That is what I told him. He said that in that case he would ride, too.' },
  ] },
  { id: 'hostGrown', title: 'Old Sellswords', lines: [
    { who: 'captain', text: 'Half of these fought against you last year. I asked one why he had come. He said he would like to be on the side that learns people\'s names.' },
  ] },
  { id: 'breadDone', title: 'Bread for a Host', lines: [
    { who: 'narrator', text: 'Sixty carts. {captain} goes along the line of them with a tally stick, as happy as you have ever seen him.' },
    { who: 'captain', text: 'They sing about the charge. Nobody sings about the bacon. I have never met anybody who won and had not got the bacon.' },
  ] },
  { id: 'fieldWon', title: 'The King\'s Host', lines: [
    { who: 'narrator', text: 'They were better armed than you, and there were more of them, and they had been told that you were robbers. By evening the king\'s host is a great many men walking home.' },
    { who: 'captain', text: 'I am perfectly all right. It is the knee. It is the other knee, now.' },
    { who: 'Maud', text: 'The bridge is held. It is Perrin. He has sent all his men away. He says that he will talk to you, and nobody else.' },
  ] },
  { id: 'bridgePromise', title: 'Half', lines: [
    { who: 'Perrin', text: 'You got on in the world first. I have been waiting for the hand up.' },
    { who: 'Perrin', text: 'Half, you said. I would have had half a village and a mill that owes money to a priest. Do you know what he offered me? He offered me the March.' },
    { who: 'Perrin', text: 'I cannot go back now, and I cannot let you by. So it will have to be staves again.', by: { archer: 'I cannot go back now, and I cannot let you by. So it will have to be the two of us again, and no straw this time. You will want your thirty paces. I remember.', thief: 'I cannot go back now, and I cannot let you by. So it will have to be the green again, only without the wood.' } },
  ] },
  { id: 'bridgeSilver', title: 'A Friend\'s Wages', lines: [
    { who: 'Perrin', text: 'You got on in the world first. I have been waiting for the hand up.' },
    { who: 'Perrin', text: 'You gave me your wages. Have you any idea what that is like, to be handed a friend\'s wages? I would have forgiven you if you had spent them on yourself.' },
    { who: 'Perrin', text: 'I cannot go back now, and I cannot let you by. So it will have to be staves again.', by: { archer: 'I cannot go back now, and I cannot let you by. So it will have to be the two of us again, and no straw this time. You will want your thirty paces. I remember.', thief: 'I cannot go back now, and I cannot let you by. So it will have to be the green again, only without the wood.' } },
  ] },
  { id: 'bridgeWait', title: 'Very Patient', lines: [
    { who: 'Perrin', text: 'You got on in the world first. I have been waiting for the hand up.' },
    { who: 'Perrin', text: 'Be patient, you said. Well, I have been very patient, and you can see how far it has got me. I am at the end of a bridge.' },
    { who: 'Perrin', text: 'I cannot go back now, and I cannot let you by. So it will have to be staves again.', by: { archer: 'I cannot go back now, and I cannot let you by. So it will have to be the two of us again, and no straw this time. You will want your thirty paces. I remember.', thief: 'I cannot go back now, and I cannot let you by. So it will have to be the green again, only without the wood.' } },
  ] },
  { id: 'perrinEnd', title: 'Whichever of Us', lines: [
    { who: 'narrator', text: 'He sits down in the road, as he once sat down in the grass at {seat}. He is not laughing this time.' },
    { who: 'Perrin', text: 'Go on, then. A month of scouring mail, was it?' },
  ], choices: [
    { id: 'spare', text: 'Give him your hand', reply: [
      { who: 'narrator', text: 'He looks at it for a long time. Then he takes it, and you pull him up after you.' },
      { who: 'Perrin', text: 'There is a postern by the tannery. I have the keeping of the bar.' },
    ] },
    { id: 'kill', text: 'Finish it', reply: [
      { who: 'narrator', text: 'It is quick. You were both taught to be quick, by the same people. Maud takes off her cloak and puts it over him.' },
      { who: 'Maud', text: 'He was always cold in the mornings.' },
    ] },
  ] },
  { id: 'wallsPerrin', title: 'The Postern by the Tannery', lines: [
    { who: 'narrator', text: 'The postern by the tannery is open. The bar has been lifted out and laid neatly along the foot of the wall.' },
    { who: 'Maud', text: 'So he did learn something.' },
    { who: 'narrator', text: 'By noon a spear on a green field is flying over {court}. Nobody in the street looks up, and then, one after another, they do.' },
  ] },
  { id: 'wallsTaken', title: 'The Walls of {court}', lines: [
    { who: 'narrator', text: 'It takes all day, and it takes people whose names you learned at the ford. By evening a spear on a green field is flying over {court}. Nobody in the street looks up, and then, one after another, they do.' },
  ] },
  { id: 'chess', title: 'The Small Room', lines: [
    { who: 'narrator', text: '{king} is in the small room. There is a fire, and a chessboard, and nobody else.' },
    { who: 'king', text: 'Two packs. I always did forget the shepherd.' },
    { who: 'king', text: 'There it is, on the chair. You had better pick it up. It is a ridiculous object, but people become upset when nobody is wearing it.' },
  ] },
  { id: 'crown', title: 'The Crown', lines: [
    { who: 'narrator', text: 'The doors are open. Nine lords are in the hall, and the towns, and the abbey, and a woman from {rivalSeat} who has brought her hay fork. They are all looking at you.' },
  ], choices: [
    { id: 'take', text: 'Put it on', reply: [
      { who: 'narrator', text: 'It is heavier than the box was. {lord} comes up the hall on his bad leg and begins, with some difficulty, to kneel.' },
      { who: 'you', text: 'Not you, my lord.' },
      { who: 'lord', text: 'Why not? The floor is dry, at least.' },
    ] },
    { id: 'trust', text: 'Leave it on the chair, and rule until the lords can choose', reply: [
      { who: 'you', text: 'I will sit next to it. When there is nobody left who is hungry on somebody\'s orders, you can decide who wears it.' },
      { who: 'herald', text: 'The ninth lord says that he knew you would say that. He says that this is why it will be you.' },
      { who: 'narrator', text: 'It stays on the chair for a year, and then one morning they put it on you while you are busy with the accounts.' },
    ] },
  ] },
  { id: 'crownAlone', title: 'The Crown', lines: [
    { who: 'narrator', text: 'The doors are open. Nine lords are in the hall, and the towns, and the abbey, and a woman from {rivalSeat} who has brought her hay fork. They are all looking at you. There is a gap where one of them ought to be.' },
  ], choices: [
    { id: 'take', text: 'Put it on', reply: [
      { who: 'narrator', text: 'It is heavier than the box was. {captain} comes up the hall in his good coat and begins, with some difficulty, to kneel.' },
      { who: 'you', text: 'He would have made a joke about the floor.' },
      { who: 'captain', text: 'He would, my lord. It is dry, at least.' },
    ] },
    { id: 'trust', text: 'Leave it on the chair, and rule until the lords can choose', reply: [
      { who: 'you', text: 'I have taken one chair already, and I have not had a night\'s sleep in it. You can decide who wears that.' },
      { who: 'herald', text: 'The ninth lord says that this is why it will be you.' },
      { who: 'narrator', text: 'It stays on the chair for a year, and then one morning they put it on you while you are busy with the accounts.' },
    ] },
  ] },
  { id: 'yardAgain', title: 'The Yard', lines: [
    { who: 'narrator', text: 'Spring. Four of them stand in the mud of the yard at {seat}: two farm boys, a carter\'s daughter, and a very small one with a borrowed spear.' },
    { who: 'captain', text: 'You are not soldiers. You are four mouths the kitchen did not ask for.' },
    { who: 'narrator', text: 'The very small one is staring at you. He asks whether it is true that you began here.' },
    { who: 'you', text: 'You see that field? I weeded it.' },
    { who: 'Maud', text: 'He cried. I saw him.' },
  ] },
  { id: 'yardAgainPerrin', title: 'The Yard', lines: [
    { who: 'narrator', text: 'Spring. Four of them stand in the mud of the yard at {seat}: two farm boys, a carter\'s daughter, and a very small one with a borrowed spear.' },
    { who: 'captain', text: 'You are not soldiers. You are four mouths the kitchen did not ask for.' },
    { who: 'Perrin', text: 'He says that every year. Staves, on the green, the two of you. And whichever of you gets on in the world first, remember the other one.', by: { archer: 'He says that every year. Five arrows each, the two of you, and mind the geese. And whichever of you gets on in the world first, remember the other one.', thief: 'He says that every year. Wood, on the green, the two of you. And whichever of you gets on in the world first, remember the other one.' } },
    { who: 'narrator', text: 'The very small one is staring at you. He asks whether it is true that you began here.' },
    { who: 'you', text: 'You see that field? I weeded it.' },
    { who: 'Maud', text: 'He cried. I saw him.' },
  ] },
  { id: 'finale', title: 'Here Ends the Tale', lines: [
    { who: 'narrator', text: 'Here ends the tale of {Hero}, who came to {seat} with a borrowed spear, and kept a realm as one keeps a field.' },
    { who: 'narrator', text: 'The world goes on. There are always more wolves, and somebody has to sit up with the sheep.' },
  ] },
  // ---- the Round Table: offers of the quests that were told in the first script's main line ----
  { id: 'ladyOffer', title: 'The Water at Dusk', lines: [
    { who: 'hermit', text: 'The boar\'s tusks, and the king\'s comb. Good. That is the hunt done. Now you must be given something, and that is harder than taking it.' },
    { who: 'hermit', text: 'Go to the shore of the mere between dusk and dawn, and wait. If she comes, do not talk. You are not at your best when you talk.' },
  ] },
  { id: 'perilousOffer', title: 'The Third Thing', lines: [
    { who: 'hermit', text: 'A sword from the water. Then there is only the chapel left. Black knights keep it, and what they keep it from I have never been able to learn.' },
  ] },
  { id: 'siegeOffer', title: 'An Empty Seat', lines: [
    { who: 'hermit', text: 'The boar, the lake and the chapel. There is a hall at {court} with a round table in it that nobody has sat at for a hundred years. Go in and look at the seats.' },
  ] },
  { id: 'roundTable', title: 'The Siege Perilous', lines: [
    { who: 'narrator', text: 'The hall is locked, and the key is in the lock. The table fills half of it: oak, painted in segments like a wheel, with a name in gold on every seat. One seat is blank.' },
    { who: 'narrator', text: 'You sit down in it. Nothing happens. Then letters of gold rise in the wood under your hand, one at a time, and spell your name.' },
    { who: 'A Voice at the Door', text: 'There you are. We had begun to think that nobody would dare to look.' },
  ] },
  { id: 'grailOffer', title: 'One Question', lines: [
    { who: 'hermit', text: 'You have sat at the table, so I may tell you this. Far from here a king with a wound fishes in a river, because it is the only thing he can do. His land is as sick as he is.' },
    { who: 'hermit', text: 'You will see something pass through his hall. When you do, ask about it. Perceval did not, and he was sorry for the rest of his life.' },
  ] },
  { id: 'avalonOffer', title: 'What the Lake Lends', lines: [
    { who: 'hermit', text: 'There was a light on the mere last night, and a boat with nobody rowing it. I think that somebody has come for something she lent you.' },
  ] },
  // ---- side quests ----
  { id: 'trialCall', title: 'The Judgement of God', lines: [
    { who: 'priest', text: 'A widow of this parish is accused, by a man of {rivalSeat}, of moving a boundary stone. He demands the judgement of God: trial by combat.' },
    { who: 'priest', text: 'She cannot fight. The law lets a champion stand for her, and God, they say, strengthens the arm that is in the right.' },
    { who: 'priest', text: 'His champion is already waiting on the green. Will you stand for her?' },
  ] },
  { id: 'trialWon', title: 'The Verdict', lines: [
    { who: 'narrator', text: 'The champion yields with your blade at his throat. The crowd on the green roars and the widow weeps.', by: { archer: 'The champion yields, with your arrow on the string and its head a yard from his visor. The crowd on the green roars and the widow weeps.' } },
    { who: 'narrator', text: 'Whether God gave the verdict or your {arm} did, the boundary stone stays where it is.' },
  ] },
  { id: 'trialLord', title: 'Mark It', lines: [
    { who: 'lord', text: '{rival} sends hired champions to steal widows\' fields. Mark that, Sir {hero}. A man who will do that will do anything.' },
  ] },
  { id: 'greenHall', title: 'The Green Knight', lines: [
    { who: 'narrator', text: 'The feast is half eaten when the doors of the hall bang open. A knight rides in on a green horse. His skin is green and his beard is green. In one hand he carries a holly bough, and in the other an axe.' },
    { who: 'The Green Knight', text: 'I come in peace, as the holly shows. I ask a game for the season. Let one of you strike me a single blow with this axe, and when the season turns I will return it.' },
    { who: 'narrator', text: 'No one moves. {lord} looks at you.' },
    { who: 'you', text: 'I\'ll play your game.' },
    { who: 'narrator', text: 'Your blow takes his head clean off. It rolls among the rushes. The body walks over, picks it up by the hair, and the head opens its eyes.' },
    { who: 'The Green Knight', text: 'The Green Chapel, Sir {hero}. When the season turns. Do not make me come looking for you.' },
  ] },
  { id: 'girdle', title: 'The Green Girdle', lines: [
    { who: 'narrator', text: 'On the road you lodge at a castle whose lord is out hunting. In the morning his lady comes to you with a gift: a girdle of green silk worked with gold.' },
    { who: 'The Lady of the Castle', text: 'Whoever wears this cannot be slain by any blow. Take it. Tell no one; least of all my husband.' },
  ], choices: [
    { id: 'take', text: 'Take the girdle, and keep it secret', reply: [{ who: 'narrator', text: 'You knot it under your surcoat. It is very light. It does not feel like cheating, quite.' }] },
    { id: 'refuse', text: 'Refuse it: you will face the axe as you are', reply: [{ who: 'The Lady of the Castle', text: 'Then you are either very brave or very foolish. My husband will be pleased with you either way.' }] },
  ] },
  { id: 'greenEndRefused', title: 'The Green Chapel', lines: [
    { who: 'The Green Knight', text: 'Enough. You have paid your blow. And you refused my wife\'s girdle: oh yes, I sent her.' },
    { who: 'The Green Knight', text: 'I have tested many knights. You are the truest of them. Take this instead.' },
    { who: 'narrator', text: 'He laughs, and goes back into the hill as if it were a door.' },
  ] },
  { id: 'greenEndGirdle', title: 'The Green Chapel', lines: [
    { who: 'The Green Knight', text: 'Enough. You have paid your blow, and you wore the girdle my wife gave you. I sent her to test you.' },
    { who: 'The Green Knight', text: 'You loved your life a little too well to be honest about it. That is a small fault in a knight. Keep the girdle, and let it remind you.' },
    { who: 'narrator', text: 'He laughs, and goes back into the hill as if it were a door.' },
  ] },
  { id: 'hermitTale', title: 'The Hermit', lines: [
    { who: 'hermit', text: 'You have the look of a man who has heard of the Round Table and doesn\'t believe in it.' },
    { who: 'hermit', text: 'It stands in the High King\'s hall at {court}. Merlin made it round so that no knight should sit at its head, and none below the salt.' },
    { who: 'hermit', text: 'One seat is always empty: the Siege Perilous. An unworthy man who sits in it dies. A worthy one finds his name written on it in letters of gold.' },
    { who: 'hermit', text: 'Three things are asked of a knight first. Hunt the king of boars, as Arthur did. Take a sword from the Lady of the Lake, if she will give you one. And come out of the Chapel Perilous alive.' },
    { who: 'you', text: 'And then?' },
    { who: 'hermit', text: 'Then go to {court} and sit down, and find out.' },
  ] },
  { id: 'twrchDone', title: 'The King of Boars', lines: [
    { who: 'narrator', text: 'In the old Welsh tale, Arthur hunted the boar Twrch Trwyth from Ireland across all Wales to the Severn, to take the comb and shears that lay between its ears.' },
    { who: 'narrator', text: 'Your boar has no comb between its ears, only an old spear-head grown over with bristle. You take its tusks for the hermit, and something else, carved bone, tangled in its mane.' },
  ] },
  { id: 'ladyScene', title: 'The Lady of the Lake', lines: [
    { who: 'narrator', text: 'Mist lies on the water. Out in the middle the surface stirs, and an arm rises from it, clothed in white samite.' },
    { who: 'narrator', text: 'In its hand is a weapon. You wade out, though the water is cold enough to stop your heart, and take it. The arm sinks without a ripple.' },
    { who: 'The Lady of the Lake', text: 'Take it, and use it well. When you can use it no longer, give it back to the water.' },
  ] },
  { id: 'perilousDone', title: 'The Chapel Perilous', lines: [
    { who: 'narrator', text: 'In the old book, Lancelot found a chapel guarded by thirty knights in black, who gave way before him; inside, a dead knight lay under a silk cloth.' },
    { who: 'narrator', text: 'Here the black knights did not give way. You had to cut a road through them. In the chapel there is only cold ash on the altar, and a smell of old blood.' },
  ] },
  { id: 'grail', title: 'The Fisher King', lines: [
    { who: 'narrator', text: 'A crippled king sits fishing by the river, because fishing is the only thing his wound allows him. He takes you up to his hall.' },
    { who: 'narrator', text: 'A procession passes through the hall: a lance that bleeds from its point, a silver dish, and a maiden carrying a cup that shines brighter than all the candles.' },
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
  { id: 'debtorOffer', title: 'Eleven Pence', lines: [
    { who: 'lady', text: 'He owed eleven pence for a pig. He paid it. Then he owed eleven pence for the straw that he lay on while they found out that he had paid it.' },
    { who: 'lady', text: 'I have been to the clerk. The clerk says there is no such prisoner. I took him a loaf this morning, so there is.' },
    { who: 'you', text: 'Which lord?' },
    { who: 'lady', text: 'Does it matter, dear? They all buy the same locks.' },
  ] },
  { id: 'debtorDone', title: 'And a Pig', lines: [
    { who: 'lady', text: 'He came in at the door and asked what there was to eat. I hit him with the ladle. Then I cried a good deal.' },
    { who: 'lady', text: 'Here. It is eleven pence. I want it to go to somebody who earned it, for once. And this was his grandfather\'s, and he is not to have it, he would only owe somebody for it.' },
  ] },
  { id: 'waylandOffer', title: 'Wayland\'s Smithy', lines: [
    { who: 'smith', text: 'You know the old long barrow out on the down? Folk call it Wayland\'s Smithy, after the smith of the old gods.' },
    { who: 'smith', text: 'Leave your horse and a silver penny on the capstone at night, and by morning it is shod better than I could do it. Leave a blade, and the same.' },
    { who: 'smith', text: 'I don\'t believe it, mind. But I have never had the nerve to try.' },
  ] },
  { id: 'waylandLeave', title: 'A Penny on the Stone', lines: [
    { who: 'narrator', text: 'You lay your blade and a silver penny on the capstone and walk away without looking back, as the stories say you must.' },
  ] },
  { id: 'waylandBack', title: 'Wayland\'s Work', lines: [
    { who: 'narrator', text: 'The penny is gone. Your blade lies where you left it, with a new edge. You would swear it is sharper than any edge a smith ever put on it.' },
  ] },
  { id: 'shieldsOffer', title: 'The Shields of {shieldCity}', lines: [
    { who: 'captain', text: 'Show me yours. Hm. Lime wood, and a rim of rawhide. It will stop three blows from an axe, and the fourth will come in to see you.' },
    { who: 'captain', text: 'At {shieldCity} they glue it in seven plies and bind it in iron, and there is a mark burned on the inside, so. My captain had one. He died in his bed at seventy, and it was hanging over the bed.' },
    { who: 'captain', text: 'I never had the money. Then I had the money, and never had the time. You go. And when you come back, let me hold it for a moment.' },
  ] },
  { id: 'shieldsCity', title: '{shieldCity}', lines: [
    { who: 'narrator', text: 'You hear {shieldCity} before you see it. There are forges on both sides of every street, and the river comes out of the city a different colour from the one it went in.' },
    { who: 'narrator', text: 'A shield hangs over the gate. There is an axe in it. The gatekeeper says that the axe has been there for a hundred years, because nobody can get it out.' },
  ] },
  { id: 'shieldsHome', title: 'For a Moment', lines: [
    { who: 'narrator', text: '{captain} turns it over, and finds the mark on the inside with a thumb. The captain puts an arm through the straps and stands there, in the yard, with the rain coming on.' },
    { who: 'captain', text: 'Lighter than I thought.' },
    { who: 'Old Cuddy', text: 'Everything is, by the time you get it.' },
    { who: 'captain', text: 'Take it back. Take it back, before I forget whose it is. And lift it in time. The best shield in the world is no use at your knee.' },
  ] },
  { id: 'gelertOffer', title: 'The Faithful Hound', lines: [
    { who: 'shepherd', text: 'My dog went into the glen after the wolves last night, and he hasn\'t come back.' },
    { who: 'shepherd', text: 'In my grandfather\'s tale, a prince killed his hound Gelert because he found it bloody beside his son\'s empty cradle. Then he heard the child crying, and found the dead wolf the dog had killed to save it.' },
    { who: 'shepherd', text: 'I named mine Gelert, for that dog. Bring him home if you can.' },
  ] },
  { id: 'gelertFound', title: 'Gelert', lines: [
    { who: 'narrator', text: 'You find the dog in the bracken, torn about the shoulder, standing over a dead wolf. He wags his tail at you.' },
  ] },
  { id: 'gelertHome', title: 'Home', lines: [
    { who: 'shepherd', text: 'Gelert! You old fool. Look at you.' },
    { who: 'shepherd', text: 'I have no silver to give you, sir. Take the best of the cheese, and my thanks, which are worth more than they sound.' },
  ] },
  { id: 'shuckOffer', title: 'The Black Dog', lines: [
    { who: 'tavern', text: 'Nobody crosses the moor after dark now. There is a black dog up there as big as a calf, with eyes like coals.' },
    { who: 'tavern', text: 'In the east country they call it Black Shuck. They say it once burst into a church in a storm and killed two men at their prayers.' },
    { who: 'tavern', text: 'It\'s only a wolf, I tell them. A big one. I would stand you ale for a month if you proved it.' },
  ] },
  { id: 'shuckDone', title: 'Only a Wolf', lines: [
    { who: 'narrator', text: 'It was a wolf: the biggest you have ever seen, black as pitch and grey at the muzzle, with its mate beside it. Its eyes were only eyes after all.' },
  ] },
  { id: 'shuckPaid', title: 'Ale on the House', lines: [
    { who: 'tavern', text: 'A wolf! I told them so. Ale is on the house, and that\'s a promise. And here: the drovers took up a purse for whoever did it.' },
  ] },
  { id: 'robinOffer', title: 'The Archer of the Greenwood', lines: [
    { who: 'merchant', text: 'Outlaws in the greenwood took my silver and left me my life. Their leader wore Lincoln green, and split a willow wand with an arrow at a hundred paces, for a wager.' },
    { who: 'merchant', text: 'They say he robs only the rich. I am rich. Bring me his head, or at least my silver.' },
  ] },
  { id: 'robinMeet', title: 'In the Greenwood', lines: [
    { who: 'narrator', text: 'A dozen bows are drawn on you before you see a single man. A tall archer in green steps out of the trees.' },
    { who: 'The Archer in Green', text: 'You have come for the merchant\'s silver. He squeezed it out of his tenants at a shilling in the pound, and we gave it back to them. There\'s none left.' },
    { who: 'The Archer in Green', text: 'Draw, if you must. Or sit down and eat the king\'s deer with us, and go home with a lighter heart and a better bow.' },
  ], choices: [
    { id: 'fight', text: 'Draw: the merchant paid for his silver', reply: [{ who: 'The Archer in Green', text: 'So be it. Loose!' }] },
    { id: 'spare', text: 'Sit down and eat with them', reply: [{ who: 'narrator', text: 'The venison is good and the ale is better. In the morning the archer gives you a gift and a warning: the merchant will not thank you.' }] },
  ] },
  { id: 'robinBackFight', title: 'The Merchant', lines: [
    { who: 'merchant', text: 'Dead, are they? Good. And the silver went to the peasants? Then the peasants can pay me again at Michaelmas.' },
  ] },
  { id: 'robinBackSpare', title: 'The Merchant', lines: [
    { who: 'merchant', text: 'You ate with them? I see. Well, I paid you for nothing, and I suppose that is my lesson.' },
  ] },
  { id: 'relicOffer', title: 'The Stolen Relic', lines: [
    { who: 'hermit', text: 'Thieves took the finger-bone of our saint from the altar. Holy theft, the men of Bari called it, when they carried St Nicholas off from Myra. But these were no pious sailors: they were robbers, and the reliquary is gold.' },
    { who: 'hermit', text: 'They are hiding in the old quarry in the wood. Bring the saint home.' },
  ] },
  { id: 'relicHome', title: 'The Saint Comes Home', lines: [
    { who: 'hermit', text: 'Our saint is home. The brothers will sing for you at every office for a year.' },
    { who: 'hermit', text: 'Take this. The reliquary\'s guardians left it in the quarry, and it is better in a knight\'s hands than a robber\'s.' },
  ] },
  { id: 'merlinOffer', title: 'The Old Man at the Stone', lines: [
    { who: 'hermit', text: 'There is an old man who sits at the standing stone on the hill on clear nights. He says his name is Myrddin: Merlin. He is either mad or he isn\'t.' },
    { who: 'hermit', text: 'Either way, he asked for you by name.' },
  ] },
  { id: 'merlinScene', title: 'Merlin', lines: [
    { who: 'Merlin', text: 'When I was a boy, King Vortigern\'s tower kept falling down. His wise men told him to wet its stones with the blood of a boy who had no father. I was that boy.' },
    { who: 'Merlin', text: 'I told him to dig. Under the tower was a pool, and in it two dragons, one red and one white, and they fought, and the red one won. That was the Britons and the Saxons, and I said so, and I was right.' },
    { who: 'Merlin', text: 'Here is a prophecy for you, free: you will be remembered for one thing you did, and for nothing you meant. Go home. You\'re cold.' },
    { who: 'narrator', text: 'When you look back, the hilltop is empty. But you come down it knowing more than you did.' },
  ] },
  { id: 'ragnelleOffer', title: 'The Loathly Lady', lines: [
    { who: 'lady', text: 'Sir knight! Yes, you. Answer me a riddle, and I will give you a gift fit for a king.' },
    { who: 'lady', text: 'In the old tale King Arthur had a year to find the answer or lose his head. Dame Ragnelle gave it to him, and Sir Gawain married her for it.' },
  ] },
  { id: 'ragnelleRiddle', title: 'The Riddle', lines: [
    { who: 'lady', text: 'So, sir knight: what is it that women most desire?' },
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
    { who: 'herald', text: 'Oyez, oyez! A tournament on the meadow at {town}: the prize a purse of silver and a gold collar!' },
    { who: 'herald', text: 'In a tournament the man who beats a knight takes his horse and harness and holds him to ransom. William the Marshal beat five hundred knights that way, and grew richer than earls.', by: { archer: 'The knights will break lances for one another\'s horses, as knights do. But there is straw at the end of the meadow too, and the best bows of three shires before it. At Nottingham once the prize was an arrow with a silver shaft, and they say the sheriff found out too late who had won it.' } },
    { who: 'herald', text: 'Two bouts, with blunted swords. Well, mostly blunted.', by: { archer: 'Two matches, five arrows each. The geese have been moved. Well, mostly moved.' } },
  ] },
  { id: 'tourneyWon', title: 'The Prize', lines: [
    { who: 'herald', text: 'The prize goes to Sir {hero}! The purse and the collar, and the ransoms of two knights besides!', by: { archer: 'The prize goes to Sir {hero}! The purse and the collar, and an arrow with a silver shaft besides!' } },
  ] },
  { id: 'herneOffer', title: 'Herne\'s Oak', lines: [
    { who: 'priest', text: 'The verderers will not go into the old forest by night. They say Herne the Hunter rides there, with antlers on his head and a chain in his hand and his hounds behind him.' },
    { who: 'priest', text: 'I am a priest, sir, and I don\'t believe in ghosts. I believe in wolves. Something is killing the forest folk.' },
  ] },
  { id: 'herneDone', title: 'The Wild Hunt', lines: [
    { who: 'narrator', text: 'The hunt was a pack of wolves led by a grey old dog-wolf. But at the edge of your sight, for a moment, there was a rider among the oaks with antlers on his head.' },
    { who: 'narrator', text: 'Then there wasn\'t.' },
  ] },
  { id: 'pilgrimsOffer', title: 'The Pilgrims\' Road', lines: [
    { who: 'priest', text: 'A party of pilgrims sets out for {abbey} at dawn, to pray at the shrine and come home with a pewter badge in their hats. Robbers wait on that road.' },
    { who: 'priest', text: 'Clear it ahead of them, and God will see it, even if the pilgrims never do.' },
  ] },
  { id: 'pilgrimsDone', title: 'At the Shrine', lines: [
    { who: 'narrator', text: 'The road is clear to {abbey}. The pilgrims will never know why their way was quiet. At the shrine a monk sells you a pewter badge, and you find you want one.' },
  ] },
  { id: 'wellOffer', title: 'The Holy Well', lines: [
    { who: 'smith', text: 'My girl has the fever. The priest says pray. The wise-woman says water from the holy well in the hills, where a saint\'s head was struck off and a spring rose where it fell.' },
    { who: 'smith', text: 'St Winefride\'s well in the west cures the sick, they say. Ours is smaller, but it\'s ours. Will you fetch the water? There are wolves on the hill path.' },
  ] },
  { id: 'wellHome', title: 'The Fever Breaks', lines: [
    { who: 'smith', text: 'She drank it and slept, and the fever broke in the night. Holy water or the turn of the illness, I don\'t care which.' },
    { who: 'smith', text: 'I will put an edge on anything of yours, for nothing, as long as I live.' },
  ] },
  { id: 'ransomOffer', title: 'A Knight\'s Ransom', lines: [
    { who: 'lord', text: 'My nephew Sir Odo was taken at the ford and is held at {dest} for ransom. Sixty pence, which is cheap for him.' },
    { who: 'lord', text: 'When King Richard was taken coming home from the crusade, his ransom was a hundred and fifty thousand marks, and his mother squeezed it out of every abbey in England.' },
    { who: 'lord', text: 'Take the purse. Bring Odo back. And watch the road: word of a purse travels faster than the purse.' },
  ] },
  { id: 'ransomPaid', title: 'Counted Out', lines: [
    { who: 'narrator', text: 'The ransom is counted out coin by coin on a table in the hall at {dest}. Sir Odo, thinner and cheerful, is handed over with his horse.' },
  ] },
  { id: 'ransomHome', title: 'Odo', lines: [
    { who: 'lord', text: 'Odo! You look terrible. Sir {hero}, my thanks; and his too, when he remembers his manners.' },
  ] },
  { id: 'hueCall', title: 'The Hue and Cry', lines: [
    { who: 'priest', text: 'The plate of the altar! The silver cup and the paten, gone in the night, and the poor-box with them.' },
    { who: 'priest', text: 'I have raised the hue and cry. By the Statute of Winchester every man who hears it must follow, horn to horn and town to town, and if the thieves are not taken the whole hundred pays for what they stole.' },
    { who: 'priest', text: 'The miller saw two men with a sack wading the ford at dusk. Follow them, for God\'s sake and the hundred\'s purse.' },
  ] },
  { id: 'hueCaught', title: 'At the Ford', lines: [
    { who: 'narrator', text: 'The thieves made their stand in the reeds of the ford, the sack between them. The cup is dented. The paten is not.' },
  ] },
  { id: 'hueDone', title: 'The Plate Restored', lines: [
    { who: 'priest', text: 'Bless you. The hundred will not pay twice for the same cup, and I will not have to say Mass out of a wooden bowl.' },
    { who: 'priest', text: 'I shall mention your name at the altar. God hears; so, more usefully, does your lord.' },
  ] },
  { id: 'pasCall', title: 'The Honourable Pass', lines: [
    { who: 'herald', text: 'Hear the challenge! A knight of the march holds the bridge on the pilgrims\' road, and no knight may cross it without breaking lances with him or leaving a glove.' },
    { who: 'herald', text: 'In Spain, Suero de Quiñones held the bridge of Órbigo for a month with nine companions, to be quit of the iron collar he wore every Thursday for his lady. Three hundred lances, he vowed.' },
    { who: 'herald', text: 'This one vows fewer. Two bouts, sir knight. Win both, and the pass is yours, and the tale of it.' },
  ] },
  { id: 'pasWon', title: 'The Pass Is Won', lines: [
    { who: 'narrator', text: 'The second knight yields on the planks of the bridge, and the heralds cry your name to the pilgrims on the road.' },
    { who: 'herald', text: 'The keeper of the pass leaves his glove on the parapet, and his collar with it. He says it is lighter to lose than to wear.' },
  ] },
  { id: 'usurperNews', title: 'The Usurper', lines: [
    { who: 'herald', text: 'Lord, there is news from the march. A kinsman of {rival}\'s has raised his banner, gathered every man that lost a farm to you, and named himself lord of {rivalSeat} by right of blood.' },
    { who: 'herald', text: 'The chronicles of the Welsh have one line for the last battle of Arthur: "The strife of Camlann, in which Arthur and Medraut fell."' },
    { who: 'herald', text: 'They are camped on a field by the river. If you mean to keep what you hold, you will have to make your own Camlann, and not fall in it.' },
  ] },
  { id: 'camlannField', title: 'The Field', lines: [
    { who: 'narrator', text: 'The first rush breaks on your shields. Behind it, on a black horse, the usurper waits with his sword drawn and his visor down.' },
  ] },
  { id: 'usurperDown', title: 'The Sword of Peace', lines: [
    { who: 'narrator', text: 'The usurper goes down at last and does not rise. His sword is a strange old blade with a golden hilt, the kind that hangs in a treasury and is carried in processions.' },
    { who: 'narrator', text: 'In the old romance Mordred stole such a sword, Clarent, the sword of peace, and killed his king with it. Not this time.' },
  ] },
  { id: 'camlannDone', title: 'After Camlann', lines: [
    { who: 'lord', text: 'Arthur fell at Camlann and was carried to Avalon. You walked off your field. That is the better story.' },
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
    { who: 'captain', text: 'Seven years ago I found a spring in the forest under a pine, with a stone beside it and a basin hanging on a chain. I poured water on the stone.' },
    { who: 'captain', text: 'The sky went black, hail stripped the trees, and when it cleared every bird in the forest sang. Then a knight in red came and knocked me off my horse without a word.' },
    { who: 'captain', text: 'Calogrenant told the same tale at Arthur\'s court, and Yvain went and did better. Go and do better.' },
  ] },
  { id: 'fountainBasin', title: 'The Spring under the Pine', lines: [
    { who: 'narrator', text: 'The spring is cold enough to hurt. The basin on its chain is gold, or looks it. The stone beside the spring is an emerald, or looks it.' },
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
    { who: 'hermit', text: 'There is an island in the river where a knight must joust with all comers. It is the custom of the isle, and no one remembers who made it.' },
    { who: 'hermit', text: 'Balin, the knight with two swords, came to that isle with a borrowed shield. The knight of the isle did not know him, and he did not know the knight of the isle. They fought until both were dying.' },
    { who: 'hermit', text: 'Go and break the custom. But before you strike the last blow, look at whom you are striking.' },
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
    { who: 'herald', text: 'King Pellinore hunted the Questing Beast all his life: the head of a serpent, the body of a leopard, the haunches of a lion, the feet of a hart.' },
    { who: 'herald', text: 'From its belly came a noise like thirty couple of hounds giving tongue. Pellinore never caught it. Sir Palamedes took up the quest after him and never caught it either.' },
    { who: 'herald', text: 'The foresters swear they have heard the hounds in the deep forest. It will be boars, I expect. Big ones.' },
  ] },
  { id: 'questingDone', title: 'Thirty Couple of Hounds', lines: [
    { who: 'narrator', text: 'Boars, as the herald said, and big ones. But as the last of them falls you hear it, deep in the forest: thirty couple of hounds, questing, going away.' },
  ] },
  { id: 'washOffer', title: 'King John\'s Treasure', lines: [
    { who: 'tavern', text: 'In the October before he died, King John sent his baggage train across the Wash on the ebb, to save a day. The tide came in faster than his guides.' },
    { who: 'tavern', text: 'Wagons, horses, the crown jewels of England and his grandmother\'s regalia: all in the sand. He died at Newark a week later, of dysentery and, they said, grief.' },
    { who: 'tavern', text: 'A fisher swears he saw an iron-bound chest on the river flats at the lowest tide. Go at dawn, when the water is out. And do not go alone, if you can help it: the fisher has been talking in every alehouse.' },
  ] },
  { id: 'washFound', title: 'On the Flats', lines: [
    { who: 'narrator', text: 'Black mud, the smell of salt, and an iron corner sticking out of the sand. As you dig, you hear boots squelching up behind you.' },
  ] },
  { id: 'washDone', title: 'The Chest', lines: [
    { who: 'narrator', text: 'Not the crown of England. But silver pennies of King John\'s, a great many of them, and a cup of an old fashion that has lain in the mud for a long time.' },
  ] },
  { id: 'commonsOffer', title: 'The Commons Rise', lines: [
    { who: 'lord', text: 'The villeins of the march have thrown down their tools over the new tax. They are camped on the common with bows and bills and a hedge-priest preaching to them.' },
    { who: 'lord', text: 'In the great rising of 1381 a priest named John Ball asked the commons of Kent: "When Adam delved and Eve span, who was then the gentleman?" Then they burned the Savoy palace.' },
    { who: 'lord', text: 'Ride to the common. Disperse them, or talk them home. I do not much care which, so long as the fields are worked on Monday.' },
  ] },
  { id: 'commonsMeet', title: 'On the Common', lines: [
    { who: 'narrator', text: 'Two hundred men and women on the common, sullen, most of them with nothing sharper than a hayfork. A man with a bill steps out to speak for them.' },
    { who: 'The Commons\' Captain', text: 'We will pay what our fathers paid. Not a penny more for a war we never chose. Will you hear us, sir, or ride us down?' },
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
    { who: 'lord', text: 'King Richard promised the commons everything at Mile End and hanged them after. I would rather have my fields worked than my gallows full.' },
  ] },
  { id: 'commonsBroken', title: 'The Common Cleared', lines: [
    { who: 'lord', text: 'Cleared, and the ringleaders dead. The fields will be worked on Monday. Not well, mind; but worked.' },
  ] },
  { id: 'plagueOffer', title: 'The Great Mortality', lines: [
    { who: 'priest', text: 'The pestilence is in a village two valleys over. In the great mortality of 1348 it took one in three across all Christendom, and the masters of Paris blamed a conjunction of Saturn, Jupiter and Mars.' },
    { who: 'priest', text: 'I blame nothing; I bury. The infirmarer of {abbey} keeps theriac and vinegar of the four thieves. Ride there and bring back all he can spare, before it comes over the hill.' },
  ] },
  { id: 'plagueAbbey', title: 'The Infirmary', lines: [
    { who: 'narrator', text: 'The infirmarer of {abbey} fills your saddlebags with jars of treacle, vinegar and herbs, and a letter: "Burn the bedding. Bury deep. Pray."' },
  ] },
  { id: 'plagueHome', title: 'Before It Comes', lines: [
    { who: 'priest', text: 'God reward you. Whether the theriac does any good I cannot tell you. The burning and the burying will.' },
  ] },
  { id: 'herewardOffer', title: 'The Last of the Wake', lines: [
    { who: 'hermit', text: 'When the Conqueror came, Hereward the Wake held out against him in the fens around Ely for a year and more, on causeways only the fenmen knew.' },
    { who: 'hermit', text: 'The Normans took Ely at last, when the monks showed them the way in. Hereward vanished into the reeds. Some say he made his peace with the king; some say he is there still.' },
    { who: 'hermit', text: 'There is an old fenman out on the marsh who keeps his stories, and the sheriff\'s men are hunting him for poaching the king\'s eels. Go and see that they do not find him.' },
  ] },
  { id: 'herewardDone', title: 'In the Reeds', lines: [
    { who: 'narrator', text: 'The sheriff\'s men will not be telling anyone what happened on the causeway. The old fenman pushes a blade into your hands, wrapped in oilcloth.' },
    { who: 'The Fenman', text: 'Hereward\'s, so my grandfather said. Maybe it was. Take it; I cannot eat it.' },
  ] },
  { id: 'domesdayOffer', title: 'The Survey', lines: [
    { who: 'lord', text: 'The king\'s commissioners are come to write down the land, as the Conqueror did in 1086: how many hides, how many ploughs, how many villeins, mills and fishponds.' },
    { who: 'lord', text: 'The Saxon chronicler said it was a shame to tell, but not an ox nor a cow nor a pig was left out. They want an escort to {town} and {dest}, and I want them to count my land generously.' },
  ] },
  { id: 'domesdayTown', title: 'Counted at {town}', lines: [
    { who: 'narrator', text: 'The clerks count the ploughs of {town} while the reeve sweats. You stand behind them looking large, and the count comes out fair.' },
  ] },
  { id: 'domesdayDone', title: 'Written Down', lines: [
    { who: 'lord', text: 'Written down and sealed. What is in the king\'s book is the king\'s, and what is not is nobody\'s; so I am pleased to find so much of it is mine.' },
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
      { k: 'talk', who: 'merchant', label: 'Tell him about the wagon', band: ['perrin', 'maud'], text: 'Take the news to {merchant} in {town}', hint: 'M opens the map; Enter walks you there by the road.', scene: 'carterTale' },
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
      { k: 'talk', who: 'lord', label: 'Show him the penny', text: 'Show the new penny to {lord}', scene: 'letterBack' },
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
      { k: 'reach', at: 'court', inside: true, band: ['perrin', 'maud'], text: 'Ride to {court}, and go in by a gate', hint: 'Your horse waits at home: F mounts. The wardens at a city gate take a levy: have a few pence on you.', scene: 'courtGate' },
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
      { k: 'reach', at: 'town', pay: 180, text: 'Buy sixty cartloads of bread and bacon in {town} (15s)' },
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
  { id: 'debtor', title: 'Eleven Pence', blurb: 'An old woman\'s son is in the cells for a debt he has paid twice.', giver: 'lady', gate: { level: 5 }, offer: 'debtorOffer',
    steps: [
      { k: 'under', how: 'free', text: 'Let somebody out of a lord\'s dungeon', hint: 'The hatch is by the great door in the castle yard. Pay the fine, take the gaoler\'s keys, or pick the lock.' },
      { k: 'talk', who: 'lady', label: 'Tell her that he is out', text: 'Tell {lady} that he is out', scene: 'debtorDone' },
    ],
    reward: { pence: 11, xp: 420, renown: 6, loot: 'great-quest' }, source: 'Gaol delivery rolls: many a prisoner stayed in for the gaoler\'s fees after the debt was paid.' },
  { id: 'wayland', title: 'Wayland\'s Smithy', blurb: 'A penny on the capstone of the old barrow, and a better blade by morning.', giver: 'smith', gate: { level: 3 }, offer: 'waylandOffer',
    source: 'Wayland\'s Smithy, a long barrow on the Ridgeway, Oxfordshire',
    steps: [
      { k: 'reach', at: 'barrow', hours: [20, 5], pay: 12, text: 'Leave a silver penny (1s) on the capstone of the barrow at night', scene: 'waylandLeave' },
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
