// What nobody can plan in a storm (docs/WAR.md §What happens at the walls). Every quarter of a minute or so something happens that the
// orders did not foresee, drawn from what the two sides can do just then:
//   a volley from the walls   the archers draw together. There is a breath of warning; those with shields get under them, the rest
//                             take their chance, and a sheaf of arrows comes down on the thick of the besiegers
//   a volley at the walls     the besiegers' archers answer: the men on the wall-walk duck behind the parapet and stop shooting
//   a sortie                  the gate is thrown open and the best of the garrison come out at the ram. They fight for a while and fall
//                             back; if enough of the besiegers are in the gateway by then, it cannot be shut again
//   stones from the gate      what the defenders have piled over the gate goes down on the ram and the men at it
//   the cauldron              oil, water or sand kept hot over the gate is tipped on those before it, and on the foot of a ladder: a breath
//                             to get out from under it, and those who do not are out of the fight. Oil lies on the ground and burns
//   the beam                  a log is rolled off the parapet down a ladder, and takes with it whoever is on the rungs
//   the mine                  sappers have dug under a length of stone wall and propped it; the props are fired, smoke comes out of the
//                             ground, those on it who have the wit get off it, and it comes down (as at Rochester in 1215)
// The rolls come from the combat stream: the same storm happens the same way twice.
import { clamp, dist } from '../core/math';
import type { Arena, Fight } from './arena';
import { R, S, type Fighter } from './fighter';
import type { SiegeScene, Work } from './scene';
import { applyBlow } from './strike';

export type SiegeEventKind = 'volley-out' | 'volley-in' | 'sortie' | 'stones' | 'mine' | 'boil' | 'beam';

/** Seconds before the first event, and between two (drawn between these). */
export const FIRST_EVENT = 9;
export const EVENT_GAP: readonly [number, number] = [13, 24];
/** Seconds between the shout and the arrows. */
export const VOLLEY_WARNING = 1.7;
/** How long a man keeps under his shield, or behind the parapet, from the shout (s). */
const COVER = 5.2, DUCK = 3.4;
/** How long a man on the wall stands behind the merlon between two shots (s). */
const NOCK: readonly [number, number] = [1.8, 4.2];
/** The cauldron: from the shout to the pouring, how wide it falls, how long till it is hot again, how often it can be filled. */
export const POUR_WARNING = 1.5, POUR_WIDE = 3.3, POUR_AGAIN = 32, POURS = 5;
/** Oil on the ground burns so long (s). */
const OIL_BURNS = 9;
/** Radius (m) of the ground a volley falls on. */
const VOLLEY_SPREAD = 8;
/** A sortie: how long they stay out, how long the gate waits for them, the most men in one. */
const SORTIE_OUT = 20, SORTIE_BACK = 10, SORTIE_MEN = 14;
export const SORTIES_MAX = 2;
/** Nobody sallies out against more than about five times his number. */
const SORTIE_ODDS = 0.22;

/** The mine: how long the props burn (s), how far into the storm it is ready (the ladders and rams have their turn first), and the men it takes. */
const PROPS = 10, MINE_FROM = 75, MINE_MEN = 22;

interface Mine { wall: NonNullable<ReturnType<SiegeScene['weakWall']>>; t: number; puff: number }
interface Volley { side: number; at: number; x: number; z: number; shot: boolean; men: Fighter[] }
interface Sortie { phase: 'out' | 'back'; t: number; men: Fighter[]; began: number }

export class SiegeEvents {
  /** The gate stands open for a sortie. */
  gateHeld = false;
  /** What has happened so far, for the tests and the chronicle. */
  readonly log: SiegeEventKind[] = [];
  private next = FIRST_EVENT;
  private t = 0;
  private volley: Volley | null = null;
  sortie: Sortie | null = null;
  private sorties = 0;
  private readonly ducking = new Map<Fighter, number>();
  mine: Mine | null = null;
  private mined = false;
  /** The cauldron over the gate: seconds till it is hot, how many are left, the pouring under way, the oil that burns below. */
  pot = { cool: 6, left: POURS };
  private pour: { t: number; x: number; z: number; y: number; by: Fighter | null } | null = null;
  private slick: { x: number; z: number; t: number; tick: number } | null = null;
  /** Seconds until another ram is brought up in place of a broken one. */
  private spare = 0;

  constructor(private readonly arena: Arena, private readonly fight: Fight, private readonly sc: SiegeScene) {}

  private att(): readonly Fighter[] { return this.fight.sides[this.sc.attackerSide].members; }
  private def(): readonly Fighter[] { return this.fight.sides[this.sc.defenderSide].members; }
  private get mySide(): number { const p = this.arena.player; return p && p.fight === this.fight.id ? p.side : -1; }
  private tell(kind: 'warn' | 'danger' | 'info' | 'gain', attackers: string, defenders: string): void {
    const s = this.mySide;
    if (s < 0) return;
    this.arena.env.notify(kind, s === this.sc.attackerSide ? attackers : defenders, this.arena.player!.personId);
  }

  step(dt: number): void {
    this.t += dt;
    for (const [f, until] of this.ducking) if (this.t >= until || !f.active) this.ducking.delete(f);
    if (this.volley) this.stepVolley(dt);
    if (this.sortie) this.stepSortie(dt);
    if (this.mine) this.stepMine(this.mine, dt);
    this.stepPot(dt);
    if (this.spare > 0 && (this.spare -= dt) <= 0) this.bringAnother();
    if (this.sc.setup.unplanned === false) return;
    this.next -= dt;
    if (this.next > 0) return;
    const rng = this.arena.rng;
    this.next = EVENT_GAP[0] + rng.next() * (EVENT_GAP[1] - EVENT_GAP[0]);
    if (this.volley || this.sortie) return;
    // what can happen now, each with its weight
    const can: Array<[SiegeEventKind, number]> = [];
    if (this.archers(this.sc.defenderSide, true).length >= 3 && this.thick()) can.push(['volley-out', 3]);
    if (this.archers(this.sc.attackerSide, false).length >= 3 && this.archers(this.sc.defenderSide, true).length) can.push(['volley-in', 2]);
    if (this.sorties < SORTIES_MAX && this.t > 15 && this.party().length >= Math.max(5, this.att().filter((f) => f.active).length * SORTIE_ODDS) && this.atTheGate()) can.push(['sortie', 3]);
    if (this.ram()) can.push(['stones', 2]);
    if (this.potReady() && this.under()) can.push(['boil', 5]);
    if (this.laden()) can.push(['beam', 2]);
    if (!this.mined && this.t > MINE_FROM && !this.sc.works.some((w) => w.state === 'ok' && (w.phase === 'carry' || w.phase === 'march')) && !this.sc.breached() && this.att().filter((f) => f.active).length >= MINE_MEN && this.sc.weakWall('wall')) can.push(['mine', 1.2]);
    let roll = rng.next() * can.reduce((n, c) => n + c[1], 0);
    for (const [k, w] of can) { roll -= w; if (roll <= 0) { this.begin(k); return; } }
  }

  /** Sets one off (the roll above; the tests). */
  begin(kind: SiegeEventKind): boolean {
    switch (kind) {
      case 'volley-out': return this.callVolley(this.sc.defenderSide);
      case 'volley-in': return this.callVolley(this.sc.attackerSide);
      case 'sortie': return this.sallyOut();
      case 'mine': return this.fireTheProps();
      case 'boil': return this.tip(null);
      case 'beam': return this.rollBeam();
      default: return this.dropStones();
    }
  }

  // ---- the mine ----

  private fireTheProps(): boolean {
    const wall = this.sc.weakWall('wall');
    if (!wall || this.mined) return false;
    this.mined = true;
    this.mine = { wall, t: 0, puff: 0 };
    this.log.push('mine');
    this.tell('warn', 'The sappers have fired the props under the wall. Stand clear of it, and be ready!', 'Smoke out of the ground! They have dug under the wall. Get off it!');
    // those on it with the wit to go, go
    for (const f of this.def()) if (f.active && !f.isPlayer && f.onWall && f.station?.building === wall.b.id && this.arena.rng.next() < 0.45) this.sc.leaveWall(f);
    return true;
  }

  private stepMine(m: Mine, dt: number): void {
    const a = this.arena, w = m.wall, c = Math.cos(w.rot), s = Math.sin(w.rot);
    m.t += dt; m.puff -= dt;
    if (m.puff <= 0) {
      m.puff = 0.35;
      const k = (a.rng.next() - 0.5) * w.hw * 1.3, side = a.rng.next() < 0.6 ? 1 : -1, o = w.hd + 0.6;
      const x = w.x + c * k + w.ox * o * side, z = w.z - s * k + w.oz * o * side;
      a.env.fx.add('smoke', x, a.groundY(x, z) + 0.2, z, 1.2 + m.t * 0.08);
      if (m.t > PROPS * 0.55) a.env.fx.add('dust', x, a.groundY(x, z) + 2.5, z, 0.8);
    }
    this.fight.quiet = 0;
    if (m.t < PROPS) return;
    this.mine = null;
    this.sc.undermined(w);
    this.tell('info', 'The wall goes down into the mine. There is your way in!', 'The wall is down! To the gap!');
  }

  // ---- volleys ----

  private archers(side: number, onWall: boolean): Fighter[] {
    return this.fight.sides[side].members.filter((f) => f.active && !f.isPlayer && f.gear.ranged !== null && f.preferRanged && f.shotsLeft > 1 && (!onWall || f.onWall));
  }

  /** Where the besiegers stand thickest within bowshot of the gate, or null. */
  private thick(): { x: number; z: number; n: number } | null {
    const s = this.sc.stage(20);
    let best: { x: number; z: number; n: number } | null = null;
    const men = this.att().filter((f) => f.active && !f.onWall && dist(f.x, f.z, s.x, s.z) < 85);
    for (let i = 0; i < men.length; i += Math.max(1, Math.floor(men.length / 10))) {
      const c = men[i];
      let n = 0;
      for (const m of men) if (dist(m.x, m.z, c.x, c.z) < VOLLEY_SPREAD) n += m.isPlayer ? 2 : 1;
      if (!best || n > best.n) best = { x: c.x, z: c.z, n };
    }
    return best && best.n >= 4 ? best : null;
  }

  private callVolley(side: number): boolean {
    const out = side === this.sc.defenderSide;
    const men = this.archers(side, out);
    if (!men.length) return false;
    let x: number, z: number;
    if (out) {
      const c = this.thick();
      if (!c) return false;
      x = c.x; z = c.z;
      // those who have shields get under them, facing the walls
      const g = this.sc.gateBack(0);
      for (const f of this.att()) {
        if (!f.active || f.isPlayer || f.mounted || f.onWall || f.role === R.Climb || f.role === R.Ram || dist(f.x, f.z, x, z) > VOLLEY_SPREAD + 5) continue;
        this.cover(f, Math.atan2(g.x - f.x, g.z - f.z));
      }
      this.tell('danger', 'Arrows! Get your shield up (hold the right button) and face the walls!', 'The archers on the wall draw together.');
    } else {
      const tgt = this.archers(this.sc.defenderSide, true);
      if (!tgt.length) return false;
      const c = tgt[Math.floor(this.arena.rng.next() * tgt.length)];
      x = c.x; z = c.z;
      for (const f of this.def()) if (f.active && f.onWall && !f.isPlayer && dist(f.x, f.z, x, z) < 26) this.ducking.set(f, this.t + VOLLEY_WARNING + DUCK * (0.7 + this.arena.rng.next() * 0.6));
      this.tell('info', 'Your archers loose together: the men on the wall duck behind the parapet.', 'A volley from below! Down behind the parapet!');
    }
    this.volley = { side, at: this.t + VOLLEY_WARNING, x, z, shot: false, men };
    this.log.push(out ? 'volley-out' : 'volley-in');
    return true;
  }

  /** Under the shield till it is over; a man without one hunches and takes his chance. */
  private cover(f: Fighter, yaw: number): void {
    if (f.gear.shield && f.gear.weapon.hands === 1 && (f.st === S.Idle || f.st === S.Recover) && f.stamina > 8) {
      f.set(S.Block, 'block');
      f.guardT = 0; f.guardLine = 'high'; f.guardFor = COVER * (0.85 + this.arena.rng.next() * 0.3);
      f.wantYaw = yaw; f.yaw = yaw; f.wantSpeed = 0;
      f.target = null;
    } else this.ducking.set(f, this.t + VOLLEY_WARNING + 1.6);
  }

  /** The arrows a man on the wall had left when he was last looked at. */
  private readonly quivers = new Map<Fighter, number>();
  /** A man on the wall shoots from the gap and steps back behind the merlon to nock the next arrow. */
  backFromTheGap(f: Fighter): void {
    const had = this.quivers.get(f);
    this.quivers.set(f, f.shotsLeft);
    if (had === undefined || f.shotsLeft >= had || this.ducking.has(f)) return;
    this.ducking.set(f, this.t + NOCK[0] + this.arena.rng.next() * (NOCK[1] - NOCK[0]));
  }

  /** Keeping his head down (scene.ts asks before it gives a man his work, and before an archer on the wall shoots). */
  ducks(f: Fighter): boolean { return this.ducking.has(f); }

  private stepVolley(_dt: number): void {
    const v = this.volley!;
    if (this.t < v.at) return;
    const a = this.arena, rng = a.rng;
    const out = v.side === this.sc.defenderSide;
    for (const f of v.men) {
      if (!f.active) continue;
      for (let k = 0; k < 2; k++) {
        // up over the heads and down on the ground they stand on: a lob, with the scatter of a crowd shooting at a crowd
        const r = VOLLEY_SPREAD * Math.sqrt(rng.next()) * (out ? 1 : 0.6), b = rng.next() * Math.PI * 2;
        const tx = v.x + Math.sin(b) * r, tz = v.z + Math.cos(b) * r;
        const ox = f.x, oy = f.y + 1.5, oz = f.z;
        const d = Math.max(6, Math.hypot(tx - ox, tz - oz));
        const ty = out ? a.groundY(tx, tz) + 0.8 : v.men[0].y + (this.stationY(v.x, v.z) - v.men[0].y) + 0.9;
        const [vh, vy] = lob(d, ty - oy, out ? 0.62 : 0.8);
        const yaw = Math.atan2(tx - ox, tz - oz);
        a.env.proj.launch({
          kind: 'arrow', x: ox, y: oy, z: oz, vx: Math.sin(yaw) * vh, vy, vz: Math.cos(yaw) * vh,
          shooter: f.key, side: f.side, fight: this.fight.id, dmg: (f.gear.ranged?.dmg ?? 24) * 0.6, ap: 0.1, weapon: f.gear.ranged?.id ?? 'shortbow', range: 160,
        });
      }
      f.shotsLeft = Math.max(1, f.shotsLeft - 1);
    }
    this.fight.quiet = 0;
    this.volley = null;
  }
  private stationY(x: number, z: number): number {
    let y = this.arena.groundY(x, z) + 6, bd = 8;
    for (const s of this.sc.stations) { const d = dist(s.x, s.z, x, z); if (d < bd) { bd = d; y = s.y; } }
    return y;
  }

  // ---- the sortie ----

  /** The men who would go out: the best of the foot behind the gate, never more than half of those who stand. */
  private party(): Fighter[] {
    const g = this.sc.gateBack(6);
    const free = this.def().filter((f) => f.active && !f.isPlayer && f.role === R.None && !f.onWall && !(f.gear.ranged && f.preferRanged) && dist(f.x, f.z, g.x, g.z) < 30)
      .sort((p, q) => (q.melee + q.gear.worn + (q.gear.shield ? 4 : 0)) - (p.melee + p.gear.worn + (p.gear.shield ? 4 : 0)) || p.key - q.key);
    return free.slice(0, Math.min(SORTIE_MEN, Math.ceil(free.length * 0.6)));
  }
  private atTheGate(): boolean {
    if (this.sc.gateOpen() || this.sc.gateIntegrity() <= 0) return false;
    const s = this.sc.stage(6);
    let n = 0;
    for (const f of this.att()) if (f.active && !f.onWall && dist(f.x, f.z, s.x, s.z) < 24) n++;
    return n >= 3;
  }

  private sallyOut(): boolean {
    const men = this.party();
    if (men.length < 3 || this.sc.gateBroken()) return false;
    this.sorties++;
    this.log.push('sortie');
    this.gateHeld = true;
    this.sc.holdGate(true);
    for (const f of men) { f.role = R.Sortie; f.dMode = 0; f.dTarget = null; f.target = null; f.morale = Math.max(f.morale, 55); }
    this.sortie = { phase: 'out', t: 0, men, began: men.length };
    this.tell('danger', `The gate swings open: ${men.length} of them come out at the ram! Stand to it, and the gate is yours!`, 'The gate is thrown open. Out at the ram with them!');
    return true;
  }

  private stepSortie(dt: number): void {
    const s = this.sortie!;
    s.t += dt;
    s.men = s.men.filter((f) => f.active);
    this.fight.quiet = 0;
    if (s.phase === 'out') {
      if (s.t < SORTIE_OUT && s.men.length > s.began * 0.45) return;
      s.phase = 'back'; s.t = 0;
      this.tell('info', 'They fall back on the gate!', 'Back! Back inside!');
      return;
    }
    // the gate waits for them, so long; then it is shut, if it can be
    const home = s.men.every((f) => this.sc.within(f));
    if (!home && s.t < SORTIE_BACK && s.men.length) return;
    let inTheWay = 0;
    const m = this.sc.gateBack(1);
    for (const f of this.att()) if (f.active && !f.onWall && (this.sc.within(f) || dist(f.x, f.z, m.x, m.z) < 5)) inTheWay++;
    for (const f of s.men) if (f.role === R.Sortie) f.role = R.None;
    this.sortie = null;
    this.gateHeld = false;
    if (inTheWay >= 3) {
      this.sc.throwOpen();
      this.tell('gain', 'You are in the gateway before they can shut it. The way is open!', 'They are in the gateway: it cannot be shut!');
      return;
    }
    this.sc.holdGate(false);
    this.tell('info', 'The gate slams shut behind them.', 'The gate is barred again.');
  }

  /** What a man of the sortie does now (scene.ts `direct`): out at the ram, or home. */
  direct(f: Fighter): boolean {
    const s = this.sortie;
    if (!s) { f.role = R.None; return false; }
    const e = this.arena.nearestEnemy(f, this.fight);
    if (e && !e.onWall && dist(f.x, f.z, e.x, e.z) < (s.phase === 'out' ? 4.5 : 1.9)) { f.target = e; return false; }
    const ram = this.ram() ?? this.sc.works.find((w) => w.kind === 'ram' && !w.wall && w.state === 'ok');
    const to = s.phase === 'back' ? this.sc.gateBack(8) : e && !e.onWall ? e : ram ?? this.sc.stage(10);
    const dx = to.x - f.x, dz = to.z - f.z, d = Math.hypot(dx, dz);
    if (d < 1.2) { f.wantSpeed = 0; f.anim = 'idle'; return true; }
    // through the gateway, not into its side
    const g = s.phase === 'out' ? this.sc.stage(-1) : this.sc.gateBack(2), inside = this.sc.within(f), crossing = inside === (s.phase === 'out');
    const tx = crossing ? g.x : to.x, tz = crossing ? g.z : to.z;
    const l = Math.hypot(tx - f.x, tz - f.z) || 1;
    f.wantX = (tx - f.x) / l; f.wantZ = (tz - f.z) / l;
    f.wantSpeed = 3.5; f.wantYaw = Math.atan2(f.wantX, f.wantZ); f.anim = 'run';
    return true;
  }

  // ---- the cauldron ----

  /** What is in it: as the storm was set up, else by what the place is. */
  brew(): 'oil' | 'water' | 'sand' | 'none' { return this.sc.setup.boil ?? 'none'; }
  /** Hot, and somebody left to tip it. */
  potReady(): boolean { return this.brew() !== 'none' && !this.pour && this.pot.left > 0 && this.pot.cool <= 0 && !this.sc.gateBroken() && this.def().some((f) => f.active); }
  /** Where the enemy stands thickest before the gate (or the foot of a ladder beside it), if it is worth tipping. */
  private under(): { x: number; z: number } | null {
    const s = this.sc.stage(1.8);
    let n = 0;
    for (const f of this.att()) if (f.active && !f.onWall && dist(f.x, f.z, s.x, s.z) < POUR_WIDE + 0.6) n += f.isPlayer ? 2 : 1;
    return n >= 3 ? s : null;
  }

  /** Over it goes. `by` tips it himself, whether or not anybody stands below. */
  tip(by: Fighter | null): boolean {
    if (!this.potReady()) return false;
    const at = this.under() ?? (by ? this.sc.stage(1.8) : null);
    if (!at) return false;
    this.pour = { t: by ? 0.5 : POUR_WARNING, x: at.x, z: at.z, y: this.arena.groundY(at.x, at.z), by };
    this.pot.left--; this.pot.cool = POUR_AGAIN;
    this.log.push('boil');
    const what = this.brew() === 'oil' ? 'boiling oil' : this.brew() === 'sand' ? 'red-hot sand' : 'boiling water';
    this.tell('danger', `They are tipping ${what} over the gate! Get back!`, `Over with it! ${what[0].toUpperCase()}${what.slice(1)} on their heads!`);
    return true;
  }

  private stepPot(dt: number): void {
    const a = this.arena;
    this.pot.cool -= dt;
    const p = this.pour, brew = this.brew();
    if (p) {
      p.t -= dt;
      this.fight.quiet = 0;
      // it comes down as a sheet, from the height of the parapet
      if (p.t < 0.45) for (let k = 0; k < 2; k++) a.env.fx.add(brew === 'sand' ? 'chaff' : 'splash', p.x + (a.rng.next() - 0.5) * 3, p.y + 1 + a.rng.next() * 5, p.z + (a.rng.next() - 0.5) * 2, 1.4);
      if (p.t <= 0) {
        this.pour = null;
        a.env.fx.add(brew === 'sand' ? 'dust' : 'steam', p.x, p.y + 0.8, p.z, 3);
        a.env.fx.add('steam', p.x + 1, p.y + 0.5, p.z, 2);
        a.env.ctx.events?.emit('noise', { sfx: 'splash', x: p.x, z: p.z, gain: 0.8, reach: 110 });
        for (const f of this.att()) {
          if (!f.active || f.onWall) continue;
          const d = dist(f.x, f.z, p.x, p.z);
          if (d > POUR_WIDE) continue;
          // the roof of the ram keeps the most of it off; no shield or mail keeps it out
          const k = (1.15 - 0.5 * d / POUR_WIDE) * (this.sc.roofed(f) ? 0.4 : 1) * (brew === 'oil' ? 1.35 : 1) * (f.isPlayer ? 0.7 : 1);
          applyBlow(a, f.isPlayer ? null : p.by, f, { kind: 'burn', dmg: (34 + a.rng.next() * 26) * k, ap: 0.95, how: 'overhead', weapon: 'cauldron', fromX: f.x, fromZ: f.z, melee: false, heightDiff: 1, accuracy: 1 });
          if (brew === 'oil' && f.active) f.burn = Math.max(f.burn, f.isPlayer ? 1.5 : 3);
          if (f.active && k > 0.7) a.knockDown(f, 1.8);
        }
        if (brew === 'oil') this.slick = { x: p.x, z: p.z, t: OIL_BURNS, tick: 0 };
      }
    }
    const s = this.slick;
    if (!s) return;
    s.t -= dt; s.tick -= dt;
    if (s.tick <= 0) {
      s.tick = 0.5;
      for (let k = 0; k < 3; k++) {
        const b = a.rng.next() * Math.PI * 2, r = 2.4 * Math.sqrt(a.rng.next()), x = s.x + Math.sin(b) * r, z = s.z + Math.cos(b) * r;
        a.env.fx.add('fire', x, a.groundY(x, z) + 0.15, z, 1.3);
      }
      a.env.fx.add('smoke', s.x, a.groundY(s.x, s.z) + 1.4, s.z, 1.2);
      for (const side of this.fight.sides) for (const f of side.members) if (f.active && !f.onWall && dist(f.x, f.z, s.x, s.z) < 2.5) applyBlow(a, null, f, { kind: 'burn', dmg: 4 + a.rng.next() * 4, ap: 0.9, how: 'low', weapon: 'cauldron', fromX: s.x, fromZ: s.z, melee: false, heightDiff: 0, accuracy: 1 });
    }
    if (s.t <= 0) this.slick = null;
  }

  // ---- the beam ----

  /** A ladder with men on it or at its foot, and somebody on the wall over it. */
  private laden(): Work | null {
    return this.sc.works.find((w) => w.kind === 'ladder' && w.phase === 'up' && w.state === 'ok' && !w.playerBusy && (w.climber || w.queue.length >= 2) && w.station
      && this.def().some((f) => f.active && f.onWall && dist(f.x, f.z, w.station!.x, w.station!.z) < 9)) ?? null;
  }
  private rollBeam(): boolean {
    const w = this.laden();
    if (!w) return false;
    this.log.push('beam');
    const a = this.arena;
    this.tell('danger', 'A beam comes over the wall, down the ladder!', 'A beam over the side, down their ladder!');
    a.env.fx.add('chips', w.footX, a.groundY(w.footX, w.footZ) + 1.5, w.footZ, 2.4);
    a.env.fx.add('impact', w.footX, a.groundY(w.footX, w.footZ) + 0.4, w.footZ, 1.8);
    for (const f of this.att()) {
      const on = f === w.climber;
      if (!f.active || (!on && (f.onWall || dist(f.x, f.z, w.footX, w.footZ) > 2.6))) continue;
      if (!on && a.rng.next() < 0.4) continue;
      applyBlow(a, null, f, { kind: 'blunt', dmg: 18 + a.rng.next() * 20, ap: 0.5, how: 'overhead', weapon: 'beam', fromX: f.x, fromZ: f.z, melee: false, heightDiff: 1, accuracy: 1 });
      if (!on && f.active) a.knockDown(f, 1.6);
    }
    return true;
  }

  // ---- stones ----

  /** Another ram, from the camp: the crew is made up from whoever stands near (scene.ts `assign`). */
  private bringAnother(): void {
    const w = this.sc.works.find((q) => q.kind === 'ram' && q.state === 'broken');
    if (!w || this.sc.gateOpen()) return;
    const s = this.sc.stage(34);
    w.x = s.x; w.z = s.z; w.y = this.arena.groundY(s.x, s.z);
    w.state = 'ok'; w.phase = 'march'; w.swing = 0; w.cool = 0; w.second = !!w.second || this.sc.works.some((q) => q !== w && q.kind === 'ram' && !q.wall && q.state === 'ok');
    this.tell('info', 'Another ram is brought up.', 'They are bringing up another ram.');
  }

  private ram(): Work | null { return this.sc.works.find((w) => w.kind === 'ram' && !w.wall && w.state === 'ok' && w.phase === 'batter' && w.crew.length > 0) ?? null; }

  private dropStones(): boolean {
    const w = this.ram();
    if (!w) return false;
    this.log.push('stones');
    const a = this.arena, rng = a.rng;
    this.tell('danger', 'Stones from the gate! Mind your heads!', 'Down with the stones on them!');
    a.env.fx.add('impact', w.x, a.groundY(w.x, w.z) + 1.8, w.z, 2.2);
    a.env.fx.add('dust', w.x, a.groundY(w.x, w.z) + 0.4, w.z, 2);
    for (const f of this.att()) {
      if (!f.active || f.onWall || dist(f.x, f.z, w.x, w.z) > 4.2) continue;
      // the roof of the ram keeps most of it off those under it; a raised shield some
      const luck = rng.next();
      if (luck < (f.st === S.Block && f.gear.shield ? 0.8 : 0.68)) continue;
      applyBlow(a, null, f, { kind: 'blunt', dmg: 16 + rng.next() * 16, ap: 0.3, how: 'overhead', weapon: 'stone', fromX: f.x, fromZ: f.z, melee: false, heightDiff: 1, accuracy: 1 });
    }
    // now and then it breaks the beam: another has to be brought (or the ladders must do)
    if (rng.next() < 0.22) {
      w.state = 'broken'; w.swing = 0;
      for (const f of w.crew) if (f.work === w) { f.role = R.None; f.work = null; }
      w.crew = [];
      this.spare = 14;
      this.tell('warn', 'The beam of the ram is broken! They go back for another.', 'Their ram is broken!');
    }
    return true;
  }
}

/** Speeds (across, up) of a lob that comes down `dy` above where it left, `d` m off; the flatter for `flat` near 1. */
export function lob(d: number, dy: number, flat: number): [number, number] {
  // the time in the air sets both: long enough to be a lob, short enough that the arrows live to land
  const t = clamp(d / 24, 1.1, 3.8) * (1.5 - flat * 0.5);
  return [d / t, (dy + 0.5 * 9.81 * t * t) / t];
}
