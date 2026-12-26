// "The storming of the castle" (owner's request, Dec 2026; docs/WAR.md §The castle assault, ready to play): a game to load that begins on the
// morning of a great assault. You are a soldier of the host, seasoned and well armed, by the fires of the camp before the walls; in under a
// minute it is first light and the trumpets sound. It is the ordinary game — the same campaign, storm and siege as a lord's own war — set up at
// that hour, and it is kept in a save of its own (host.ts SLOTS), so the player's own game is never touched. What comes after is his to live.
import { daylight, toDate } from '../core/time';
import { itemKey } from '../sim/economy/types';
import type { HeroRuntime } from '../sim/hero';
import { SOLDIERING } from '../sim/hero/campaign';
import { itemScore, itemsFor } from '../sim/hero/catalog';
import { cannotTake, skillNodes, type SkillHolder } from '../sim/hero/skills';
import type { GearSlot, HeroSave, ItemDef } from '../sim/hero/types';
import { militaryContext } from '../sim/military';
import { giveEngine } from '../sim/military/engines';
import type { Simulation } from '../sim/sim';
import { fullName } from '../sim/state';
import { planAttack } from './campaign';
import { castlePairs } from './scenarios';
import type { Session } from './session';

/** The land it happens in: always the same one, so the castle is the same castle. */
export const ASSAULT_SEED = 'stormfront';
export type AssaultClass = 'knight' | 'archer';
/** The host, those within, and how far from the middle of the place the camp stands (m). */
const HOST = 320, WITHIN = 160, CAMP = 150;
/** The soldier's level: a file of men is his to lead (military/career.ts), not a company. The host is worth a little more, man for man, than those within: they have the wall. */
const LEVEL = 12, EDGE = 4;
/** Hours before first light at which it begins: time to look about, tighten a strap and hear the captain. */
const BEFORE_DAWN = 0.55;

/** What each kind of soldier carries into it: the best honest gear of its kind for his level, and nothing out of a legend. */
const ARMS: Record<AssaultClass, { main: RegExp; side: RegExp; path: string }> = {
  knight: { main: /^sword$/, side: /^(mace|war_axe)$/, path: '' },
  archer: { main: /^longbow$/, side: /^(sword|dagger)$/, path: '' },
};

function best(cls: AssaultClass, slot: GearSlot, level: number, fits: (d: ItemDef) => boolean = () => true): ItemDef | undefined {
  return itemsFor(cls, slot).filter((d) => (d.rarity === 'uncommon' || d.rarity === 'rare') && (d.minLevel ?? 0) <= level && fits(d))
    .sort((a, b) => itemScore({ uid: 0, def: b.id, level }) - itemScore({ uid: 0, def: a.id, level }) || (a.id < b.id ? -1 : 1))[0];
}

/** A soldier of some years: his level, what he has learned, what he wears, and what is in his pack. */
export function outfit(sim: Simulation, cls: AssaultClass, level: number): void {
  const hero = sim.services.hero as HeroRuntime | undefined;
  const d = hero?.save() as HeroSave | null, me = sim.state.persons.get(sim.state.run.playerId);
  if (!hero || !d || !me) return;
  d.level = level; d.xp = 0; d.points = level;
  // the trunk first, then one path to its height, then what the next will bear
  const nodes = [...skillNodes(cls)].sort((a, b) => a.tier - b.tier || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const paths = [...new Set(nodes.map((n) => n.path).filter(Boolean))];
  const order = [...nodes.filter((n) => n.tier === 0), ...paths.flatMap((p) => nodes.filter((n) => n.path === p))];
  for (let i = 0; i < level * 3 && d.points > 0; i++) {
    const n = order.find((q) => !cannotTake(d as unknown as SkillHolder, q.id));
    if (!n || !hero.learn(n.id).ok) break;
  }
  const wear = (def: ItemDef | undefined): void => { if (def) hero.equip(hero.debug.give(def.id, level)); };
  const side = best(cls, 'main', level, (q) => ARMS[cls].side.test(q.base));
  if (side) hero.debug.give(side.id, level);
  for (const slot of ['off', 'head', 'body', 'hands', 'feet', 'cloak', 'ring', 'amulet'] as const) wear(best(cls, slot, level));
  wear(best(cls, 'main', level, (q) => ARMS[cls].main.test(q.base)));
  const put = (good: string, n: number, q?: 1): void => { const k = q ? itemKey(good, q) : itemKey(good); me.inventory[k] = Math.max(me.inventory[k] ?? 0, n); };
  put('bandage', 6); put('salve', 3); put('torch', 4); put('bread', 4); put('salt_meat', 2);
  if (cls === 'archer') put('arrow', 120, 1);
  me.money = Math.max(me.money, 160);
  me.health.hp = 1;
  Object.assign(me.needs, { hunger: 1, thirst: 1, energy: 1 });
  sim.state.touch(me);
}

/** The host has been at this war for years: its men are a match for the garrison, with something over for what a wall costs them. */
function blood(sim: Simulation, army: number, target: number): void {
  const M = militaryContext(sim), hero = sim.services.hero as HeroRuntime;
  const holder = M.realm.holderOf(target);
  const within = sim.state.residentsOf(target).filter((p) => !p.death && (p.house === holder || SOLDIERING.has(p.career)));
  const mean = within.reduce((n, p) => n + hero.levelFor(p.id), 0) / Math.max(1, within.length);
  for (const id of M.army(army)?.men ?? []) {
    const p = sim.state.persons.get(id);
    if (!p || p.might) continue;
    const want = Math.max(1, Math.min(LEVEL, Math.round(mean + EDGE + (p.career === 'knight' ? 3 : p.career === 'man_at_arms' || p.career === 'sergeant' ? 2 : 0))));
    if (want > hero.levelFor(id)) { p.lvl = want; sim.state.touch(p); }
  }
}

/** Sets a fresh hero's run to the hour before the storm. */
export function assaultGame(s: Pick<Session, 'sim' | 'campaign'>, cls: AssaultClass): { ok: boolean; reason?: string; target?: number } {
  const sim = s.sim, hero = sim.services.hero as HeroRuntime | undefined;
  const d = hero?.save();
  if (!hero || !d) return { ok: false, reason: 'No soldier in this world' };
  const pair = castlePairs(sim)[0];
  if (!pair) return { ok: false, reason: 'No lord with a rival castle in this world' };
  // his lord's man
  d.liege = pair.lord;
  d.home = pair.from;
  // (there is a war on: he has served some years, and is a match for the men on those walls)
  outfit(sim, cls, LEVEL);
  // a great assault has engines on both sides: two behind the camp, one within the walls
  const M = militaryContext(sim), house = (id: number): number => sim.state.persons.get(id)?.house ?? 0;
  giveEngine(M, house(pair.lord), 2);
  giveEngine(M, M.realm.holderOf(pair.target), 1);
  // an hour before the sun
  const day = Math.floor(sim.absDay), sun = daylight(toDate(day).season).sunrise * 24;
  sim.state.clock.absDay = day + (sun - BEFORE_DAWN) / 24;
  sim.state.clock.firedHour = Math.floor(sim.state.clock.absDay * 24);
  const r = planAttack(sim, s.campaign, pair.lord, pair.target, { armyTo: HOST, defendersTo: WITHIN, startAt: CAMP, holdDefenders: true });
  if (!r.ok || !r.army) return r;
  blood(sim, r.army, pair.target);
  sim.state.dirty.meta = true;
  sim.state.touchExt('hero');
  return { ok: true, target: pair.target };
}

/** What he is told as it opens. */
export function assaultWords(sim: Simulation, target: number, cls: AssaultClass): { title: string; text: string } {
  const M = militaryContext(sim), t = sim.world.settlements[target], me = sim.state.persons.get(sim.state.run.playerId);
  const d = (sim.services.hero as HeroRuntime | undefined)?.save();
  const lord = d ? sim.state.persons.get(d.liege) : undefined;
  const n = [...M.armyOfPerson.keys()].filter((id) => M.armyOfPerson.get(id) === M.armyOfPerson.get(sim.state.run.playerId)).length;
  return {
    title: `Before the walls of ${t?.name ?? 'the castle'}`,
    text: [
      `You are ${me ? fullName(me) : 'a soldier'}, ${cls === 'archer' ? 'an archer' : 'a man-at-arms'} in the host of ${lord ? fullName(lord) : 'your lord'}: ${n} men, camped a bowshot from ${t?.name ?? 'the castle'}. Behind that wall there are a hundred and sixty more, and they have watched our fires all night.`,
      'In a little while it is first light. The host forms up before the camp and walks to its line, and you with it: go to the mark, and stand in your place until the trumpets sound. Then the ram goes to the gate and the ladders to the wall. Get in, by the gate or over the top; clear the walls and the yard; take the keep.',
      `Your pack has bandages, salves and torches (U opens it in the fight; a torch will burn a tower or a hall). ${cls === 'archer' ? 'You have your bow and a hundred and twenty arrows; shoot the men off the walk before you climb.' : 'You have your sword and shield, and a heavier thing for armored men.'} When half of them are down it is enough to beat the man who holds the place, before his hall. Leave when you like: it is saved, and goes on where you left it.`,
    ].join('\n\n'),
  };
}
