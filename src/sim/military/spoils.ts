// Hero pass (docs/HERO.md): a place taken by siege gives its conqueror what it had. Its buildings pass with the place (the
// occupation, then the peace), and here its know-how passes too: every technique a resident of the fallen place knew that the
// conquering House did not, its head now commands (the masters are his to set to work), so the House's techniques, its
// buildings' upgrades and its bonuses open at once instead of after years of its own scholars' work.
import type { Simulation } from '../sim';
import type { AdvancementRuntime } from '../advancement/types';

export interface ConquestLore {
  /** Techniques the conqueror took from a fallen place (for tests and the log); the day's count is kept in memory only. */
  taken(): number;
  dispose(): void;
}

export function installConquestLore(sim: Simulation): ConquestLore {
  let total = 0;
  const off = sim.events.on('siege', (e) => {
    if (e.phase !== 'fell') return;
    const adv = sim.services.advancement as AdvancementRuntime | undefined;
    if (!adv?.techs || !adv.grant) return;
    const house = sim.state.houses.get(e.besieger);
    const head = house ? sim.state.persons.get(house.head) : undefined;
    if (!house || !head || head.death) return;
    const gained: string[] = [];
    for (const def of adv.techs()) {
      if (adv.houseHas(e.besieger, def.id)) continue;
      if (!adv.settlementHas(e.settlement, def.id)) continue;
      if (adv.grant(head.id, def.id, 'conquest')) gained.push(def.name);
    }
    if (!gained.length) return;
    total += gained.length;
    const place = sim.world.settlements[e.settlement]?.name ?? 'the fallen place';
    const list = gained.length > 4 ? `${gained.slice(0, 4).join(', ')} and ${gained.length - 4} more` : gained.join(', ');
    const pid = sim.state.run.playerId;
    const me = sim.state.persons.get(pid);
    const heroLiege = sim.services.hero?.save()?.liege ?? 0;
    const mine = !!me && (me.house === e.besieger || (heroLiege && sim.state.persons.get(heroLiege)?.house === e.besieger));
    if (mine) sim.events.emit('notify', { kind: 'gain', text: `The masters of ${place} are ours now: ${list}.`, person: pid });
  });
  return { taken: () => total, dispose: off };
}
