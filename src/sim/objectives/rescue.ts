// Rescue missions (overhaul): one of yours carried off by raiders, or held by the enemy, is a matter in your charge until they
// are free or lost. The journal has it, the beacon points at the gaol where they are held, and the verbs are at the gaol door
// (src/sim/raids: smuggle them out after dark, bribe the gaoler, pay the ransom); the Captives page can also pay or send
// smugglers. However they come out, the matter is done; sold to slavers or dead, it has failed.
import { formatDate } from '../../core/time';
import type { Obj } from './core';
import { buildingTarget, placeTarget } from './places';

/** Opens a matter for each of the player's people held, and closes those whose person is out (or lost). Returns how many opened. */
export function rescueHour(O: Obj): number {
  const raids = O.sim.services.raids;
  const me = O.me;
  if (!raids || !me) return 0;
  let n = 0;
  // close what is settled
  for (const o of O.active()) {
    if (o.source !== 'charge' || o.data?.kind !== 'rescue') continue;
    const who = Number(o.data.who);
    if (raids.takenOf(who)) continue;
    const p = O.state.persons.get(who);
    O.finish(o, p && !p.death && !p.flags.captive ? 'done' : 'failed', p && !p.death ? 'free' : 'lost');
  }
  for (const v of raids.taken()) {
    if (!v.mine || v.person === me.id) continue;
    const key = `rescue:${v.person}:${Math.floor(v.since)}`;
    if (O.save.seen[key] !== undefined || O.active().some((o) => o.key === key)) continue;
    const p = O.state.persons.get(v.person);
    if (!p || p.death) continue;
    O.save.seen[key] = O.dayNo;
    const s = O.settlementById.get(v.held);
    const b = v.building >= 0 ? O.state.buildings.get(v.building) : undefined;
    const target = b ? buildingTarget(O, b, v.place) : placeTarget(s?.name ?? 'where they are held', s?.x ?? 0, s?.z ?? 0);
    const from = O.settlementById.get(v.from)?.name ?? 'home';
    const they = p.sex === 'f' ? 'She' : 'He';
    const sold = Number.isFinite(v.sellDay) ? ` and will be sold to slavers on ${formatDate(v.sellDay)}` : '';
    const o = O.add({
      source: 'charge',
      key,
      title: `Free ${p.first}`,
      why: `${v.kind === 'war' ? `${v.band} took ${p.first} prisoner` : `${v.band} carried ${p.first} off from ${from}`}. ${they} is held in ${v.place}${sold}. Pay the ransom, bribe the gaoler, send smugglers, or go there after dark and get ${p.sex === 'f' ? 'her' : 'him'} out yourself — caught, you are taken.`,
      dueDay: Number.isFinite(v.sellDay) ? v.sellDay : undefined,
      data: { kind: 'rescue', who: v.person, sid: v.held, cost: v.ransom },
      steps: [
        { text: `Go to ${s?.name ?? 'the place'}, where ${p.first} is held`, hint: `${v.place} · or pay or send smugglers from the Captives page`, target, m: { k: 'reach', x: target.x, z: target.z, r: 40 } },
        {
          text: `Get ${p.first} out: smuggle ${p.sex === 'f' ? 'her' : 'him'} out after dark, bribe the gaoler, or pay the ransom`,
          hint: 'At the door of the gaol (E). Stealth and the night help; a steady hand at the bar', target,
          m: b ? { k: 'act', ids: ['raids.smuggle', 'raids.bribe', 'raids.ransom'], need: 1, at: { kind: 'building', id: b.id } } : { k: 'act', ids: ['raids.smuggle', 'raids.bribe', 'raids.ransom'], need: 1 },
        },
      ],
    });
    if (o) n++;
  }
  return n;
}
