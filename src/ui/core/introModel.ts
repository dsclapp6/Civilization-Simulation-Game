// The first minutes (CLARITY §6): the scene-setting paragraph shown after the birth reveal ("Spring. You wake in your
// father's cottage in Dromore; the barley must go in.") and the places the camera visits to show you round — home,
// the family's strip, the church. Built from the run's state; pure (no DOM).
import { BUILDINGS } from '../../content/types';
import { SEASON_NAMES, toDate } from '../../core/time';
import { settlementCard } from '../../sim/api';
import { ageYears, type BuildingState } from '../../sim/state';
import type { GameServices } from '../types';
import { keyLabel } from './controls';

export interface TourSpot { kind: 'home' | 'strip' | 'church'; x: number; z: number; label: string; caption: string }

export interface IntroModel {
  /** "Spring, the first day" */
  title: string;
  paragraphs: string[];
  spots: TourSpot[];
}

const SEASON_LINES = [
  'The year has only begun, and the barley must go in before the rain.',
  'The days are long and warm; the hay stands nearly ready for the scythe.',
  'The harvest is ripe in the fields and every hand is wanted.',
  'The frost lies on the thatch, and wood must be fetched before the fire dies.',
] as const;

const CLASS_LINES: Record<string, string> = {
  serf: 'Your family holds its strips of the lord, and pays for them in work and in kind.',
  free: 'Your family works its own strips and answers to nobody but the reeve and the lord.',
  craftsman: 'Your family keeps a workshop, and everyone has a hand in it.',
  merchant: 'Your family lives by buying and selling, and by being believed.',
  gentry: 'Your family is of some standing, and more is expected of you than of the villagers.',
  knightly: 'Your family holds land by knight service, and the sword is not far from the door.',
  baronial: 'Your family holds great lands, and the whole district looks to your house.',
};

const CHURCH_KINDS = new Set(['church', 'abbey_church', 'cathedral', 'chapel']);

/** The nearest church of the place, for the tour. */
function churchOf(game: GameServices, settlement: number, from: { x: number; z: number }): BuildingState | null {
  let best: BuildingState | null = null;
  let bd = Infinity;
  for (const b of game.sim.state.buildingsAt.get(settlement) ?? []) {
    if (!CHURCH_KINDS.has(b.kind)) continue;
    const d = Math.hypot(b.x - from.x, b.z - from.z) - (b.kind === 'church' ? 30 : 0);
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}

export function introModel(game: GameServices): IntroModel | null {
  const sim = game.sim;
  const st = sim.state;
  const me = st.persons.get(st.run.playerId);
  if (!me) return null;
  const hh = st.households.get(me.household);
  const home = hh ? st.buildings.get(hh.home) : undefined;
  if (st.run.hero) return heroIntro(game, me, home);
  const head = hh ? st.persons.get(hh.head) : undefined;
  const d = toDate(sim.absDay);
  const card = settlementCard(sim, me.settlement);
  const place = card ? card.name : 'the village';
  const where = card ? `${card.name}, ${/^[aeiou]/i.test(card.kind) ? 'an' : 'a'} ${card.kind}${card.county || card.kingdom ? ` in ${card.county || card.kingdom}` : ''}` : place;

  const rel = head && head.id !== me.id ? game.social.relationLabel(me.id, head.id).replace(/^your /, '') : '';
  const parent = rel === 'father' || rel === 'mother';
  const homeWord = home ? (BUILDINGS[home.kind]?.name ?? 'home').toLowerCase() : 'home';
  const whose = parent ? `your ${rel}’s` : head && head.id === me.id ? 'your own' : 'your family’s';
  const wake = `You wake in ${whose} ${homeWord} in ${where}.`;

  // the objectives module words the first line itself ("…the barley must go in"), from what the household needs
  const given = game.objectives?.intro?.();
  const paragraphs = [given ? given : `${SEASON_NAMES[d.season]}. ${wake} ${SEASON_LINES[d.season]}`];
  const why = game.objectives?.tracked()?.why;
  // a lord (the run began as one) holds the manor himself
  const lordly = !!head && head.id === me.id && ageYears(me, sim.absDay) >= 18 && st.titlesHeldBy(me.id).size > 0;
  const classLine = lordly ? 'The manor is yours: its fields, its purse and its men. Orders are given from the seat of government (U); the first day will show you how.' : CLASS_LINES[st.run.birthClass];
  const placeLine = given && card ? `${card.name} is ${/^[aeiou]/i.test(card.kind) ? 'an' : 'a'} ${card.kind}${card.county || card.kingdom ? ` in ${card.county || card.kingdom}` : ''}.` : '';
  paragraphs.push([placeLine, classLine, why].filter(Boolean).join(' '));
  paragraphs.push('Look about you. Whatever there is to do is written in the top left corner of the screen, and a gold marker shows you where.');

  const spots: TourSpot[] = [];
  if (home) spots.push({ kind: 'home', x: home.x, z: home.z, label: 'Your home', caption: 'Where you eat and sleep. Come back here at dusk.' });
  const holding = hh ? game.economy.holding(hh.id) : null;
  const sid = holding?.strips[0]?.id;
  const strip = sid !== undefined ? sim.world.strips.find((s) => s.id === sid) : undefined;
  if (strip) {
    const cx = strip.poly.reduce((a, q) => a + q.x, 0) / strip.poly.length, cz = strip.poly.reduce((a, q) => a + q.z, 0) / strip.poly.length;
    spots.push({ kind: 'strip', x: cx, z: cz, label: 'Your family’s strip', caption: 'The family’s field. Most of the work, and most of the food, comes from here.' });
  }
  const church = churchOf(game, me.settlement, home ?? { x: 0, z: 0 });
  if (church) spots.push({ kind: 'church', x: church.x, z: church.z, label: church.kind === 'church' ? 'The church' : 'The chapel', caption: 'Mass is said here on holy days, and the village gathers after it.' });

  return { title: `${SEASON_NAMES[d.season]}, the first day`, paragraphs, spots };
}

// ---------------------------------------------------------------------------------------------
// Where the tour's camera stands
// ---------------------------------------------------------------------------------------------

/** Distance from a point to a segment, and where along the segment (0..1) the nearest point lies. */
function nearOnSegment(ax: number, az: number, bx: number, bz: number, px: number, pz: number): { d: number; t: number } {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return { d: Math.hypot(ax + dx * t - px, az + dz * t - pz), t };
}

/**
 * Where to put the camera to look at a tour stop from about `radius` metres away: on the player's side of it, nudged
 * round (and in or out a little) until no building is in the way — not one the camera would stand against, nor one
 * between the camera and the thing shown. The stop's own building does not count against it.
 */
export function tourViewpoint(game: GameServices, spot: { x: number; z: number }, from: { x: number; z: number } | null, radius: number): { x: number; z: number } {
  const st = game.sim.state;
  const me = st.persons.get(st.run.playerId);
  const list = me ? (st.buildingsAt.get(me.settlement) ?? []) : [];
  const around = list.filter((b) => !BUILDINGS[b.kind]?.segment && Math.hypot(b.x - spot.x, b.z - spot.z) < radius * 2);
  const base = from ? Math.atan2(from.x - spot.x, from.z - spot.z) : 0;
  let best = { x: spot.x + Math.sin(base) * radius, z: spot.z + Math.cos(base) * radius };
  let bestPenalty = Infinity;
  for (const k of [1, 0.8, 1.25]) {
    for (const turn of [0, 0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 2.0, -2.0, Math.PI]) {
      const ang = base + turn, r = radius * k;
      const x = spot.x + Math.sin(ang) * r, z = spot.z + Math.cos(ang) * r;
      let penalty = Math.abs(turn) * 0.8 + Math.abs(k - 1) * 4;
      for (const b of around) {
        const def = BUILDINGS[b.kind];
        const rad = Math.hypot(def.w, def.d) / 2;
        if (Math.hypot(b.x - spot.x, b.z - spot.z) < rad + 1.5) continue; // the thing shown
        if (Math.hypot(b.x - x, b.z - z) < rad + 3) penalty += 40;
        const n = nearOnSegment(x, z, spot.x, spot.z, b.x, b.z);
        if (n.d < rad * 0.9 && n.t > 0.08 && n.t < 0.92) penalty += 12;
      }
      if (penalty < bestPenalty) { bestPenalty = penalty; best = { x, z }; }
    }
  }
  return best;
}

/** Hero pass (docs/HERO.md): the first morning of a hero in a lord's service. */
function heroIntro(game: GameServices, me: import('../../sim/state').Person, home: BuildingState | undefined): IntroModel {
  const sim = game.sim;
  const d = toDate(sim.absDay);
  const v = sim.services.hero?.view() ?? null;
  const card = settlementCard(sim, me.settlement);
  const place = card ? card.name : 'the village';
  const lord = v?.liege ? sim.state.persons.get(v.liege.id) : undefined;
  const cls = v?.className.toLowerCase() ?? 'soldier';
  const paragraphs = [
    `${SEASON_NAMES[d.season]}. You wake in ${place}, ${/^[aeiou]/.test(cls) ? 'an' : 'a'} ${cls} in the service of ${v?.liege?.name ?? 'your lord'}. Your kit is on you and your purse is thin.`,
    sim.state.run.hero?.story === false
      ? `Go to your lord and ask for a mission (E when you stand by him). Villagers pay for a hand with their work, the abbeys have tasks of their own, and outlaws' camps and guarded chests lie further out, harder the further you ride. Ask leave before you leave his lands.`
      : `The muster bell is ringing, and the captain of the garrison wants you in the yard: your tale begins with him. The gold marker shows the way; ${keyLabel('KeyE')} when you stand by him. Between the chapters ask your lord for missions, lend villagers a hand, take the abbeys' tasks, and hunt the outlaws' camps and guarded chests further out. Ask leave before you leave his lands.`,
    `${keyLabel('KeyU')} opens the Hero page: ${sim.state.run.hero?.story === false ? '' : 'the story and its side quests, '}your gear, the skill tree, upgrades and the tasks in hand. ${keyLabel('KeyG')} draws your weapon, ${keyLabel('KeyQ')} and ${keyLabel('KeyV')} are your class skills, and ${keyLabel('Tab')} brings up your weapons, bandages and food.`,
  ];
  const spots: TourSpot[] = [];
  if (lord) {
    const ag = game.zone?.agent?.(lord.id);
    const at = ag ?? (lord.household ? sim.state.buildings.get(sim.state.households.get(lord.household)?.home ?? -1) : undefined);
    if (at) spots.push({ kind: 'home', x: at.x, z: at.z, label: `Your lord, ${v?.liege?.name ?? ''}`.trim(), caption: 'Missions, leave to travel, and his pay. Ask once a day.' });
  }
  if (home) spots.push({ kind: 'home', x: home.x, z: home.z, label: 'Where you sleep', caption: 'Rest here to mend. A defeat brings you back to your lord.' });
  const church = churchOf(game, me.settlement, home ?? { x: 0, z: 0 });
  if (church) spots.push({ kind: 'church', x: church.x, z: church.z, label: church.kind === 'church' ? 'The church' : 'The chapel', caption: 'A priest here can unlearn your skills, for a price.' });
  return { title: `${SEASON_NAMES[d.season]}, the first day`, paragraphs, spots };
}
