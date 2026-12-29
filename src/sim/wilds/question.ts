// Who goes there? (docs/ROADS.md §Patrols and watchmen): how the player stands with the lord of a place, and the questioning of an
// armed stranger by that lord's men — on the road (parties.ts), at their camp (camps.ts), at the edge of a village (perimeter.ts).
// One set of answers and what comes of each; the asker decides what "pass", "turn back" and "fight" mean where he stands.
import { clamp } from '../../core/math';
import { formatMoney } from '../money';
import type { Simulation } from '../sim';
import { HATED, DISTRUSTED, LIKED } from '../standing';
import { fullName, type Person } from '../state';
import { received } from './halls';
import type { Meeting } from './parties';

/**
 * 'ours'      his own lord's realm, or no lord at all: nobody asks
 * 'friend'    another's land where he is liked, or allied to his lord
 * 'stranger'  another's land, at peace
 * 'enemy'     his lord is at war with theirs
 * 'wanted'    hated there, an oathbreaker, a deserter
 */
export type Footing = 'ours' | 'friend' | 'stranger' | 'enemy' | 'wanted';

export function footing(sim: Simulation, settlement: number): Footing {
  const me = sim.state.persons.get(sim.state.run.playerId);
  if (!me || settlement < 0) return 'ours';
  const hero = sim.services.hero;
  const d = hero?.save();
  const own = sim.services.territory?.ownerOf?.(settlement);
  const lord = own?.lord || own?.holder || 0;
  // (in irons he is no stranger there: everybody knows whose he is)
  if (d?.bond && (settlement === d.bond.sid || settlement === d.bond.place || settlement === d.bond.to || lord === d.bond.lord)) return 'ours';
  if (lord && lord === me.id) return 'ours';
  const st = sim.services.standing?.of(settlement) ?? 0;
  if (st <= HATED || (d && ((lord && d.foes.includes(lord)) || (d.deserter && settlement === d.home)))) return 'wanted';
  const mine = d ? sim.state.persons.get(d.liege)?.house ?? me.house : me.house;
  const theirs = sim.services.military?.holderOf?.(settlement) || own?.house || 0;
  if (!theirs || !mine || theirs === mine) return 'ours';
  if (sim.services.military?.hostile?.(mine, theirs)) return 'enemy';
  const s = sim.services.politics?.stance(mine, theirs);
  if (s === 'war') return 'enemy';
  if (s === 'vassal' || s === 'liege' || s === 'kin') return 'ours';
  if (s === 'alliance' || s === 'trade' || st >= LIKED) return 'friend';
  return 'stranger';
}

/** Does he come as a man of war: a blade in his hand, or a company at his back? */
export function armedCompany(sim: Simulation, drawn: boolean): boolean {
  return drawn || (sim.services.hero?.band?.().length ?? 0) >= 3;
}

export interface Asker {
  key: string;
  title: string;
  /** Who stands before him ("Sergeant Osric and three men of Fenchester"). */
  who: string;
  settlement: number;
  /** Where he is asked decides the line and whether he can simply turn back. */
  where: 'road' | 'camp' | 'edge' | 'ward';
  men: number;
  level: number;
}

const LINE: Record<Asker['where'], string> = {
  road: 'Hold there! You carry arms on our lord\'s road. Who are you, and whose man?',
  camp: 'Stay where you are, in the light. Who comes to our fire with a sword?',
  edge: 'Halt! No armed strangers past this line. Say your business, or turn about.',
  ward: 'Nobody goes in to the lord\'s hall unbidden. Your name and your business!',
};

function me(sim: Simulation): Person | undefined { return sim.state.persons.get(sim.state.run.playerId); }

/** What it costs to have them look the other way. */
export function bribeOf(a: Asker, f: Footing): number { return Math.round((3 + a.men * 1.5) * (1 + a.level / 10) * (f === 'stranger' || f === 'friend' ? 1 : 3)); }

/** The odds that a false name is believed: a ready tongue, the thief's craft; a shield and a war-band speak against it. */
export function lieOdds(sim: Simulation, f: Footing): number {
  const p = me(sim);
  if (!p) return 0;
  const cls = sim.services.hero?.save()?.cls;
  const band = sim.services.hero?.band?.().length ?? 0;
  return clamp(0.42 + ((p.trained.cha ?? 10) - 10) * 0.03 + (cls === 'thief' ? 0.22 : cls === 'archer' ? 0.06 : 0) - band * 0.05 - (f === 'wanted' ? 0.22 : f === 'enemy' ? 0.1 : 0), 0.05, 0.92);
}

export function questionOf(sim: Simulation, a: Asker): Meeting {
  const p = me(sim);
  const f = footing(sim, a.settlement);
  const d = sim.services.hero?.save();
  const liege = d?.liege ? sim.state.persons.get(d.liege) : undefined;
  const price = bribeOf(a, f);
  const odds = lieOdds(sim, f);
  const place = sim.world.settlements[a.settlement]?.name ?? 'this place';
  return {
    key: `ask${a.key}`, title: a.title, who: a.who, icon: 'shield', line: LINE[a.where],
    options: [
      { id: 'honest', label: p ? `"${fullName(p)}${liege ? `, sworn to ${fullName(liege)}` : ''}."` : 'Give your name', enabled: true, tone: 'primary',
        detail: f === 'enemy' ? `Your lord is at war with the lord of ${place}. They will not like the answer.` : f === 'wanted' ? `They know that name in ${place}.` : f === 'friend' ? 'They think well of you here.' : 'An honest answer, to men who are only doing their duty.' },
      { id: 'lie', label: '"A merchant\'s guard, on my way home."', enabled: true, detail: odds > 0.65 ? 'You have told better lies to harder men.' : odds > 0.35 ? 'They may believe it.' : 'You do not look like one.' },
      ...(a.where === 'ward' ? [] : [{ id: 'bribe', label: `Something for their trouble: ${formatMoney(price)}`, enabled: !!p && p.money >= price, reason: 'You have not so much.', detail: 'They have seen nobody.' }]),
      ...(a.where === 'road' ? [] : [{ id: 'leave', label: 'Turn back', detail: 'You go no farther, and they let you go.', enabled: true }]),
      { id: 'fight', label: 'Draw your sword', detail: `${a.men} against you. It will be known in ${place}.`, enabled: true, tone: 'danger' as const },
    ],
  };
}

export interface Verdict { ok: boolean; message: string; end: 'pass' | 'leave' | 'fight' | 'ask'; say: string }

/** What comes of an answer. The asker carries it out (lets him by, sees him off, draws). */
export function judge(sim: Simulation, a: Asker, id: string, roll: number): Verdict {
  const p = me(sim);
  const f = footing(sim, a.settlement);
  const st = sim.services.standing;
  if (!p) return { ok: false, message: 'They are gone.', end: 'pass', say: '' };
  switch (id) {
    case 'honest': {
      if (f === 'enemy' || f === 'wanted') return { ok: true, message: 'It was the wrong name to give.', end: 'fight', say: f === 'enemy' ? 'An enemy knight! Take him!' : 'That is the one! Take him!' };
      if (a.where === 'ward' && !received(sim, a.settlement)) return { ok: true, message: 'They will not let you by.', end: 'leave', say: 'Our lord has never heard of you. Come back when he has, or ask again tomorrow.' };
      if (f === 'stranger' && (st?.of(a.settlement) ?? 0) <= DISTRUSTED) return { ok: true, message: 'They know of you, and like little of it.', end: 'leave', say: 'We have heard of you. Go another way.' };
      return { ok: true, message: 'They hear you out, and stand aside.', end: 'pass', say: f === 'friend' ? 'You are welcome here, sir. Pass.' : 'So be it. Keep your sword in its sheath, and pass.' };
    }
    case 'lie': {
      if (roll < lieOdds(sim, f)) return { ok: true, message: 'They believe you.', end: 'pass', say: 'A dull trade. Off with you, then.' };
      st?.change(a.settlement, -3, 'you lied to the watch', 0.3);
      return f === 'enemy' || f === 'wanted'
        ? { ok: true, message: 'They do not believe a word of it.', end: 'fight', say: 'A guard, with that shield? Take him!' }
        : { ok: true, message: 'They do not believe you.', end: 'leave', say: 'Liar. Turn about, before we think worse of you.' };
    }
    case 'bribe': {
      const price = bribeOf(a, f);
      if (p.money < price) return { ok: false, message: 'You have not so much.', end: 'ask', say: '' };
      p.money -= price;
      sim.state.touch(p);
      return { ok: true, message: `${formatMoney(price)} changes hands.`, end: 'pass', say: 'I see nobody. Do you see anybody?' };
    }
    case 'leave': return { ok: true, message: 'You turn back.', end: 'leave', say: 'Wise. Go in peace.' };
    default:
      st?.change(a.settlement, -6, 'you drew on their watch', 0.4);
      return { ok: true, message: 'You draw.', end: 'fight', say: 'To arms!' };
  }
}
