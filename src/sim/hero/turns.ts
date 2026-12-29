// The turns of the watch under a castle (docs/INTERIORS.md §Taken). The keepers of a dungeon change every three hours, and no two turns are
// alike: now all four of them are at their posts, now two are at their supper, now the gaoler has his chin on his chest. A prisoner has
// nothing to do but listen, and the one next door has listened for longer. Pure: the turn follows from the place and the hour alone, so a
// saved game, a neighbour's word and the men in the gallery always agree. Also what is said through the wall, which is never twice the same.
import { hash01 } from '../../core/math';

export const TURN_HOURS = 3;
/** full: every man at his post. thin: some have gone up. dice: all in the guardroom over a game. doze: the gaoler sleeps at his table.
 *  near: he sleeps against the prisoner's own bars. feast: there is wine upstairs; those who stayed have had theirs. */
export type TurnKind = 'full' | 'thin' | 'dice' | 'doze' | 'near' | 'feast';
export interface Turn { n: number; kind: TurnKind; from: number; until: number }

const PER_DAY = 24 / TURN_HOURS;
/** Shares of each kind by night and by day (feasts are of an evening). */
const NIGHT: ReadonlyArray<readonly [TurnKind, number]> = [['full', 0.3], ['doze', 0.27], ['near', 0.23], ['thin', 0.2]];
const DAY: ReadonlyArray<readonly [TurnKind, number]> = [['full', 0.56], ['thin', 0.2], ['dice', 0.16], ['doze', 0.08]];

function raw(place: number, n: number): TurnKind {
  const h = ((n % PER_DAY) + PER_DAY) % PER_DAY;
  if (h >= 6 && hash01(place, Math.floor(n / PER_DAY), 611) < 0.22) return 'feast';
  let r = hash01(place, n, 613);
  for (const [k, w] of h < 2 || h >= 7 ? NIGHT : DAY) { r -= w; if (r < 0) return k; }
  return 'full';
}
/** The turn of the watch at a place on a day. A third full one never follows two others. */
export function turnAt(place: number, day: number): Turn {
  const n = Math.floor(day * PER_DAY + 1e-6);
  let kind = raw(place, n);
  if (kind === 'full' && raw(place, n - 1) === 'full' && raw(place, n - 2) === 'full') kind = hash01(place, n, 617) < 0.5 ? 'thin' : 'dice';
  return { n, kind, from: n / PER_DAY, until: (n + 1) / PER_DAY };
}
export function lean(k: TurnKind): boolean { return k !== 'full'; }
/** The next turn with a gap in it after this one. */
export function nextLean(place: number, day: number): Turn {
  let t = turnAt(place, day);
  for (let k = 0; k < 24; k++) { t = turnAt(place, t.until + 1e-4); if (lean(t.kind)) return t; }
  return t;
}
/** How somebody who has no window says an hour. */
export function hourWord(day: number, now: number): string {
  const h = Math.round((day - Math.floor(day)) * 24) % 24, w = ['about midnight', 'before the cock', 'when it gets light', 'in the middle of the morning', 'about noon', 'when the afternoon is half gone', 'at supper time', 'after the evening bell'][Math.floor(h / TURN_HOURS) % 8];
  return Math.floor(day + 1e-6) > Math.floor(now) ? h < 5 ? w : `tomorrow, ${w}` : w;
}

type Pool = readonly string[];
/** What he hears when the watch changes, awake (or waking). */
export const HEARS: Record<TurnKind, Pool> = {
  full: ['Boots on the stair. The whole watch is back at its posts.', 'Somebody counts the keys aloud, and gets the right number. They are all here again.'],
  thin: ['Boots go up the stair, and fewer come down again. Nobody is walking the gallery.', 'A bell upstairs, and a smell of bacon. Half of them have gone to it.', 'Two of them have been sent for. The gallery is empty.'],
  dice: ['Dice on wood, and a groan, and a laugh. They are all in the guardroom.', 'Somebody has been paid today, and the others are helping him to lose it. The gallery is empty.'],
  doze: ['A long slow snore from the guardroom. The gaoler has his chin on his chest.', 'The gaoler has stopped humming. After a while he begins to snore.'],
  near: ['Something heavy slides down your bars and sighs. The gaoler has sat down to rest his feet, and gone to sleep.', 'A snore, very close. He is asleep against your own door, with his belt on.'],
  feast: ['Fiddles upstairs, and feet. Whoever was left down here has been sent a jug, and has finished it.', 'There is a feast in the hall. The one man they left behind is singing, badly, and then he is not.'],
};
/** What the neighbour says will come, `{when}` being the hour. */
export const SOON: Record<TurnKind, Pool> = {
  full: ['"Never, that I know of."'],
  thin: ['"{when} half of them go up to eat. The one who walks goes first. He is always hungry."', '"Wait for {when}. They are sent for upstairs then, and whoever stays behind does not like to get up."'],
  dice: ['"{when} they play. All of them, round the one table, and you could drive a cow down the gallery."', '"There is a game {when}. Do not go through the guardroom while it is on. Anywhere else, yes."'],
  doze: ['"{when} the old one sleeps. He says he does not. He says he is thinking."', '"Listen for him {when}. When he stops humming he is gone, and it takes a bucket to wake him."'],
  near: ['"{when} he comes and sits against your door. It is the only place out of the draught. And his belt with him, mind you."', '"Your bars are where he sleeps, {when}. The last one in there used to cut his buttons off."'],
  feast: ['"There is something on in the hall {when}. They leave one man down here and send him a jug so he will not mind."', '"{when}, wine. I can smell them carrying it up. Nobody will be fit to count us."'],
};
/** What he says when it is quiet already. */
export const NOW: Record<Exclude<TurnKind, 'full'>, Pool> = {
  thin: ['"Now. Can you not hear it? Half of them are gone."', '"This is as quiet as it gets. They are at their meat."'],
  dice: ['"Listen to them. They would not hear the wall come down."', '"Now, while somebody is still winning."'],
  doze: ['"He is asleep. What are you talking to me for?"', '"That noise is not the drain. That is him. Now, if ever."'],
  near: ['"Whisper. He is on the other side of your door with his mouth open."', '"He is leaning on your bars, is he not? So lean the other way, and look at his belt."'],
  feast: ['"They are drunk, the lot of them. If I had your hands I would not be sitting here."', '"Hear that? That is the whole guard, dancing. Go on."'],
};

export const HELLO: Pool = [
  '"New, are you? I am {me}. I have been here since the harvest. The one after the last one, I mean."',
  '"You breathe like a man who has been hit. They all do, the first day. {me}. I would shake your hand."',
  '"At last. The one before you only prayed. My name is {me}, if anybody asks, and nobody does."',
  '"Do not kick the bars, it hurts, and it makes him laugh. I am {me}. Next door to you, for my sins and some of my brother\'s."',
];
export const AGAIN: Pool = [
  '"Still there?"', '"I was talking to a rat. He had to go."', '"Is it raining? I think I can smell rain."', '"I had a dream about a pie. I am not going to tell you how it ended."',
  '"Quiet. Listen. No. It is nothing. What do you want?"', '"I have been counting the stones. There is one more than yesterday."', '"You talk in your sleep. You owe somebody money."',
  '"I made up a song. You are in it. You die in the third verse, but well."',
];
export const AGAIN_NIGHT: Pool = ['"Can you not sleep either?"', '"This is the hour when I think about the sea."', '"Speak low. It carries, at night."', '"Is that you, or am I doing it again?"'];
export const BACK: Pool = ['"That was you, making all that noise? How far did you get?"', '"I heard. I had a wager with myself that you would reach the stair."', '"Welcome home. They were angry. You should be proud."'];
export const WOKEN: Pool = ['"You sleep like a dead man. I knocked twice."', '"Good morning. Or whatever it is."', '"You were snoring. It was company."'];

export const GAOLER: Pool = [
  '"He lost a man to the fever last winter, and they docked him a month for it, so he worries. And he cannot leave dice alone, and he cannot hold his wine. The keys never leave his belt, but there is a second ring on a hook by the guardroom fire."',
  '"Soft, for a gaoler. He looked at my tongue once and sent for a blanket. Tell him you are burning. And he plays with the watch for buttons, and loses, and thinks it is the dice."',
  '"Proud. Say something about his mother and he will be through that door before you have finished, and he always comes alone. He has a bad knee. The left."',
  '"He brings the bowl himself, morning and evening, and puts it through the bars, and he has to bend for it. His wrist is as near to you then as your own. I have thought about that a great deal."',
  '"He sleeps. That is his great fault. Night turns, mostly. There are two rings of keys, his own, and one on a hook by the fire that he thinks nobody knows about."',
];
export const STONE_TALK: Pool = [
  '"The one before you worked at the back wall every night. There are stones loose in it, low down on the right. He said there was air behind them. One morning he was gone, and they never found how, and they beat the gaoler for it."',
  '"Put your hand on the back wall, by the floor, to the right. Cold, is it not? That is not stone cold. That is a draught. There is a drain behind us that is older than the castle."',
  '"There is something hollow behind these cells. I hear water in it, in the spring. Low down in your back wall the mortar is all sand. Mine is good mortar, God rot it."',
];
export const DRAIN_TALK: Pool = [
  '"You have it out? Then listen. It goes along the back of us all, to the right. At the end there is a grating into the gallery, on your one hand. On your other it goes on, and up, and I have smelled nettles from it."',
  '"I can hear you behind my wall when you move in there. Left out of the hole is nothing. Right, and right to the end. Then you choose: the gallery and your sword, or the ditch and your skin."',
  '"If you go without your arms they will keep them in that chest until you come and ask for them. If you want them, there is the grating. Pick your hour for it."',
];
export const ROOM_TALK: Pool = [
  '"And there is a room with a rack in it, past the guardroom, and a drain in the floor there too. Nobody watches it. Nobody likes to."',
  '"They have an armory at the far end. Oak door. The same ring of keys opens it as opens us."',
  '"If you ever do walk out of there, walk. Do not run. They hardly look at a man who walks behind their backs."',
];
export const WHY_MORE: Pool = [
  '"I have told you. I could tell you again with more in it."', '"I was going to be a priest, once. Then I found out about getting up in the night."', '"I have a daughter. She would be seven. No, eight."',
  '"I used to think there was some mistake. Now I think I was the mistake, and they are only tidy."', '"Ask me something else. Ask me about cheese."',
];
export const NEWS: Pool = [
  '"{lord} has a cough. The whole kitchen is praying for him, and not all of them for the same thing."',
  '"They are short of men upstairs. Two went over the wall last week, and not to fight."',
  '"There was a cart of wine on the stair all morning. Somebody is coming, or somebody is leaving."',
  '"The smith came down to count the irons. He does that when they expect company."',
  '"It has been raining. It comes through at the far end first, and then I know."',
  '"A clerk came to write our names down. He spelled mine three ways and asked me which I liked."',
  '"The cook and the gaoler are not speaking. That is why the soup is what it is."',
  '"They have hanged nobody this week. The rope is being mended."',
  '"The one who walks has new boots. He walks slower in them. They pinch."',
  '"Somebody asked about you upstairs. What you were worth, and whether you could be set to work."',
];
export const PARTING: Pool = ['Two knocks on the wall. That is a yes.', 'One knock, and after a while another.', 'He laughs, quite kindly.', '"They all say that," says the wall. Then two knocks.'];
