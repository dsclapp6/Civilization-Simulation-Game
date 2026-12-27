// Sitting down among people (docs/INTERIORS.md §Sitting): E at a free place at a table, on a bench or a chair; in an alehouse he calls for ale
// or a hot bowl from his seat, and whoever keeps the house brings it to him.
import type { Zone } from '../agents/zone';
import type { PlayerApi } from '../player/types';
import type { ActionOption, ActionProvider } from '../sim/actions';
import { itemKey, type EconomyApi } from '../sim/economy/types';
import type { Household } from '../sim/state';
import type { Simulation } from '../sim/sim';

const ALE: Record<string, true> = { tavern: true, alehouse: true, brewhouse: true };
const FARE = {
  ale: { label: 'Call for ale', price: 1, good: 'ale', qty: 0.25, call: 'Ale, when you have a hand free!', lines: ['There you are. Drink up.', 'Fresh from the barrel.', 'Mind, that is the strong one.'], after: 'Good ale. The road seems shorter.' },
  bowl: { label: 'Ask for a hot bowl', price: 2, good: 'pottage', qty: 1, call: 'Something hot, if there is any!', lines: ['Pottage, hot.', 'Eat it while it steams.', 'There is meat in it, somewhere.'], after: 'Hot food. You feel the better for it.' },
} as const;
type Fare = keyof typeof FARE;
/** How long a cup lasts (s), and how long he waits for it before he gives up. */
const CUP = 75, PATIENCE = 40;

export class SeatMode {
  private seat: { x: number; z: number; building: number } | null = null;
  private order: { what: Fare; t: number; who: number; out: boolean } | null = null;

  constructor(private readonly sim: Simulation, private readonly player: PlayerApi, private readonly zone: Zone, private readonly economy: EconomyApi) {}

  private house(id: number): Household | undefined { const p = this.sim.state.persons.get(id); return p ? this.sim.state.households.get(p.household) : undefined; }

  private get kind(): string { return this.seat && this.seat.building >= 0 ? this.sim.state.buildings.get(this.seat.building)?.kind ?? '' : ''; }

  provider(): ActionProvider {
    return {
      id: 'seats',
      list: (_ctx, actor, target, out: ActionOption[]) => {
        if (target.kind !== 'ground' || actor !== this.sim.state.run.playerId) return;
        const base = { provider: 'seats', target, seconds: 0, range: 3, category: 'rest' as const, enabled: true };
        if (!this.seat) {
          const b = this.player.body?.();
          const s = b && !this.player.mounted?.() ? this.zone.seatNear(b.x, b.z, b.y, 1.4) : null;
          if (s) out.push({ ...base, id: 'sit', label: s.table ? 'Sit at the table' : 'Sit down', priority: 20 });
          return;
        }
        if (!ALE[this.kind] || this.order || (this.player.cup ?? 0) > 6) return;
        const purse = this.sim.state.persons.get(actor)?.money ?? 0;
        for (const id of ['ale', 'bowl'] as Fare[]) {
          const f = FARE[id];
          out.push({ ...base, id, label: `${f.label} · ${f.price}d`, category: 'trade', priority: id === 'ale' ? 21 : 20, enabled: purse >= f.price, reason: purse >= f.price ? undefined : 'Your purse is empty' });
        }
      },
      complete: (_ctx, _actor, option) => {
        if (option.id === 'sit') {
          const b = this.player.body?.(), s = b ? this.zone.seatNear(b.x, b.z, b.y, 1.6) : null;
          if (!s || !this.player.sitAt?.(s)) return { ok: false, message: 'Somebody has just taken it.' };
          this.seat = { x: s.x, z: s.z, building: s.building };
          this.zone.sitting = this.seat;
          return { ok: true };
        }
        return this.call(option.id as Fare);
      },
    };
  }

  private call(what: Fare): { ok: boolean; message?: string } {
    const s = this.seat, me = this.sim.state.run.playerId, body = this.player.body?.();
    if (!s || !body) return { ok: false };
    this.zone.say(me, FARE[what].call, 2.5);
    const inside = this.zone.indoors.drawn.some((r) => r.inside && r.id === s.building);
    if (inside) {
      const who = this.zone.indoors.bringTo(s.building, s.x, s.z, body.yaw, (id) => this.served(id));
      if (!who) return { ok: false, message: 'Nobody is up to serve you.' };
      this.order = { what, t: 0, who, out: false };
      return { ok: true };
    }
    // out at the tables: whoever works the yard
    let who = 0, bd = 26;
    for (const a of this.zone.agents()) {
      const p = this.sim.state.persons.get(a.personId), c = p?.career;
      if (!p || (c !== 'tavern_keeper' && c !== 'alewife' && c !== 'cook' && c !== 'servant') || a.control !== 'ai') continue;
      const d = Math.hypot(a.x - s.x, a.z - s.z) - (c === 'alewife' || c === 'tavern_keeper' ? 6 : 0);
      if (d < bd) { bd = d; who = p.id; }
    }
    if (!who) return { ok: false, message: 'Nobody is about to serve you.' };
    this.order = { what, t: 0, who, out: true };
    const side = body.yaw + Math.PI / 2;
    this.zone.command(who, { kind: 'goto', x: s.x + Math.sin(side) * 0.75 - Math.sin(body.yaw) * 0.35, z: s.z + Math.cos(side) * 0.75 - Math.cos(body.yaw) * 0.35, main: 'cup' });
    return { ok: true };
  }

  private served(who: number): void {
    const o = this.order, me = this.sim.state.persons.get(this.sim.state.run.playerId);
    this.order = null;
    if (!o || !me || !this.seat) return;
    const f = FARE[o.what], eco = this.economy, keep = this.house(who);
    if (me.money < f.price) { this.zone.say(who, 'Coin first.', 3); return; }
    me.money -= f.price;
    if (keep) keep.purse += f.price;
    const key = itemKey(f.good);
    me.inventory[key] = (me.inventory[key] ?? 0) + f.qty;
    const r = eco.consume(me.id, key, f.qty);
    // (not hungry, not thirsty: it is company, and it goes down all the same)
    if (!r.ok) { me.inventory[key] -= f.qty; if (me.inventory[key] < 1e-6) delete me.inventory[key]; }
    me.needs.rest = Math.min(1, me.needs.rest + 0.03);
    this.sim.state.touch(me);
    this.player.cup = CUP;
    this.zone.say(who, f.lines[(who + Math.floor(this.sim.absDay * 48)) % f.lines.length], 3.5);
    this.sim.events.emit('notify', { kind: 'gain', text: f.after, person: me.id });
  }

  update(dt: number): void {
    const b = this.player.body?.();
    if (this.seat && (!b || !b.sitting || Math.hypot(b.x - this.seat.x, b.z - this.seat.z) > 0.6)) {
      this.seat = null; this.zone.sitting = null; this.player.cup = 0;
    }
    const o = this.order;
    if (!o) return;
    o.t += dt;
    const a = o.out ? this.zone.agent(o.who) : null;
    if (o.out && a && this.seat && Math.hypot(a.x - this.seat.x, a.z - this.seat.z) < 1.35) {
      const who = o.who;
      this.zone.command(who, { kind: 'perform', anim: 'work_lift', mainHand: 'cup', seconds: 2.2, yaw: Math.atan2(this.seat.x - a.x, this.seat.z - a.z) });
      this.served(who);
      return;
    }
    if (!this.seat || o.t > PATIENCE || (o.out && !a)) { if (o.out && a) this.zone.command(o.who, { kind: 'resume' }); this.order = null; }
  }
}
