// Ten tasks in irons (docs/INTERIORS.md §Ten tasks). A man who swears himself out of a cell is not given his sword back at the foot of the
// stair. He gave his word with a key turned behind him, and nobody thinks much of it: so he works. In rags, in irons, with one of the
// lord's men at his back, at whatever a place needs doing, until he has done ten things and none of them twice. Then the irons come off, he
// has his arms again, and is the lord's man (turncoat.ts), which is when his old lord hears of it.
// He may tire of it: the man at his back can be fought with bare hands, and then he is free, and his arms are still in the castle.
// And now and then a lord who sees nothing much in him finds another use: a city he would like to be friends with is owed a present, and is
// sent a carriage with a warrior on it. There he is given a sword, and another lord.
//
// Sim only. The places to work at come out of the world as it is (a stable, a strip, the ditch under the wall); what is touched there goes
// through below.ts, which already tells the zone what lies about.
import type { BuildingKind } from '../../content/types';
import { hash01 } from '../../core/math';
import type { AnimState, CarryLook, HeldItem, WorldPropView } from '../../core/view';
import type { ActionOption, ActionOutcome } from '../actions';
import { fullName, type Person, type PersonId } from '../state';
import type { Meeting } from '../wilds/parties';
import type { WildThing } from '../wave3';
import type { Below } from './below';
import type { Kept } from './bound';
import { itemDef } from './catalog';
import { newWeapon } from './below';
import { turnCoat } from './turncoat';

export const TASKS = 10;
type Spot = { x: number; z: number; yaw: number };
interface Job { k: number; step: number; spots: Spot[]; props: Array<Spot & { kind: string }>; near: number }
export interface Bond {
  /** The castle he swore under and the building whose chest holds his arms; the place he works in; whose man he will be. */
  sid: number; bid: number; place: number; lord: PersonId;
  guard: PersonId; since: number; done: number; kept: Kept;
  /** The jobs of this bondage in their order; the one in hand. */
  order: number[]; job?: Job;
  /** Times he was told to come back; the irons are off his legs. */
  warned: number; light?: boolean;
  /** After so many tasks he is made a present of (0 = he is not), to which city, and how far that has got. */
  gift: number; to?: number; stage?: 'told' | 'road' | 'miles' | 'gate' | 'given' | 'done'; party?: number;
}

type Where = readonly BuildingKind[] | 'strip' | 'ditch' | 'road' | 'edge';
interface Def {
  title: string; hint: string;
  /** Where it is done, and (when something is carried) where to. */
  at: Where; to?: Where;
  act: string; put?: string; anim: AnimState; hand?: HeldItem; seconds: number; n: number;
  carry?: CarryLook; prop?: string; prop2?: string;
  /** What the man at his back has to say about it. */
  says: string; end: string;
}
const HALL: readonly BuildingKind[] = ['palace', 'keep_stone', 'great_hall', 'manor_house', 'guildhall', 'longhouse', 'townhouse', 'alehouse', 'cottage'];
export const JOBS: readonly Def[] = [
  { title: 'Carry water to the kitchen', hint: 'Two buckets from the well, to the kitchen door, twice over.', at: ['well'], to: HALL, act: 'Fill the buckets', put: 'Empty them into the butt', anim: 'work_lift', seconds: 2.6, n: 4, carry: 'bucket', prop: 'well_bucket', prop2: 'barrel', says: 'Full ones. I will look.', end: 'The cook looks into the butt, and does not find anything to say.' },
  { title: 'Fork out the stable', hint: 'The dung from the stalls, onto the heap.', at: ['stable', 'cowshed', 'barn', 'longhouse'], act: 'Fork the dung', anim: 'work_dig', hand: 'pitchfork', seconds: 4, n: 3, prop: 'dung_heap', says: 'It was worse in my day. We had to do it before breakfast.', end: 'You will smell of it until Sunday. The horses look pleased.' },
  { title: 'Split wood for the hall', hint: 'One log after another on the block.', at: ['great_hall', 'manor_house', 'alehouse', 'barracks', 'longhouse', 'bakehouse'], act: 'Split a log', anim: 'work_axe', hand: 'axe', seconds: 3.6, n: 4, prop: 'chop_block', says: 'Yes, it is an axe. And I am standing over here, with this.', end: 'A good heap. He takes the axe out of your hand himself, and counts his fingers.' },
  { title: 'Hoe the lord\'s strip', hint: 'Along the row, thistles and all.', at: 'strip', act: 'Hoe a stretch of the row', anim: 'work_hoe', hand: 'hoe', seconds: 4.2, n: 4, says: 'Mind the beans. They are worth more than you are.', end: 'The row is clean to the end, and your hands are not.' },
  { title: 'Scrub the steps of the hall', hint: 'On your knees, from the top one down.', at: HALL, act: 'Scrub', anim: 'kneel', seconds: 4, n: 3, prop: 'trough', says: 'That one. No, that one. There, where somebody was sick.', end: 'The steward walks up them in his boots before they are dry.' },
  { title: 'Carry sacks to the bakehouse', hint: 'From where the corn is kept, on your back, twice over.', at: ['granary', 'barn', 'tithe_barn', 'watermill', 'warehouse'], to: ['bakehouse', 'brewhouse', 'alehouse', 'great_hall', 'manor_house', 'cottage'], act: 'Shoulder a sack', put: 'Let it down', anim: 'work_lift', seconds: 2.4, n: 4, carry: 'sack', prop: 'sack_pile', prop2: 'sack_pile', says: 'If it bursts you will pick it up grain by grain.', end: 'The baker gives you the heel of a loaf when nobody is looking.' },
  { title: 'Break stones for the road', hint: 'Small enough to go through a ring.', at: 'road', act: 'Break stone', anim: 'work_pick', hand: 'pick', seconds: 4, n: 4, prop: 'stone_pile', says: 'Smaller. The lord\'s cart has no springs.', end: 'People you will never see again will drive over this, and not think of you.' },
  { title: 'Dig out the ditch', hint: 'Under the wall, where it has silted up.', at: 'ditch', act: 'Dig', anim: 'work_dig', hand: 'spade', seconds: 4.2, n: 4, prop: 'clay_heap', says: 'Deeper. It is there to keep people like you out.', end: 'You have made this castle a little harder to take. You try not to think about it.' },
  { title: 'Blow the smith\'s fire', hint: 'Up and down on the pole until he says enough.', at: ['smithy', 'bloomery', 'great_hall', 'alehouse'], act: 'Pump the bellows', anim: 'work_bellows', seconds: 4.4, n: 3, says: 'He made those that you are wearing. Say something nice about them.', end: 'The smith looks at your irons. "I would not have done the left one like that now," he says.' },
  { title: 'Carry stone for the mason', hint: 'From the heap to where he is building, twice over.', at: 'edge', to: ['chapel', 'church', 'tower', 'gatehouse', 'abbey_church', 'barracks'], act: 'Lift a stone', put: 'Set it down', anim: 'work_lift', seconds: 3, n: 4, carry: 'stone', prop: 'stone_pile', prop2: 'stone_banker', says: 'Bend your knees. I need you whole until Friday.', end: 'The mason taps it, and turns it round, and it fits.' },
  { title: 'Rake the hay together', hint: 'Into a heap, before it rains.', at: 'edge', act: 'Rake', anim: 'work_rake', hand: 'rake', seconds: 4, n: 3, prop: 'haystack', says: 'Smell that. I grew up on that. Go on, go on.', end: 'It does not rain.' },
  { title: 'Feed the pigs', hint: 'Swill in the trough, and stand back.', at: ['pigsty', 'henhouse', 'cowshed', 'barn', 'cottage'], act: 'Tip out the swill', anim: 'work_sow', seconds: 3, n: 3, prop: 'trough', says: 'They eat better than the guard. I have said so upstairs.', end: 'One of them takes a liking to you and has to be held back.' },
  { title: 'Stir the great pot', hint: 'Do not stop, and do not taste it.', at: ['great_hall', 'manor_house', 'alehouse', 'tavern', 'bakehouse', 'longhouse'], act: 'Stir', anim: 'work_stir', seconds: 4.4, n: 3, prop: 'cauldron', says: 'I saw that. Put the spoon back.', end: 'You tasted it. It was the best thing that has happened to you this month.' },
  { title: 'Saw planks for the bridge', hint: 'At the bottom end of the saw, where the dust falls.', at: ['carpenter', 'warehouse', 'barn', 'gatehouse'], act: 'Saw', anim: 'work_saw', hand: 'saw', seconds: 4.4, n: 3, prop: 'saw_horse', says: 'Straight. If the cart goes through, you will be under it.', end: 'Your eyes are full of dust, and the plank is straight.' },
];

const CHAT = [
  'I had a farm, you know.', 'You walk like a man who used to have a horse.', 'If you run I have to run, and I have just eaten.', 'My wife says I should bring you home and have you mend the roof.',
  'What did you do, before? No. Do not tell me.', 'There is worse work than this. There is mine.', 'Keep on like that and he may forget to hang you.', 'It is going to rain. My shoulder says so.',
];
const STRAY = ['Where do you think you are going?', 'That is not the way. Turn round.', 'I will say this once more, and then I will not say it.'];
/** A little farther than the work this many metres, and he is told of it. */
const LEASH = 38;
/** Work farther from the lord's house than this is only given out when there is nothing nearer (m). */
const NEAR = 170;

export class Bondage {
  private asked: 'gift' | 'given' | 'free' | null = null;
  private line = '';
  private t = 0;
  private far = 0;
  private hush = 0;
  private chat = 40;
  private gone = 0;
  private fight = false;
  private ver = 0;

  constructor(private readonly W: Below) {}

  private get H() { return this.W.H; }
  private get sim() { return this.W.sim; }
  get rec(): Bond | undefined { return this.H.data()?.bond; }
  private get zone() { return this.W.zone; }
  private person(id: PersonId): Person | undefined { return this.W.person(id); }
  private placeName(sid: number): string { return this.sim.world.settlements[sid]?.name ?? 'the place'; }
  private lordName(id: PersonId): string { const p = this.person(id); return p ? fullName(p) : 'the lord'; }

  // ---- the oath, and out into the light ----

  /** Out of the cell and to work. `kept`: what is in the chest; `done`: what he had done before, had he been sent back. */
  begin(sid: number, bid: number, lord: PersonId, kept: Kept): void {
    const d = this.H.data(), me = this.H.me(), w = this.sim.world, s = w.settlements[sid];
    if (!d || !me || !s) return;
    const place = this.placeFor(sid), had = d.bonded && d.bonded.lord === lord ? d.bonded : undefined, seed = Math.floor(this.H.day * 8) + sid * 31;
    const order = had?.order ?? [];
    const to = this.cityFor(place, lord);
    d.bond = { sid, bid, place, lord, guard: 0, since: this.H.day, done: had?.done ?? 0, kept, order, warned: 0, gift: had?.gift ?? (to >= 0 && hash01(seed, 9, 73) < 0.5 ? 4 + Math.floor(hash01(seed, 10, 73) * 4) : 0), ...(to >= 0 ? { to } : {}) };
    if (d.bond.gift && d.bond.done >= d.bond.gift) d.bond.gift = d.bond.done + 1;
    delete d.bonded;
    me.flags.cell = true; me.flags.chained = true; if (d.bond.done < 5) me.flags.fettered = true; else d.bond.light = true;
    this.sim.state.touch(me);
    const P = this.W.player, Z = this.zone;
    if (P && Z) {
      const q = this.middle(d.bond), door = Z.nav.doorOf(q.id), yaw = door?.yaw ?? 0, o = { x: door ? door.x + Math.sin(yaw) * 5 : q.x + 6, z: door ? door.z + Math.cos(yaw) * 5 : q.z + 6 };
      if (!Z.nav.walkable(o.x, o.z)) Z.nav.nearestWalkable(o.x, o.z, 20, o);
      P.placeAt(o.x, o.z, yaw);
    }
    this.t = 0; this.far = 0; this.chat = 40; this.fight = false; this.asked = null;
    if (Z && !d.bond.order.length) this.sort(d.bond);
    this.escort();
    this.H.notify('quest', `They strike irons on you, and give you back nothing. ${this.lordName(lord)} wants ten things done first${place !== sid ? `, down at ${this.placeName(place)}` : ''}, and there will be a man at your back while you do them.`);
    this.H.touch();
    this.sim.requestSave?.('bondage');
  }
  /** A castle on its rock has no strips and no pigs: he works in the lord's place below it. */
  private placeFor(sid: number): number {
    const w = this.sim.world, s = w.settlements[sid];
    if (s.kind !== 'castle') return sid;
    const lord = this.H.lordOf(sid);
    let best = sid, bd = 1600;
    for (const q of w.settlements) { const dd = Math.hypot(q.x - s.x, q.z - s.z); if (q.id !== sid && q.kind !== 'castle' && dd < bd && this.H.lordOf(q.id) === lord) { bd = dd; best = q.id; } }
    return best;
  }
  /** What his work lies round about: the lord's own house in the place, or the middle of it. */
  private middle(r: Bond): { id: number; x: number; z: number } {
    const s = this.sim.world.settlements[r.place], list = this.sim.state.buildingsAt.get(r.place) ?? [];
    for (const k of HALL.slice(0, 4)) { const b = list.find((q) => q.kind === k && q.construction >= 1); if (b) return b; }
    return { id: -1, x: s.x, z: s.z };
  }
  /** Of all there is to do, ten things in an order of their own, and those near the lord's house first: a great city has its fields a long way off. */
  private sort(r: Bond): void {
    const m = this.middle(r), seed = Math.floor(r.since * 8) + r.sid * 31;
    r.order = JOBS.map((D, i) => { const a = this.spot(r.place, D.at, m, i * 7 + 1); return { i, far: Math.hypot(a.x - m.x, a.z - m.z) > NEAR ? 1 : 0, h: hash01(seed, i, 71) }; }).sort((a, b) => a.far - b.far || a.h - b.h).slice(0, TASKS).map((q) => q.i);
  }
  /** The city a present would be sent to: the nearest that is another's (and not his own old lord's). */
  private cityFor(place: number, lord: PersonId): number {
    const w = this.sim.world, s = w.settlements[place], d = this.H.data()!;
    let best = -1, bd = Infinity;
    for (const q of w.settlements) {
      if (q.kind !== 'city' || q.id === place) continue;
      const l = this.H.lordOf(q.id), p = l ? this.person(l) : undefined;
      if (!p || l === lord || l === d.liege || l === d.person || d.foes.includes(l)) continue;
      const dd = Math.hypot(q.x - s.x, q.z - s.z);
      if (dd < bd) { bd = dd; best = q.id; }
    }
    return best;
  }

  // ---- the man at his back ----

  private escort(): void {
    const r = this.rec, Z = this.zone, b = this.W.body(), me = this.H.me();
    if (!r || !Z || !b || !me || Z.below) return;
    let g = this.person(r.guard);
    if (!g || g.health.hp < 0.2) { g = this.W.make(r.sid, 'man_at_arms', Math.max(1, Math.min(this.H.data()!.level + 1, this.H.levelAt(b.x, b.z))), 3); g.inventory.spear = 1; r.guard = g.id; }
    if (Z.agent(g.id)) return;
    const o = { x: b.x - Math.sin(b.yaw) * 2.6, z: b.z - Math.cos(b.yaw) * 2.6 };
    if (!Z.nav.walkable(o.x, o.z)) Z.nav.nearestWalkable(b.x, b.z, 8, o);
    Z.summon(g.id, o.x, o.z, b.yaw, { main: 'spear', off: 'none' });
    Z.command(g.id, { kind: 'follow', leader: me.id, distance: 2.8 });
  }
  private say(text: string, s = 4): void { const r = this.rec; if (r && this.zone?.agent(r.guard)) this.zone.say(r.guard, text, s); }

  // ---- the work ----

  private front(sid: number, kinds: readonly BuildingKind[], from: { x: number; z: number }): Spot | null {
    const list = this.sim.state.buildingsAt.get(sid) ?? [], Z = this.zone!, o = { x: 0, z: 0 };
    for (const k of kinds) {
      const c = list.filter((b) => b.kind === k && b.construction >= 1).sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z));
      for (const b of c.slice(0, 3)) {
        const q = Z.nav.doorOf(b.id), yaw = q?.yaw ?? 0, x = q ? q.x + Math.sin(yaw) * 2 + Math.cos(yaw) * 1.6 : b.x + 2.2, z = q ? q.z + Math.cos(yaw) * 2 - Math.sin(yaw) * 1.6 : b.z + 2.2;
        o.x = x; o.z = z;
        if ((Z.nav.walkable(x, z) || Z.nav.nearestWalkable(x, z, 5, o)) && this.sim.world.waterSurfaceAt(o.x, o.z) === null) return { x: o.x, z: o.z, yaw: Math.atan2((q?.x ?? b.x) - o.x, (q?.z ?? b.z) - o.z) };
      }
    }
    return null;
  }
  private spot(sid: number, w: Where, from: { x: number; z: number }, salt: number): Spot {
    const s = this.sim.world.settlements[sid], Z = this.zone!;
    const clear = (x: number, z: number, r: number): Spot | null => { const o = { x, z }; return (Z.nav.walkable(x, z) || Z.nav.nearestWalkable(x, z, r, o)) && this.sim.world.waterSurfaceAt(o.x, o.z) === null ? { ...o, yaw: hash01(salt, sid, 5) * 6.28 } : null; };
    let at: Spot | null = null;
    if (w === 'strip') {
      let bd = Infinity;
      for (const id of s.strips) { const t = this.sim.world.strips[id]; if (!t) continue; const x = t.poly.reduce((q, p) => q + p.x, 0) / t.poly.length, z = t.poly.reduce((q, p) => q + p.z, 0) / t.poly.length, dd = Math.hypot(x - from.x, z - from.z); if (dd < bd) { const c = clear(x, z, 4); if (c) { bd = dd; at = c; const a = t.poly[0], b = t.poly[1], e = t.poly[2]; at.yaw = Math.hypot(a.x - b.x, a.z - b.z) > Math.hypot(b.x - e.x, b.z - e.z) ? Math.atan2(b.x - a.x, b.z - a.z) : Math.atan2(e.x - b.x, e.z - b.z); } } }
    } else if (w === 'ditch' && s.walls?.length) {
      const n = s.walls.length;
      let bd = Infinity;
      for (let i = 0; i < n; i++) {
        const a = s.walls[i], b = s.walls[(i + 1) % n], mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, l = Math.hypot(mx - s.x, mz - s.z) || 1, dd = Math.hypot(mx - from.x, mz - from.z);
        if (dd >= bd || (s.gates ?? []).some((g) => Math.hypot(g.x - mx, g.z - mz) < 14)) continue;
        const c = clear(mx + ((mx - s.x) / l) * 7, mz + ((mz - s.z) / l) * 7, 3);
        if (c) { bd = dd; at = { ...c, yaw: Math.atan2(s.x - mx, s.z - mz) }; }
      }
    } else if (w === 'road' && s.gates?.length) {
      const g = [...s.gates].sort((a, b) => Math.hypot(a.x - from.x, a.z - from.z) - Math.hypot(b.x - from.x, b.z - from.z))[0], l = Math.hypot(g.x - s.x, g.z - s.z) || 1;
      at = clear(g.x + ((g.x - s.x) / l) * 22 + ((g.z - s.z) / l) * 5, g.z + ((g.z - s.z) / l) * 22 - ((g.x - s.x) / l) * 5, 8);
    } else if (typeof w !== 'string') at = this.front(sid, w, from);
    // (nothing of the kind stands here: some open corner of the place will do)
    for (let k = 0; k < 24 && !at; k++) { const a = hash01(salt, sid, 7) * 6.28 + k * 0.9, rr = Math.min(s.radius * 0.3, 40) + 3 * k; at = clear(from.x + Math.sin(a) * rr, from.z + Math.cos(a) * rr, 6); }
    return at ?? { x: s.x, z: s.z, yaw: 0 };
  }
  /** The next thing to be done, laid out in the place as it is. */
  private lay(): void {
    const r = this.rec, b = this.W.body(), Z = this.zone;
    if (r && !r.order.length && Z && !Z.below) this.sort(r);
    if (!r || r.job || !b || !Z || Z.below || r.done >= TASKS) return;
    const k = r.order[r.done % r.order.length], D = JOBS[k], a = this.spot(r.place, D.at, this.middle(r), k * 7 + 1), spots: Spot[] = [], props: Job['props'] = [];
    const beside = (s: Spot, kind: string): void => { const far = kind === 'haystack' ? 2.7 : kind === 'dung_heap' || kind === 'clay_heap' ? 1.5 : 1.05; props.push({ x: s.x + Math.sin(s.yaw) * far, z: s.z + Math.cos(s.yaw) * far, yaw: s.yaw, kind }); };
    if (D.to) {
      const c = this.spot(r.place, D.to, a, k * 7 + 2);
      for (let i = 0; i < D.n; i++) spots.push(i % 2 ? c : a);
      if (D.prop) beside(a, D.prop); if (D.prop2) beside(c, D.prop2);
    } else {
      const along = D.at === 'strip' ? 3.2 : 0;
      for (let i = 0; i < D.n; i++) { const o = { x: a.x + Math.sin(a.yaw) * along * i, z: a.z + Math.cos(a.yaw) * along * i }; if (along && !Z.nav.walkable(o.x, o.z)) Z.nav.nearestWalkable(o.x, o.z, 3, o); spots.push({ ...o, yaw: a.yaw }); }
      if (D.prop) beside(a, D.prop);
    }
    r.job = { k, step: 0, spots, props, near: Math.hypot(spots[0].x - b.x, spots[0].z - b.z) };
    r.warned = 0; this.far = 0; this.ver++;
    this.H.touch();
  }

  /** What he has on his back between one end and the other. */
  bearing(): CarryLook | undefined { const j = this.rec?.job; return j && JOBS[j.k].carry && j.step % 2 ? JOBS[j.k].carry : undefined; }

  near(x: number, z: number, range: number, id0: number, out: WildThing[]): void {
    const j = this.rec?.job, s = j?.spots[j.step];
    if (!j || !s || this.rec!.stage || Math.hypot(s.x - x, s.z - z) > range + 0.8) return;
    out.push({ id: id0 + j.step, x: s.x, z: s.z, label: JOBS[j.k].title, kind: 'below', first: true });
  }
  onThing(opt: (o: Partial<ActionOption> & Pick<ActionOption, 'id' | 'label'>) => void): void {
    const j = this.rec?.job;
    if (!j) return;
    const D = JOBS[j.k], put = !!D.put && j.step % 2 === 1;
    opt({ id: 'bond.work', label: put ? D.put! : D.act, category: 'work', seconds: put ? 1.6 : D.seconds, anim: put ? 'work_lift' : D.anim, ...(D.hand && !put ? { mainHand: D.hand } : {}), ...(D.carry && put ? { carry: D.carry } : {}), range: 3, priority: 99, preview: `${j.step + 1} of ${D.n}` });
  }
  onPerson(id: PersonId, opt: (o: Partial<ActionOption> & Pick<ActionOption, 'id' | 'label'>) => void): boolean {
    const r = this.rec;
    if (!r || id !== r.guard || r.stage || this.W.fighting()) return false;
    opt({ id: 'bond.talk', label: 'Ask how long this goes on', category: 'talk', range: 4, priority: 80 });
    opt({ id: 'bond.fight', label: 'Go for him with your bare hands', category: 'combat', range: 3, priority: 20, preview: 'Win, and you are free, without your arms. Lose, and it is the cell again' });
    return true;
  }
  complete(o: ActionOption): ActionOutcome | null {
    const r = this.rec, j = r?.job;
    if (!r) return null;
    if (o.id === 'bond.talk') { this.say(r.done >= 7 ? 'Not long now. I shall be sorry. You are the best one I have had.' : `${TASKS - r.done} more, if he can count, and he can.`); return { ok: true, message: `${r.done} of ${TASKS} done.` }; }
    if (o.id === 'bond.fight') {
      const C = this.W.combat, b = this.W.body(), me = this.H.me();
      if (!C || !b || !me) return { ok: false };
      this.say('Oh, you fool.', 3);
      C.engage([{ faction: 'player', people: [me.id] }, { faction: 'keepers', people: [r.guard] }], { at: { x: b.x, z: b.z }, reason: 'below', yieldAllowed: false });
      this.fight = true;
      return { ok: true };
    }
    if (o.id !== 'bond.work' || !j) return null;
    const D = JOBS[j.k];
    j.step++; this.ver++;
    if (j.step === 1) this.say(D.says, 5);
    this.H.touch();
    if (j.step < D.n) return { ok: true, message: D.to ? (j.step % 2 ? 'Now where it is wanted.' : 'And again.') : undefined };
    r.done++; delete r.job;
    this.H.gainXp(14 + 3 * this.H.data()!.level, 'work in irons');
    this.after(r);
    return { ok: true, message: `${D.end} That makes ${r.done}.` };
  }
  /** Small things that happen to a man who works. */
  private after(r: Bond): void {
    const me = this.H.me()!;
    if (r.done === 2) { me.needs.hunger = Math.min(1, me.needs.hunger + 0.35); this.H.notify('info', 'A kitchen girl puts a piece of cheese into your hand as she goes by, and does not look round.'); }
    if (r.done === 5) { r.light = true; delete me.flags.fettered; this.H.notify('gain', 'He looks up and down the lane, bends down, and knocks the irons off your ankles. "They slow me down as well," he says. You can run again.'); }
    if (r.done === 7) this.H.notify('info', `${this.lordName(r.lord)} rides past, and stops. "Is that one still alive?" he says, and rides on.`);
    this.sim.state.touch(me);
    if (r.gift && r.done >= r.gift && r.to !== undefined && !r.stage) { r.stage = 'told'; this.t = 0; }
    else if (r.done >= TASKS) { r.stage = 'done'; this.t = 0; }
    this.sim.requestSave?.('bondage');
  }

  // ---- the step ----

  step(dt: number): void {
    const r = this.rec, b = this.W.body(), Z = this.zone, me = this.H.me();
    if (!r || !b || !Z || !me || Z.below || this.sim.clock.skip) return;
    this.t += dt;
    if (!me.flags.chained) { me.flags.chained = true; me.flags.cell = true; if (!r.light) me.flags.fettered = true; this.sim.state.touch(me); }
    if (r.stage && r.stage !== 'done') { this.present(r, dt); return; }
    if (this.W.fighting()) { if (this.W.fighting(r.guard)) this.fight = true; return; }
    const g = this.person(r.guard);
    if (this.fight) { this.fight = false; if (!g || g.health.hp <= 0.12 || !Z.agent(r.guard)) { this.loose('You stand over him with your hands shaking. Then you take the key off his belt and do your ankles, and your wrists.'); return; } }
    if (r.stage === 'done') { if (this.t > 2 && !this.asked) { this.asked = 'free'; this.W.ask(); } return; }
    this.escort();
    this.lay();
    const j = r.job, s = j?.spots[j.step];
    if (!s) return;
    this.hush -= dt; this.chat -= dt;
    // the way there he may take as he likes; the other way he may not
    const d = Math.hypot(s.x - b.x, s.z - b.z);
    j!.near = Math.min(j!.near, d);
    if (d > Math.max(j!.near, 12) + LEASH) {
      this.far += dt;
      if (this.far > 2.5 && this.hush <= 0) {
        this.far = 0; this.hush = 9; r.warned++;
        if (r.warned > STRAY.length) { this.back('ran'); return; }
        this.say(STRAY[r.warned - 1], 4);
        if (r.warned === STRAY.length) this.H.notify('danger', 'He has lowered his spear. One step more the wrong way and it is the cell again.');
      }
    } else { this.far = 0; if (this.chat <= 0) { this.chat = 50 + hash01(r.done, Math.floor(this.t), 3) * 40; this.say(CHAT[Math.floor(hash01(r.done, Math.floor(this.t), 11) * CHAT.length)], 5); } }
  }

  /** He ran and was fetched, or fell: behind the bars again, and what he had done is remembered. */
  back(why: 'ran' | 'beaten'): void {
    const d = this.H.data(), r = this.rec;
    if (!d || !r) return;
    this.end(r);
    d.bonded = { lord: r.lord, done: Math.max(0, r.done - 1), order: r.order, gift: r.gift };
    if (!this.W.recapture(r.sid, why, r.kept)) this.stash(r);
  }
  /** Free, by his own hands, in rags; his arms are where they were. */
  private loose(text: string): void {
    const d = this.H.data(), r = this.rec;
    if (!d || !r) return;
    this.end(r);
    this.stash(r);
    if (!d.foes.includes(r.lord)) d.foes.push(r.lord);
    this.sim.services.standing?.change(r.sid, -20, 'you broke your word and your irons');
    d.renown += 3;
    this.H.notify('quest', `${text} Your arms are still in the guardroom under ${this.placeName(r.sid)}. Go, before somebody comes to see how the work is getting on.`);
    this.H.touch();
    this.sim.requestSave?.('escaped');
  }
  private stash(r: Bond): void { const S = this.W.save()!; S.stash = { ...(S.stash ?? {}), [r.bid]: { sid: r.sid, day: this.H.day, owes: 0, kept: r.kept } }; }
  private end(r: Bond): void {
    const d = this.H.data()!, me = this.H.me()!, Z = this.zone;
    this.W.player?.restrain?.(null);
    if (r.guard) { const g = this.sim.state.persons.get(r.guard); Z?.dismiss(r.guard); if (g && !g.death && !this.W.fighting(r.guard)) this.sim.state.forgetPerson(g); }
    delete me.flags.chained; delete me.flags.fettered;
    this.sim.state.touch(me);
    delete d.bond;
    this.asked = null; this.ver++;
  }
  /** He fell while he was in irons: true when that is seen to. */
  fell(): boolean {
    const r = this.rec, me = this.H.me();
    if (!r || !me) return false;
    const f = this.W.combat?.fightOf?.(me.id) ?? 0;
    if (f) this.W.combat?.disperse?.(f);
    this.back('beaten');
    return true;
  }

  // ---- a present for a city ----

  private present(r: Bond, dt: number): void {
    void dt;
    const W = this.sim.services.wilds, P = this.W.player!, Z = this.zone!, to = this.sim.world.settlements[r.to ?? -1], b = this.W.body()!;
    if (!to) { delete r.stage; r.gift = 0; return; }
    const party = r.party ? W?.parties().find((p) => p.id === r.party) : undefined;
    switch (r.stage) {
      case 'told': if (this.t > 2.5 && !this.asked) { this.asked = 'gift'; this.line = `A clerk reads it off a list. "Item, for the city of ${to.name}, in token of friendship between us: two hounds, a barrel of eels, one warrior." He looks up. "That is you. My lord says you are strong, and that he cannot think what else to do with you."`; this.W.ask(); } break;
      case 'road':
        if (party) { this.seat(party.id); if (this.t > 34) this.miles(r, to); } else this.miles(r, to);
        break;
      case 'miles': {
        // the rest of the way has gone by under him: the city's gate, and the last of the road to it
        P.restrain?.(null);
        const g = to.gates?.length ? [...to.gates].sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z))[0] : to, l = Math.hypot(g.x - to.x, g.z - to.z) || 1, ux = (g.x - to.x) / l, uz = (g.z - to.z) / l;
        const at = (m: number): { x: number; z: number } => { const o = { x: g.x + ux * m, z: g.z + uz * m }; if (!Z.nav.walkable(o.x, o.z)) Z.nav.nearestWalkable(o.x, o.z, 30, o); return o; };
        const q = at(85);
        P.placeAt(q.x, q.z, Math.atan2(-ux, -uz));
        r.party = W?.raise?.('gift', { from: r.place, label: `The present of ${this.lordName(r.lord)}`, toward: { x: to.x, z: to.z } }) ?? 0;
        r.stage = 'gate'; this.t = 0; this.gone = Infinity;
        if (r.party) this.seat(r.party);
        this.H.notify('info', `${to.name}. The towers first, and then the smell, and then the noise.`);
        break;
      }
      case 'gate': {
        const d = Math.hypot(to.x - b.x, to.z - b.z), g = to.gates?.length ? Math.min(...to.gates.map((q) => Math.hypot(q.x - b.x, q.z - b.z))) : d - to.radius;
        if (party && g > 13 && d <= this.gone + 4 && this.t < 45) { this.gone = Math.min(this.gone, d); this.seat(party.id); return; }
        P.restrain?.(null);
        const o = { x: b.x + 2.4, z: b.z };
        if (!Z.nav.walkable(o.x, o.z)) Z.nav.nearestWalkable(b.x, b.z, 14, o);
        P.placeAt(o.x, o.z, Math.atan2(to.x - o.x, to.z - o.z));
        r.stage = 'given'; this.t = 0;
        break;
      }
      case 'given':
        if (this.t > 1.5 && !this.asked) {
          const l = this.H.lordOf(to.id);
          this.asked = 'given';
          this.line = `The captain of the gate reads the letter, and then reads you. "Two hounds. Eels. One warrior." He walks round you once. "The eels are dead." Then he sends a boy for the smith, and another to the armory. "${this.lordName(l)} is short of men who have been hit and got up again. Do you kneel, or do you want to go on being somebody's present?"`;
          this.W.ask();
        }
        break;
      default: break;
    }
  }
  private seated = 0;
  private seat(id: number): void {
    const P = this.W.player, W = this.sim.services.wilds;
    if (!P?.restrain || (this.seated === id && P.restraint?.()?.kind === 'carried')) return;
    this.seated = id;
    P.restrain({ kind: 'carried', reason: 'On the box of the carriage, beside the driver', at: () => W?.seatOn?.(id) ?? null });
  }
  private miles(r: Bond, to: { x: number; z: number; name: string }): void {
    const b = this.W.body()!, hours = Math.min(20, Math.max(1, Math.hypot(to.x - b.x, to.z - b.z) / 7000));
    r.stage = 'miles'; delete r.party; this.t = 0;
    this.sim.dispatch({ type: 'waitUntil', until: { until: this.H.day + hours / 24, test: () => false, label: `The road to ${to.name}` } });
  }

  meeting(): Meeting | null {
    const r = this.rec;
    if (!r || !this.asked) return null;
    if (this.asked === 'gift') return { key: 'gift', title: 'A present', who: `The clerk of ${this.lordName(r.lord)}`, icon: 'signpost', line: this.line, options: [
      { id: 'go', label: 'Climb up beside the driver', detail: `A carriage, to ${this.placeName(r.to ?? -1)}. Your own arms stay here, in the guardroom`, enabled: true, tone: 'primary' },
      { id: 'why', label: '"Am I worth more than the eels?"', detail: 'He looks at the list again', enabled: true },
    ] };
    if (this.asked === 'given') { const l = this.H.lordOf(r.to ?? -1); return { key: 'given', title: `The gate of ${this.placeName(r.to ?? -1)}`, who: 'The captain of the gate', icon: 'crown', line: this.line, options: [
      { id: 'kneel', label: `Kneel, and swear to ${this.lordName(l)}`, detail: 'Your irons off, arms, a coat, and a place on the wall', enabled: true, tone: 'primary' },
      { id: 'walk', label: '"I am nobody\'s present."', detail: 'He lets you walk away, in what you stand up in', enabled: true, tone: 'danger' },
    ] }; }
    return { key: 'free', title: 'Ten', who: this.lordName(r.lord), icon: 'crown', line: `"Ten. I had a wager that you would not get to six." ${this.lordName(r.lord)} nods, and the smith knocks out the pins. Somebody puts down a chest in front of you, and it is yours. "You gave me your word when you had no choice. Give it to me again now."`, options: [
      { id: 'rise', label: `Swear to ${this.lordName(r.lord)}`, detail: 'Your arms, your purse, and his roof. Your old lord will hear of it', enabled: true, tone: 'primary' },
      { id: 'walk', label: '"I have worked it off. We are quits."', detail: 'You go, with what is yours. He will not forget it', enabled: true, tone: 'danger' },
    ] };
  }
  answer(id: string): { ok: boolean; message: string } | null {
    const r = this.rec, d = this.H.data(), asked = this.asked, me = this.H.me();
    if (!r || !d || !me || !asked) return null;
    const standing = (sid: number, by: number, why: string): void => { this.sim.services.standing?.change(sid, by, why); };
    if (asked === 'gift') {
      if (id === 'why') { this.line = '"The eels are thirty coins," he says, having looked. "You are not down for anything." He waits. "It is a good carriage."'; this.H.touch(); return { ok: true, message: '' }; }
      this.asked = null;
      const to = this.sim.world.settlements[r.to ?? -1];
      const g = r.guard; r.guard = 0;
      if (g) { this.zone?.say(g, 'Well. Mind yourself. You were no trouble.', 5); this.zone?.command(g, { kind: 'resume' }); }
      r.party = this.sim.services.wilds?.raise?.('gift', { from: r.place, label: `The present of ${this.lordName(r.lord)}`, toward: { x: to.x, z: to.z } }) ?? 0;
      r.stage = 'road'; this.t = 0;
      if (r.party) this.seat(r.party);
      this.H.touch();
      return { ok: true, message: r.party ? 'Two hounds, a barrel, and you. The driver moves over.' : 'They hand you up beside the driver.' };
    }
    this.asked = null;
    if (asked === 'given') {
      const lord = this.H.lordOf(r.to ?? -1), to = r.to ?? -1;
      this.end(r); this.stash(r);
      delete me.flags.cell; this.sim.state.touch(me);
      if (id !== 'kneel') { standing(to, -4, 'you would not be given'); this.H.notify('quest', `They strike off the irons anyway: they are somebody else's. You are free, in ${this.placeName(to)}, with nothing. Your arms are under ${this.placeName(r.sid)}.`); this.H.touch(); return { ok: true, message: 'He shrugs. "Then mind the cart."' }; }
      const was = turnCoat(this.H, lord, standing);
      this.arm();
      if (was) this.H.notify('danger', `${was} will hear of it before the week is out. Watch the roads.`);
      this.H.notify('quest', `You are ${this.lordName(lord)}'s man, and ${this.placeName(d.home)} is your home. Your own arms are still under ${this.placeName(r.sid)}, if you should ever pass that way with a few friends.`);
      this.sim.requestSave?.('given');
      return { ok: true, message: 'The irons fall in the road, and nobody picks them up.' };
    }
    this.end(r);
    this.W.bound.give(r.kept, 0);
    if (id !== 'rise') { standing(r.sid, -8, 'you worked it off, and left'); this.H.notify('quest', 'You take up your sword, and your boots, and the road.'); this.H.touch(); return { ok: true, message: 'He looks at the sword on your hip, and lets you go.' }; }
    const was = turnCoat(this.H, r.lord, standing);
    if (was) this.H.notify('danger', `${was} will hear of it before the week is out. Watch the roads.`);
    this.H.notify('quest', `You are ${this.lordName(r.lord)}'s man, with your own sword at your side. The man who stood at your back buys you a drink.`);
    this.sim.requestSave?.('sworn');
    return { ok: true, message: 'This time nobody is holding a key.' };
  }
  /** Out of the city's armoury: something to hold, something to wear. */
  private arm(): void {
    const d = this.H.data()!, rng = this.sim.rng('hero.below'), level = d.level + 1, n = d.bag.length;
    newWeapon(this.H, rng, level);
    const w = d.bag[n];
    if (w) this.H.equip(w.uid);
    for (const id of d.cls === 'knight' ? ['knight_gambeson.2', 'knight_round_shield.1', 'knight_nasal_helm.1', 'knight_riding_boots.1'] : d.cls === 'archer' ? ['archer_quiver.1', 'archer_jack.1', 'archer_forest_boots.1'] : []) {
      if (!itemDef(id)) continue;
      const uid = this.H.addItem(id, d.level, 'From the city\'s armory');
      if (uid) this.H.equip(uid);
    }
    this.H.recompute();
  }

  // ---- for the eye ----

  props(id0: number, out: WorldPropView[]): void { const j = this.rec?.stage ? undefined : this.rec?.job; j?.props.forEach((p, i) => out.push({ id: id0 + i, kind: p.kind, x: p.x, z: p.z, rot: p.yaw, scale: 1 } as WorldPropView)); }
  version(): number { return this.ver; }
  /** What stands on the tracker. */
  card(): { key: string; title: string; why: string; reward?: string; steps: Array<{ text: string; hint?: string; done: boolean; progress?: number; goal?: number; target?: { kind: 'place'; id: number; x: number; z: number; label: string } }> } | null {
    const r = this.rec;
    if (!r) return null;
    const to = this.placeName(r.to ?? -1);
    if (r.stage && r.stage !== 'done') return { key: `gift:${r.to}`, title: 'A present for a city', why: `${this.lordName(r.lord)} has given you away.`, steps: [{ text: r.stage === 'given' ? `Hear what they want with you in ${to}` : `By carriage to ${to}`, done: false }] };
    const j = r.job, s = j?.spots[j.step], D = j ? JOBS[j.k] : undefined;
    return { key: `bond:${r.done}`, title: `In irons: ${r.done} of ${TASKS} done`, why: `You owe ${this.lordName(r.lord)} your life.`, reward: 'your arms, and his roof',
      steps: [{ text: D ? D.title : 'Wait', done: false, ...(D ? { hint: `${D.hint} Do not stray: he has a spear.`, progress: j!.step, goal: D.n } : {}), ...(s ? { target: { kind: 'place', id: -1, x: s.x, z: s.z, label: D!.title } } : {}) }] };
  }
}
