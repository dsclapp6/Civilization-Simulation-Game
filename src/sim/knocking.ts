// A knock at somebody's door (docs/INTERIORS.md §Doors): who opens to whom. A friend, a kinsman and one's own lord are let in; a stranger is
// asked his business through the boards, and gets no farther by knocking twice. Pure: the caller knows who is at home and what was said.
import { clamp } from '../core/math';

export interface Knock {
  /** What the one who answers thinks of him (−100…100). */
  opinion: number;
  kin: boolean;
  /** Lives in the same place; of the same House. */
  neighbour: boolean;
  house: boolean;
  /** How many ranks he stands over them. */
  above: number;
  /** Hour of the day 0…24. */
  hour: number;
  /** He has a weapon in his hand; it rains or snows on him; there is a wound on him to be seen. */
  armed: boolean;
  foul: boolean;
  hurt: boolean;
  /** 0…1, the same for one house and one half of a day: knocking again does not change a mind. */
  roll: number;
  /** How often he has knocked here lately. */
  again: number;
}

/** The chance that the door is opened to him. */
export function welcome(k: Knock): number {
  if (k.armed) return 0;
  if (k.kin) return 1;
  if (k.opinion < -10) return 0;
  const night = k.hour < 6 || k.hour >= 20.5;
  let c = 0.08 + k.opinion / 70;
  if (k.neighbour) c += 0.12;
  if (k.house) c += 0.2;
  if (k.above >= 3) c += 0.4; else if (k.above >= 1) c += 0.12;
  if (k.hurt) c += 0.25;
  if (k.foul) c += 0.1;
  if (night) c -= k.opinion >= 40 ? 0.1 : 0.45;
  return clamp(c, 0, 0.97);
}

const pick = (l: readonly string[], r: number): string => l[Math.min(l.length - 1, Math.floor(r * l.length))];

const SHUT = {
  armed: ['Put that away, and then we will not open either.', 'I can see the blade from here. No.'],
  hated: ['Go away!', 'You? I would sooner let the pig in.', 'Knock till your hand drops off.'],
  night: ['At this hour? Come back with the sun.', 'We are abed. So should you be.', 'Honest folk knock by daylight.'],
  stranger: ['Who? No. Good day.', 'We want nothing, whatever it is.', 'My husband is out, and he is very large.', 'Try the tavern. They let anybody in.', 'If it is about the rent, we have moved.', 'I do not know you, and the bar stays where it is.'],
  neighbour: ['Not now, neighbour. The floor is wet.', 'It is you. Can it wait?', 'We are at table, and there is not enough.'],
  above: ['Forgive me, sir. The house is not fit to be seen.', 'My lord\'s men have been in already, sir.'],
  again: ['Still no.', 'The door has not changed its mind.', 'Knock again and I fetch the reeve.'],
} as const;
const OPEN = {
  kin: ['It is open, it is open. Wipe your feet.'],
  friend: ['You! Come in, come in.', 'In with you, before the warmth gets out.'],
  hurt: ['Mother of God, you are bleeding. Come in.'],
  foul: ['You are wet through. Come in, and stand on the straw.'],
  above: ['Sir! Come in, sir. Mind your head.'],
  plain: ['Well, come in, then. Touch nothing.', 'You have an honest face. Wipe the rest of you.'],
} as const;

/** Does the door open, and what is said. */
export function answerKnock(k: Knock): { open: boolean; line: string } {
  const open = k.roll < welcome(k), r = (k.roll * 7.31) % 1;
  if (open) {
    const w = k.kin ? OPEN.kin : k.opinion >= 25 ? OPEN.friend : k.hurt ? OPEN.hurt : k.above >= 3 ? OPEN.above : k.foul ? OPEN.foul : OPEN.plain;
    return { open, line: pick(w, r) };
  }
  const night = k.hour < 6 || k.hour >= 20.5;
  const w = k.armed ? SHUT.armed : k.opinion < -10 ? SHUT.hated : k.again > 0 ? SHUT.again : night ? SHUT.night : k.above >= 3 ? SHUT.above : k.neighbour ? SHUT.neighbour : SHUT.stranger;
  return { open, line: pick(w, k.again > 0 ? ((k.again - 1) % 3 + 0.5) / 3 : r) };
}
