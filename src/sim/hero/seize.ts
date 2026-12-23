// Taking a village with your own men (docs/WAR.md §Taking a place). A walled town needs a host and a siege; a village is held by its
// green. Come to its standard with at least four men of your own and pull the flag down: the men who keep the place turn out, with the
// lord of it (or his captain) before the hall, and the same rule decides as in a storm: nine in ten of them down with more of yours
// standing, or half of them down and their lord beaten. Then your flag goes up and the men who are left change their coats.
import { bannerSpots } from '../banners';
import { whoHolds } from '../military/battle';
import { militaryContext } from '../military';
import type { ActionOption } from '../actions';
import type { FightResult } from '../wave3';
import type { WarCombatApi } from '../military/war';
import { NONE, type PersonId } from '../state';
import * as C from './campaign';
import { followers } from './company';

export const SEIZE_MEN = 4;
/** How near the standard he must stand (m), and how near his men must be to count. */
const REACH = 9, WITH_HIM = 60;
/** Days a House whose village was taken stays an enemy in the field. */
const FEUD_DAYS = 40;

export interface SeizePorts {
  H: C.HeroCore;
  zone?: { agent(id: PersonId): { x: number; z: number } | null | undefined };
  combat?: Pick<WarCombatApi, 'engage'>;
  at: { x: number; z: number } | null;
}

let underWay: { fight: number; sid: number; house: number } | null = null;
export function seizing(): number { return underWay?.sid ?? -1; }
export function resetSeize(): void { underWay = null; }

/** The village whose standard he stands at, if it is held by a House outside his lord's realm; else null. */
export function villageAt(p: SeizePorts): { sid: number; name: string; house: number } | null {
  const at = p.at, world = p.H.sim.world;
  if (!at) return null;
  for (const s of world.settlements) {
    if ((s.kind !== 'village' && s.kind !== 'hamlet') || Math.hypot(s.x - at.x, s.z - at.z) > s.radius + 40) continue;
    const pole = bannerSpots(world, s, p.H.sim.state.buildingsAt.get(s.id) ?? []).find((b) => b.form === 'standard');
    if (!pole || Math.hypot(pole.x - at.x, pole.z - at.z) > REACH) continue;
    const house = holder(p, s.id) || p.H.foreignHouseOf(s.id);
    return house && !ours(p, house) ? { sid: s.id, name: s.name, house } : null;
  }
  return null;
}

const holder = (p: SeizePorts, sid: number): number => p.H.sim.services.military?.holderOf?.(sid) ?? 0;

/** The House that would hold it: his own if he heads one with arms, else his lord's. */
export function forWhom(H: C.HeroCore): number {
  const me = H.me(), d = H.data();
  const own = me ? H.sim.state.houses.get(me.house) : undefined;
  return own?.heraldry && own.head === me!.id ? own.id : d ? H.houseOfPerson(d.liege) : 0;
}
function ours(p: SeizePorts, house: number): boolean {
  const d = p.H.data();
  return house === forWhom(p.H) || (!!d && house === p.H.houseOfPerson(d.liege));
}

function company(p: SeizePorts): PersonId[] {
  return followers(p.H, C.aliveRetinue(p.H)).filter((m) => { const a = p.zone?.agent(m.id); return !!a && !!p.at && Math.hypot(a.x - p.at.x, a.z - p.at.z) < WITH_HIM; }).map((m) => m.id);
}

export function seizeOption(p: SeizePorts): Pick<ActionOption, 'id' | 'label' | 'enabled' | 'reason' | 'preview'> | null {
  if (underWay) return null;
  const v = villageAt(p);
  if (!v) return null;
  const men = company(p).length;
  const reason = !forWhom(p.H) ? 'You serve no lord, and bear no arms to fly here.' : men < SEIZE_MEN ? `Bring at least ${SEIZE_MEN} men of your own (you have ${men}).` : undefined;
  return { id: 'hero.seize', label: `Pull down the flag and take ${v.name}`, enabled: !reason, reason, preview: 'Its garrison turns out. Break nine in ten of them, or half of them and their lord.' };
}

export function seize(p: SeizePorts): { ok: boolean; message?: string } {
  const v = villageAt(p), me = p.H.me(), sim = p.H.sim;
  const men = company(p);
  if (!v || !me || !p.combat || men.length < SEIZE_MEN) return { ok: false, message: 'Not here.' };
  C.stiffen(sim, v.sid);
  const mil = sim.services.military as { armyOf?(person: number): number } | undefined;
  const garrison = C.soldiersAt(sim, v.sid).filter((x) => !mil?.armyOf?.(x.id));
  const head = sim.state.houses.get(v.house)?.head ?? NONE;
  const lord = sim.state.persons.get(head);
  if (lord && !lord.death && lord.settlement === v.sid && !garrison.includes(lord) && lord.sex === 'm') garrison.push(lord);
  if (!garrison.length) { take(p.H, v.sid, v.name); return { ok: true, message: `Nobody is left to hold ${v.name}. Your flag goes up.` }; }
  try { (sim.services.military as { declareFeud?(a: number, b: number, days: number, why: string): void } | undefined)?.declareFeud?.(forWhom(p.H), v.house, FEUD_DAYS, `the taking of ${v.name}`); } catch { /* a world without wars */ }
  const holds = whoHolds(militaryContext(sim), { settlement: v.sid }, garrison);
  const fight = p.combat.engage(
    [{ faction: 'player', people: [me.id, ...men] }, { faction: `house:${v.house}`, people: garrison.map((x) => x.id) }],
    { at: p.at!, reason: 'storm', yieldAllowed: true, command: { side: 0, span: men.length }, siege: { settlement: v.sid, attackers: 0, defenders: 1, rams: 0, ladders: 0, engines: 0, camp: p.at!, ...holds } },
  );
  if (!fight) return { ok: false, message: 'They will not come out.' };
  underWay = { fight, sid: v.sid, house: v.house };
  sim.services.standing?.change(v.sid, -25, 'you came to take the village');
  return { ok: true, message: `The flag of ${v.name} comes down. To arms!` };
}

/** The fight for the village is over. */
export function seizeEnded(H: C.HeroCore, r: Pick<FightResult, 'id' | 'winner' | 'taken'>): void {
  if (!underWay || underWay.fight !== r.id) return;
  const { sid } = underWay;
  underWay = null;
  const name = H.sim.world.settlements[sid]?.name ?? 'the village';
  if (r.taken || r.winner === 'player') take(H, sid, name);
  else H.notify('loss', `${name} is still theirs.`);
}

function take(H: C.HeroCore, sid: number, name: string): void {
  const house = forWhom(H);
  const mil = H.sim.services.military as { occupy?(settlement: number, by: number): void } | undefined;
  mil?.occupy?.(sid, house);
  H.gainXp(120, `${name} taken`);
  H.notify('gain', `${name} is taken. Your colours fly over it.`);
  C.conquered(H, sid);
}
