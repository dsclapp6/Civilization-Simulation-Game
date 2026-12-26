// The high seat (docs/WAR.md §The high seat). A man who has won his lord enough land, and has men of his own at his back, may look at the
// chair at the end of the hall. He says it to the lord's face; it is settled there and then, to the death; and if he is the one who gets
// up, the lord's lands, his men and his wars are his. From then on he serves nobody: `liege` is he himself, the hosts are his own, and
// what they take is his.
import { foundHouse } from '../family';
import { killPerson } from '../succession';
import { fullName, NONE, type Person, type PersonId } from '../state';
import { aliveRetinue, titleOfPlace, type HeroCore } from './campaign';

/** What it takes to be followed: places won, renown, and men of his own. */
export const SEAT = { places: 3, renown: 60, men: 4 } as const;

/** Does he serve nobody but himself? */
export function ownLord(H: HeroCore): boolean { const d = H.data(); return !!d && d.liege !== 0 && d.liege === d.person; }

/** Why nobody would follow him if he took the chair, or null. */
export function seatWhy(H: HeroCore): string | null {
  const d = H.data();
  if (!d) return 'No hero';
  if ((d.conquests ?? 0) < SEAT.places) return `Nobody would follow you yet: ${d.conquests ?? 0} of ${SEAT.places} places won in war.`;
  if (d.renown < SEAT.renown) return `Nobody would follow you yet: renown ${Math.floor(d.renown)} of ${SEAT.renown}.`;
  const n = aliveRetinue(H).length + (d.company?.men.length ?? 0);
  return n < SEAT.men ? `Bring men of your own: ${n} of ${SEAT.men}.` : null;
}

/** The lord's sworn men who stand by him: those of his household and garrison, the best first. */
export function household(H: HeroCore, lord: Person, n: number): PersonId[] {
  const st = H.sim.state, C = H.sim.services.combat;
  return st.residentsOf(lord.settlement).filter((p) => p.id !== lord.id && !p.death && p.sex === 'm' && !p.flags.captive && !p.flags.tale && !(H.data()?.retinue ?? []).includes(p.id)
    && /^(knight|man_at_arms|sergeant|soldier|squire)$/.test(p.career) && !C?.isFighting(p.id)).sort((a, b) => b.skills.melee - a.skills.melee || a.id - b.id).slice(0, n).map((p) => p.id);
}

/** What the lord holds, kept while he lives: the moment he is dead it is his heir's, and the heir is not in the yard with a sword. */
export function noteLands(H: HeroCore): void {
  const d = H.data(), lord = d ? H.sim.state.persons.get(d.liege) : undefined;
  if (d && lord && !lord.death && lord.id !== d.person) d.lordTitles = [...H.sim.state.titlesHeldBy(lord.id)].map((t) => t.id);
}

/** The old lord is dead, and this is his hall. */
export function takeSeat(H: HeroCore, lord: Person): { ok: boolean; places: number; house: string } {
  const d = H.data(), me = H.me(), sim = H.sim, st = sim.state;
  if (!d || !me) return { ok: false, places: 0, house: '' };
  if (!lord.death) noteLands(H);
  const mine = (d.lordTitles ?? []).map((id) => st.titles.get(id)).filter((t) => !!t), home = d.home;
  delete d.lordTitles;
  // a house of his own to hold it with, if he has none yet
  if (!me.house || !st.houses.get(me.house)?.heraldry || st.houses.get(me.house)!.head !== me.id) {
    const h = foundHouse(st, sim.rng('hero.seat'), me, 'noble');
    h.seat = home;
    st.run.houseId = h.id;
  }
  me.estate = 'noble';
  me.rankTier = Math.max(me.rankTier, lord.rankTier, 5) as Person['rankTier'];
  st.touch(me);
  const pol = sim.services.politics as { bestow?(title: number, to: PersonId, liege: PersonId, why: string): { ok: boolean } } | undefined;
  for (const t of mine) pol?.bestow?.(t.id, me.id, NONE, 'taken with the hall');
  delete lord.flags.needed;
  if (!lord.death) killPerson(sim, lord, 'battle', sim.absDay);
  const old = d.liege;
  d.liege = d.person;
  d.wakeAt = d.person;
  d.deserter = d.away = false;
  d.permitTo = 0;
  const places = new Set(d.held ?? []);
  for (const t of mine) if (t.place >= 0 && titleOfPlace(sim, t.place)?.holder === me.id) places.add(t.place);
  // his seat is his own whatever the parchment says
  if (titleOfPlace(sim, home)?.holder === me.id) places.add(home);
  d.held = [...places];
  for (const t of d.tasks) if (t.state === 'active' && (t.giver === old || t.giver === lord.id)) t.state = 'failed';
  d.renown += 20;
  sim.view?.lordsChanged?.();
  const name = st.houses.get(me.house)?.name ?? '';
  st.log(sim.absDay, 'war', `${fullName(me)} slew ${fullName(lord)} in his own hall, and holds his lands.`, [me.id, lord.id]);
  H.touch();
  return { ok: true, places: d.held.length, house: name };
}
