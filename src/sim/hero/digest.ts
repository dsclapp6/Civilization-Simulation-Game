// The morning's news of the great Houses (docs/HERO.md §Letters): what they did since yesterday, gathered up and sent to him in one letter
// by bird, with what it means to him: who they are, how near, whether they grow, and whether that is a trouble of his.
import type { SimEvents } from '../events';
import type { RivalView } from '../realm/types';

export interface Tiding { house: number; text: string; threat: number; settlement: number }
/** Hour from which the bird comes, how much is told of, and how little is not worth a feather. */
export const DAWN_POST = 7, MOST = 3, WORTH = 0.32;

/** Keeps what is worth telling; the same House's lesser deeds give way to its greater. */
export function gather(list: Tiding[], n: Pick<SimEvents['news'], 'house' | 'text' | 'threat' | 'settlement'>): void {
  if (!n.house || n.threat < WORTH || list.some((q) => q.text === n.text)) return;
  list.push({ house: n.house, text: n.text, threat: n.threat, settlement: n.settlement });
  list.sort((a, b) => b.threat - a.threat);
  list.length = Math.min(list.length, 12);
}

export interface Neighbour {
  name: string; seat: string; /** Metres and wind from his home. */ off: number; wind: string;
  stance: string; /** Their weight in the field against ours: 1 = as strong as we are. */ rel: number; built: number; recruited: number; techs: number;
}
export const neighbourOf = (r: RivalView, seat: string, off: number, wind: string, ours: number): Neighbour =>
  ({ name: r.name, seat, off, wind, stance: r.stance, rel: r.strength / Math.max(1, ours), built: r.built, recruited: r.recruited, techs: r.techs });

/** Is it a trouble of his? The word for it, and the reason. */
export function verdict(n: Neighbour): { word: 'a danger' | 'a problem' | 'worth watching' | 'no trouble' | 'good news'; why: string } {
  const big = n.rel >= 1.5, match = n.rel >= 0.75;
  if (n.stance === 'war' || n.stance === 'hostile') {
    const w = n.stance === 'war' ? 'We are at war with them' : 'They mean us harm';
    return big ? { word: 'a danger', why: `${w}, and they are the stronger. Keep off their roads, and look to our gate.` }
      : match ? { word: 'a problem', why: `${w}, and we are evenly matched. Whoever is ready first will win it.` }
        : { word: 'worth watching', why: `${w}, but they are the weaker. They will burn a barn before they try a wall.` };
  }
  if (n.stance === 'alliance' || n.stance === 'kin') return { word: 'good news', why: 'They are on our side, so their strength is ours.' };
  if (n.stance === 'vassal' || n.stance === 'liege') return { word: 'no trouble', why: 'They are of our own following.' };
  if (n.stance === 'trade' || n.stance === 'truce') return big ? { word: 'worth watching', why: 'There is peace between us for now. They are strong enough to end it.' } : { word: 'no trouble', why: 'There is peace between us, and they gain by it.' };
  return big ? { word: 'a problem', why: 'There is no quarrel between us, but they are far the stronger, and they are arming. Nobody arms for nothing.' }
    : match ? { word: 'worth watching', why: 'There is no quarrel between us, and they are about our match.' }
      : { word: 'no trouble', why: 'There is no quarrel between us, and they are no match for us.' };
}

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
/** What they have gained this year, in words ('' = nothing seen). */
export function growth(n: Neighbour): string {
  const p = [n.recruited > 0 ? count(n.recruited, 'man under arms', 'men under arms') : '', n.built > 0 ? count(n.built, 'new building', 'new buildings') : '', n.techs > 0 ? count(n.techs, 'new craft', 'new crafts') : ''].filter(Boolean);
  return p.length ? `This year: ${p.length > 1 ? `${p.slice(0, -1).join(', ')} and ${p[p.length - 1]}` : p[0]}.` : '';
}

/** The letter: a paragraph for each House, the worst first; and the line that is told when the bird lands. */
export function compose(list: readonly Tiding[], who: (house: number) => Neighbour | null): { text: string; brief: string } | null {
  const seen: Array<{ n: Neighbour; deeds: string[] }> = [];
  for (const t of list) {
    const n = who(t.house);
    if (!n) continue;
    // (the letter names them once; after that it is "they")
    const deed = t.text.startsWith(`${n.name} has `) ? `They have ${t.text.slice(n.name.length + 5)}` : t.text;
    const had = seen.find((q) => q.n.name === n.name);
    if (had) { if (had.deeds.length < 2) had.deeds.push(deed); } else if (seen.length < MOST) seen.push({ n, deeds: [deed] });
  }
  if (!seen.length) return null;
  const rank = ['a danger', 'a problem', 'worth watching', 'good news', 'no trouble'];
  seen.sort((a, b) => rank.indexOf(verdict(a.n).word) - rank.indexOf(verdict(b.n).word));
  const km = (m: number): string => (m >= 950 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 50) * 50} m`);
  const text = seen.map(({ n, deeds }) => {
    const v = verdict(n);
    return [`House ${n.name}${n.seat ? ` of ${n.seat}, ${km(n.off)} ${n.wind}` : ''}: ${v.word}.`, `${deeds.join('. ')}.`, v.why, growth(n)].filter(Boolean).join(' ');
  }).join('\n\n');
  const first = seen[0].n;
  return { text, brief: `The morning bird: House ${first.name} is ${verdict(first).word}${seen.length > 1 ? `, and word of ${seen.length - 1 === 1 ? 'one more' : 'two more'}` : ''}. The letter says why.` };
}
