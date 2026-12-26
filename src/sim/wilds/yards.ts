// The engineers' yard (docs/WAR.md §Engines): in a city that builds throwing engines two of them stand on open ground by its barracks, for all
// to see, and its master engineer sells one to a man who is somebody there. It goes with the host he marches in, and to the walls he holds.
import type { SiegeWorkDrawItem } from '../../core/view';
import type { ActionOption, ActionOutcome, TargetRef } from '../actions';
import { engineCities, enginesOf, ENGINE_PRICE, giveEngine, MOST_ENGINES } from '../military/engines';
import { militaryContext } from '../military';
import { formatMoney } from '../money';
import type { Simulation } from '../sim';
import type { WildThing } from '../wave3';
import type { Wave3Deps } from '../wave3deps';

export const YARD_ID = 33_000_000;
/** How well he must be thought of in the city before its engineer will sell to him. */
const KNOWN = 0;

export class Yards {
  private readonly at = new Map<number, Array<{ x: number; z: number; yaw: number }>>();
  private readonly draws: SiegeWorkDrawItem[] = [];
  constructor(private readonly sim: Simulation, private readonly deps: Wave3Deps) {}

  private here(x: number, z: number): number {
    for (const sid of engineCities(this.sim.world)) { const s = this.sim.world.settlements[sid]; if (Math.hypot(s.x - x, s.z - z) < s.radius + 60) return sid; }
    return -1;
  }

  /** Where the two of them stand: open ground near the barracks, or the middle of the place. */
  private spots(sid: number): Array<{ x: number; z: number; yaw: number }> {
    const had = this.at.get(sid);
    if (had) return had;
    const nav = this.deps.zone?.nav, s = this.sim.world.settlements[sid], b0 = this.deps.player?.body();
    if (!nav || !b0 || Math.hypot(b0.x - s.x, b0.z - s.z) > s.radius + 40) return [];
    const list = this.sim.state.buildingsAt.get(sid) ?? [], by = list.find((b) => b.kind === 'barracks') ?? list.find((b) => b.kind === 'training_yard') ?? s;
    const out: Array<{ x: number; z: number; yaw: number }> = [];
    for (let r = 9; r < 70 && out.length < 2; r += 4) for (let k = 0; k < 16 && out.length < 2; k++) {
      const a = k * 0.3927 + r, x = by.x + Math.sin(a) * r, z = by.z + Math.cos(a) * r;
      if (out.some((q) => Math.hypot(q.x - x, q.z - z) < 9)) continue;
      let free = nav.walkable(x, z);
      for (let j = 0; free && j < 10; j++) for (const rr of [2.2, 4.4]) if (!nav.walkable(x + Math.sin(j * 0.628) * rr, z + Math.cos(j * 0.628) * rr)) { free = false; break; }
      if (free) out.push({ x, z, yaw: Math.atan2(x - s.x, z - s.z) });
    }
    this.at.set(sid, out);
    return out;
  }

  works(): readonly SiegeWorkDrawItem[] {
    const b = this.deps.player?.body(), L = this.draws;
    L.length = 0;
    const sid = b ? this.here(b.x, b.z) : -1;
    if (sid < 0) return L;
    this.spots(sid).forEach((p, i) => L.push({ id: YARD_ID + sid * 2 + i, kind: i ? 'mangonel' : 'trebuchet', x: p.x, y: this.sim.world.heightAt(p.x, p.z), z: p.z, yaw: p.yaw, swing: 0, state: 'ok' }));
    return L;
  }

  near(x: number, z: number, r: number, out: WildThing[]): void {
    const sid = this.here(x, z);
    if (sid < 0) return;
    this.spots(sid).forEach((p, i) => { if (Math.hypot(p.x - x, p.z - z) < r + 4) out.push({ id: YARD_ID + sid * 2 + i, x: p.x, z: p.z, label: 'Catapult', kind: 'wagon' }); });
  }

  /** Whose host and walls they would serve: his own House if he bears arms, else his lord's. */
  private house(): number {
    const st = this.sim.state, me = st.persons.get(st.run.playerId), h = me ? st.houses.get(me.house) : undefined;
    if (me && h?.heraldry && h.head === me.id) return h.id;
    const lord = this.sim.services.hero?.save()?.liege ?? 0;
    return st.persons.get(lord)?.house ?? me?.house ?? 0;
  }

  list(target: TargetRef, out: ActionOption[]): boolean {
    if (target.kind !== 'item' || target.id < YARD_ID || target.id >= YARD_ID + 1_000_000) return false;
    const sid = (target.id - YARD_ID) >> 1, me = this.sim.state.persons.get(this.sim.state.run.playerId), house = this.house();
    if (!me) return true;
    const have = enginesOf(militaryContext(this.sim), house), stand = this.sim.services.standing?.of?.(sid) ?? 0;
    const reason = !house ? 'You march in no host, and hold no walls to set it on.' : have >= MOST_ENGINES ? `You have ${MOST_ENGINES} already: more than you have men to serve.` : stand < KNOWN ? 'They sell to nobody they mistrust.'
      : me.money < ENGINE_PRICE ? `It costs ${formatMoney(ENGINE_PRICE)}.` : undefined;
    out.push({ provider: 'wilds', id: 'wilds.engine', label: `Buy a catapult (${formatMoney(ENGINE_PRICE)})`, category: 'use', target, enabled: !reason, reason, range: 7, priority: 60, seconds: 1.5, preview: 'It goes with the host you march in, and stands within the walls your House holds' });
    return true;
  }

  complete(o: ActionOption, fraction: number): ActionOutcome | null {
    if (o.id !== 'wilds.engine') return null;
    const me = this.sim.state.persons.get(this.sim.state.run.playerId), house = this.house();
    if (!me || fraction < 1 || !house || me.money < ENGINE_PRICE) return { ok: false };
    me.money -= ENGINE_PRICE;
    this.sim.state.touch(me);
    const n = giveEngine(militaryContext(this.sim), house);
    return { ok: true, message: n > 1 ? `That makes ${n} of them for your host.` : 'It will be taken down and sent after your host.' };
  }
}
