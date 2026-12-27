// Who keeps a stable (docs/HERO.md §Your horse): one man of the place for each stable that stands, at its door by day, who hires out,
// sells horses and sells what a horse wears. He is no new career: a saddler if the place has one, else a servant or a labourer who
// knows horses. The same man from day to day, for as long as he is fit for it.
import { ageYears, type GameState, type Person, type PersonId } from './state';

const RANK: Partial<Record<string, number>> = { saddler: 0, servant: 1, labourer: 1, yeoman: 2, cottar: 2, farmer: 3, shepherd: 3, swineherd: 3 };
/** Of a great city's many stables, those nearest its middle are open to anybody. */
const MOST = 4;

interface Kept { sig: string; by: Map<PersonId, number>; of: Map<number, PersonId> }
const memo = new WeakMap<GameState, Map<number, Kept>>();
const NOBODY: Kept = { sig: '', by: new Map(), of: new Map() };

const fit = (st: GameState, p: Person | undefined, sid: number): boolean => !!p && !p.death && p.settlement === sid && !p.flags.captive && !p.flags.camp && !p.flags.outlaw
  && p.id !== st.run.playerId && p.health.hp > 0.35;

function keepersAt(st: GameState, sid: number, day: number): Kept {
  if (sid < 0) return NOBODY;
  const stables = (st.buildingsAt.get(sid) ?? []).filter((b) => b.kind === 'stable' && b.construction >= 1 && b.damage < 0.9);
  if (!stables.length) return NOBODY;
  let m = memo.get(st);
  if (!m) memo.set(st, m = new Map());
  const old = m.get(sid);
  const sig = stables.map((b) => b.id).join();
  if (old && old.sig === sig && [...old.by.keys()].every((id) => fit(st, st.persons.get(id), sid))) return old;
  const men: Array<[number, Person]> = [];
  for (const p of st.residentsOf(sid)) {
    const r = RANK[p.career];
    if (r === undefined || p.sex !== 'm' || !fit(st, p, sid)) continue;
    const a = ageYears(p, day);
    if (a < 18 || a > 62) continue;
    men.push([r + ((p.id * 7919) % 97) / 100, p]);
  }
  men.sort((x, y) => x[0] - y[0] || x[1].id - y[1].id);
  const out: Kept = { sig, by: new Map(), of: new Map() };
  for (let i = 0; i < stables.length && i < men.length && i < MOST; i++) { out.by.set(men[i][1].id, stables[i].id); out.of.set(stables[i].id, men[i][1].id); }
  m.set(sid, out);
  return out;
}

/** The stable this person keeps, or −1. */
export function stableKeptBy(st: GameState, p: Person, day: number): number {
  return RANK[p.career] === undefined ? -1 : keepersAt(st, p.settlement, day).by.get(p.id) ?? -1;
}

/** Who keeps this stable, or 0. */
export function keeperOf(st: GameState, stable: { id: number; settlement: number }, day: number): PersonId { return keepersAt(st, stable.settlement, day).of.get(stable.id) ?? 0; }
