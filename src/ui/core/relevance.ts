// What is worth saying or doing with this person (docs/HERO.md §Talking): of everything the modules offer, what suits who he is comes
// first (0), what could be wanted now and then lies under "More" (1), and what makes no sense with him is left out (2): nobody haggles
// over turnips with a baron or asks a child what wages are. Pure.
import type { CareerId } from '../../sim/careers';

export interface Who { career: CareerId | string; noble: boolean; clergy: boolean; child: boolean; kin: boolean; opinion: number; hero: boolean }
export type Tier = 0 | 1 | 2;

const DEALERS: ReadonlySet<string> = new Set(['merchant', 'shopkeeper', 'peddler', 'tavern_keeper', 'alewife', 'baker', 'butcher', 'miller', 'smith', 'saddler', 'cobbler', 'tailor', 'weaver', 'potter', 'cooper', 'chandler', 'tanner', 'fisher', 'carpenter']);
const KNOWS_PRICES: ReadonlySet<string> = new Set(['merchant', 'shopkeeper', 'peddler', 'tavern_keeper', 'alewife', 'steward', 'bailiff']);
const FIGHTS: ReadonlySet<string> = new Set(['knight', 'squire', 'soldier', 'man_at_arms', 'sergeant', 'archer', 'crossbowman']);

const barters = (w: Who): Tier => (w.child || w.noble || w.clergy ? 2 : DEALERS.has(w.career) ? 0 : FIGHTS.has(w.career) ? 2 : 1);

/** The lines of a conversation's first page. */
export function talkTier(id: string, enabled: boolean, w: Who): Tier {
  if (id.startsWith('tech.learn')) return enabled ? 1 : 2;
  switch (id) {
    case 'econ.trade': return barters(w);
    case 'econ.need': return barters(w) === 2 ? 2 : 1;
    case 'econ.wages': case 'econ.goods': return KNOWS_PRICES.has(w.career) ? 1 : 2;
    case 'econ.hire': return w.child || w.noble || w.clergy ? 2 : 1;
    case 'econ.dues': case 'nav.say': case 'nav.gift': case 'req.journal': return 1;
    case 'nav.favour': return w.child ? 2 : w.kin || w.opinion >= 15 ? 0 : 1;
    case 'req.ask': return w.child ? 2 : 0;
    default: return enabled ? 0 : 1;
  }
}

/** What can be done with a person (the list on E). */
export function actTier(id: string, enabled: boolean, w: Who): Tier {
  switch (id) {
    case 'social.greet': case 'follow': case 'attack': case 'duel': return 1;
    case 'trade.person': return barters(w);
    case 'errand.run': return w.noble || w.child || w.clergy ? 2 : 1;
    case 'spar': return FIGHTS.has(w.career) ? (enabled ? 0 : 1) : 2;
    default: return /^live/.test(id) || !enabled ? 1 : 0;
  }
}

/** The first tier, and the second only when asked for (or when the first is empty). */
export function split<T>(list: readonly T[], tier: (o: T) => Tier, all: boolean): { shown: T[]; more: number } {
  const first = list.filter((o) => tier(o) === 0), second = list.filter((o) => tier(o) === 1);
  return all || !first.length ? { shown: [...first, ...second], more: 0 } : { shown: first, more: second.length };
}
