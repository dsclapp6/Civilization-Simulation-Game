// The people about when something goes wrong (docs/WORKSHOPS.md §When it goes wrong): each is given a short run of things to do — get
// out of the way, run to somebody who is down, take a place in the line of buckets — and then goes back to his own day. One job at a
// time; what matters more takes a man from what matters less. A fight always has the first claim on him.
import { hash01, hash3 } from '../../core/math';
import type { AgentOrder, ZoneAgent, ZoneApi } from '../../agents/types';
import type { Simulation } from '../sim';
import { ageYears, fullName, type Person, type PersonId } from '../state';
import type { HarmResult } from '../wave3';

export type Step = AgentOrder | (() => void);
/** What matters more takes a man from what matters less. */
export const Prio = { Look: 0, Fire: 1, Aid: 2, Evade: 3, Hurt: 4 } as const;

interface Task { prio: number; steps: Step[]; i: number; t: number; called: boolean; done?: () => void }

/** An order that has not come to its end by then is given up (s). */
const LONGEST = 24;

const CRIES = ['My leg! Oh God, my leg!', 'Help me! I cannot get up!', 'Ahh! My arm!', 'Somebody! Help!', 'Get it off me!'];
const HELPERS = ['Lie still. Let me see it.', 'Hold on. We have you.', 'Fetch the healer! Somebody!', 'Give him air. Stand back.', 'Can you move your fingers? Good.'];
const HELPERS_F = ['Lie still. Let me see it.', 'Hold on. We have you.', 'Fetch the healer! Somebody!', 'Give her air. Stand back.', 'Can you move your fingers? Good.'];
const DEAD = ['God have mercy.', 'It is no use. He is gone.', 'Fetch the priest.', 'Cover his face.'];
const DEAD_F = ['God have mercy.', 'It is no use. She is gone.', 'Fetch the priest.', 'Cover her face.'];

export class Folk {
  private readonly tasks = new Map<PersonId, Task>();
  private said = 0;
  clock = 0;

  constructor(readonly sim: Simulation, private readonly getZone: () => ZoneApi | undefined, private readonly getBody: () => { x: number; y?: number; z: number } | null) {}

  get zone(): ZoneApi | undefined { return this.getZone(); }
  get playerId(): PersonId { return this.sim.state.run.playerId; }
  body(): { x: number; y?: number; z: number } | null { return this.sim.services.below?.inside?.() ? null : this.getBody(); }
  person(id: PersonId): Person | undefined { return this.sim.state.persons.get(id); }
  notify(kind: 'info' | 'gain' | 'warn' | 'danger' | 'loss', text: string): void { this.sim.events.emit('notify', { kind, text, person: this.playerId }); }
  noise(sfx: string, x: number, z: number, gain = 1, reach = 90, pitch = 1): void { this.sim.events.emit('noise', { sfx, x, z, gain, reach, pitch }); }

  /** Is he his own man just now: up and about, not fighting, not bound, not on somebody's errand, and at nothing here that matters more? */
  free(ag: ZoneAgent, prio: number): boolean {
    const id = ag.personId;
    if (id === this.playerId || !ag.visible) return false;
    const t = this.tasks.get(id);
    if (t) return t.prio < prio;
    if (ag.control === 'script') return false;
    const p = this.person(id);
    if (!p || p.death || p.flags.captive || p.flags.tale) return false;
    return !this.sim.services.combat?.isFighting(id);
  }

  grown(ag: ZoneAgent): boolean { const p = this.person(ag.personId); const a = p ? ageYears(p, this.sim.absDay) : 0; return a >= 14 && a < 66; }

  /** One who works with his hands: a lord sees to it that others do. */
  hand(ag: ZoneAgent): boolean { return this.grown(ag) && this.person(ag.personId)?.estate !== 'noble'; }

  /** The nearest free people round a point, nearest first. */
  near(x: number, z: number, range: number, n: number, prio: number, ok?: (ag: ZoneAgent) => boolean): ZoneAgent[] {
    const out: Array<{ ag: ZoneAgent; d: number }> = [];
    for (const ag of this.zone?.agents() ?? []) {
      const d = Math.hypot(ag.x - x, ag.z - z);
      if (d <= range && this.free(ag, prio) && (!ok || ok(ag))) out.push({ ag, d });
    }
    return out.sort((a, b) => a.d - b.d || a.ag.personId - b.ag.personId).slice(0, n).map((o) => o.ag);
  }

  has(id: PersonId): boolean { return this.tasks.has(id); }
  prioOf(id: PersonId): number { return this.tasks.get(id)?.prio ?? -1; }

  /** Gives him these things to do, one after another; false when he is at something that matters as much. `at`: he was indoors, and comes out there. */
  give(id: PersonId, prio: number, steps: Step[], done?: () => void, at?: { x: number; z: number; yaw?: number }): boolean {
    const zone = this.zone, had = this.tasks.get(id);
    if (!zone || (had && had.prio >= prio)) return false;
    if (at) zone.summon?.(id, at.x, at.z, at.yaw ?? 0);
    this.tasks.set(id, { prio, steps, i: -1, t: 0, called: !!at || !!had?.called, done });
    this.next(id);
    return true;
  }

  /** The same work goes on with other things to do; false when he is no longer at it. */
  swap(id: PersonId, prio: number, steps: Step[], done?: () => void): boolean {
    const t = this.tasks.get(id);
    if (!t || t.prio !== prio) return false;
    this.tasks.set(id, { prio, steps, i: -1, t: 0, called: t.called, done });
    this.next(id);
    return true;
  }

  drop(id: PersonId): void {
    const t = this.tasks.get(id);
    if (!t) return;
    this.tasks.delete(id);
    if (this.sim.services.combat?.isFighting(id)) return;
    if (t.called) this.zone?.dismiss?.(id); else this.zone?.command(id, { kind: 'resume' });
  }

  private next(id: PersonId): void {
    const t = this.tasks.get(id);
    if (!t) return;
    for (;;) {
      t.i++; t.t = 0;
      const s = t.steps[t.i];
      if (s === undefined) {
        // (at the end of it he may be given more of the same: the next bucket)
        const d = t.done;
        t.done = undefined;
        d?.();
        if (this.tasks.get(id) === t) this.drop(id);
        return;
      }
      if (typeof s !== 'function') { this.zone?.command(id, s); return; }
      s();
      if (this.tasks.get(id) !== t) return; // (what he did gave him something else to do)
    }
  }

  step(dt: number): void {
    this.clock += dt;
    if (this.said > 0) this.said -= dt;
    for (const [id, t] of [...this.tasks]) {
      const ag = this.zone?.agent(id);
      if (!ag || this.person(id)?.death || this.sim.services.combat?.isFighting(id)) { this.tasks.delete(id); continue; }
      t.t += dt;
      const s = t.steps[t.i];
      const limit = s && typeof s !== 'function' && s.kind === 'perform' ? s.seconds + 0.5 : LONGEST;
      if ((t.t > 0.12 && !ag.order) || t.t > limit) this.next(id);
    }
  }

  say(id: PersonId, text: string, seconds = 3): void { this.zone?.say(id, text, seconds); }

  /** Out of the way, square to a line or away from a point. */
  dodge(ag: ZoneAgent, from: { x: number; z: number }, cry = false): boolean {
    const ok = this.give(ag.personId, Prio.Evade, [{ kind: 'flee', from }]);
    if (ok && cry) this.say(ag.personId, 'Look out!', 2);
    return ok;
  }

  // ---------------------------------------------------------------------------------------------
  // Hurt
  // ---------------------------------------------------------------------------------------------

  /** Something strikes a person: the wound, the fall, and whoever is near runs to them. `drop`: he came down from that high up (m). */
  strike(id: PersonId, intensity: number, cause: string, o: { x?: number; z?: number; drop?: number; quiet?: boolean } = {}): HarmResult {
    const combat = this.sim.services.combat, p = this.person(id), zone = this.zone;
    if (!combat || !p || p.death) return 'unhurt';
    const ag = zone?.agent(id), x = o.x ?? ag?.x ?? 0, z = o.z ?? ag?.z ?? 0, yaw = ag?.yaw ?? 0;
    const fighting = combat.isFighting(id);
    const r = combat.harm(id, intensity, cause);
    if (id === this.playerId) return r;
    if (fighting) { combat.knock?.(id, 2.5); return r; }
    if (r === 'dead') {
      (this.sim.services.wilds as unknown as { things?: { layBody(id: number, name: string, x: number, z: number): void } } | undefined)?.things?.layBody(id, fullName(p), x, z);
      this.tasks.delete(id);
      if (!o.quiet) this.notify('loss', `${fullName(p)} is dead: ${cause}.`);
      this.gather(id, x, z, true);
      return r;
    }
    if (o.drop) zone?.summon?.(id, x, z, yaw);
    const held = this.tasks.get(id);
    if (held) this.tasks.delete(id);
    if (r === 'unhurt') { this.give(id, Prio.Hurt, [{ kind: 'perform', anim: 'stagger', seconds: 0.9 }], undefined, o.drop ? { x, z, yaw } : undefined); return r; }
    const lie = r === 'down' ? 22 : 9 + 5 * hash01(id, Math.floor(this.clock), 5);
    this.give(id, Prio.Hurt, [
      { kind: 'perform', anim: 'fall', seconds: 1.1 },
      () => this.say(id, CRIES[hash3(id, Math.floor(this.clock), 3) % CRIES.length], 4),
      { kind: 'perform', anim: 'dead', seconds: lie },
      { kind: 'perform', anim: 'kneel', seconds: 2.4 },
    ], undefined, o.drop || held?.called ? { x, z, yaw } : undefined);
    if (!o.quiet) this.notify('warn', `${fullName(p)} is hurt: ${cause}.`);
    this.gather(id, x, z, false);
    return r;
  }

  /** Two of those near kneel to the one who is down; a few more stop and look on. */
  private gather(id: PersonId, x: number, z: number, dead: boolean): void {
    const near = this.near(x, z, 34, 6, Prio.Aid, (a) => a.personId !== id && this.grown(a));
    const she = this.person(id)?.sex === 'f';
    near.forEach((a, i) => {
      const ang = Math.atan2(a.x - x, a.z - z), help = i < 2, gap = help ? 0.95 : 2.6 + 0.5 * hash01(a.personId, 3);
      const to = { x: x + Math.sin(ang) * gap, z: z + Math.cos(ang) * gap };
      const yaw = Math.atan2(x - to.x, z - to.z);
      const lines = dead ? (she ? DEAD_F : DEAD) : (she ? HELPERS_F : HELPERS);
      this.give(a.personId, Prio.Aid, help
        ? [{ kind: 'goto', ...to, run: true }, () => { if (this.said <= 0) { this.said = 1.6; this.say(a.personId, lines[hash3(a.personId, id) % lines.length], 3.5); } }, { kind: 'perform', anim: 'kneel', seconds: dead ? 7 : 10, yaw }]
        : [{ kind: 'goto', ...to }, { kind: 'perform', anim: 'idle', seconds: 6 + 4 * hash01(a.personId, 9), yaw }]);
    });
  }
}
