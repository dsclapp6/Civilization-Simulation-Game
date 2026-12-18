// The story of a hero run (docs/STORY.md): "From Spear to Crown". A soldier of a lord's garrison becomes a knight, a captain,
// a knight of the Round Table and at last a lord who conquers under his own banner. Five acts of main chapters and twenty
// side quests from the Matter of Britain, English and Welsh folklore and the real Middle Ages, set in the open world around
// the tasks of the hero pass (missions, the lord's wars, tavern sellswords, the townsfolk's troubles).
//
// Pure data: no imports but types, so tools/storydoc.mjs can read it with node and print the whole script. The engine is
// story.ts. Text is templated: {hero} (first name), {Hero} ("Sir" once knighted), {lord}, {seat}, {captain}, {priest},
// {hermit}, {abbey}, {rival}, {rivalSeat}, {king}, {court}, {dest}, {town}, {held}, {heldList}, {city}, {site}.
import type { HeroClass } from './types';

/** People the story is told through, bound to real people of the world when the story begins (story.ts castOf). */
export type Role = 'lord' | 'captain' | 'priest' | 'hermit' | 'rival' | 'king' | 'smith' | 'shepherd' | 'tavern' | 'merchant' | 'herald' | 'lady';
/** Places in the wild found for the story (story.ts spots). */
export type SpotId = 'den' | 'green' | 'chapel' | 'boar' | 'lake' | 'stone' | 'barrow' | 'moor' | 'herne' | 'glen' | 'relic' | 'road' | 'robin' | 'tourney' | 'ambush' | 'well' | 'fisher'
  | 'beacon' | 'ford' | 'bridge' | 'raid' | 'field' | 'fountain' | 'isle' | 'beast' | 'wash' | 'commons' | 'fen';
/** Settlements the story names. */
export type PlaceId = 'dest' | 'town' | 'abbey' | 'court' | 'rivalSeat' | 'city' | 'held' | 'seat';

export interface Line { who: Role | 'narrator' | 'you' | string; text: string }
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
  /** Shown when the step is done. */
  scene?: SceneRef;
  /** Only when a choice was made ("robin.fight"), or not made (`not`). */
  when?: { flag: string; not?: boolean };
}
export type Step = StepBase & (
  | { k: 'talk'; who: Role; label: string }
  | { k: 'reach'; at: SpotId | PlaceId; hours?: [number, number]; pay?: number }
  | { k: 'fight'; at: SpotId; foes?: FoeSpec[]; beasts?: { kind: 'wolf' | 'boar'; n: number }; faction: string; warn: string; hours?: [number, number] }
  | { k: 'duel'; at: SpotId; foe: FoeSpec; warn: string }
  | { k: 'clear'; site: 'camp' | 'cache' }
  | { k: 'march'; n: number }
  | { k: 'retinue'; n: number }
  | { k: 'level'; n: number }
  | { k: 'wait'; days: number }
  | { k: 'vigil'; label: string; hours: [number, number]; seconds: number }
  | { k: 'choice'; scene: string }
  | { k: 'found' }
  | { k: 'own'; target: 'rivalSeat' | 'city' }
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
}

export interface Chapter {
  id: string;
  act: 1 | 2 | 3 | 4 | 5;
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
  gate: { level: number; act?: number; flag?: string };
  offer: string;
  steps: Step[];
  reward: Reward;
  choiceRewards?: Record<string, Reward>;
  end?: SceneRef;
  /** Where the tale comes from (the journal shows it). */
  source: string;
}

export const ACTS: Record<number, { title: string; blurb: string }> = {
  1: { title: 'Act I: The Spear', blurb: 'A spearman of the garrison, at his lord\'s call.' },
  2: { title: 'Act II: The Sword', blurb: 'Knighted, and tried.' },
  3: { title: 'Act III: The Banner', blurb: 'A captain of lances, a holder of land, and a seat that kills the unworthy.' },
  4: { title: 'Act IV: The Crown', blurb: 'Your own house, your own host, your own wars.' },
  5: { title: 'Epilogue: The Grail', blurb: 'One question, asked or not.' },
};

export const STORY_TITLE = 'From Spear to Crown';

// ---------------------------------------------------------------------------------------------
// Scenes
// ---------------------------------------------------------------------------------------------

const SCENE_LIST: Scene[] = [
  // ---- Act I ----
  { id: 'muster', title: 'The Muster', lines: [
    { who: 'narrator', text: 'Spring. The bell of {seat} rings the muster at first light, and forty spears answer it. One of them is yours.' },
    { who: 'narrator', text: 'By old custom a man owes his lord forty days of service a year. {lord} means to have every one of yours.' },
    { who: 'lord', text: '{hero}. Your father ate my father\'s bread, and now you eat mine. Today you begin to earn it.' },
    { who: 'captain', text: 'Spear up, and keep the point low. A wolf comes at the legs.' },
    { who: 'lord', text: 'The shepherds swear wolves have taken six ewes this fortnight. The den is in the wood above the fold. Bring me the pelts.' },
  ] },
  { id: 'wolvesDone', title: 'Two Pelts', lines: [
    { who: 'lord', text: 'Two pelts. King Edgar took three hundred wolf-skins a year in tribute from the Welsh princes. I am a more modest man.' },
    { who: 'narrator', text: 'He tosses you a purse. The captain grins: silver from the lord\'s own hand, that is as good as a knighthood.' },
  ] },
  { id: 'letterGive', title: 'The Sealed Writ', lines: [
    { who: 'lord', text: 'This writ goes to the reeve of {dest}, under my seal. A hart pressed in red wax. If the seal is broken when it arrives, so are you.' },
    { who: 'captain', text: 'Keep off the high road after dark. There are men in the woods who would take the writ for the wax, and you for the boots.' },
  ] },
  { id: 'letterRead', title: 'At {dest}', lines: [
    { who: 'narrator', text: 'The reeve of {dest} breaks the seal at the door of his hall, reads, and swears.' },
    { who: 'narrator', text: '"Robbers on the road again, and paid in good silver. Tell your lord what they say in the alehouses: that the silver is {rival}\'s."' },
  ] },
  { id: 'letterBack', title: 'A Name', lines: [
    { who: 'lord', text: '{rival} of {rivalSeat}. His father and mine fought over a mill-race for twenty years. The son fights with other men\'s hands.' },
    { who: 'lord', text: 'Then we cut off the hands. There is an outlaws\' camp in the greenwood. Burn it.' },
  ] },
  { id: 'outlawsDone', title: 'Wolf\'s Head', lines: [
    { who: 'narrator', text: 'The law calls an outlaw a wolf\'s head: he is outside its peace, and any man may kill him as he would a wolf.' },
    { who: 'narrator', text: 'Among the spoil is a purse of new pennies, every one struck at the mint of {rivalSeat}.' },
  ] },
  { id: 'outlawsLord', title: 'Proof Enough', lines: [
    { who: 'lord', text: '{rivalSeat}\'s coin in a robber\'s purse. Not proof a judge would hang a man on. Proof enough for me.' },
    { who: 'lord', text: 'We ride. Not on {rivalSeat} itself: it has walls. On a village of his, so that he learns what it costs him.' },
    { who: 'captain', text: 'Saddle up, lads. Bread for three days, and leave the ale.' },
  ] },
  { id: 'firstBlood', title: 'First Blood', lines: [
    { who: 'narrator', text: 'The village is taken by noon. The lord\'s men drive off the cattle and burn the barns. The old soldiers call it a chevauchée: a ride through the enemy\'s purse.' },
    { who: 'narrator', text: 'You killed a man today, and tonight you are still alive. That, say the old men at the fire, is the whole of soldiering.' },
    { who: 'lord', text: 'You stood when others ran, {hero}. I don\'t forget it.' },
  ] },
  // ---- Act II ----
  { id: 'vigilCall', title: 'Kneel', lines: [
    { who: 'lord', text: 'Kneel, {hero}. No, not here. Tonight, in the church.' },
    { who: 'lord', text: 'Bathe, put on a white tunic, and lay your arms on the altar. Keep watch over them until the bell rings for prime. Then come to me.' },
    { who: 'priest', text: 'The bath washes the old life away. The white is for a clean soul. The red cloak you will wear afterwards is for the blood you must be ready to shed.' },
  ] },
  { id: 'vigilNight', title: 'The Vigil of Arms', lines: [
    { who: 'narrator', text: 'You kneel on cold stone with your sword on the altar. The candles gutter. Somewhere about the third hour you stop feeling your knees, and begin, for the first time, to pray in earnest.' },
    { who: 'narrator', text: 'At dawn the bell rings for prime.' },
  ] },
  { id: 'accolade', title: 'The Accolade', lines: [
    { who: 'lord', text: 'Kneel.' },
    { who: 'narrator', text: 'He strikes you on the neck with his open hand, hard enough to make your ears ring. It is the accolade: the one blow a knight must take and never return.' },
    { who: 'lord', text: 'Be brave. Be loyal. Be generous. Keep faith. Rise, Sir {hero}.' },
    { who: 'captain', text: 'Gilt spurs. He will want a horse to go with them, my lord.' },
    { who: 'lord', text: 'He will want a great deal. Let him earn it.' },
  ] },
  { id: 'trialCall', title: 'The Judgement of God', lines: [
    { who: 'priest', text: 'A widow of this parish is accused, by a man of {rivalSeat}, of moving a boundary stone. He demands the judgement of God: trial by combat.' },
    { who: 'priest', text: 'She cannot fight. The law lets a champion stand for her, and God, they say, strengthens the arm that is in the right.' },
    { who: 'priest', text: 'His champion is already waiting on the green. Will you stand for her?' },
  ] },
  { id: 'trialWon', title: 'The Verdict', lines: [
    { who: 'narrator', text: 'The champion yields with your blade at his throat. The crowd on the green roars and the widow weeps.' },
    { who: 'narrator', text: 'Whether God gave the verdict or your sword did, the boundary stone stays where it is.' },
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
  { id: 'second', title: 'A Promise', lines: [
    { who: 'lord', text: 'Two places taken in my name, and {rival} has not dared to come out from behind his walls.' },
    { who: 'lord', text: 'Here is my word before these men: the next place you take with me shall be yours to hold, of me, for your service.' },
  ] },
  // ---- Act III ----
  { id: 'indenture', title: 'An Indenture', lines: [
    { who: 'lord', text: 'Kings no longer wait for the feudal host. They sign indentures: so many lances, for so many days, at so many pence a day.' },
    { who: 'lord', text: 'I am making you a captain. Raise your own men in the taverns, pay them from your own purse, and lead them where I send you.' },
    { who: 'captain', text: 'Hire archers, sir. A yeoman with a war bow will empty a saddle at two hundred paces, and he eats less than the horse.' },
  ] },
  { id: 'homage', title: 'Homage', lines: [
    { who: 'narrator', text: 'You kneel bareheaded before {lord} and put your hands between his.' },
    { who: 'you', text: 'I become your man, for the lands I hold of you, and I will keep faith with you against all men.' },
    { who: 'narrator', text: 'He raises you and gives you the kiss of peace. Someone puts a clod of earth from {held} in your hand. The land is yours.' },
    { who: 'lord', text: 'Now you have something to lose, Sir {hero}. We shall see what kind of lord you make.' },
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
  { id: 'roundTable', title: 'The Siege Perilous', lines: [
    { who: 'narrator', text: 'The table fills half the hall: oak, painted in segments like a wheel, a name in gold on every seat. One seat is blank.' },
    { who: 'king', text: 'The hermit of {abbey} sent word of you. The boar, the lake and the chapel: they say you did all three.' },
    { who: 'king', text: 'Sit, then. If you are not what they say, we will bury you with honour.' },
    { who: 'narrator', text: 'You sit. Nothing happens. Then letters of gold rise in the wood under your hand, and spell your name.' },
    { who: 'king', text: 'Sir {hero}, of the Round Table. Welcome, brother.' },
  ] },
  // ---- Act IV ----
  { id: 'bannerScene', title: 'A Banner of Your Own', lines: [
    { who: 'narrator', text: 'A herald paints your arms on a new banner: azure, a hart argent, a gold crown about its neck.' },
    { who: 'narrator', text: 'Colour on metal, metal on colour, never colour on colour: that is the herald\'s rule, so that arms can be read across a battlefield.' },
    { who: 'narrator', text: 'It goes up over {held}. You are no longer a man of {lord}\'s house, but the head of your own, holding your lands of him.' },
  ] },
  { id: 'betrayal', title: 'The Black Knight', lines: [
    { who: 'lord', text: '{rival} has burned two of your farms and hanged your reeve from his own gate. He calls himself the Black Knight now, and rides in black harness.' },
    { who: 'lord', text: 'I am old, and my host is spent. This war is yours, Sir {hero}. Take your banner and your men, and finish it.' },
    { who: 'captain', text: 'Your own host, sir. Your own levy from your own fields, and the sellswords from the taverns. They will follow your banner now, not his.' },
  ] },
  { id: 'rivalFalls', title: 'The Black Banner Falls', lines: [
    { who: 'narrator', text: '{rivalSeat} falls. {rival}\'s black banner comes down, and yours goes up in its place.' },
    { who: 'narrator', text: 'You took it with your own host, under your own arms. No one gave it to you.' },
  ] },
  { id: 'crownScene', title: 'The Keys of {city}', lines: [
    { who: 'narrator', text: '{city} opens its gates. The burgesses bring you the keys on a cushion, as they would to a king.' },
    { who: 'narrator', text: 'A soldier\'s son who once carried a spear at {seat} is lord of a city. The minstrels are already making a song of it. They have got most of it wrong.' },
  ] },
  // ---- Epilogue ----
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
  { id: 'finale', title: 'Here Ends the Tale', lines: [
    { who: 'narrator', text: 'Here ends the tale of {Hero}: spearman of {seat}, knight of {lord}, of the Round Table, lord of {heldList}.' },
    { who: 'narrator', text: 'The world goes on. There are always more wars, and more wolves.' },
  ] },

  // ---- Side quests ----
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
    { who: 'herald', text: 'In a tournament the man who beats a knight takes his horse and harness and holds him to ransom. William the Marshal beat five hundred knights that way, and grew richer than earls.' },
    { who: 'herald', text: 'Two bouts, with blunted swords. Well, mostly blunted.' },
  ] },
  { id: 'tourneyWon', title: 'The Prize', lines: [
    { who: 'herald', text: 'The prize goes to Sir {hero}! The purse and the collar, and the ransoms of two knights besides!' },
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
  // ---- the second telling: more of the main tale ----
  { id: 'beaconCall', title: 'Watch and Ward', lines: [
    { who: 'captain', text: 'The king\'s law says every town keeps watch from sunset to sunrise, and every hill that sees the sea or the march keeps a beacon. Ours is yours tonight.' },
    { who: 'captain', text: 'Pitch, furze and a tar barrel on a pole. If you see riders on the road at night, you light it, and every beacon from here to the next shire lights after it.' },
    { who: 'captain', text: 'And if they see you first, you fight. Nobody lights a beacon from his grave.' },
  ] },
  { id: 'beaconFire', title: 'The Beacon Burns', lines: [
    { who: 'narrator', text: 'They came for the beacon first, as raiders do: three men in dark cloaks, quiet as foxes. They did not expect a spear.' },
    { who: 'narrator', text: 'You put the torch to the tar barrel. Far off, a point of light answers on the next hill, then another beyond it.' },
  ] },
  { id: 'beaconDone', title: 'A Quiet Road', lines: [
    { who: 'captain', text: 'Every village between here and the river had its doors barred by midnight. The raiders turned back without a cow.' },
    { who: 'captain', text: 'That is how a war is won, {hero}: mostly nobody sees it.' },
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
  { id: 'chevOrder', title: 'The Great Raid', lines: [
    { who: 'lord', text: 'When the Black Prince rode out of Bordeaux in the autumn of 1355, he burned five hundred villages between the Garonne and the sea at Narbonne. The French king did not come out to fight him.' },
    { who: 'lord', text: 'A lord who cannot protect his farms is not much of a lord. Ride to the fields of {rivalSeat} with your lances and show his people what his protection is worth.' },
    { who: 'captain', text: 'Burn the ricks, drive off the beasts, and do not stop to loot the church. That is how men get hanged.' },
  ] },
  { id: 'chevBurn', title: 'Smoke over {rivalSeat}', lines: [
    { who: 'narrator', text: 'The farms of {rivalSeat} burn behind you. The men sent out to stop you lie in the stubble.' },
    { who: 'narrator', text: 'From the walls, {rival} watches the smoke go up and does not open his gate.' },
  ] },
  { id: 'chevDone', title: 'What Protection Is Worth', lines: [
    { who: 'lord', text: 'His reeves will be at his door by Sunday asking why their ricks are ash. Good. A lord who cannot answer them is half beaten.' },
    { who: 'lord', text: 'You did that with a company, {hero}. One day you will do it with a host.' },
  ] },
  { id: 'charterAsk', title: 'The Burgesses', lines: [
    { who: 'merchant', text: 'Lord, the burgesses ask a charter of you, as King Richard sold them to half the towns of England to pay for his crusade.' },
    { who: 'merchant', text: 'A market every week, a fair at Michaelmas, our own reeve chosen by ourselves, and the town\'s rent paid to you once a year instead of tolls at every gate.' },
    { who: 'merchant', text: 'Or, they say, you could tallage us, as your father\'s kind did. We would pay. Once.' },
  ] },
  { id: 'charter', title: 'The Charter', lines: [
    { who: 'narrator', text: 'The clerk has the charter written fair on parchment, with a space at the foot for your seal. The burgesses wait in the yard.' },
  ], choices: [
    { id: 'grant', text: 'Seal it: let them have their market and their reeve', reply: [
      { who: 'merchant', text: 'God save you, lord. The fair will bring merchants from three shires, and the rent will be paid on the nail.' },
      { who: 'narrator', text: 'They ring the church bell when the charter is read in the market place. Free towns remember who freed them.' },
    ] },
    { id: 'tallage', text: 'Tallage them: a heavy tax, and no charter', reply: [
      { who: 'narrator', text: 'The burgesses pay in silence, and the silence follows you through the streets for a long time.' },
    ] },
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

  // ---- more side quests ----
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
    { who: 'narrator', text: 'When you tell {captain}, he swears for a while. Seven years, and all it wanted was a bigger horse.' },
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
  // ---- Act I: The Spear ----
  { id: 'muster', act: 1, title: 'The Muster', blurb: 'Answer your lord\'s muster at {seat}.',
    steps: [{ k: 'talk', who: 'lord', label: 'Answer the muster', text: 'Answer the muster: speak to {lord}', scene: 'muster' }],
    reward: { xp: 20 } },
  { id: 'wolves', act: 1, title: 'Wolves at the Fold', blurb: 'The shepherds are losing ewes to a pack in the wood above the fold.',
    steps: [
      { k: 'fight', at: 'den', beasts: { kind: 'wolf', n: 2 }, faction: 'wolves', warn: 'Wolves break out of the bracken!', text: 'Kill the wolves at the den in the wood above {seat}' },
      { k: 'talk', who: 'lord', label: 'Bring the pelts', text: 'Bring the pelts to {lord}', scene: 'wolvesDone' },
    ],
    reward: { pence: 24, xp: 80, renown: 2 } },
  { id: 'beacon', act: 1, title: 'Watch and Ward', blurb: 'Keep the night watch at the beacon on the hill above {seat}.',
    steps: [
      { k: 'talk', who: 'captain', label: 'Take the watch', text: 'Take the night watch from {captain}', scene: 'beaconCall' },
      { k: 'fight', at: 'beacon', foes: [{ career: 'outlaw', n: 2, lvl: 0 }, { career: 'soldier', n: 1, lvl: 0 }], hours: [20, 5], faction: 'bandits', warn: 'Shadows on the hill: raiders, going for the beacon!', text: 'Keep the beacon on the hill between dusk and dawn', scene: 'beaconFire' },
      { k: 'talk', who: 'captain', label: 'Report the raiders', text: 'Report to {captain}', scene: 'beaconDone' },
    ],
    reward: { pence: 20, xp: 140, renown: 3 } },
  { id: 'letter', act: 1, title: 'The Sealed Writ', blurb: 'Carry your lord\'s writ to the reeve of {dest}.',
    steps: [
      { k: 'talk', who: 'lord', label: 'Take the writ', text: 'Take the sealed writ from {lord}', scene: 'letterGive' },
      { k: 'reach', at: 'dest', text: 'Carry the writ to {dest}', scene: 'letterRead' },
      { k: 'talk', who: 'lord', label: 'Bring the reeve\'s word', text: 'Bring the reeve\'s word back to {lord}', scene: 'letterBack' },
    ],
    reward: { pence: 30, xp: 120, renown: 3 } },
  { id: 'greenwood', act: 1, title: 'Wolf\'s Head', blurb: 'Burn the outlaws\' camp in the greenwood.',
    steps: [
      { k: 'clear', site: 'camp', text: 'Clear the outlaws\' camp: {site}', scene: 'outlawsDone' },
      { k: 'talk', who: 'lord', label: 'Show him the purse', text: 'Show {lord} the purse of {rivalSeat} coin', scene: 'outlawsLord' },
    ],
    reward: { pence: 40, xp: 180, renown: 4, loot: 'quest' } },
  { id: 'hue', act: 1, title: 'The Hue and Cry', blurb: 'Thieves have robbed the church of {seat}.',
    steps: [
      { k: 'talk', who: 'priest', label: 'Answer the hue and cry', text: 'Answer {priest}\'s hue and cry', scene: 'hueCall' },
      { k: 'fight', at: 'ford', foes: [{ career: 'outlaw', n: 2, lvl: 1, bow: true }], faction: 'bandits', warn: 'The thieves turn at the ford!', text: 'Run the church thieves down at the ford', scene: 'hueCaught' },
      { k: 'talk', who: 'priest', label: 'Bring back the plate', text: 'Bring the altar plate back to {priest}', scene: 'hueDone' },
    ],
    reward: { pence: 30, xp: 220, renown: 5, loot: 'quest' } },
  { id: 'firstblood', act: 1, title: 'First Blood', blurb: 'Ride with your lord\'s host against a village of {rival}\'s.',
    steps: [
      { k: 'march', n: 1, text: 'Ride with your lord\'s host and take a village (the Story tab, or the War tab)' },
      { k: 'talk', who: 'lord', label: 'Report the village taken', text: 'Report to {lord}', scene: 'firstBlood' },
    ],
    reward: { pence: 60, xp: 260, renown: 8 } },
  // ---- Act II: The Sword ----
  { id: 'vigil', act: 2, title: 'The Vigil of Arms', blurb: '{lord} means to knight you.',
    steps: [
      { k: 'level', n: 5, text: 'Prove yourself: reach level 5 (lord\'s missions, the townsfolk\'s troubles, outlaws)' },
      { k: 'talk', who: 'lord', label: 'Kneel to your lord', text: 'Go to {lord}: he has sent for you', scene: 'vigilCall' },
      { k: 'vigil', label: 'Keep the vigil of arms', hours: [20, 5], seconds: 30, text: 'Keep the vigil of arms in the church of {seat}, between dusk and dawn (E on the church)', scene: 'vigilNight' },
      { k: 'talk', who: 'lord', label: 'Receive the accolade', text: 'Receive the accolade from {lord}', scene: 'accolade' },
    ],
    reward: { xp: 320, renown: 15, loot: 'great-quest', flag: 'knighted' } },
  { id: 'trial', act: 2, title: 'The Judgement of God', blurb: 'A widow of {seat} needs a champion.',
    steps: [
      { k: 'talk', who: 'priest', label: 'Hear the widow\'s case', text: 'Hear {priest} about the widow\'s case', scene: 'trialCall' },
      { k: 'duel', at: 'green', foe: { career: 'knight', n: 1, lvl: 2, byname: 'the Champion' }, warn: 'The champion salutes and comes on!', text: 'Fight {rival}\'s champion on the green of {seat}', scene: 'trialWon' },
      { k: 'talk', who: 'lord', label: 'Tell him of the trial', text: 'Tell {lord} the verdict', scene: 'trialLord' },
    ],
    reward: { pence: 80, xp: 400, renown: 12 } },
  { id: 'pas', act: 2, title: 'The Honourable Pass', blurb: 'A knight holds the bridge on the pilgrims\' road against all comers.',
    steps: [
      { k: 'level', n: 7, text: 'Reach level 7' },
      { k: 'talk', who: 'herald', label: 'Hear the challenge', text: 'Hear the challenge from {herald}', scene: 'pasCall' },
      { k: 'duel', at: 'bridge', foe: { career: 'knight', n: 1, lvl: 1, byname: 'of the Bridge' }, warn: 'A knight of the pass lowers his lance!', text: 'Break lances on the bridge: the first bout' },
      { k: 'duel', at: 'bridge', foe: { career: 'knight', n: 1, lvl: 2, byname: 'the Keeper of the Pass' }, warn: 'The keeper of the pass rides out himself!', text: 'The second bout, against the keeper of the pass', scene: 'pasWon' },
    ],
    reward: { pence: 90, xp: 550, renown: 14, items: { knight: 'legend.hauteclere', archer: 'legend.tells_crossbow', thief: 'legend.ring_of_solomon' } } },
  { id: 'greenknight', act: 2, title: 'The Green Knight', blurb: 'A stranger in green asks a game of the season.',
    steps: [
      { k: 'level', n: 8, text: 'Reach level 8' },
      { k: 'talk', who: 'lord', label: 'Sit at the feast', text: 'Attend the feast in {lord}\'s hall', scene: 'greenHall' },
      { k: 'wait', days: 2, text: 'Wait for the season to turn (2 days)' },
      { k: 'choice', scene: 'girdle', text: 'On the road: the lady\'s gift (the Story tab)' },
      { k: 'duel', at: 'chapel', foe: { career: 'knight', n: 1, lvl: 3, first: 'Bertilak', byname: 'the Green Knight' }, warn: 'The Green Knight steps out of the hill, axe on his shoulder!', text: 'Seek the Green Chapel and keep your bargain',
        scene: [{ flag: 'girdle.refuse', scene: 'greenEndRefused' }, { scene: 'greenEndGirdle' }] },
    ],
    reward: { xp: 600, renown: 20, items: { knight: 'myth.galatine', archer: 'legend.bow_of_the_grey_goose', thief: 'legend.cloak_of_eustace_the_monk' } } },
  { id: 'secondvillage', act: 2, title: 'Fire and Sword', blurb: 'Take a second place for your lord.',
    steps: [
      { k: 'march', n: 2, text: 'Take a second place with your lord\'s host' },
      { k: 'talk', who: 'lord', label: 'Hear his promise', text: 'Report to {lord}', scene: 'second' },
    ],
    reward: { pence: 100, xp: 650, renown: 15 } },
  // ---- Act III: The Banner ----
  { id: 'company', act: 3, title: 'A Company of Lances', blurb: 'An indenture: you are to raise and pay your own men.',
    steps: [
      { k: 'level', n: 9, text: 'Reach level 9' },
      { k: 'talk', who: 'lord', label: 'Sign the indenture', text: 'Sign {lord}\'s indenture', scene: 'indenture' },
      { k: 'retinue', n: 3, text: 'Hire at least three men in the taverns (E on a tavern or alehouse)' },
    ],
    reward: { xp: 500, renown: 10, pence: 60 } },
  { id: 'chevauchee', act: 3, title: 'The Great Raid', blurb: 'Burn the farms of {rivalSeat}, as the Black Prince burned the south of France.',
    steps: [
      { k: 'talk', who: 'lord', label: 'Take your orders', text: 'Take your orders from {lord}', scene: 'chevOrder' },
      { k: 'fight', at: 'raid', foes: [{ career: 'soldier', n: 3, lvl: 1 }, { career: 'archer', n: 2, lvl: 1 }], faction: 'bandits', warn: '{rival}\'s men ride out to stop you!', text: 'Ride to the farms of {rivalSeat} and beat off the men sent to stop you', scene: 'chevBurn' },
      { k: 'talk', who: 'lord', label: 'Report the raid', text: 'Report to {lord}', scene: 'chevDone' },
    ],
    reward: { pence: 150, xp: 800, renown: 15, items: { knight: 'legend.black_princes_mace', archer: 'legend.fletcher_kings_quiver', thief: 'legend.gloves_of_the_cutpurse_king' } } },
  { id: 'lands', act: 3, title: 'Homage', blurb: 'The third place you take is to be yours.',
    steps: [
      { k: 'march', n: 3, text: 'Take a third place with your lord\'s host: it will be yours' },
      { k: 'talk', who: 'lord', label: 'Do homage', text: 'Do homage to {lord} for {held}', scene: 'homage' },
    ],
    reward: { xp: 900, renown: 25, pence: 120 } },
  { id: 'hermit', act: 3, title: 'The Hermit', blurb: 'A holy man of {abbey} has a tale of a round table.',
    steps: [
      { k: 'level', n: 12, text: 'Reach level 12' },
      { k: 'talk', who: 'hermit', label: 'Hear the hermit\'s tale', text: 'Hear {hermit} of {abbey}', scene: 'hermitTale' },
    ],
    reward: { xp: 250 } },
  { id: 'twrch', act: 3, title: 'Twrch Trwyth', blurb: 'Hunt the king of boars, as Arthur did.',
    steps: [{ k: 'fight', at: 'boar', beasts: { kind: 'boar', n: 3 }, faction: 'boars', warn: 'The king of boars breaks cover, his young about him!', text: 'Hunt Twrch Trwyth, the king of boars, and his young in the forest', scene: 'twrchDone' }],
    reward: { xp: 1000, renown: 15, items: { any: 'myth.horn_of_bran_galed' } } },
  { id: 'lady', act: 3, title: 'The Lady of the Lake', blurb: 'Go to the water at dusk or dawn.',
    steps: [{ k: 'reach', at: 'lake', hours: [18, 7], text: 'Go to the shore of the mere between dusk and dawn', scene: 'ladyScene' }],
    reward: { xp: 1000, items: { knight: 'myth.excalibur', archer: 'myth.quiver_of_avalon', thief: 'myth.carnwennan' } } },
  { id: 'perilous', act: 3, title: 'The Chapel Perilous', blurb: 'Come out of the Chapel Perilous alive.',
    steps: [
      { k: 'level', n: 16, text: 'Reach level 16: the chapel is guarded by black knights' },
      { k: 'clear', site: 'cache', text: 'Fight your way into {site}, the Chapel Perilous', scene: 'perilousDone' },
    ],
    reward: { xp: 1400, renown: 20 } },
  { id: 'siege', act: 3, title: 'The Siege Perilous', blurb: 'Take your seat at the Round Table, or die in it.',
    steps: [
      { k: 'reach', at: 'court', text: 'Ride to the High King\'s court at {court}' },
      { k: 'talk', who: 'king', label: 'Ask a seat at the Round Table', text: 'Ask {king} for a seat at the Round Table', scene: 'roundTable' },
    ],
    reward: { xp: 2200, renown: 50, points: 2, flag: 'roundTable', items: { knight: 'myth.shield_of_galahad', archer: 'myth.failnaught', thief: 'myth.mantle_of_arthur' } } },
  // ---- Act IV: The Crown ----
  { id: 'banner', act: 4, title: 'A Banner of Your Own', blurb: 'Found your own house, with arms of your own.',
    steps: [{ k: 'found', text: 'Raise your banner in a place of your own (the Story tab, standing in {held})', scene: 'bannerScene' }],
    reward: { xp: 700, renown: 20 } },
  { id: 'charter', act: 4, title: 'The Borough Charter', blurb: 'The burgesses of {held} ask a charter of their new lord.',
    steps: [
      { k: 'talk', who: 'merchant', label: 'Hear the burgesses', text: 'Hear the burgesses\' petition from {merchant}', scene: 'charterAsk' },
      { k: 'wait', days: 1, text: 'Let the clerk write it fair (a day)' },
      { k: 'choice', scene: 'charter', text: 'Seal the charter, or tallage the town (the Story tab)' },
    ],
    reward: { xp: 600 },
    choiceRewards: { 'charter.grant': { renown: 20, pence: 120 }, 'charter.tallage': { pence: 450 } } },
  { id: 'blackknight', act: 4, title: 'The Black Knight', blurb: '{rival} burns your farms. This war is yours.',
    steps: [
      { k: 'talk', who: 'lord', label: 'Hear the news from {held}', text: 'Go to {lord}: there is news from {held}', scene: 'betrayal' },
      { k: 'own', target: 'rivalSeat', text: 'Muster your own host and take {rivalSeat} (the Story tab)', scene: 'rivalFalls' },
    ],
    reward: { xp: 2600, renown: 40, pence: 300 } },
  { id: 'camlann', act: 4, title: 'Camlann', blurb: 'A usurper claims {rivalSeat} by blood.',
    steps: [
      { k: 'talk', who: 'herald', label: 'Hear the news', text: 'Hear the news from the march: {herald}', scene: 'usurperNews' },
      { k: 'fight', at: 'field', foes: [{ career: 'man_at_arms', n: 3, lvl: 1 }, { career: 'archer', n: 2, lvl: 0 }, { career: 'knight', n: 1, lvl: 2 }], faction: 'bandits', warn: 'The usurper\'s host comes on across the field!', text: 'Meet the usurper\'s host on the field by the river', scene: 'camlannField' },
      { k: 'duel', at: 'field', foe: { career: 'knight', n: 1, lvl: 4, first: 'Medraut', byname: 'the Usurper' }, warn: 'The usurper spurs his black horse at you!', text: 'Fight the usurper', scene: 'usurperDown' },
      { k: 'talk', who: 'lord', label: 'Tell him of the field', text: 'Tell {lord} of the field', scene: 'camlannDone' },
    ],
    reward: { xp: 3200, renown: 45, items: { knight: 'myth.clarent', archer: 'myth.bow_of_the_fisher_king', thief: 'myth.knife_of_morgan_le_fay' } } },
  { id: 'crown', act: 4, title: 'The Crown of the March', blurb: 'A city, under your own banner.',
    steps: [
      { k: 'level', n: 22, text: 'Reach level 22' },
      { k: 'own', target: 'city', text: 'Take {city} under your own banner (the Story tab)', scene: 'crownScene' },
    ],
    reward: { xp: 4000, renown: 60, points: 2 } },
  // ---- Epilogue ----
  { id: 'grail', act: 5, title: 'The Fisher King', blurb: 'A wounded king fishes by a river far away.',
    steps: [
      { k: 'reach', at: 'fisher', text: 'Seek the Fisher King\'s hall by the river, far from {seat}' },
      { k: 'choice', scene: 'grail', text: 'In the Fisher King\'s hall (the Story tab)' },
    ],
    reward: { xp: 3000 },
    choiceRewards: { 'grail.ask': { items: { any: 'myth.scabbard_of_excalibur' }, renown: 30 } } },
  { id: 'avalon', act: 5, title: 'The Barge to Avalon', blurb: 'What the lake lends, the lake takes back.',
    steps: [{ k: 'reach', at: 'lake', hours: [18, 7], text: 'Go down to the mere at dusk, one last time' },
      { k: 'choice', scene: 'avalon', text: 'At the water\'s edge (the Story tab)' }],
    reward: { xp: 2000 },
    choiceRewards: { 'avalon.return': { points: 2, renown: 40 }, 'avalon.keep': { items: { knight: 'myth.pridwen', archer: 'legend.mantle_of_sherwood', thief: 'legend.eleanors_pendant' } } },
    end: 'finale' },
];

// ---------------------------------------------------------------------------------------------
// Side quests
// ---------------------------------------------------------------------------------------------

export const SIDE_QUESTS: readonly SideQuest[] = [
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
      { k: 'choice', scene: 'robinMeet', text: 'The archer in green (the Story tab)' },
      { k: 'fight', at: 'robin', foes: [{ career: 'outlaw', n: 5, lvl: 1, bow: true }], faction: 'bandits', warn: 'Bows bend all round you!', text: 'Fight the outlaw archers', when: { flag: 'robinMeet.fight' } },
      { k: 'talk', who: 'merchant', label: 'Tell the merchant', text: 'Go back to {merchant}', scene: [{ flag: 'robinMeet.fight', scene: 'robinBackFight' }, { scene: 'robinBackSpare' }] },
    ],
    reward: { xp: 500, renown: 6 },
    choiceRewards: {
      'robinMeet.fight': { pence: 120 },
      'robinMeet.spare': { items: { archer: 'legend.the_locksley_bow', thief: 'legend.foukes_knife', knight: 'legend.courtain' } },
    } },
  { id: 'tourney', title: 'The Tournament', blurb: 'Two bouts on the meadow at {town}, for a purse and a gold collar.', giver: 'herald', gate: { level: 8, flag: 'knighted' }, offer: 'tourneyOffer',
    source: 'The tournaments of the 12th and 13th centuries; William Marshal',
    steps: [
      { k: 'duel', at: 'tourney', foe: { career: 'knight', n: 1, lvl: 1, byname: 'of the Lists' }, warn: 'The first knight salutes you!', text: 'Win the first bout on the meadow at {town}' },
      { k: 'duel', at: 'tourney', foe: { career: 'knight', n: 1, lvl: 3, byname: 'the Champion of the Lists' }, warn: 'The champion of the lists comes on!', text: 'Win the second bout, against the champion', scene: 'tourneyWon' },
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
    steps: [{ k: 'choice', scene: 'ragnelleRiddle', text: 'Answer the riddle (the Story tab)' }],
    reward: { xp: 60 },
    choiceRewards: { 'ragnelleRiddle.sovereignty': { xp: 400, renown: 8, items: { any: 'myth.ring_of_lunete' } } } },
  { id: 'herne', title: 'Herne\'s Oak', blurb: 'Something hunts the old forest by night.', giver: 'priest', gate: { level: 11 }, offer: 'herneOffer',
    source: 'Herne the Hunter of Windsor Forest; the Wild Hunt',
    steps: [{ k: 'fight', at: 'herne', beasts: { kind: 'wolf', n: 4 }, hours: [21, 4], faction: 'wolves', warn: 'Howling all round you: the hounds of the Wild Hunt!', text: 'Go into the old forest after dark and face the Wild Hunt', scene: 'herneDone' }],
    reward: { xp: 850, renown: 8, items: { archer: 'myth.mantle_of_herne' }, loot: 'great-quest' } },
  { id: 'merlin', title: 'Merlin at the Stone', blurb: 'An old man at the standing stone asks for you by name.', giver: 'hermit', gate: { level: 12, act: 3 }, offer: 'merlinOffer',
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
      { k: 'choice', scene: 'fountainBasin', text: 'The stone by the spring (the Story tab)' },
      { k: 'duel', at: 'fountain', foe: { career: 'knight', n: 1, lvl: 2, first: 'Esclados', byname: 'the Red' }, warn: 'The red knight of the fountain charges!', text: 'Fight the knight of the fountain', when: { flag: 'fountainBasin.pour' }, scene: 'fountainWon' },
    ],
    reward: { xp: 200 },
    choiceRewards: { 'fountainBasin.pour': { xp: 600, renown: 10, items: { knight: 'legend.almace', archer: 'legend.mantle_of_sherwood', thief: 'legend.foukes_knife' } } } },
  { id: 'commons', title: 'The Commons Rise', blurb: 'The villeins of the march are camped on the common.', giver: 'lord', gate: { level: 10, flag: 'knighted' }, offer: 'commonsOffer',
    source: 'The Peasants\' Revolt of 1381: John Ball, Wat Tyler, Mile End',
    steps: [
      { k: 'reach', at: 'commons', text: 'Ride to the common where the villeins are camped' },
      { k: 'choice', scene: 'commonsMeet', text: 'The commons\' captain (the Story tab)' },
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
  { id: 'questing', title: 'The Questing Beast', blurb: 'Thirty couple of hounds, baying in the deep forest.', giver: 'herald', gate: { level: 14, act: 3 }, offer: 'questingOffer',
    source: 'Malory, Le Morte d\'Arthur: King Pellinore and the Beast Glatisant',
    steps: [
      { k: 'fight', at: 'beast', beasts: { kind: 'boar', n: 3 }, hours: [17, 21], faction: 'boars', warn: 'Something huge crashes through the undergrowth!', text: 'Hunt the Questing Beast in the deep forest at dusk', scene: 'questingDone' },
    ],
    reward: { xp: 1100, renown: 8, items: { knight: 'myth.rhongomyniad' }, loot: 'great-quest' } },
  { id: 'balin', title: 'The Knight with Two Swords', blurb: 'An island where a knight must fight all comers.', giver: 'hermit', gate: { level: 15, act: 3 }, offer: 'balinOffer',
    source: 'Malory, Le Morte d\'Arthur, Book II: Balin and Balan',
    steps: [
      { k: 'reach', at: 'isle', text: 'Ride to the isle in the river' },
      { k: 'duel', at: 'isle', foe: { career: 'knight', n: 1, lvl: 3, byname: 'of the Isle' }, warn: 'The knight of the isle rides out to keep the custom!', text: 'Joust with the knight of the isle' },
      { k: 'choice', scene: 'balinHelm', text: 'The fallen knight (the Story tab)' },
    ],
    reward: { xp: 1200, loot: 'great-quest' },
    choiceRewards: { 'balinHelm.unlace': { points: 1, renown: 10 }, 'balinHelm.strike': { renown: 2 } } },
];

export const CHAPTER_BY_ID: ReadonlyMap<string, Chapter> = new Map(CHAPTERS.map((c) => [c.id, c]));
export const SIDE_BY_ID: ReadonlyMap<string, SideQuest> = new Map(SIDE_QUESTS.map((q) => [q.id, q]));
