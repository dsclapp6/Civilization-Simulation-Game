// The player's side of combat (SPEC §22): LMB attacks (a tap is a quick blow, holding builds a heavy
// overhead), RMB guards (with a bow: draws and aims along the camera), Space rolls. The controller hands this
// port the held buttons every frame and the body every sub-step; the port runs the same fighter state machine
// the NPCs use and answers with how the body should look and move. No hero health: the wounds are the same
// ones everybody gets.
import { clamp, yawTo } from '../core/math';
import { SIM_DT } from '../core/time';
import type { Person, PersonId } from '../sim/state';
import type { PlayerAim, PlayerCombatFrame, PlayerCombatPort, PlayerCombatPose } from '../sim/wave3';
import { PUSH_FADE, gap, type Arena } from './arena';
import { DASH_SPEED, DASH_WINDOW, goesOn, styleOf, type Throw } from './styles';
import { S, normAngle, type Fighter, type Line } from './fighter';
import { feint } from './ai';
import { ballisticPitch } from './projectiles';
import { shieldWhole } from './strike';
import { absorbRate } from './aiHelpers';
import { COUCH_MIN_SPEED, couchable, type AttackKey } from './weapons';
import { useAbility } from './heroAbilities';
import { itemKey } from '../sim/economy/types';

const HEAVY_HOLD = 0.26;
/** The big hit: held on, the weapon stays drawn back at this part of its windup for up to so long (s), and falls up to so much harder. */
const DRAWN_AT = 0.7;
const HOLD_MOST = 0.8;
const HOLD_POWER = 0.45;
/** Space from behind the guard (no way pressed, or forward): the shield or the boot, driven into him; the breath it wants. */
const SHOVE_BREATH = 8;
/** A rider's blows are quick: he strikes as he passes, and the horse does not wait for the arm. */
const SADDLE_PACE = 0.9;
/** The line the movement keys choose: forward high, back low, else the middle. */
const lineOf = (forward: number): Line => (forward > 0.5 ? 'high' : forward < -0.5 ? 'low' : 'mid');
const QUEUE_SECONDS = 0.4;
const ENGAGED_LINGER = 5;
const NO_NEXT: { press: 'L' | 'H'; name: string }[] = [];

/** A cheap fingerprint of what a person carries: it changes when goods come or go (the equipment slots are read on the next refresh). */
function kitSignature(p: Person): string {
  let n = 0, q = 0;
  for (const k in p.inventory) { n++; q += p.inventory[k] ?? 0; }
  return `${n}:${q}`;
}

/** A dodge pressed a moment too soon waits this long for its chance (s). */
const DODGE_KEPT = 0.25;

/** Arrows are taken up by who walks over them: within this of his feet (m), looked for this often (s), told of once he has stopped finding more. */
const GATHER_REACH = 1.25, GATHER_EVERY = 0.15, GATHER_TOLD = 0.9;

export class PlayerPort implements PlayerCombatPort {
  private gatherT = 0;
  private gathered = { arrow: 0, bolt: 0, t: 0 };

  /** Arrows and bolts underfoot go back into the quiver. */
  private gatherShafts(p: Person, fr: PlayerCombatFrame): void {
    const g = this.gathered;
    this.gatherT -= fr.dt;
    if (this.gatherT <= 0) {
      this.gatherT = GATHER_EVERY;
      const got = this.arena.env.proj.gather(fr.x, fr.y, fr.z, fr.mounted ? 0.9 : GATHER_REACH);
      if (got) {
        for (const k of ['arrow', 'bolt'] as const) if (got[k]) { const key = itemKey(k, 1); p.inventory[key] = (p.inventory[key] ?? 0) + got[k]; g[k] += got[k]; }
        this.arena.env.ctx.state.touch(p);
        g.t = GATHER_TOLD;
      }
    }
    if (g.t > 0 && (g.t -= fr.dt) <= 0) {
      const say = (n: number, w: string): string => (n ? `${n === 1 ? (w === 'arrow' ? 'an' : 'a') : n} ${w}${n === 1 ? '' : 's'}` : '');
      this.arena.env.notify('gain', `You pick up ${[say(g.arrow, 'arrow'), say(g.bolt, 'bolt')].filter(Boolean).join(' and ')}.`, p.id);
      g.arrow = g.bolt = 0;
    }
  }

  /** The movement keys as last read (they pick the line of a blow and of the guard). */
  private stickF = 0;
  private stickR = 0;
  private attackHeld = false;
  private blockHeld = false;
  private attackPending = false;
  private pendingFor = 0;
  private holdT = 0;
  private releaseEdge = false;
  /**
   * A click released while the last blow still recovers (combos, docs/HERO.md): kept, and thrown the moment the recovery lets
   * it. Before, a quick strike fired only on the release itself, so a click let go early in the recovery was lost and a
   * chain hung on releasing in its last half.
   */
  private quickQueued = false;
  private blockEdge = false;
  private aim: PlayerAim | null = null;
  private readonly aimBuf: PlayerAim = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1 };
  private cameraYaw = 0;
  private engagedT = 0;
  private gearT = 99;
  private kitSig = '';
  private personId = 0;
  private lowAmmoWarned = false;
  private aimingNow = false;
  private chargeCool = 0;
  /** How long the attack button has been down (the lance is couched on a hold, thrust on a tap). */
  private downFor = 0;

  /**
   * Riding someone down with the lance couched when no fight is on yet: the module makes it an attack on them (the same as the wheel's
   * *Attack*, with its crime and witnesses) and the point lands in the same step. Before, a couched lance passed through anyone not
   * already in a fight with you (owner's report, Dec 2026). Set by the combat module; absent in bare tests.
   */
  rideDown: ((victim: PersonId) => boolean) | null = null;

  constructor(private readonly arena: Arena) {}

  input(attack: boolean, block: boolean, aim: PlayerAim | null, cameraYaw: number, stick?: { forward: number; right: number }): void {
    this.stickF = stick?.forward ?? 0;
    this.stickR = stick?.right ?? 0;
    if (attack && !this.attackHeld) { this.attackPending = true; this.pendingFor = 0; this.holdT = 0; this.gearT = 99; }
    if (!attack && this.attackHeld) this.releaseEdge = true;
    // pressing guard, aim or attack looks at the kit at once: a bow picked up a moment ago must not leave the port in melee Block
    if (block && !this.blockHeld) { this.blockEdge = true; this.gearT = 99; }
    this.attackHeld = attack;
    this.blockHeld = block;
    this.cameraYaw = cameraYaw;
    if (aim) {
      const b = this.aimBuf;
      b.x = aim.x; b.y = aim.y; b.z = aim.z; b.dx = aim.dx; b.dy = aim.dy; b.dz = aim.dz;
      this.aim = b;
    } else this.aim = null;
  }

  private windedAt = -99;
  private winded(pf: Fighter): void {
    if (this.arena.time - this.windedAt < 6) return;
    this.windedAt = this.arena.time;
    this.arena.env.notify('warn', 'You are out of breath. Give ground a moment, with the shield down.', pf.personId);
  }

  /** Seconds a dodge asked for too soon is still wanted. */
  private wantDodge = 0;

  reset(): void {
    this.wantDodge = 0;
    this.attackHeld = this.blockHeld = this.attackPending = this.releaseEdge = this.blockEdge = this.quickQueued = false;
    this.engagedT = 0;
    this.personId = 0;
    this.arena.dropPlayer();
  }

  /** Hero pass: the class skill (1, Q) or the peak skill (2, V) the hero module has in the slot. */
  ability(slot: 1 | 2): void {
    const a = this.arena;
    const hero = a.env.ctx.services?.hero;
    if (!hero?.active()) return;
    const pid = a.env.ctx.state.run.playerId;
    const id = hero.abilityIn(slot);
    if (!id) {
      a.env.notify('info', slot === 1 ? 'You have not learned your class skill yet (the Hero page, U).' : 'No peak skill yet: it is the last node of a path (the Hero page, U).', pid);
      return;
    }
    const pf = a.player ?? (pid ? a.ensurePlayer(pid) : null);
    if (!pf || pf.st === S.Dead || pf.st === S.Down) return;
    const why = hero.abilityReady(id);
    if (why) { a.env.notify('info', why, pid); return; }
    const r = useAbility(a, pf, id);
    if (!r.ok) { a.env.notify('info', r.text, pid); return; }
    pf.staminaDebt += hero.spendAbility(id);
    a.env.notify('gain', r.text, pid);
  }

  /** May he throw himself aside now? Out of anything but the fall and the reel; and out of his own blow until it is on its way. */
  private canDodge(pf: Fighter): boolean {
    if (pf.dodgeCd > 0) return false;
    switch (pf.st) {
      case S.Idle: case S.Block: case S.Recover: case S.Aim: case S.Draw: case S.Reload: case S.Charge: return true;
      // struck: one blow does not hold him there for the next
      case S.Hit: return pf.t > 0.1;
      case S.Windup: return pf.t < pf.dur * 0.75;
      default: return false;
    }
  }

  dodgeWaits(): boolean { const pf = this.arena.player; return this.wantDodge > 0 && !!pf && this.canDodge(pf); }

  dodge(): boolean {
    const pf = this.arena.player;
    if (!pf) return true;
    if (!this.canDodge(pf)) { if (this.wantDodge <= 0 && pf.st !== S.Dodge) this.wantDodge = DODGE_KEPT; return false; }
    this.wantDodge = 0;
    // from behind the guard, straight at him: not a dodge but the shield driven into him (a boot, for a man without one)
    if (pf.st === S.Block && this.blockHeld && this.stickF > -0.3 && Math.abs(this.stickR) < 0.5 && !pf.mounted) {
      if (pf.stamina < SHOVE_BREATH) return false;
      const had = pf.stamina;
      this.aimMelee(pf);
      if (this.arena.throwBlow(pf, 'shove', 'mid')) {
        pf.staminaDebt += had - pf.stamina;
        pf.stamina = had;
        pf.dodgeCd = 0.5;
        this.engagedT = ENGAGED_LINGER;
      }
      return false;
    }
    pf.nocked = false;
    pf.attack = null;
    pf.dodgeCd = 0.6;
    pf.set(S.Dodge, 'dodge', 0.44);
    // out of the blow's way from the first instant: what counts is that he moved in time
    pf.dodgeI = 0.1;
    pf.dodgeAt = 0;
    return true;
  }

  step(fr: PlayerCombatFrame, out: PlayerCombatPose): void {
    const a = this.arena;
    out.engaged = false; out.anim = null; out.animTime = 0; out.mainHand = null; out.offHand = null; out.moveScale = 1; out.faceYaw = null;
    out.aimPitch = null; out.staminaCost = 0; out.effort = 0; out.noSprint = false; out.aiming = false; out.unhorse = false; out.horseDown = false;
    out.armour = null; out.helmet = null;
    const p = a.env.ctx.state.persons.get(fr.person);
    if (!p || p.death) return;
    if (this.personId !== fr.person) {
      if (this.personId !== 0) a.dropPlayer();
      this.personId = fr.person;
      this.gearT = 99;
    }
    const pf = a.ensurePlayer(fr.person);
    if (!pf) return;

    // ---- the body as the controller has it ----
    pf.px = pf.x; pf.pz = pf.z;
    pf.x = fr.x; pf.y = fr.y; pf.z = fr.z; pf.yaw = fr.yaw;
    pf.vx = (pf.x - pf.px) / SIM_DT; pf.vz = (pf.z - pf.pz) / SIM_DT;
    pf.speed = fr.speed;
    pf.stamina = fr.stamina; pf.staminaMax = fr.staminaMax;
    pf.mounted = fr.mounted;
    // in the saddle he strikes where he looks, not where the horse is going
    pf.strikeYaw = fr.mounted ? this.cameraYaw : null;
    if (pf.radius < 0.5 === fr.mounted) pf.radius = fr.mounted ? 0.55 : 0.32;
    this.downFor = this.attackHeld ? this.downFor + fr.dt : 0;
    if (fr.mounted && pf.mountHp <= 0) pf.mountHp = fr.mountHp ?? 110;
    else if (!fr.mounted) pf.mountHp = 0;
    pf.moving = fr.speed > 0.3;
    this.gearT += fr.dt;
    this.wantDodge = Math.max(0, this.wantDodge - fr.dt);
    // the kit is re-read at once when the pack changes (a bow, arrows or armour picked up or put on), else every 1.2 s
    const sig = kitSignature(p);
    if (sig !== this.kitSig) { this.kitSig = sig; this.gearT = 99; }
    if (this.gearT > 1.2) this.refreshGear(pf);
    out.armour = armourLook(pf, 'armour'); out.helmet = armourLook(pf, 'helmet');

    if (!fr.busy) this.gatherShafts(p, fr);

    const inFight = pf.fight !== 0;
    const w = pf.gear.weapon;
    const hasBow = pf.gear.ranged !== null && pf.preferRanged;
    if (fr.busy && pf.st !== S.Hit && pf.st !== S.Stagger && pf.st !== S.Down) {
      if (pf.st === S.Block || pf.st === S.Aim || pf.st === S.Draw) a.toIdle(pf);
      this.attackPending = false; this.blockEdge = false; this.releaseEdge = false; this.quickQueued = false;
      this.finish(pf, out, fr, inFight);
      return;
    }
    // the body is knocked or hurt: no intent
    const helpless = pf.st === S.Down || pf.st === S.Stagger || pf.st === S.Hit;
    if (!helpless) {
      // ---- the dodge roll's invulnerable middle ----
      if (pf.st === S.Dodge) {
        const whole = fr.dodgeDur ?? 0.42;
        pf.dur = Math.max(pf.dur, whole);
        pf.dodgeI = fr.dodgeT > 0.05 ? 0.1 : 0;
        pf.dodgeAt = whole - fr.dodgeT;
        // a click in the middle of it is kept: the blow comes out of the dodge as a rush
        pf.dashT = DASH_WINDOW;
        if (this.attackPending && this.releaseEdge) this.quickQueued = true;
      }
      else if (hasBow) this.rangedIntent(pf, fr, p.id);
      else if (fr.mounted && couchable(w) && (pf.st === S.Charge || (this.attackHeld && this.downFor >= HEAVY_HOLD * 0.7 && fr.speed >= COUCH_MIN_SPEED))) {
        this.attackPending = false;
        this.chargeIntent(pf, fr);
      } else this.meleeIntent(pf, fr);
    } else {
      this.attackPending = false;
      if (pf.st === S.Down) pf.dodgeI = 0;
    }
    // the big hit: while the button stays down the weapon stays drawn back, and the blow gathers weight
    if (pf.st === S.Windup && pf.heavy && !pf.mounted && this.attackHeld && !pf.move?.own && pf.t >= pf.dur * DRAWN_AT && pf.heldOn < HOLD_MOST) {
      pf.heldOn += fr.dt;
      pf.power = 1 + HOLD_POWER * Math.min(1, pf.heldOn / HOLD_MOST);
      pf.t -= fr.dt;
    }
    if (pf.st !== S.Down || helpless) a.tickShared(pf, fr.dt);
    this.attackPending = this.attackPending && this.pendingFor < QUEUE_SECONDS;
    if (!this.attackPending) this.quickQueued = false;
    this.releaseEdge = false; this.blockEdge = false;
    this.finish(pf, out, fr, inFight);
  }

  private refreshGear(pf: Fighter): void {
    const a = this.arena;
    const p = pf.person;
    if (!p) return;
    this.gearT = 0;
    const g = a.gearFor(p);
    pf.gear = g;
    pf.preferRanged = g.rangedMain && !!g.ranged;
    pf.shotsLeft = g.ammo;
    a.refreshStats(pf);
  }

  // ---- melee ----

  private meleeIntent(pf: Fighter, fr: PlayerCombatFrame): void {
    const a = this.arena;
    const idleLike = pf.st === S.Idle || pf.st === S.Block || pf.st === S.Recover;
    // off the ground with a weapon out: any press is the leaping strike, and it lands when he does. It must find a man to do anything
    if (this.attackPending && (fr.air ?? 0) > 0.05 && !fr.mounted && (pf.st === S.Idle || pf.st === S.Block || pf.st === S.Recover)) {
      if (pf.st !== S.Idle) a.toIdle(pf);
      this.aimMelee(pf);
      if (a.throwBlow(pf, 'leap')) { pf.dur = clamp(fr.air!, 0.2, 0.9); pf.dashT = 0; this.attackPending = false; this.quickQueued = false; this.engagedT = ENGAGED_LINGER; pf.cooldown = 0.05; return; }
      if (pf.stamina < 6) this.winded(pf);
    }
    if (this.attackPending) {
      // a click in the recovery waits for it (the queue's clock does not run there): the next blow of a chain is not lost
      if (pf.st !== S.Recover) this.pendingFor += fr.dt;
      if (this.attackHeld) this.holdT += fr.dt;
      const heavy = this.attackHeld && this.holdT >= HEAVY_HOLD;
      if (this.releaseEdge && !heavy) this.quickQueued = true;
      const quick = this.quickQueued && !heavy;
      if ((heavy || quick) && (pf.st === S.Idle || pf.st === S.Block || (pf.st === S.Recover && !pf.rebound && pf.t > pf.dur * 0.55))) {
        if (pf.st === S.Recover) a.toIdle(pf);
        // from behind the guard a quick blow is a jab, on the line the keys say; a heavy one is brought down to break a shield
        const jab = quick && this.blockHeld && pf.st === S.Block && pf.gear.weapon.hands === 1;
        const named = this.named(pf, heavy);
        this.aimMelee(pf);
        // out of a dodge or at a run the blow is a rush; right after a blow turned or slipped it is the answer to it
        const how: Throw = jab ? 'jab' : heavy ? 'heavy' : pf.riposteT > 0 && !named ? 'riposte' : (pf.dashT > 0 || fr.speed > DASH_SPEED) && !named ? 'dash' : 'light';
        const key = jab ? 'thrust' : named ?? (heavy ? 'overhead' : 'slash');
        // the line of the blow: W with it comes over the top, S with it cuts at the legs, A or D with it thrusts
        const line: Line = jab ? lineOf(this.stickF) : key === 'overhead' ? 'high' : this.stickF < -0.5 && key === 'slash' ? 'low' : 'mid';
        if (a.throwBlow(pf, how, jab || named || heavy ? line : undefined, named)) {
          pf.dashT = 0;
          if (fr.mounted) { pf.dur *= SADDLE_PACE; if (pf.target) pf.strikeYaw = yawTo(pf.x, pf.z, pf.target.x, pf.target.z); }
          this.attackPending = false; this.quickQueued = false; this.engagedT = ENGAGED_LINGER; pf.cooldown = 0.05; }
        // nothing happened because he has no breath left for it: say so, rather than let the button seem dead
        else if (pf.stamina < 6) this.winded(pf);
      }
    }
    // a feint: the guard key in the first part of one's own swing checks the blow and draws the foe's guard
    if (this.blockEdge && pf.st === S.Windup && pf.t < pf.dur * 0.7) {
      feint(a, pf, pf.target);
      a.env.notify('info', pf.target && pf.target.openT > 0 ? 'Your feint draws his guard: strike now!' : 'You check the blow.', pf.personId);
      return;
    }
    // the guard's line follows the movement keys while it is up
    if (pf.st === S.Block) pf.guardLine = lineOf(this.stickF);
    // guard
    if (this.blockHeld && (pf.st === S.Idle || (pf.st === S.Recover && pf.t > pf.dur * 0.6))) {
      if (pf.st === S.Recover) a.toIdle(pf);
      if (pf.stamina > 4 && w(pf).guard > 0.05 || pf.gear.shield) {
        pf.set(S.Block, 'block', 99);
        pf.guardT = 0;
        pf.guardLine = lineOf(this.stickF);
        this.engagedT = ENGAGED_LINGER;
      }
    } else if (!this.blockHeld && pf.st === S.Block) a.toIdle(pf);
    void idleLike;
  }

  /**
   * The kind of blow the movement keys name, or nothing: then the weapon's own way of fighting chooses (styles.ts), and that is where
   * its chains are. A held blow is the weapon's big one whatever the keys say.
   */
  private named(pf: Fighter, heavy: boolean): AttackKey | undefined {
    if (heavy) return undefined;
    if (this.stickF > 0.5 && pf.mounted) return 'overhead';
    // S with the blow: low, at the legs
    if (this.stickF < -0.5) return 'slash';
    // A or D with the blow: the point (out of a dodge or a run they are only the way he is going)
    if (Math.abs(this.stickR) > 0.5 && this.stickF <= 0.5 && pf.dashT <= 0 && pf.speed < DASH_SPEED) return 'thrust';
    const w = pf.gear.weapon, t = pf.target;
    if (pf.mounted && w.id !== 'spear' && w.id !== 'lance' && w.held !== 'dagger' && t && absorbRate(t) >= 12 && w.attacks.thrust.ap > w.attacks.slash.ap + 0.1) return 'thrust';
    return undefined;
  }

  /** Picks who the blow is aimed at: the enemy nearest the line of the camera within reach. */
  private aimMelee(pf: Fighter): void {
    const a = this.arena;
    const fight = a.fights.get(pf.fight);
    pf.target = null;
    if (!fight) return;
    let best: Fighter | null = null;
    let bs = Infinity;
    const reach = pf.gear.weapon.reach + 2.2;
    for (let si = 0; si < fight.sides.length; si++) {
      if (si === pf.side) continue;
      for (const e of fight.sides[si].members) {
        if (e.gone || e.st === S.Dead || e.st === S.Yield) continue;
        const g = gap(pf, e);
        if (g > reach) continue;
        const off = Math.abs(normAngle(yawTo(pf.x, pf.z, e.x, e.z) - this.cameraYaw));
        if (off > (pf.mounted ? 1.9 : 1.25) && g > 1.2) continue;
        const s = off * 1.6 + g * 0.5 + (e.st === S.Down ? 1.5 : 0);
        if (s < bs) { bs = s; best = e; }
      }
    }
    pf.target = best;
  }

  // ---- bows ----

  private rangedIntent(pf: Fighter, fr: PlayerCombatFrame, personId: number): void {
    const a = this.arena;
    const r = pf.gear.ranged!;
    // the bow came to hand behind a raised shield: the shield goes down first (else he stood behind it for good, able neither to strike nor to shoot)
    if (pf.st === S.Block || pf.st === S.Charge) a.toIdle(pf);
    const wantAim = this.blockHeld || this.attackHeld;
    const rmb = this.blockHeld;
    const fire = rmb ? this.attackPending : this.releaseEdge;
    switch (pf.st) {
      case S.Idle: case S.Recover:
        if (wantAim && pf.st === S.Idle) {
          if (pf.gear.ammo <= 0) {
            if (!this.lowAmmoWarned) { a.env.notify('warn', `You have no ${r.ammo}s.`, personId); this.lowAmmoWarned = true; }
          } else if (r.type === 'crossbow') {
            if (pf.loaded) { pf.set(S.Aim, 'aim_crossbow', 99); pf.nocked = true; }
            else pf.set(S.Reload, 'reload_crossbow', r.reload * a.speedOf(pf, false));
          } else pf.set(S.Draw, 'draw_bow', r.drawTime * a.speedOf(pf, false));
          this.engagedT = ENGAGED_LINGER;
        }
        if (!wantAim) this.lowAmmoWarned = false;
        break;
      case S.Draw:
        if (!wantAim) a.toIdle(pf);
        break;
      case S.Aim:
        pf.heldDraw += fr.dt;
        // the arm tires: after a few seconds the point wanders
        pf.wobble = clamp((pf.heldDraw - 4) * 0.006, 0, 0.05) + (1 - pf.breath) * 0.012;
        if (fire && pf.heldDraw >= 0.15) {
          this.attackPending = false;
          pf.set(S.Shoot, r.type === 'crossbow' ? 'shoot_crossbow' : 'shoot_bow', r.type === 'crossbow' ? 0.7 : 0.8);
          pf.impacted = false;
        } else if (!wantAim) { a.toIdle(pf); pf.nocked = false; pf.heldDraw = 0; }
        break;
      default: break;
    }
    if (pf.st === S.Draw || pf.st === S.Aim || pf.st === S.Shoot) this.aimShot(pf);
    else pf.aimSet = false;
    this.aimingNow = pf.st === S.Draw || pf.st === S.Aim || pf.st === S.Shoot;
  }

  /** The shot leaves along the camera's ray: at the first body on it if there is one, else far down the line. */
  private aimShot(pf: Fighter): void {
    const a = this.arena;
    const ray = this.aim;
    const r = pf.gear.ranged;
    if (!ray || !r) { pf.aimSet = false; return; }
    let bestT = 70;
    let aimY = 0;
    let found = false;
    for (const e of a.fighters) {
      if (e === pf || e.gone || e.st === S.Dead) continue;
      const cx = e.x - ray.x, cy = e.y + e.height * 0.65 - ray.y, cz = e.z - ray.z;
      const t = cx * ray.dx + cy * ray.dy + cz * ray.dz;
      if (t < 3 || t >= bestT) continue;
      const perp2 = cx * cx + cy * cy + cz * cz - t * t;
      const rr = e.radius + 0.4;
      if (perp2 < rr * rr) { bestT = t; found = true; aimY = ray.y + ray.dy * t; }
    }
    // game and bystanders: the same eye for the drop of the arrow as at a foe
    const zone = a.env.zone;
    pf.atStraw = false;
    const look = (x: number, y: number, z: number, h: number, r: number): void => {
      const cx = x - ray.x, cy = y + h - ray.y, cz = z - ray.z;
      const t = cx * ray.dx + cy * ray.dy + cz * ray.dz;
      if (t < 3 || t >= bestT) return;
      if (cx * cx + cy * cy + cz * cz - t * t < r * r) { bestT = t; found = true; aimY = ray.y + ray.dy * t; }
    };
    if (zone) {
      for (const an of zone.animals()) look(an.x, (an as unknown as { y?: number }).y ?? pf.y, an.z, an.kind === 'deer' || an.kind === 'horse' || an.kind === 'ox' || an.kind === 'cow' ? 0.9 : 0.35, 0.85);
      for (const ag of zone.agents()) if (ag.visible && ag.personId !== pf.personId) look(ag.x, ag.y, ag.z, 1.1, 0.65);
    }
    // the straw: whoever holds over it, for the fall of the arrow, still means it
    if (!pf.fight) for (const s of a.env.proj.butts) {
      const was = bestT;
      look(s.x, s.y, s.z, 0, s.r + 1.1);
      if (bestT !== was) pf.atStraw = true;
    }
    const tx = ray.x + ray.dx * bestT, ty = found ? aimY : ray.y + ray.dy * bestT, tz = ray.z + ray.dz * bestT;
    const ox = pf.x + Math.sin(pf.yaw) * 0.35, oz = pf.z + Math.cos(pf.yaw) * 0.35, oy = pf.y + pf.height * 0.82;
    let dx = tx - ox, dy = ty - oy, dz = tz - oz;
    const horiz = Math.hypot(dx, dz) || 1;
    if (found) {
      // the arrow drops over a long shot: raise the point to compensate (a practised eye knows)
      const pitch = ballisticPitch(horiz, dy, r.speed);
      const comp = 0.5 + 0.03 * Math.min(pf.archery, 14);
      const flat = Math.atan2(dy, horiz);
      const use = flat + (pitch - flat) * comp;
      dy = Math.tan(use) * horiz;
    }
    const l = Math.hypot(dx, dy, dz) || 1;
    pf.aimDx = dx / l; pf.aimDy = dy / l; pf.aimDz = dz / l;
    pf.aimSet = true;
    pf.pitch = Math.asin(clamp(pf.aimDy, -1, 1));
  }

  // ---- the couched lance ----

  private chargeIntent(pf: Fighter, fr: PlayerCombatFrame): void {
    const a = this.arena;
    this.chargeCool -= fr.dt;
    const fight = a.fights.get(pf.fight);
    const couching = this.attackHeld && fr.speed >= COUCH_MIN_SPEED;
    if (couching) {
      if (pf.st !== S.Charge && (pf.st === S.Idle || pf.st === S.Block)) pf.set(S.Charge, 'ride_charge', 99);
    } else if (pf.st === S.Charge) a.toIdle(pf);
    this.engagedT = couching ? ENGAGED_LINGER : this.engagedT;
    if (!couching) pf.shockDealt = false;
    if (pf.st !== S.Charge || this.chargeCool > 0) return;
    if (!fight) {
      // no fight yet: a person square in front within the lance's length is ridden down (the module opens the fight)
      const v = this.rideDown ? this.personAhead(pf, pf.gear.weapon.reach + 0.6) : 0;
      if (v && this.rideDown!(v)) {
        const e = a.fighterOf(v);
        if (e && e.fight === pf.fight && pf.fight !== 0) { a.lanceStrike(pf, e, fr.speed); this.chargeCool = 1.4; }
      }
      return;
    }
    // the point meets whoever is ahead within the lance's length
    const reach = pf.gear.weapon.reach + 0.6;
    for (let si = 0; si < fight.sides.length; si++) {
      if (si === pf.side) continue;
      for (const e of fight.sides[si].members) {
        if (e.gone || e.st === S.Dead || e.st === S.Yield) continue;
        const g = gap(pf, e);
        if (g > reach) continue;
        const off = Math.abs(normAngle(yawTo(pf.x, pf.z, e.x, e.z) - pf.yaw));
        if (off > 0.38) continue;
        a.lanceStrike(pf, e, fr.speed);
        this.chargeCool = 1.4;
        return;
      }
    }
  }

  /** The person (not in any fight) nearest the lance's line within `reach` m, or 0. */
  private personAhead(pf: Fighter, reach: number): PersonId {
    const zone = this.arena.env.zone;
    if (!zone) return 0;
    let best: PersonId = 0, bd = Infinity;
    for (const ag of zone.agents()) {
      if (ag.personId === pf.personId || !ag.visible) continue;
      const d = Math.hypot(ag.x - pf.x, ag.z - pf.z) - 0.35;
      if (d > reach || d >= bd) continue;
      if (Math.abs(normAngle(yawTo(pf.x, pf.z, ag.x, ag.z) - pf.yaw)) > 0.38) continue;
      if (this.arena.inFight(ag.personId)) continue;
      best = ag.personId; bd = d;
    }
    return best;
  }

  // ---- the answer ----

  /** A foe winding up a blow at the player, in reach (the line it comes on can be read). */
  private threatOf(pf: Fighter): Fighter | null {
    const fight = this.arena.fights.get(pf.fight);
    if (!fight) return null;
    for (let si = 0; si < fight.sides.length; si++) {
      if (si === pf.side) continue;
      for (const e of fight.sides[si].members) if (e.st === S.Windup && e.target === pf && gap(pf, e) <= e.gear.weapon.reach + 0.8) return e;
    }
    return null;
  }

  /** His back is to the nearest of them and he is going the other way: he is leaving, not stepping back behind his guard. */
  private turnedAway(pf: Fighter): boolean {
    const f = this.stickF, r = this.stickR;
    if (Math.hypot(f, r) < 0.3) return false;
    const e = this.nearestHostile(pf, 12);
    if (!e) return true;
    const s = Math.sin(this.cameraYaw), c = Math.cos(this.cameraYaw);
    const at = yawTo(pf.x, pf.z, e.x, e.z);
    const go = Math.atan2(s * f - c * r, c * f + s * r);
    return Math.abs(normAngle(at - this.cameraYaw)) > 1.6 && Math.abs(normAngle(at - go)) > 1.6;
  }

  private finish(pf: Fighter, out: PlayerCombatPose, fr: PlayerCombatFrame, inFight: boolean): void {
    this.engagedT = Math.max(0, this.engagedT - fr.dt);
    // the duel's reading for the HUD: our guard, the line of the blow coming, the riposte window, breath
    out.guardLine = pf.st === S.Block ? pf.guardLine : null;
    const foe = this.threatOf(pf);
    out.threat = foe ? foe.line : null;
    out.riposte = pf.riposteT;
    out.shield = pf.gear.shield && pf.gear.weapon.hands === 1 ? shieldWhole(this.arena, pf) : null;
    out.foeShield = foeWithShield(this.arena, pf);
    out.breath = clamp(pf.stamina / Math.max(1, pf.staminaMax), 0, 1);
    const hostile = inFight && pf.fight !== 0;
    const engaged = hostile || this.engagedT > 0 || this.aimingNow || pf.st !== S.Idle;
    out.engaged = engaged;
    const stt = pf.st;
    // (back turned and running: his feet are his own, and nothing pulls him round to face them)
    const leaving = hostile && !fr.mounted && stt === S.Idle && this.turnedAway(pf);
    out.animVariant = 0;
    out.combo = pf.st === S.Windup || pf.st === S.Recover || pf.comboT > 0 ? pf.combo : 0;
    out.move = (stt === S.Windup || stt === S.Recover) && pf.move?.name ? pf.move.name : null;
    out.next = out.combo > 0 && !pf.mounted ? goesOn(styleOf(pf.gear.weapon), pf.chain) : NO_NEXT;
    out.power = stt === S.Windup ? pf.power : 1;
    // what a blow did to his footing
    out.pushX = pf.pushX; out.pushZ = pf.pushZ;
    if (pf.pushX !== 0 || pf.pushZ !== 0) {
      const k = Math.exp(-PUSH_FADE * fr.dt);
      pf.pushX *= k; pf.pushZ *= k;
      if (Math.abs(pf.pushX) + Math.abs(pf.pushZ) < 0.08) pf.pushX = pf.pushZ = 0;
    }
    // what the body does
    switch (stt) {
      case S.Windup: case S.Recover: out.anim = pf.anim; out.animTime = this.arena.clipTime(pf, fr.dt); out.animVariant = pf.variant; out.combo = pf.combo; break;
      case S.Block: out.anim = 'block'; out.animTime = this.arena.clipTime(pf, fr.dt); break;
      case S.Hit: out.anim = 'hit'; out.animTime = pf.t; out.animVariant = pf.react; break;
      case S.Stagger: out.anim = pf.anim === 'kneel' ? 'kneel' : 'stagger'; out.animTime = pf.t; out.animVariant = pf.react; break;
      case S.Down: out.anim = pf.t < 1.3 ? 'fall' : 'dead'; out.animTime = pf.t < 1.3 ? pf.t : pf.t - 1.3; out.animVariant = pf.react; break;
      case S.Draw: case S.Aim: case S.Shoot: case S.Reload: out.anim = pf.anim; out.animTime = pf.animT; break;
      case S.Charge: out.anim = 'ride_charge'; out.animTime = pf.animT; break;
      default: break;
    }
    const h = pf.hands();
    if (engaged || stt === S.Aim) { out.mainHand = h.main; out.offHand = h.off; }
    // how it moves
    let scale = 1;
    switch (stt) {
      case S.Windup: scale = pf.heldOn > 0 ? 0.4 : 0.3; break;
      case S.Recover: scale = 0.5; break;
      case S.Block: scale = 0.5; break;
      case S.Hit: scale = 0.5; break;
      case S.Stagger: case S.Down: scale = 0; break;
      case S.Draw: case S.Aim: scale = 0.4; break;
      case S.Shoot: scale = 0.15; break;
      case S.Reload: scale = 0.6; break;
      case S.Dodge: scale = 1; break;
      default: scale = hostile && fr.speed < 4 && !fr.mounted && !leaving ? 0.62 : 1;
    }
    // the horse runs on whatever the rider's arms are doing
    if (fr.mounted && stt !== S.Stagger && stt !== S.Down) scale = 1;
    const me = this.arena.env.ctx.state.persons.get(fr.person);
    if (me) scale *= this.arena.env.book.mobility(me);
    out.moveScale = scale;
    out.noSprint = !fr.mounted && (stt === S.Windup || stt === S.Recover || stt === S.Block || stt === S.Aim || stt === S.Draw || stt === S.Shoot || stt === S.Reload);
    out.aiming = this.aimingNow && (stt === S.Aim || stt === S.Draw || stt === S.Shoot);
    out.effort = stt === S.Block ? 1.4 : stt === S.Aim ? 0.9 : stt === S.Draw ? 2.4 : 0;
    // facing
    if (stt === S.Windup || stt === S.Recover) {
      const t = pf.target;
      out.faceYaw = t && gap(pf, t) < 4 ? yawTo(pf.x, pf.z, t.x, t.z) : this.cameraYaw;
    } else if (stt === S.Draw || stt === S.Aim || stt === S.Shoot) {
      out.faceYaw = pf.aimSet ? Math.atan2(pf.aimDx, pf.aimDz) : this.cameraYaw;
      out.aimPitch = pf.pitch;
    } else if (stt === S.Block) {
      const e = this.nearestHostile(pf, 6);
      out.faceYaw = e ? yawTo(pf.x, pf.z, e.x, e.z) : this.cameraYaw;
    } else if (hostile && fr.speed < 4 && !fr.mounted && stt === S.Idle && !leaving) {
      const e = this.nearestHostile(pf, 9);
      if (e) out.faceYaw = yawTo(pf.x, pf.z, e.x, e.z);
    }
    if (pf.unhorse) { out.unhorse = true; out.horseDown = pf.horseDown; pf.unhorse = false; pf.horseDown = false; }
    // breath spent this step: what the swing cost and what blows took from the guard
    // the step into a blow: he goes in with it, unless he is on him already
    out.lunge = 0;
    if (stt === S.Windup && !fr.mounted && pf.t < pf.dur * 0.95 && pf.heldOn <= 0) {
      const t = pf.target;
      if (!t || gap(pf, t) > Math.max(0.25, (pf.move?.own?.reach ?? pf.gear.weapon.reach) * 0.55)) out.lunge = pf.lunge;
    }
    out.staminaCost = Math.max(0, fr.stamina - pf.stamina) + pf.staminaDebt;
    pf.staminaDebt = 0;
  }

  private nearestHostile(pf: Fighter, within: number): Fighter | null {
    const a = this.arena;
    const fight = a.fights.get(pf.fight);
    if (!fight) return null;
    let best: Fighter | null = null;
    let bd = within;
    for (let si = 0; si < fight.sides.length; si++) {
      if (si === pf.side) continue;
      for (const e of fight.sides[si].members) {
        if (!e.active) continue;
        const d = Math.hypot(e.x - pf.x, e.z - pf.z);
        if (d < bd) { bd = d; best = e; }
      }
    }
    return best;
  }
}

function w(pf: Fighter): { guard: number } { return pf.gear.weapon; }

function armourLook(pf: Fighter, slot: 'armour' | 'helmet'): string | null {
  for (const p of pf.gear.armour) if (p.def.slot === slot) return p.def.look;
  return null;
}

/** How whole the shield of the man he is fighting is, or null when he has none. */
function foeWithShield(a: Arena, pf: Fighter): number | null {
  const t = pf.target;
  return t && t.active && t.fight === pf.fight && t.gear.shield && t.gear.weapon.hands === 1 && gap(pf, t) < 6 ? shieldWhole(a, t) : null;
}
