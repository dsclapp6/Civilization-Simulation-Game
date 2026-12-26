// Held for a price (docs/INTERIORS.md §Ransom or oath). A man of some name is worth more alive than dead, and whoever keeps him in a cell
// will say what he wants for him: silver, by his name and by how far he is out of his depth in that country, or his oath. The silver may be
// more than he has. The oath costs nothing on the day: he walks out by the front door with his arms on, sworn to the lord of the place.
// But he had a lord before, and that one does not forgive it. He takes back nothing by letter: he sends riders, for as long as he lives.
// The tale goes on in the new lord's service, with the old one as its enemy.
import { fullName, NONE, type PersonId } from '../state';
import { titleOfPlace, type HeroCore } from './campaign';
import { tideSave, styled } from './tide';
import * as ST from './story';

export interface Nemesis { lord: PersonId; /** His seat. */ sid: number; since: number }
export interface Terms {
  lord: PersonId; name: string; price: number; purse: number;
  /** Why it cannot be done, or undefined. */
  noPay?: string; noOath?: string;
}

/** How long his riders look for a man who changed sides (days: he lives with it until one of them is dead). */
const FOREVER = 100_000;

/** What they want for him under this place. `purse`: what they took off him. */
export function terms(H: HeroCore & { lordOf(sid: number): PersonId }, sid: number, purse: number): Terms | null {
  const d = H.data(), s = H.sim.world.settlements[sid], me = H.me();
  if (!d || !s || !me) return null;
  const id = H.lordOf(sid), lord = id ? H.sim.state.persons.get(id) : undefined, alive = !!lord && !lord.death && id !== d.person;
  const gap = Math.max(0, H.levelAt(s.x, s.z) - d.level), own = d.liege === d.person;
  // (his name puts it up, and so does being where he has no business to be; a lord in his own right is worth two of a sworn man)
  const price = Math.round((70 + 16 * d.level + d.renown) * (1 + 0.12 * gap) * (own ? 2 : 1) * (d.foes.includes(id) ? 1.5 : 1) / 6) * 6;
  const t: Terms = { lord: alive ? id : 0, name: alive ? fullName(lord!) : `the lord of ${s.name}`, price, purse };
  if (purse < price) t.noPay = 'There was not so much in your purse.';
  if (!alive) t.noOath = 'There is nobody here to swear to.';
  else if (own) t.noOath = 'You kneel to nobody now.';
  else if (id === d.liege) t.noOath = 'You are sworn to him already.';
  else if (d.foes.includes(id)) t.noOath = 'He remembers that you left him.';
  return t;
}

/** He changes sides: the oath, the land he held, the tale, and the enemy he has made. Returns what is told. */
export function turnCoat(H: HeroCore, lordId: PersonId, standing: (sid: number, by: number, why: string) => void): string | null {
  const d = H.data(), st = H.sim.state, lord = st.persons.get(lordId), me = H.me();
  if (!d || !me || !lord || lord.death || lordId === d.liege || lordId === d.person) return null;
  const old = d.liege, was = st.persons.get(old), oldHome = d.home, home = lord.settlement;
  const pol = H.sim.services.politics as { bestow?(title: number, to: PersonId, liege: PersonId, why: string): { ok: boolean } } | undefined;
  const mil = H.sim.services.military as { declareFeud?(a: number, b: number, days?: number, why?: string): void } | undefined;
  d.liege = lordId; d.home = home; d.wakeAt = lordId;
  d.deserter = d.away = false; d.permitTo = 0;
  for (const t of d.tasks) if (t.state === 'active' && t.giver === old) t.state = 'failed';
  // what he was given to hold goes over with him
  for (const sid of d.held ?? []) { const t = titleOfPlace(H.sim, sid); if (t?.holder === me.id) pol?.bestow?.(t.id, me.id, lordId, 'sworn over'); }
  d.renown = Math.max(0, d.renown - 12);
  standing(home, 12, 'you swore to their lord');
  if (old && old !== d.person && was && !was.death) {
    if (!d.foes.includes(old)) d.foes.push(old);
    makeNemesis(H, old, oldHome);
    if (was.house && lord.house && was.house !== lord.house) mil?.declareFeud?.(was.house, lord.house, 40, `the oath of ${fullName(me)}`);
    standing(oldHome, -30, 'you swore to another lord');
  }
  const S = ST.storyOf(d);
  if (S?.on) ST.newService(H, S, home, oldHome, lordId, old);
  st.log(H.day, 'war', `${fullName(me)} knelt to ${fullName(lord)}${was ? `, and ${fullName(was)} calls it treason` : ''}.`, [me.id, lordId]);
  H.sim.view?.lordsChanged?.();
  H.touch();
  return was && !was.death && old !== d.person ? fullName(was) : '';
}

/** The lord he left: his riders are after him until one of the two is dead. */
export function makeNemesis(H: HeroCore, lord: PersonId, sid: number): void {
  const d = H.data(), p = H.sim.state.persons.get(lord), t = tideSave(H);
  if (!d || !p || !t) return;
  d.nemesis = { lord, sid, since: H.day };
  t.foes = t.foes.filter((f) => !f.lord);
  t.foes.push({ house: p.house || NONE, sid, by: styled(H, p.house) || fullName(p), until: H.day + FOREVER, next: H.day + 1.2, sent: 0, lord });
  t.word.unshift({ day: Math.floor(H.day), text: `A letter from ${fullName(p)}: "I gave you a horse, a roof and my name to stand behind. Keep the horse. You will want it."`, sid });
  H.touch();
}

/** Is it still so? Once he is dead, or the hero is his man again, it is over. */
export function nemesisTick(H: HeroCore): void {
  const d = H.data(), n = d?.nemesis;
  if (!d || !n) return;
  const p = H.sim.state.persons.get(n.lord);
  if (p && !p.death && d.liege !== n.lord) return;
  endNemesis(H, `${p ? fullName(p) : 'The lord you left'} is dead. Nobody is looking for you on the roads for that any more.`);
}
export function endNemesis(H: HeroCore, text: string): void {
  const d = H.data(), n = d?.nemesis;
  if (!d || !n) return;
  delete d.nemesis;
  if (d.tide) d.tide.foes = d.tide.foes.filter((f) => f.lord !== n.lord);
  H.notify('quest', text);
  H.touch();
}
