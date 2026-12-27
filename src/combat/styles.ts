// How each kind of weapon is fought with (docs/WAR.md §Every weapon its own way): the chain of its quick blows, its big hit, the
// blows that follow one another into a finisher, what it does out of a dodge or a run, and what it does to a shield or a line of men.
// The numbers of a blow (harm, reach, windup) are the weapon's own (content/weapons.json); a move bends them. The clip a move plays is
// `attack_<key>_<form>` (src/assets/characters/human/motions.ts, clips.ts).
import type { AttackKey, WeaponDef } from './weapons';

export type Family = 'sword' | 'great' | 'axe' | 'mace' | 'spear' | 'bill' | 'staff' | 'knife' | 'fists' | 'lance' | 'beast';
/** How a blow is thrown: a click, a hold, a click behind the shield, the shield or the boot, out of a dodge or a run, off a parry. */
export type Throw = 'leap' | 'light' | 'heavy' | 'jab' | 'shove' | 'dash' | 'riposte';

export interface Move {
  /** Whose numbers it takes, and so the clip it plays. */
  key: AttackKey;
  form: number;
  /** × the windup, × the recovery. */
  pace: number;
  rest: number;
  /** × the harm. */
  dmg: number;
  /** Added to the arc (rad, to each side) and to the reach (m). */
  arc?: number;
  reach?: number;
  /** How many more men a wide blow goes through after the first (each takes `CLEAVE` of it). */
  cleave?: number;
  /** × what it takes out of a shield. */
  bite?: number;
  /** The chance that the man struck reels (on top of what the wound does). */
  reel?: number;
  /** The speed of the step into it (m/s). */
  step?: number;
  /** × the breath it costs. */
  breath?: number;
  /** × the breath it takes from a man who stops it with his guard. */
  crush?: number;
  /** Hooks the rim of a shield (or a guard) and drags it down: he is open. */
  hook?: boolean;
  /** Takes the legs from under him. */
  trip?: number;
  /** Pulls a rider off his horse. */
  unhorse?: number;
  /** Drives him back (m) and opens his guard; does little harm. */
  shove?: number;
  /** Struck with the body or the shield, not the weapon: its own weight and reach. */
  own?: { dmg: number; reach: number };
  /** Takes a man off his feet if it goes home. */
  knock?: boolean;
  /** What the duel's note calls it (named moves only). */
  name?: string;
}

export interface Style {
  family: Family;
  /** One line for the player: how it is fought with. */
  how: string;
  light: readonly Move[];
  heavy: readonly Move[];
  dash: Move;
  riposte: Move;
  /** Chains that end in something of their own: L a click, H a hold ('LLH' = click, click, hold). */
  chains: Readonly<Record<string, Move>>;
  /** The forms other men (and blows on a named line) take, by the key of the blow. */
  forms: Readonly<Record<AttackKey, readonly number[]>>;
  /** × harm on a man whose guard is open, who reels, or who has his back turned. */
  gap?: number;
  /** × harm on a man closer than `near` (m): a long shaft is no use there. */
  near?: number;
  close?: number;
}

/** What each man after the first takes of a blow that goes through them. */
export const CLEAVE = 0.6;
/** Seconds after a dodge (or while running at more than `DASH_SPEED`) in which a blow is a rushing one. */
export const DASH_WINDOW = 0.4;
export const DASH_SPEED = 5.6;
/** A parry's answer comes this much quicker. */
const RIPOSTE = 0.65;
/** The most blows in a chain. */
export const CHAIN = 3;

const m = (key: AttackKey, form: number, pace: number, rest: number, dmg: number, more: Partial<Move> = {}): Move => ({ key, form, pace, rest, dmg, ...more });

const SWORD: Style = {
  family: 'sword', how: 'Even and quick. Turn a blow with it and answer; chain cuts into a leaping one.',
  light: [m('slash', 3, 1, 1, 1), m('slash', 4, 0.86, 0.95, 1), m('slash', 5, 0.95, 1.05, 1.25, { arc: 0.35, cleave: 1, name: 'Wide cut' })],
  heavy: [m('overhead', 3, 1, 1, 1), m('overhead', 4, 0.95, 1.05, 1.15, { step: 3, reel: 0.15 })],
  dash: m('overhead', 5, 0.8, 1.05, 1.1, { step: 5, reel: 0.25, name: 'Rushing cut' }),
  riposte: m('thrust', 3, RIPOSTE, 0.9, 1.15, { step: 2.4, name: 'Riposte' }),
  chains: {
    LLH: m('overhead', 4, 0.92, 1.15, 1.45, { step: 3.4, reel: 0.45, bite: 1.2, name: 'Leaping blow' }),
    LH: m('thrust', 3, 0.85, 1, 1.25, { step: 3, name: 'Point after edge' }),
    HL: m('slash', 4, 0.78, 0.95, 1.1, { name: 'Back-cut' }),
    HLL: m('slash', 5, 0.9, 1.1, 1.35, { arc: 0.5, cleave: 2, name: 'Reaping cut' }),
  },
  forms: { slash: [3, 4, 5, 0], overhead: [3, 4, 0], thrust: [3, 0] },
};

const GREAT: Style = {
  family: 'great', how: 'Slow and wide: every cut goes through more than one man. Two cuts and a held blow split helm and shield.',
  light: [m('slash', 6, 1.06, 1.05, 1.02, { arc: 0.35, cleave: 1 }), m('slash', 5, 0.92, 1, 1, { arc: 0.35, cleave: 1 }), m('slash', 7, 1.1, 1.25, 1.2, { arc: 2.4, cleave: 4, reel: 0.25, name: 'Spinning cut' })],
  heavy: [m('overhead', 2, 1.08, 1.1, 1.12, { bite: 1.3, reel: 0.25 })],
  dash: m('overhead', 5, 0.9, 1.15, 1.1, { step: 5, arc: 0.3, cleave: 1, name: 'Rushing cut' }),
  riposte: m('thrust', 4, RIPOSTE, 0.95, 1.15, { step: 2.4, name: 'Riposte' }),
  chains: {
    LLH: m('overhead', 2, 1.02, 1.3, 1.6, { bite: 1.8, reel: 0.7, crush: 1.5, name: 'Splitting blow' }),
    LH: m('thrust', 4, 0.9, 1.05, 1.25, { step: 3, reach: 0.2, name: 'Half-sword thrust' }),
    HL: m('slash', 7, 1, 1.2, 1.1, { arc: 2.4, cleave: 4, name: 'Spinning cut' }),
  },
  forms: { slash: [6, 5, 6, 7], overhead: [2, 0], thrust: [4, 0] },
};

const AXE: Style = {
  family: 'axe', how: 'Slow, and hard on shields: a cut then a held blow hooks his shield down; hold to hew it apart.',
  light: [m('slash', 8, 1.1, 1.08, 1.1, { bite: 1.2 }), m('slash', 9, 1, 1.05, 1.08, { bite: 1.2 }), m('overhead', 3, 0.98, 1.15, 1.12, { bite: 1.35, reel: 0.2, name: 'Hewing blow' })],
  heavy: [m('overhead', 3, 1.08, 1.12, 1.15, { bite: 1.45, reel: 0.25 })],
  dash: m('overhead', 4, 0.95, 1.15, 1.2, { step: 4.4, bite: 1.4, reel: 0.35, name: 'Leaping axe' }),
  riposte: m('slash', 9, RIPOSTE, 1, 1.15, { name: 'Riposte' }),
  chains: {
    LH: m('slash', 9, 0.95, 1.05, 0.5, { hook: true, name: 'Hook his shield' }),
    LHL: m('overhead', 3, 0.72, 1.15, 1.35, { reel: 0.4, name: 'Hook and hew' }),
    LLH: m('overhead', 4, 1, 1.25, 1.45, { step: 3, bite: 2, reel: 0.5, name: 'Splitting axe' }),
  },
  forms: { slash: [8, 9, 0], overhead: [3, 0], thrust: [0] },
};

const MACE: Style = {
  family: 'mace', how: 'Slow and crushing: mail does not help him, a guard tires fast under it, and the last blow of a chain staggers.',
  light: [m('slash', 9, 1.1, 1.08, 1.06, { crush: 1.4, reel: 0.12 }), m('slash', 8, 1.02, 1.05, 1.06, { crush: 1.4, reel: 0.12 }), m('overhead', 3, 1, 1.15, 1.1, { crush: 1.7, reel: 0.5, name: 'Stunning blow' })],
  heavy: [m('overhead', 3, 1.1, 1.12, 1.14, { crush: 1.8, reel: 0.45, bite: 1.1 })],
  dash: m('overhead', 4, 0.98, 1.2, 1.12, { step: 4.2, crush: 1.8, reel: 0.55, name: 'Leaping blow' }),
  riposte: m('slash', 9, RIPOSTE, 1, 1.1, { reel: 0.35, name: 'Riposte' }),
  chains: {
    LLH: m('overhead', 4, 1.05, 1.3, 1.4, { step: 3, crush: 2.4, reel: 0.85, name: 'Skull-breaker' }),
    LH: m('overhead', 3, 0.9, 1.1, 1.1, { crush: 2, reel: 0.5, name: 'Guard-breaker' }),
    HL: m('slash', 8, 0.85, 1.05, 1.08, { crush: 1.5, reel: 0.2 }),
  },
  forms: { slash: [9, 8, 0], overhead: [3, 0], thrust: [0] },
};

const SPEAR: Style = {
  family: 'spear', how: 'Long and quick: keep him at the end of it. Close in it is a stick: sweep his legs and step back.',
  light: [m('thrust', 4, 1, 0.95, 1), m('thrust', 3, 0.8, 0.9, 0.92), m('thrust', 4, 0.9, 1.1, 1.25, { step: 3.4, reach: 0.35, name: 'Long thrust' })],
  heavy: [m('overhead', 0, 1, 1, 1.05, { reach: 0.15 })],
  dash: m('thrust', 4, 0.85, 1.15, 1.4, { step: 5.4, reach: 0.4, reel: 0.3, name: 'Charging thrust' }),
  riposte: m('thrust', 3, RIPOSTE, 0.9, 1.15, { name: 'Riposte' }),
  chains: {
    LLH: m('slash', 7, 1, 1.15, 1.6, { arc: 2.2, cleave: 4, trip: 0.65, name: 'Sweep' }),
    LH: m('slash', 6, 0.95, 1.05, 1.3, { arc: 0.7, cleave: 2, trip: 0.45, name: 'Low sweep' }),
    HL: m('thrust', 3, 0.72, 0.95, 1.05, { name: 'Quick point' }),
  },
  forms: { slash: [6], overhead: [0], thrust: [4, 3, 0] },
  near: 0.55, close: 0.65,
};

const BILL: Style = {
  family: 'bill', how: 'Heavy and long, with a hook: drag riders from the saddle, pull shields down, hew at a distance.',
  light: [m('slash', 6, 1.05, 1.05, 1.02, { arc: 0.3, cleave: 1, unhorse: 0.3 }), m('thrust', 4, 0.92, 1, 1), m('slash', 7, 1.08, 1.25, 1.12, { arc: 2.2, cleave: 3, unhorse: 0.35, name: 'Reaping sweep' })],
  heavy: [m('overhead', 2, 1.08, 1.12, 1.12, { bite: 1.4, reel: 0.3, unhorse: 0.4 })],
  dash: m('thrust', 4, 0.9, 1.15, 1.25, { step: 5, reach: 0.3, name: 'Charging thrust' }),
  riposte: m('thrust', 4, RIPOSTE, 0.95, 1.1, { name: 'Riposte' }),
  chains: {
    LH: m('slash', 6, 0.95, 1.05, 0.6, { hook: true, unhorse: 0.8, trip: 0.35, name: 'Hook and drag' }),
    LLH: m('overhead', 2, 1.02, 1.3, 1.5, { bite: 1.8, reel: 0.6, name: 'Hewing blow' }),
  },
  forms: { slash: [6, 6, 7], overhead: [2, 0], thrust: [4, 0] },
  near: 0.5, close: 0.7,
};

const STAFF: Style = {
  family: 'staff', how: 'Quick for its length, and it does not kill easily: knock their legs away and beat them down.',
  light: [m('slash', 6, 0.95, 0.95, 1, { arc: 0.3 }), m('thrust', 4, 0.85, 0.95, 1), m('slash', 7, 0.98, 1.15, 1.25, { arc: 2.4, cleave: 4, trip: 0.35, name: 'Whirl' })],
  heavy: [m('overhead', 2, 1, 1.05, 1.1, { reel: 0.35, crush: 1.3 })],
  dash: m('thrust', 4, 0.85, 1.1, 1.3, { step: 4.8, reel: 0.45, shove: 0.7, name: 'Running thrust' }),
  riposte: m('slash', 6, RIPOSTE, 0.95, 1.1, { trip: 0.4, name: 'Riposte' }),
  chains: {
    LH: m('slash', 6, 0.95, 1.05, 1.1, { arc: 0.7, cleave: 2, trip: 0.7, name: 'Leg sweep' }),
    LLH: m('overhead', 2, 1, 1.2, 1.4, { reel: 0.8, crush: 1.6, name: 'Head-cracker' }),
  },
  forms: { slash: [6, 0], overhead: [2, 0], thrust: [4, 0] },
};

const KNIFE: Style = {
  family: 'knife', how: 'Very quick and short: slip the blow, step in, and stab where the guard is open or the back is turned.',
  light: [m('thrust', 1, 0.92, 0.9, 1), m('thrust', 2, 0.78, 0.85, 1), m('thrust', 3, 0.78, 1, 1.25, { step: 2.6, name: 'Driven stab' })],
  heavy: [m('overhead', 1, 0.95, 1, 1.1)],
  dash: m('thrust', 3, 0.7, 1, 1.35, { step: 5.4, name: 'Lunging stab' }),
  riposte: m('thrust', 2, RIPOSTE, 0.85, 1.25, { name: 'Riposte' }),
  chains: {
    LLH: m('overhead', 3, 0.85, 1.1, 1.6, { step: 2.4, reel: 0.3, name: 'Collarbone stab' }),
    LH: m('slash', 4, 0.8, 0.95, 1.15, { trip: 0.2, name: 'Hamstring cut' }),
    HL: m('thrust', 2, 0.7, 0.9, 1.1, { name: 'Rising stab' }),
  },
  forms: { slash: [3, 0], overhead: [1, 0], thrust: [1, 2, 3] },
  gap: 1.45,
};

const FISTS: Style = {
  family: 'fists', how: 'Jab, cross and hook; hold for a boot that throws him back.',
  light: [m('thrust', 5, 0.95, 0.9, 1), m('thrust', 6, 0.85, 0.95, 1.15), m('thrust', 7, 1.05, 1.1, 1.6, { reel: 0.35, name: 'Hook' })],
  heavy: [m('overhead', 6, 0.95, 1.05, 1, { shove: 1.1, reel: 0.3, name: 'Kick' })],
  dash: m('overhead', 6, 0.8, 1.15, 1.2, { step: 4.8, shove: 1.6, reel: 0.6, name: 'Flying kick' }),
  riposte: m('thrust', 6, RIPOSTE, 0.9, 1.4, { reel: 0.3, name: 'Counter' }),
  chains: {
    LLH: m('overhead', 6, 0.9, 1.15, 1.5, { shove: 1.8, reel: 0.7, name: 'Boot to the chest' }),
    LH: m('thrust', 7, 0.95, 1.05, 1.7, { reel: 0.45, name: 'Hook to the jaw' }),
  },
  forms: { slash: [0, 1], overhead: [6, 0], thrust: [5, 6, 7] },
};

const LANCE: Style = {
  family: 'lance', how: 'A horse’s weapon: couch it at the canter. On foot it is a poor spear.',
  light: [m('thrust', 4, 1, 1, 1)], heavy: [m('overhead', 0, 1, 1, 1)], dash: m('thrust', 4, 0.9, 1.1, 1.1, { step: 4 }), riposte: m('thrust', 4, RIPOSTE, 1, 1), chains: {},
  forms: { slash: [0], overhead: [0], thrust: [4, 0] },
  near: 1, close: 0.5,
};

const BEAST: Style = {
  family: 'beast', how: '', light: [m('slash', 0, 1, 1, 1)], heavy: [m('overhead', 0, 1, 1, 1)], dash: m('slash', 0, 1, 1, 1), riposte: m('slash', 0, 1, 1, 1), chains: {},
  forms: { slash: [0], overhead: [0], thrust: [0] },
};

/** The blow from behind a raised shield (or guard) with the weapon: quick, light, for the gap. */
const JAB: Move = m('thrust', 3, 0.68, 0.95, 1, { breath: 0.65 });
/** The shield itself, driven into him; and the boot, for a man without one. */
export const BASH: Move = m('thrust', 9, 0.85, 1.05, 1, { own: { dmg: 8, reach: 0.95 }, shove: 1.1, reel: 0.35, breath: 1.1, name: 'Shield bash' });
export const KICK: Move = m('overhead', 6, 0.75, 1, 1, { own: { dmg: 7, reach: 0.95 }, shove: 1.2, reel: 0.25, breath: 0.8, name: 'Kick' });

const BY_HELD: Record<string, Style> = {
  sword: SWORD, longsword: GREAT, axe: AXE, war_axe: AXE, mace: MACE, hammer: MACE, spear: SPEAR, pitchfork: SPEAR, bill: BILL, staff: STAFF, dagger: KNIFE, lance: LANCE, none: FISTS,
};
export const STYLES: readonly Style[] = [SWORD, GREAT, AXE, MACE, SPEAR, BILL, STAFF, KNIFE, FISTS, LANCE];

export function styleOf(w: Pick<WeaponDef, 'id' | 'held'>): Style {
  if (w.id === 'wolf_bite' || w.id === 'boar_tusk') return BEAST;
  return BY_HELD[w.held] ?? SWORD;
}

/** Struck out of the air with his whole weight in it (docs/HERO.md §The leaping strike): it floors the man it hits, and only then. */
const LEAP = m('overhead', 4, 1, 1.12, 1.75, { bite: 1.7, crush: 2, reel: 0.5, breath: 1.5, knock: true, unhorse: 0.7, name: 'Leaping strike' });
const LEAP_POINT = m('thrust', 4, 1, 1.08, 1.75, { bite: 1.4, crush: 1.6, reel: 0.5, breath: 1.4, knock: true, unhorse: 0.6, name: 'Leaping strike' });

export interface Choice { move: Move; chain: string }

/**
 * The move a man at the keys throws next: by how the button was pressed and what went before. `chain` is the chain so far ('' when none is
 * open); a chain that has reached its end starts again. `line`: the keys named the kind of blow (over, low, thrust): the form follows it.
 */
export function nextMove(st: Style, how: Throw, chain: string, shield: boolean, named?: AttackKey): Choice {
  if (how === 'jab') return { move: st.family === 'spear' ? m('thrust', 4, 0.7, 0.95, 1, { breath: 0.65 }) : JAB, chain: '' };
  if (how === 'shove') return { move: shield ? BASH : KICK, chain: 'L' };
  if (how === 'leap') return { move: st.family === 'spear' || st.family === 'lance' || st.family === 'knife' ? LEAP_POINT : LEAP, chain: '' };
  if (how === 'dash') return { move: st.dash, chain: 'L' };
  if (how === 'riposte') return { move: st.riposte, chain: 'L' };
  const open = chain.length >= CHAIN ? '' : chain;
  const next = open + (how === 'heavy' ? 'H' : 'L');
  if (named) {
    const forms = st.forms[named];
    const place = open.length;
    return { move: m(named, forms[place % forms.length], place > 0 ? 0.88 : 1, 1, place >= 2 ? 1.2 : 1), chain: next };
  }
  const own = st.chains[next];
  if (own) return { move: own, chain: next };
  const list = how === 'heavy' ? st.heavy : st.light;
  // the last of the quick blows is the finisher of three; after a held one the chain goes on where it was
  const n = how === 'heavy' ? Math.max(0, (next.match(/H/g)?.length ?? 1) - 1) : next.length - 1;
  return { move: list[n % list.length], chain: next };
}

/** The form another man's blow takes (his numbers stay the weapon's own): by the place in his own run of blows, varied by the serial. */
export function formOf(st: Style, key: AttackKey, combo: number, serial: number): number {
  const f = st.forms[key];
  if (combo > 1) return f[(combo - 1) % f.length];
  return f[serial % 4 === 3 ? 1 % f.length : 0];
}

/** What the player can do next, for the duel's note: the chains that go on from here ('' = none open). */
export function goesOn(st: Style, chain: string): { press: 'L' | 'H'; name: string }[] {
  if (chain.length === 0 || chain.length >= CHAIN) return [];
  const out: { press: 'L' | 'H'; name: string }[] = [];
  for (const press of ['L', 'H'] as const) {
    const p = nextMove(st, press === 'L' ? 'light' : 'heavy', chain, false);
    if (p.move.name) out.push({ press, name: p.move.name });
  }
  return out;
}
