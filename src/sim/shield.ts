// The board on his arm (docs/WAR.md §Sword and shield). A shield stops a blade and throws it back, and every blow it stops takes
// something out of it: little for a cut, next to nothing for a jab, a great deal for a blow brought down to break it, most of all from
// an axe. At nothing it splits and is no use until it is mended: a smith, a carpenter or an armoury makes it whole for a few pence;
// rawhide and a needle will hold it together anywhere, badly.
//
// Only the player's is kept from one fight to the next, in `state.ext['shield']` (person → which shield → 0..1; not listed = whole).
import type { ActionOption, ActionProvider, TargetRef } from './actions';
import { formatMoney } from './money';
import type { Simulation } from './sim';
import type { GameState, Person, PersonId } from './state';

export const SHIELD_KEY = 'shield';
/** Below this it is split. */
export const SPLIT = 0.02;
/** The best rawhide can do. */
export const BIND_MAX = 0.6;
/** Pence to make a wholly split shield good again. */
const MEND_PRICE = 14;

interface ShieldSave { v: 1; s: Record<string, Record<string, number>> }
const read = (state: GameState): ShieldSave | undefined => state.ext[SHIELD_KEY] as ShieldSave | undefined;

/** Which shield he carries: the hero's worn one, else what is on his arm (`off`: his off-hand equipment); '' = none. */
export function shieldKeyOf(p: Person, off?: string): string {
  if (p.might?.kit) return p.might.kit.shield ? p.might.kit.shieldId ?? p.might.kit.shield : '';
  return off?.startsWith('shield') ? off : '';
}

export function shieldState(state: GameState, person: PersonId, key: string): number {
  return read(state)?.s[String(person)]?.[key] ?? 1;
}

export function setShield(state: GameState, person: PersonId, key: string, value: number): void {
  if (!key) return;
  let s = read(state);
  if (!s) { s = { v: 1, s: {} }; state.ext[SHIELD_KEY] = s; }
  const mine = (s.s[String(person)] ??= {});
  const v = Math.round(Math.max(0, Math.min(1, value)) * 1000) / 1000;
  if (v >= 1) delete mine[key]; else mine[key] = v;
  state.touchExt(SHIELD_KEY);
}

export function shieldWord(v: number): string {
  return v <= SPLIT ? 'split' : v < 0.3 ? 'nearly through' : v < 0.6 ? 'badly hacked' : v < 0.9 ? 'scarred' : 'sound';
}

const MENDERS = new Set(['smithy', 'bloomery', 'carpenter', 'barracks', 'training_yard']);

/** "Have your shield mended" (a smithy, a carpenter's, an armoury) and "Bind your shield with rawhide" (anywhere). */
export function shieldProvider(sim: Simulation, offOf: (p: PersonId) => string | undefined = () => undefined): ActionProvider {
  return {
    id: 'shield',
    list(_ctx, actor, target: TargetRef, out: ActionOption[]) {
      const p = sim.state.persons.get(actor);
      if (!p || p.death || actor !== sim.state.run.playerId) return;
      const key = shieldKeyOf(p, offOf(p.id));
      if (!key) return;
      const v = shieldState(sim.state, actor, key);
      if (v > 0.95) return;
      if (target.kind === 'building') {
        const b = sim.state.buildings.get(target.id);
        if (!b || !MENDERS.has(b.kind) || b.construction < 1) return;
        const price = Math.max(1, Math.round((1 - v) * MEND_PRICE));
        out.push({
          id: 'shield.mend', provider: 'shield', label: `Have your shield mended (${formatMoney(price)})`, category: 'trade', target, enabled: p.money >= price, seconds: 5, range: 7,
          priority: v < 0.4 ? 44 : 7, anim: 'work_hammer', reason: p.money < price ? 'You cannot pay for it' : undefined, preview: `Your shield is ${shieldWord(v)} (${Math.round(v * 100)}%)`, data: { price },
        });
      } else if (target.kind === 'self' && v < BIND_MAX - 0.02) {
        out.push({
          id: 'shield.bind', provider: 'shield', label: 'Bind your shield with rawhide', category: 'work', target, enabled: !sim.hostileNear(), seconds: 10, range: 99,
          priority: v < 0.3 ? 28 : 1, anim: 'kneel', reason: sim.hostileNear() ? 'Not with enemies about' : undefined, preview: `It is ${shieldWord(v)}: this will hold it to ${Math.round(BIND_MAX * 100)}%`,
        });
      }
    },
    complete(_ctx, actor, o) {
      const p = sim.state.persons.get(actor);
      const key = p ? shieldKeyOf(p, offOf(p.id)) : '';
      if (!p || !key) return { ok: false };
      if (o.id === 'shield.mend') {
        const { price } = o.data as { price: number };
        if (p.money < price) return { ok: false, message: 'You cannot pay for it.' };
        p.money -= price;
        sim.state.touch(p);
        setShield(sim.state, actor, key, 1);
        return { ok: true, message: `New boards, new rim: your shield is sound again, for ${formatMoney(price)}.` };
      }
      setShield(sim.state, actor, key, BIND_MAX);
      return { ok: true, message: 'Rawhide and a few nails. It will turn a blow or two.' };
    },
  };
}
