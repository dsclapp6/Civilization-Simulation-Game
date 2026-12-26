// The yards where people work (working world pass, docs/WORKSHOPS.md): what stands before a workshop, a barracks or a craftsman's
// home, and where a person stands at each thing and what he does there. One layout serves both sides: the economy's prop feed draws
// the things, the agents' schedule sends people to them — so a hammer comes down on an anvil, metal is poured into moulds, a sword
// hits a pell. A round is a circuit of stops with the seconds spent at each; the rounds of one yard run on one clock, so the
// striker stands across the anvil exactly while the smith holds the bar on it. Pure reading of the world and the buildings:
// deterministic, cached until the buildings change, and nothing is put down where another building, a street or water is.
import { BUILDINGS, type BuildingKind } from '../content/types';
import type { AnimState, CarryLook, HeldItem } from '../core/view';
import { Ground, type WorldModel } from '../world/types';
import type { BuildingState, GameState } from './state';

/** One stop of a round: where to stand (world), which way to face, what to do there and for how long (s). */
export interface YardStop {
  x: number; z: number; yaw: number;
  anim: AnimState;
  main: HeldItem; off: HeldItem; carry: CarryLook;
  seconds: number;
  /** What the strokes throw up, half a metre ahead of him: the zone's work effects (agents/workfx.ts). */
  fx?: YardFx;
  /** A bout of blows at a dummy or a partner: 'pell' strikes at every beat; 'spar' strikes and guards in turn with the one across. */
  bout?: 'pell' | 'spar0' | 'spar1';
  /** What he is seen to be about at this stop (its round's label when left out). */
  label?: string;
  /** Sitting: the height of the seat (m). */
  seat?: number;
  /** Said to whoever stands before him when he comes to this stop (nothing when nobody does). */
  say?: readonly string[];
  /** Stays until the yard of building `b` comes to second `at` of its round (what he waits for is handed him), but no longer than `seconds`. */
  wait?: { b: number; total: number; at: number };
  /** On horseback, at this gait on the way here. */
  gait?: 'walk' | 'trot' | 'canter' | 'gallop';
}
export type YardFx = 'forge' | 'cold' | 'quench' | 'pour' | 'grind' | 'chips' | 'stone' | 'coals' | 'straw';

export interface YardRound { id: string; label: string; stops: readonly YardStop[]; seconds: number }
export interface YardProp { kind: string; x: number; z: number; rot: number; count: number }
export interface Yard {
  building: number; props: readonly YardProp[]; rounds: readonly YardRound[];
  /** Where people sit (the benches before an alehouse), and where they stand to be served, with the second of the yard's round at which they are. */
  seats: readonly YardStop[];
  counter: YardCounter | null;
}
export interface YardCounter { stand: YardStop; total: number; at: number; /** what is handed over */ main: HeldItem; carry: CarryLook; what: string }

/** A run for riders with a quintain beside the middle of it. */
export interface Lane { x0: number; z0: number; x1: number; z1: number; qx: number; qz: number; yaw: number }

// ---------------------------------------------------------------------------------------------
// Layouts, in the building's own frame: x along the front, z out of the front door; hw, hd half its size
// ---------------------------------------------------------------------------------------------

interface P { k: string; x: number; z: number; r?: number; n?: number; /** the building's ground was laid out for it: no question whether there is room */ sure?: boolean; /** least level */ lv?: number }
interface T { /** index of the prop it is at (left out when that is); −1 = open ground */ at: number; x: number; z: number; y: number; a: AnimState; s: number; m?: HeldItem; o?: HeldItem; c?: CarryLook; fx?: YardFx; b?: YardStop['bout']; l?: string; seat?: number; say?: readonly string[] }
interface R { id: string; label: string; t: T[] }
interface Layout { props: P[]; rounds: R[]; seats?: T[]; /** where a buyer stands; the round and the stop of it at which he is served */ counter?: { at: T; round: string; stop: number; main?: HeldItem; carry?: CarryLook; what: string } }

const PI = Math.PI;

/** The smith's yard: hearth and bellows at one end, the anvil with room on both sides, the slack tub, a second anvil, the grindstone, and the founder's moulds. */
function smithy(_hw: number, hd: number): Layout {
  const A = { x: 0.3, z: hd + 2.1 }, B = { x: 2.7, z: hd + 1.7 }, H = { x: -3.1, z: hd + 2.4 }, M = { x: 3.5, z: hd + 4.2 }, Q = { x: -1.4, z: hd + 1.35 }, G = { x: 1.3, z: hd + 4.6 };
  const hearth = (off: number, a: AnimState, s: number, m: HeldItem, fx?: YardFx): T => ({ at: 0, x: H.x + 0.95, z: H.z - off, y: -PI / 2, a, s, m, fx });
  const smith = (s: number, fx: YardFx = 'forge'): T => ({ at: 1, x: A.x - 0.05, z: A.z - 0.6, y: 0, a: 'work_hammer', s, m: 'hammer', o: 'tongs', fx });
  const strike = (s: number): T => ({ at: 1, x: A.x, z: A.z + 0.78, y: PI, a: 'work_sledge', s, m: 'sledge', fx: 'forge' });
  // (the pole hangs at (−1.72, −0.54) of the hearth, which is turned a quarter to face the yard)
  const bellows = (s: number): T => ({ at: 0, x: H.x - 0.16, z: H.z + 1.74, y: -PI / 2, a: 'work_bellows', s, fx: 'coals' });
  const mould = (dx: number, a: AnimState, s: number, m: HeldItem, fx?: YardFx): T => ({ at: 3, x: M.x - 0.66, z: M.z + dx, y: PI / 2, a, s, m, fx });
  const quench: T = { at: 2, x: Q.x, z: Q.z + 0.72, y: PI, a: 'work_stir', s: 5, m: 'tongs', fx: 'quench' };
  // the finished blade goes to the one who ordered it, who waits in front of the yard
  const hand: T = { at: -1, x: G.x + 1.1, z: G.z + 0.9, y: 0, a: 'talk', s: 8, m: 'sword', l: 'Handing over the finished blade', say: ['There. She will take an edge and keep it.', 'Your blade, ground and oiled.', 'Mind the edge. It is sharper than you left it.', 'Good steel, that. See you keep it dry.'] };
  const grind = (s: number): T => ({ at: 5, x: G.x, z: G.z + 0.52, y: PI, a: 'work_grind', s, m: 'sword', fx: 'grind' });
  return {
    props: [
      { k: 'forge_hearth', x: H.x, z: H.z, r: PI / 2 }, { k: 'anvil', x: A.x, z: A.z, r: 0 }, { k: 'quench_tub', x: Q.x, z: Q.z },
      { k: 'mould_bench', x: M.x, z: M.z, r: -PI / 2 }, { k: 'anvil', x: B.x, z: B.z, r: 0, lv: 2 }, { k: 'grindstone', x: G.x, z: G.z, r: 0 },
    ],
    rounds: [
      { id: 'smith', label: 'Forging a blade', t: [hearth(-0.35, 'work_stir', 7, 'tongs', 'coals'), smith(20), hearth(-0.35, 'work_stir', 5, 'tongs', 'coals'), smith(16), quench, mould(-0.35, 'work_pour', 9, 'crucible_pour', 'pour'), mould(-0.35, 'work_hammer', 7, 'hammer', 'cold'), grind(12), hand] },
      { id: 'striker', label: 'Striking for the smith', t: [bellows(7), strike(20), bellows(5), strike(16), { ...strike(5), a: 'idle', fx: undefined }, bellows(16), { ...strike(20), a: 'idle', fx: undefined }] },
      { id: 'founder', label: 'Casting pommels and buckles', t: [hearth(0.35, 'work_stir', 12, 'ladle', 'coals'), mould(0.3, 'work_pour', 11, 'crucible_pour', 'pour'), mould(0.3, 'idle', 5, 'crucible'), mould(0.3, 'work_hammer', 9, 'hammer', 'cold'), hearth(0.35, 'work_stir', 8, 'tongs', 'coals')] },
      { id: 'bladesmith', label: 'Hammering out a sword', t: [{ at: 4, x: B.x - 0.05, z: B.z - 0.6, y: 0, a: 'work_hammer', s: 28, m: 'hammer', o: 'tongs', fx: 'forge' }, { ...quench, x: Q.x + 0.7, z: Q.z, y: -PI / 2 }, { at: 4, x: B.x - 0.05, z: B.z - 0.6, y: 0, a: 'work_hammer', s: 18, m: 'hammer', fx: 'cold' }] },
      { id: 'grinder', label: 'Grinding an edge', t: [grind(30), { ...quench, x: Q.x - 0.7, z: Q.z + 0.1, y: PI / 2, s: 4 }] },
    ],
    counter: { at: { at: -1, x: G.x + 1.1, z: G.z + 1.95, y: PI, a: 'idle', s: 100 }, round: 'smith', stop: 8, main: 'sword', what: 'his blade' },
  };
}

function carpenter(hw: number, hd: number): Layout {
  const S = { x: -2.3, z: hd + 2.9 }, H = { x: 1.6, z: hd + 4.0 }, C = { x: hw - 0.6, z: hd + 1.7 }, W = { x: 0.6, z: hd + 1.75 }, B = { x: -hw + 0.4, z: hd + 1.6 };
  return {
    props: [{ k: 'saw_horse', x: S.x, z: S.z }, { k: 'hewn_beam', x: H.x, z: H.z }, { k: 'cask_work', x: C.x, z: C.z }, { k: 'wheel_work', x: W.x, z: W.z }, { k: 'work_bench', x: B.x, z: B.z }],
    rounds: [
      { id: 'carpenter', label: 'Squaring a beam', t: [{ at: 0, x: S.x + 0.05, z: S.z - 0.55, y: 0, a: 'work_saw', s: 22, m: 'saw', fx: 'chips' }, { at: 1, x: H.x - 0.3, z: H.z - 0.62, y: 0, a: 'work_axe', s: 20, m: 'axe', fx: 'chips' }, { at: 4, x: B.x, z: B.z + 0.66, y: PI, a: 'work_knead', s: 14, fx: 'chips' }] },
      { id: 'wheelwright', label: 'Driving the spokes of a wheel', t: [{ at: 3, x: W.x, z: W.z - 0.98, y: 0, a: 'work_hammer', s: 26, m: 'hammer' }, { at: 0, x: S.x + 0.7, z: S.z + 0.55, y: PI, a: 'work_saw', s: 12, m: 'saw', fx: 'chips' }] },
      { id: 'cooper', label: 'Driving the hoops of a cask', t: [{ at: 2, x: C.x, z: C.z - 0.62, y: 0, a: 'work_hammer', s: 24, m: 'hammer' }, { at: 2, x: C.x - 0.75, z: C.z - 0.6, y: 0, a: 'work_axe', s: 12, m: 'axe', fx: 'chips' }] },
      { id: 'fletcher', label: 'Fletching arrows', t: [{ at: 4, x: B.x + 0.25, z: B.z + 0.62, y: PI, a: 'work_spin', s: 30, m: 'dagger' }] },
      { id: 'sawyer', label: 'Sawing planks', t: [{ at: 0, x: S.x - 0.5, z: S.z - 0.55, y: 0, a: 'work_saw', s: 24, m: 'saw', fx: 'chips' }, { at: 1, x: H.x + 0.6, z: H.z - 0.65, y: 0, a: 'work_axe', s: 18, m: 'axe', fx: 'chips' }] },
    ],
  };
}

/** The miller's yard: the meal spout and its bin by the door, where the sacks are filled; the heap of full ones; the scales. */
function millYard(_hw: number, hd: number): Layout {
  const S = { x: 1.9, z: hd + 1.3 }, H = { x: -2.3, z: hd + 2.0 }, B = { x: 3.4, z: hd + 3.3 };
  return {
    props: [{ k: 'barrel', x: S.x, z: S.z }, { k: 'sack_pile', x: H.x, z: H.z, n: 6 }, { k: 'work_bench', x: B.x, z: B.z, r: -PI / 2 }],
    rounds: [
      { id: 'miller', label: 'Filling sacks with flour', t: [
        { at: 0, x: S.x, z: S.z + 0.8, y: PI, a: 'work_dig', s: 12, m: 'spade', l: 'Filling a sack with flour' }, { at: 0, x: S.x - 0.5, z: S.z + 0.75, y: PI * 0.85, a: 'work_knead', s: 4, l: 'Tying the sack' },
        { at: 1, x: H.x + 0.95, z: H.z + 0.3, y: -PI / 2, a: 'work_lift', s: 4, c: 'sack', l: 'Carrying flour to the heap' }] },
      { id: 'helper', label: 'Bringing wheat to the mill', t: [
        { at: 2, x: B.x - 0.75, z: B.z, y: PI / 2, a: 'work_knead', s: 9, l: 'Sorting the wheat' }, { at: -1, x: 0.2, z: hd + 0.9, y: PI, a: 'work_lift', s: 4, c: 'sack', l: 'Carrying wheat to the stones' },
        { at: 1, x: H.x, z: H.z + 0.95, y: PI, a: 'work_lift', s: 6, l: 'Stacking the sacks' }] },
    ],
  };
}

const LAYOUTS: Partial<Record<BuildingKind, (hw: number, hd: number) => Layout>> = {
  smithy,
  carpenter,
  sawpit: carpenter,
  windmill: millYard,
  watermill: millYard,
  bloomery: (_hw, hd) => {
    const H = { x: -2.4, z: hd + 2.2 }, A = { x: 0.6, z: hd + 2.1 };
    return {
      props: [{ k: 'forge_hearth', x: H.x, z: H.z, r: PI / 2 }, { k: 'anvil', x: A.x, z: A.z }],
      rounds: [
        { id: 'smith', label: 'Hammering the bloom', t: [{ at: 0, x: H.x + 0.95, z: H.z + 0.2, y: -PI / 2, a: 'work_stir', s: 8, m: 'tongs', fx: 'coals' }, { at: 1, x: A.x, z: A.z - 0.6, y: 0, a: 'work_hammer', s: 22, m: 'hammer', o: 'tongs', fx: 'forge' }] },
        { id: 'striker', label: 'Striking the bloom', t: [{ at: 0, x: H.x - 0.16, z: H.z + 1.74, y: -PI / 2, a: 'work_bellows', s: 8, fx: 'coals' }, { at: 1, x: A.x, z: A.z + 0.78, y: PI, a: 'work_sledge', s: 22, m: 'sledge', fx: 'forge' }] },
      ],
    };
  },
  stable: (hw, hd) => {
    const A = { x: hw - 2.0, z: hd + 1.9 }, B = { x: -hw + 2.2, z: hd + 1.7 };
    return {
      props: [{ k: 'anvil', x: A.x, z: A.z }, { k: 'work_bench', x: B.x, z: B.z }],
      rounds: [
        { id: 'smith', label: 'Turning a horseshoe', t: [{ at: 0, x: A.x, z: A.z - 0.6, y: 0, a: 'work_hammer', s: 18, m: 'hammer', o: 'tongs', fx: 'forge' }, { at: 1, x: B.x + 0.4, z: B.z + 0.62, y: PI, a: 'work_hammer', s: 10, m: 'hammer' }] },
        { id: 'squire', label: 'Scouring mail', t: [{ at: 1, x: B.x - 0.35, z: B.z + 0.62, y: PI, a: 'work_knead', s: 26 }] },
      ],
    };
  },
  tannery: (_hw, hd) => {
    const H = { x: -1.8, z: hd + 2.4 }, V = { x: 1.4, z: hd + 2.5 };
    return {
      props: [{ k: 'hide_beam', x: H.x, z: H.z }, { k: 'tan_vat', x: V.x, z: V.z }],
      rounds: [
        { id: 'tanner', label: 'Scraping a hide', t: [{ at: 0, x: H.x, z: H.z - 0.86, y: 0, a: 'work_knead', s: 24 }, { at: 1, x: V.x, z: V.z - 0.98, y: 0, a: 'work_stir', s: 14, m: 'ladle' }] },
        { id: 'helper', label: 'Turning the hides in the vat', t: [{ at: 1, x: V.x + 0.5, z: V.z + 0.98, y: PI, a: 'work_stir', s: 24, m: 'ladle' }, { at: 0, x: H.x, z: H.z - 0.86, y: 0, a: 'work_knead', s: 14 }] },
      ],
    };
  },
  weaver: (_hw, hd) => {
    const L = { x: 1.4, z: hd + 1.9 };
    return {
      props: [{ k: 'loom', x: L.x, z: L.z }],
      rounds: [
        { id: 'weaver', label: 'Weaving at the loom', t: [{ at: 0, x: L.x, z: L.z + 1.02, y: PI, a: 'work_spin', s: 30 }] },
        { id: 'spinner', label: 'Spinning for the loom', t: [{ at: -1, x: -1.6, z: hd + 1.7, y: 0.4, a: 'work_spin', s: 30, m: 'distaff' }] },
      ],
    };
  },
  bakehouse: (_hw, hd) => {
    const D = { x: 1.5, z: hd + 1.7 };
    // kneaded, set in the oven inside, drawn out, and sold over the front of the yard to whoever waits
    const door = (a: AnimState, s: number, l: string, c?: CarryLook): T => ({ at: -1, x: 0, z: hd + 0.55, y: PI, a, s, l, c });
    return { props: [{ k: 'dough_trough', x: D.x, z: D.z }], rounds: [
      { id: 'baker', label: 'Kneading the dough', t: [{ at: 0, x: D.x - 0.2, z: D.z - 0.62, y: 0, a: 'work_knead', s: 26 }, door('work_lift', 6, 'Setting the loaves in the oven', 'basket'), { at: 0, x: D.x - 0.2, z: D.z - 0.62, y: 0, a: 'work_knead', s: 18 }, door('work_lift', 6, 'Drawing the bread'), { at: -1, x: -1.2, z: hd + 2.0, y: 0, a: 'talk', s: 10, c: 'basket', l: 'Selling the bread', say: ['Hot from the oven. A farthing the loaf.', 'One loaf, and one for the children.', 'Careful, it is hot yet.'] }] },
      { id: 'helper', label: 'Shaping loaves', t: [{ at: 0, x: D.x + 0.35, z: D.z + 0.62, y: PI, a: 'work_knead', s: 22 }] },
    ], counter: { at: { at: -1, x: -1.2, z: hd + 3.05, y: PI, a: 'idle', s: 80 }, round: 'baker', stop: 4, carry: 'basket', what: 'the bread' } };
  },
  brewhouse: brewer,
  alehouse: brewer,
  tavern: brewer,
  slaughterhouse: (_hw, hd) => {
    const C = { x: 1.8, z: hd + 1.7 };
    return { props: [{ k: 'chop_block', x: C.x, z: C.z }], rounds: [{ id: 'butcher', label: 'Jointing a carcass', t: [{ at: 0, x: C.x, z: C.z - 0.58, y: 0, a: 'work_hammer', s: 24, m: 'cleaver' }] }] };
  },
  training_yard: (hw, hd) => {
    const w = hw - 0.35, d = hd - 0.35;
    // the yard was made for them: they stand whatever is near (and are things of their own, which rock when they are hit: combat/dummies.ts)
    const pell = (i: number): P => ({ k: 'pell', x: -w + 1.6 + i * 1.8, z: -d + 1.8, sure: true });
    const at = (i: number, main: HeldItem, off?: HeldItem): T => ({ at: i, x: -w + 1.6 + i * 1.8, z: -d + 1.8 + 1.12, y: PI, a: 'attack_slash', s: 26, m: main, o: off, b: 'pell' });
    const pair = (id: string, x: number, z: number): R[] => [
      { id: `${id}a`, label: 'Sword practice, man to man', t: [{ at: -1, x, z: z - 0.82, y: 0, a: 'attack_slash', s: 30, m: 'sword', o: 'shield_round', b: 'spar0' }] },
      { id: `${id}b`, label: 'Sword practice, man to man', t: [{ at: -1, x, z: z + 0.82, y: PI, a: 'attack_slash', s: 30, m: 'sword', o: 'shield_round', b: 'spar1' }] },
    ];
    return {
      props: [pell(0), pell(1), pell(2), { k: 'scarecrow', x: w - 4, z: 1, sure: true }, { k: 'archery_target', x: w - 2, z: -d + 1.6, sure: true }],
      rounds: [
        { id: 'pell0', label: 'Sword practice at the pell', t: [at(0, 'sword')] },
        { id: 'pell1', label: 'Sword practice at the pell', t: [at(1, 'sword', 'shield_round')] },
        ...pair('spar', -3.4, 2.6),
        { id: 'pell2', label: 'Sword practice at the pell', t: [at(2, 'sword', 'shield_heater')] },
        { id: 'spear', label: 'Spear practice at the straw man', t: [{ at: 3, x: w - 4, z: 3.0, y: PI, a: 'attack_thrust', s: 26, m: 'spear', b: 'pell' }] },
        ...pair('ring', 0.2, 3.0),
      ],
    };
  },
  archery_butts: (hw, hd) => ({ props: [-1, 1].map((k): P => ({ k: 'archery_target', x: (k * (hw - 0.4)) / 2, z: -(hd - 0.4) + 2.6, sure: true })), rounds: [] }),
  barracks: drillGround,
  manor_house: drillGround,
  great_hall: drillGround,
  palace: drillGround,
  keep_stone: drillGround,
  motte: drillGround,
  church: masons, abbey_church: masons, cathedral: masons, chapel: masons,
};

function brewer(hw: number, hd: number): Layout {
  // the mash tun on one side of the door; on the other the pot over its fire and the tables people are served at
  const M = { x: hw - 1.3, z: hd + 1.6 }, A = { x: -hw + 0.6, z: hd + 2.3 }, B = { x: -hw + 0.6, z: hd + 5.0 }, C = { x: hw + 0.3, z: hd + 4.2 };
  const sit = (at: number, t: { x: number; z: number }, dx: number, dz: number): T => ({ at, x: t.x + dx, z: t.z + dz, y: dz > 0 ? PI : 0, a: 'sit', s: 60, m: 'cup', seat: 0.45 });
  const serve = (at: number, t: { x: number; z: number }, l: string): T => ({ at, x: t.x + 1.42, z: t.z, y: -PI / 2, a: 'work_lift', s: 5, m: 'cup', l, say: ['There you are. Drink up.', 'Pottage, hot. Mind the bowl.', 'That will be a halfpenny.', 'More where that came from.'] });
  const pot: T = { at: 5, x: C.x - 0.8, z: C.z, y: PI / 2, a: 'work_stir', s: 24, m: 'ladle', l: 'Stirring the pottage' };
  const jug = (s: number): T => ({ at: -1, x: 0.9, z: hd + 0.6, y: PI, a: 'work_lift', s, l: 'Drawing ale', m: 'none' });
  return {
    props: [{ k: 'mash_tun', x: M.x, z: M.z }, { k: 'table', x: A.x, z: A.z }, { k: 'bench', x: A.x, z: A.z + 0.78 }, { k: 'bench', x: A.x, z: A.z - 0.78 }, { k: 'table', x: B.x, z: B.z }, { k: 'cauldron', x: C.x, z: C.z }, { k: 'bench', x: B.x, z: B.z + 0.78 }, { k: 'bench', x: B.x, z: B.z - 0.78 }],
    rounds: [
      { id: 'alewife', label: 'Stirring the mash', t: [{ at: 0, x: M.x, z: M.z + 0.86, y: PI, a: 'work_stir', s: 26, m: 'ladle' }, jug(5), serve(1, A, 'Serving the tables'), jug(5), serve(4, B, 'Serving the tables')] },
      { id: 'cook', label: 'Cooking', t: [pot, serve(4, B, 'Serving the pottage'), { ...pot, s: 14 }, serve(1, A, 'Serving the pottage')] },
      { id: 'helper', label: 'Stirring the mash', t: [{ at: 0, x: M.x - 0.86, z: M.z, y: PI / 2, a: 'work_stir', s: 22, m: 'ladle' }] },
    ],
    seats: [sit(2, A, -0.4, 0.78), sit(3, A, 0.4, -0.78), sit(6, B, 0.4, 0.78), sit(7, B, -0.4, -0.78), sit(2, A, 0.4, 0.78), sit(3, A, -0.4, -0.78), sit(6, B, -0.4, 0.78), sit(7, B, 0.4, -0.78)],
  };
}

/** Where there is no yard: two pells at the end of the house and room for two pairs. */
function drillGround(hw: number, hd: number): Layout {
  const x = hw + 2.6, z = hd - 1.2;
  const pell = (px: number, id: string, off?: HeldItem): R => ({ id, label: 'Sword practice at the pell', t: [{ at: px === x ? 0 : 1, x: px, z: z + 1.12, y: PI, a: 'attack_slash', s: 26, m: 'sword', o: off, b: 'pell' }] });
  return {
    props: [{ k: 'pell', x, z }, { k: 'pell', x: x + 2.1, z }],
    rounds: [
      pell(x, 'pell0'), pell(x + 2.1, 'pell1', 'shield_round'),
      { id: 'spara', label: 'Sword practice, man to man', t: [{ at: 0, x: x + 1, z: z + 3.0, y: 0, a: 'attack_slash', s: 30, m: 'sword', o: 'shield_round', b: 'spar0' }] },
      { id: 'sparb', label: 'Sword practice, man to man', t: [{ at: 0, x: x + 1, z: z + 4.64, y: PI, a: 'attack_slash', s: 30, m: 'sword', o: 'shield_round', b: 'spar1' }] },
    ],
  };
}

/** Masons at a church: their bankers stand along its side, out of the way of the door. */
function masons(hw: number): Layout {
  const x = hw + 1.7;
  const at = (z: number, i: number): T => ({ at: i, x: x + 0.72, z, y: -PI / 2, a: 'work_hammer', s: 24, m: 'hammer', o: 'chisel', fx: 'stone' });
  return { props: [{ k: 'stone_banker', x, z: 1.2, r: PI / 2 }, { k: 'stone_banker', x, z: -1.6, r: PI / 2 }], rounds: [
    { id: 'mason', label: 'Dressing stone', t: [at(1.2, 0)] }, { id: 'mason2', label: 'Dressing stone', t: [at(-1.6, 1)] },
  ] };
}

/** Craftsmen who work at their own door, by their trade: what stands there and how they use it. */
type HomeCraft = 'cobbler' | 'saddler' | 'tailor' | 'potter' | 'chandler';
const HOME_CRAFT: Record<HomeCraft, (hw: number, hd: number) => Layout> = {
  cobbler: bench('Mending shoes', 'work_hammer', 'hammer'),
  saddler: bench('Stitching a saddle', 'work_hammer', 'hammer'),
  tailor: bench('Cutting cloth', 'work_knead', 'none'),
  potter: (hw, hd) => { const P = { x: hw - 0.9, z: hd + 1.5 }; return { props: [{ k: 'potters_wheel', x: P.x, z: P.z }], rounds: [{ id: 'potter', label: 'Throwing a pot', t: [{ at: 0, x: P.x, z: P.z + 0.6, y: PI, a: 'work_knead', s: 28 }] }] }; },
  chandler: (hw, hd) => { const P = { x: hw - 1.6, z: hd + 1.4 }; return { props: [{ k: 'candle_vat', x: P.x, z: P.z }], rounds: [{ id: 'chandler', label: 'Dipping candles', t: [{ at: 0, x: P.x, z: P.z + 0.7, y: PI, a: 'work_stir', s: 26, m: 'ladle' }] }] }; },
};
function bench(label: string, a: AnimState, m: HeldItem): (hw: number, hd: number) => Layout {
  return (hw, hd) => { const P = { x: hw - 0.9, z: hd + 1.3 }; return { props: [{ k: 'work_bench', x: P.x, z: P.z }], rounds: [{ id: 'craft', label, t: [{ at: 0, x: P.x, z: P.z + 0.62, y: PI, a, s: 28, m }] }] }; };
}

/** How much room a thing takes (radius, m), for the test of the ground. */
const ROOM: Record<string, number> = { forge_hearth: 1.0, hewn_beam: 1.3, saw_horse: 0.9, wheel_work: 0.8, loom: 0.9, tan_vat: 0.8, mould_bench: 0.9 };

const isHomeCraft = (career: string): career is HomeCraft => career in HOME_CRAFT;

// ---------------------------------------------------------------------------------------------

/** The order places to train are looked for in (the lord's seats as agents/places.ts has them). */
const DRILL_KINDS: readonly BuildingKind[] = ['training_yard', 'barracks', 'manor_house', 'palace', 'keep_stone', 'motte', 'great_hall'];

export class WorkYards {
  private readonly cache = new Map<string, Yard | null>();
  private readonly lanes = new Map<number, Lane | null>();
  private rev = -1;

  constructor(private readonly world: WorldModel, private readonly state: GameState) {}

  private fresh(): void {
    if (this.rev === this.state.buildingRevision) return;
    this.rev = this.state.buildingRevision;
    this.cache.clear(); this.lanes.clear();
  }

  /** The yard of a workshop, a drill ground or (with the trade given) a craftsman's home; null when it has none or there is no room for it. */
  of(b: BuildingState, craft?: string): Yard | null {
    this.fresh();
    const key = craft && isHomeCraft(craft) ? `${b.id}:${craft}` : `${b.id}`;
    let y = this.cache.get(key);
    if (y === undefined) { y = this.lay(b, craft && isHomeCraft(craft) ? HOME_CRAFT[craft] : LAYOUTS[b.kind]); this.cache.set(key, y); }
    return y;
  }

  /** Is this spot open ground: not in or against another building, not in the street, not in water? */
  clear(x: number, z: number, r: number, b: { id: number; settlement: number }, street = true): boolean {
    const g = this.world.groundAt(x, z);
    if (street && (g === Ground.Road || g === Ground.Field)) return false;
    if (this.world.waterSurfaceAt(x, z) !== null) return false;
    for (const o of this.state.buildingsAt.get(b.settlement) ?? []) {
      const def = BUILDINGS[o.kind];
      const dx = x - o.x, dz = z - o.z;
      const reach = (def.w + def.d) / 2 + r;
      if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
      if (o.id === b.id) continue;
      const c = Math.cos(o.rot), s = Math.sin(o.rot);
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) < def.w / 2 + r && Math.abs(lz) < def.d / 2 + r) return false;
    }
    return true;
  }

  private lay(b: BuildingState, make: ((hw: number, hd: number) => Layout) | undefined): Yard | null {
    if (!make || b.construction < 1 || b.damage > 0.6) return null;
    const def = BUILDINGS[b.kind];
    const L = make(def.w / 2, def.d / 2);
    const c = Math.cos(b.rot), s = Math.sin(b.rot);
    const wx = (lx: number, lz: number): number => b.x + lx * c + lz * s;
    const wz = (lx: number, lz: number): number => b.z - lx * s + lz * c;
    const props: YardProp[] = [];
    const stands: boolean[] = [];
    for (const p of L.props) {
      const x = wx(p.x, p.z), z = wz(p.x, p.z);
      const ok = (p.lv ?? 1) <= b.level && (p.sure || this.clear(x, z, ROOM[p.k] ?? 0.55, b));
      stands.push(ok);
      if (ok) props.push({ kind: p.k, x, z, rot: b.rot + (p.r ?? 0), count: p.n ?? 1 });
    }
    const stopOf = (t: T): YardStop => ({
      x: wx(t.x, t.z), z: wz(t.x, t.z), yaw: b.rot + t.y, anim: t.a, main: t.m ?? 'none', off: t.o ?? 'none', carry: t.c ?? 'none', seconds: t.s,
      ...(t.fx ? { fx: t.fx } : {}), ...(t.b ? { bout: t.b } : {}), ...(t.l ? { label: t.l } : {}), ...(t.seat ? { seat: t.seat } : {}), ...(t.say ? { say: t.say } : {}),
    });
    const rounds: YardRound[] = [];
    let counter: YardCounter | null = null;
    for (const r of L.rounds) {
      const stops: YardStop[] = [];
      let seconds = 0;
      for (const [k, t] of r.t.entries()) {
        if (L.counter && L.counter.round === r.id && L.counter.stop === k) counter = { stand: stopOf(L.counter.at), total: 0, at: seconds, main: L.counter.main ?? 'none', carry: L.counter.carry ?? 'none', what: L.counter.what };
        // a stop at a thing there was no room for keeps its time on the clock (the others wait for nobody), spent at the stop before
        const here = t.at < 0 || stands[t.at];
        if (!here) { const last = stops[stops.length - 1]; if (last) { last.seconds += t.s; seconds += t.s; } continue; }
        stops.push(stopOf(t));
        seconds += t.s;
      }
      if (counter && L.counter?.round === r.id) counter.total = seconds;
      if (stops.length > 0) rounds.push({ id: r.id, label: r.label, stops, seconds });
    }
    const seats = (L.seats ?? []).filter((t) => t.at < 0 || stands[t.at]).map(stopOf);
    return rounds.length > 0 || props.length > 0 && L.rounds.length === 0 ? { building: b.id, props, rounds, seats, counter } : null;
  }

  /** Where the men of a place train: its yard, else before the barracks, else by the lord's seat (null: nowhere). */
  drillSite(settlement: number): BuildingState | null {
    const list = this.state.buildingsAt.get(settlement) ?? [];
    for (const kind of DRILL_KINDS) for (const b of list) if (b.kind === kind && b.construction >= 1 && b.damage < 0.7) return b;
    return null;
  }

  /** A pell and room for a pair on the edge of the green, for a place with nowhere set aside to train (null: no room for it). */
  green(settlement: number): Yard | null {
    this.fresh();
    const key = `green:${settlement}`;
    let y = this.cache.get(key);
    if (y !== undefined) return y;
    y = null;
    const s = this.world.settlements[settlement];
    if (s) {
      search: for (const R of [14, 20, 27, 35, 45]) for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2 + settlement;
        const x = s.x + Math.cos(a) * R, z = s.z + Math.sin(a) * R;
        if (!this.clear(x, z, 5.2, { id: -1, settlement })) continue;
        // (the layout is the drill ground's, laid from a building of no size)
        y = this.lay({ id: -1 - settlement, kind: 'stocks', settlement, x, z, rot: a + Math.PI / 2, level: 1, damage: 0, construction: 1 } as unknown as BuildingState, () => drillGround(0, 0));
        break search;
      }
    }
    this.cache.set(key, y);
    return y;
  }

  /** A straight run of open ground for riders near a building (a quintain beside its middle), or null. */
  lane(b: BuildingState): Lane | null {
    this.fresh();
    let l = this.lanes.get(b.id);
    if (l === undefined) { l = this.findLane(b); this.lanes.set(b.id, l); }
    return l;
  }

  private findLane(b: BuildingState): Lane | null {
    const HALF = 21;
    for (const dist of [22, 32, 44, 58]) for (let k = 0; k < 8; k++) {
      const a = b.rot + (k * Math.PI) / 4;
      const cx = b.x + Math.sin(a) * dist, cz = b.z + Math.cos(a) * dist;
      for (const turn of [Math.PI / 2, 0]) {
        const yaw = a + turn, sx = Math.sin(yaw), sz = Math.cos(yaw);
        let ok = true, lo = Infinity, hi = -Infinity;
        for (let u = -HALF; u <= HALF && ok; u += 3) for (const v of [-1.6, 1.2]) {
          const x = cx + sx * u + sz * v, z = cz + sz * u - sx * v;
          if (!this.clear(x, z, 1.0, { id: -1, settlement: b.settlement }) || this.world.forestAt(x, z) > 0.25) { ok = false; break; }
          const h = this.world.heightAt(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h);
        }
        if (!ok || hi - lo > 2.6) continue;
        return { x0: cx - sx * HALF, z0: cz - sz * HALF, x1: cx + sx * HALF, z1: cz + sz * HALF, qx: cx + sz * 1.15, qz: cz - sx * 1.15, yaw };
      }
    }
    return null;
  }
}

const yards = new WeakMap<GameState, WorkYards>();
/** The yards of a game (one shared reading of them for the prop feed and the schedule). */
export function workYards(world: WorldModel, state: GameState): WorkYards {
  let y = yards.get(state);
  if (!y) { y = new WorkYards(world, state); yards.set(state, y); }
  return y;
}

/** Which stop of a round it is at `t` seconds on the yard's clock, and how far into it. */
export function stopAt(stops: readonly YardStop[], total: number, t: number, out: { index: number; into: number }): { index: number; into: number } {
  let u = total > 0 ? ((t % total) + total) % total : 0;
  for (let i = 0; i < stops.length; i++) {
    if (u < stops[i].seconds) { out.index = i; out.into = u; return out; }
    u -= stops[i].seconds;
  }
  out.index = stops.length - 1; out.into = 0;
  return out;
}
