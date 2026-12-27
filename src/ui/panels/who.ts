// Who the person before you is, as far as it matters to what one says to them (core/relevance.ts).
import { ageYears, type Person } from '../../sim/state';
import type { PanelCtx } from '../app/panel';
import type { Who } from '../core/relevance';

export function whoIs(ctx: PanelCtx, p: Person, opinion?: number, relation?: string): Who {
  const me = ctx.sim.state.run.playerId, sim = ctx.sim;
  const viewer = sim.state.persons.get(me);
  return {
    career: p.career, noble: p.estate === 'noble' || p.career === 'lord' || p.career === 'lady' || p.career === 'knight', clergy: p.estate === 'clergy',
    child: ageYears(p, sim.absDay) < 13, kin: (!!viewer && viewer.household !== 0 && viewer.household === p.household) || /^your (wife|husband|son|daughter|mother|father|brother|sister)/.test(relation ?? ''),
    opinion: opinion ?? ctx.social.opinion(p.id, me), hero: !!sim.services.hero?.active(),
  };
}
