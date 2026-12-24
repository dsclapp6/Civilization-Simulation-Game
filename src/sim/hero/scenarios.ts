// Hero pass, second round (docs/HERO.md §Scenarios): the troubles of ordinary people, each a small story with something to do.
// A child runs off into the forest and the wolves find her; rustlers drive off a man's cows; a ring is lost on the hill; a
// merchant wants a sword beside his cart to the next town. 56 of them, played by six mechanics:
//   rescue  someone is out in the wild with beasts or robbers about them: beat those, bring the one you came for home
//   recover thieves took something: find their camp, beat them, take it back to the one who lost it
//   find    something lost out in the wild (sometimes with a beast about): search the place, bring it back
//   hunt    beasts that trouble the place: kill them, come back for the reward
//   escort  walk someone to the next place; robbers lie in wait half way. Paid on arrival
//   defend  robbers at a farm on the edge of the place: drive them off
// The one who asks calls out to the hero when he comes near ("Sir! My boy…"), and the offer stands for the day.
import { Rng } from '../../core/rng';
import { DAY_SECONDS } from '../../core/time';
import type { AnimalKind } from '../../core/domain';
import { createPerson } from '../people';
import type { Simulation } from '../sim';
import { ageYears, fullName, NONE, type Person, type PersonId } from '../state';
import type { CareerId } from '../careers';
import { firstName } from '../names';
import { xpForTask } from './progress';
import type { HeroSave, HeroTask, ScenarioState } from './types';
import { MAX_LEVEL } from './types';

export type Mechanic = 'rescue' | 'recover' | 'find' | 'hunt' | 'escort' | 'defend';
type Who = 'parent' | 'farmer' | 'herder' | 'craft' | 'trade' | 'clergy' | 'any' | 'woman';
type Threat = 'wolves' | 'boars' | 'bandits' | 'none' | 'maybe-wolves';

export interface ScenarioDef {
  id: string;
  mech: Mechanic;
  who: Who;
  threat: Threat;
  /** How many of the threat. */
  n: [number, number];
  /** How far from the place (m). */
  d: [number, number];
  /** In the trees (a forest spot is looked for). */
  forest?: boolean;
  /** What it is about: the thing lost or taken, or the one to bring home. */
  thing: string;
  /** Pay multiplier. */
  pay: number;
  /** The quest's name, and what the one asking says when the hero comes near. `w` is the ward's or the thing's name. */
  title: (c: Ctx) => string;
  ask: (c: Ctx) => string;
  /** Cows to drive home once the thieves are beaten. */
  cattle?: number;
}
export interface Ctx { g: string; w: string; place: string; dest: string }

const S = (id: string, mech: Mechanic, who: Who, threat: Threat, n: [number, number], d: [number, number], thing: string, pay: number,
  title: (c: Ctx) => string, ask: (c: Ctx) => string, extra: Partial<ScenarioDef> = {}): ScenarioDef =>
  ({ id, mech, who, threat, n, d, thing, pay, title, ask, ...extra });

export const SCENARIOS: readonly ScenarioDef[] = [
  // ---- rescue: someone out in the wild, in danger ----
  S('runaway_wolves', 'rescue', 'parent', 'wolves', [2, 3], [350, 700], 'child', 1.2, (c) => `Find ${c.w}, run off into the forest`, (c) => `Sir! ${c.w} ran off into the forest after a scolding and the wolves are howling. Please find my child!`, { forest: true }),
  S('runaway_boar', 'rescue', 'parent', 'boars', [1, 2], [300, 600], 'child', 1.1, (c) => `Bring ${c.w} home from the woods`, (c) => `${c.w} went for nuts in the woods and a boar has the child up a tree. Help!`, { forest: true }),
  S('runaway_bandits', 'rescue', 'parent', 'bandits', [2, 3], [400, 800], 'child', 1.4, (c) => `Free ${c.w} from the robbers`, (c) => `Robbers took ${c.w} on the road and want a ransom we cannot pay. Bring my child back, I beg you.`),
  S('lost_shepherd', 'rescue', 'herder', 'wolves', [2, 4], [500, 900], 'shepherd boy', 1.2, (c) => `Find ${c.w} and the flock`, (c) => `My lad ${c.w} took the sheep up the hill and has not come down. There are wolves up there.`),
  S('woodcutter_trapped', 'rescue', 'any', 'wolves', [2, 3], [400, 800], 'woodcutter', 1.1, (c) => `Find ${c.w} in the forest`, (c) => `${c.w} went cutting in the deep wood three days ago and never came back. Will you look?`, { forest: true }),
  S('pilgrim_robbed', 'rescue', 'clergy', 'bandits', [2, 4], [500, 1000], 'pilgrim', 1.2, (c) => `Rescue ${c.w} the pilgrim`, (c) => `A pilgrim, ${c.w}, was set upon by outlaws on the way to us. Bring him in alive.`),
  S('wife_herbs', 'rescue', 'any', 'boars', [1, 2], [300, 600], 'wife', 1.0, (c) => `Bring ${c.w} home from the herb-gathering`, (c) => `${c.w} went for herbs at dawn and a boar has her cornered by the brook. Hurry!`, { forest: true }),
  S('girl_berries', 'rescue', 'parent', 'wolves', [1, 3], [250, 550], 'child', 1.0, (c) => `Find ${c.w}, lost berrying`, (c) => `${c.w} went berrying with the others and did not come back with them. The woods are full of wolves this year.`, { forest: true }),
  S('boy_dare', 'rescue', 'parent', 'boars', [2, 2], [400, 700], 'child', 1.1, (c) => `Fetch ${c.w} out of the boar wood`, (c) => `The lads dared ${c.w} into the boar wood. Now he cannot get out for the beasts.`, { forest: true }),
  S('miller_son', 'rescue', 'craft', 'bandits', [2, 3], [400, 800], 'son', 1.3, (c) => `Bring back ${c.w}, held by thieves`, (c) => `Thieves caught ${c.w} carrying my flour money. They hold him at their fire in the hills.`),
  S('old_man_lost', 'rescue', 'any', 'maybe-wolves', [1, 2], [300, 700], 'old father', 0.9, (c) => `Find ${c.w}, wandered off`, (c) => `Our old father ${c.w} wanders when the moon is full. He is out there somewhere, and the nights are cold.`),
  S('drover_ambushed', 'rescue', 'trade', 'bandits', [3, 4], [600, 1100], 'drover', 1.4, (c) => `Rescue ${c.w} the drover`, (c) => `My drover ${c.w} was jumped on the old road. If he is alive, bring him in, and I will pay well.`),

  // ---- recover: thieves took something ----
  S('rustled_cows', 'recover', 'farmer', 'bandits', [2, 3], [500, 900], 'cows', 1.3, () => `Get back the stolen cows`, (c) => `Rustlers drove off my cows in the night: three good milkers! Their tracks go to the hills.`, { cattle: 3 }),
  S('rustled_oxen', 'recover', 'farmer', 'bandits', [2, 4], [600, 1000], 'plough oxen', 1.4, () => `Bring back the stolen oxen`, () => `Without my plough team I cannot plough. Thieves took them, and they camp not far off.`, { cattle: 2 }),
  S('rustled_herd', 'recover', 'herder', 'bandits', [3, 4], [700, 1200], 'herd', 1.6, () => `Recover the stolen herd`, () => `A band of rustlers took half my herd. They are bold: they camp within a mile.`, { cattle: 4 }),
  S('stolen_tithe', 'recover', 'clergy', 'bandits', [2, 3], [500, 900], 'tithe chest', 1.4, () => `Recover the church's tithe`, () => `Robbers broke into the church and took the tithe chest. God will thank you, and so will we.`),
  S('stolen_tools', 'recover', 'craft', 'bandits', [2, 2], [400, 700], 'tools', 1.0, () => `Get back the smith's tools`, () => `Somebody took my tools from the forge: hammer, tongs, the lot. I have seen smoke from a camp in the wood.`),
  S('stolen_cart', 'recover', 'trade', 'bandits', [2, 3], [500, 900], 'cart of cloth', 1.3, () => `Take back the stolen cart`, () => `My cart of cloth was taken on the road, and the carter beaten. Find it and you will have your share.`),
  S('stolen_horse', 'recover', 'any', 'bandits', [1, 2], [400, 800], 'mare', 1.1, () => `Bring back the stolen mare`, () => `My mare was taken from the paddock. I followed her prints to a robbers' fire and dared go no further.`),
  S('stolen_ring', 'recover', 'woman', 'bandits', [1, 2], [300, 700], 'wedding ring', 1.0, () => `Recover the stolen wedding ring`, () => `A cutpurse took my wedding ring at the well. He went off with his friends to the wood.`),
  S('stolen_pigs', 'recover', 'herder', 'bandits', [2, 3], [400, 800], 'pigs', 1.1, () => `Get back the stolen pigs`, () => `Thieves had my pigs out of the sty last night. You can hear them squealing at their camp.`, { cattle: 0 }),
  S('stolen_seed', 'recover', 'farmer', 'bandits', [2, 3], [400, 800], 'seed corn', 1.2, () => `Recover the seed corn`, () => `They took our seed corn: without it there is no harvest next year. Please, sir.`),
  S('stolen_relic', 'recover', 'clergy', 'bandits', [3, 4], [700, 1200], 'reliquary', 1.8, () => `Recover the stolen reliquary`, () => `The reliquary of our saint was stolen by godless men. They hide in the hills. Bring it back.`),
  S('stolen_ale', 'recover', 'any', 'bandits', [2, 2], [300, 600], 'barrels of ale', 0.9, () => `Get back the stolen ale`, () => `Some rogues rolled off three barrels of my best ale. They will be drunk by dusk: catch them.`),
  S('stolen_wool', 'recover', 'trade', 'bandits', [2, 3], [500, 900], 'wool bales', 1.2, () => `Recover the stolen wool`, () => `My wool for the fair: stolen from the barn. The thieves cannot have gone far with it.`),

  // ---- find: lost out in the wild ----
  S('lost_ring_hill', 'find', 'woman', 'none', [0, 0], [300, 700], 'ring', 0.8, (c) => `Find the ring lost on the hill`, () => `I lost my mother's ring up on the hill, picking flowers. Your eyes are younger than mine.`),
  S('lost_bell', 'find', 'herder', 'maybe-wolves', [1, 2], [400, 800], 'bell-cow', 1.0, () => `Find the strayed bell-cow`, () => `My bell-cow has strayed and the others will not settle without her. She went toward the trees.`, { forest: true }),
  S('lost_letter', 'find', 'trade', 'none', [0, 0], [300, 600], 'letter case', 0.9, () => `Find the lost letter case`, () => `A messenger dropped his case of letters in the fields. If you find it, there is a coin in it for you.`),
  S('lost_sheep', 'find', 'herder', 'maybe-wolves', [1, 2], [400, 900], 'lost ewes', 0.9, () => `Find the lost ewes`, () => `Five ewes have strayed. If the wolves have not had them already, they are in the far pasture.`),
  S('lost_axe', 'find', 'any', 'none', [0, 0], [300, 600], 'axe', 0.7, () => `Find the lost axe in the wood`, () => `I left my good axe by a felled oak and cannot find the place again. Will you look?`, { forest: true }),
  S('lost_dog', 'find', 'any', 'maybe-wolves', [1, 2], [300, 700], 'hound', 0.9, () => `Find the lost hound`, () => `My hound ran after a hare and did not come back. I hear barking in the wood.`, { forest: true }),
  S('lost_purse', 'find', 'trade', 'none', [0, 0], [200, 500], 'purse', 0.8, () => `Find the dropped purse`, () => `I dropped my purse on the road out of town. A fair share of it is yours if you find it.`),
  S('lost_hawk', 'find', 'any', 'none', [0, 0], [400, 800], 'hawk', 1.0, () => `Find the lord's hawk`, () => `The young lord's hawk flew off after a heron and did not come back to the glove. He will have my hide!`),
  S('lost_icon', 'find', 'clergy', 'maybe-wolves', [1, 2], [500, 900], 'icon', 1.1, () => `Find the icon lost on the road`, () => `A brother dropped our icon of the Virgin when wolves chased him. It lies out on the road still.`),
  S('lost_shoes', 'find', 'craft', 'none', [0, 0], [300, 600], 'bundle of shoes', 0.7, () => `Find the dropped bundle of shoes`, () => `The bundle of shoes for the fair fell off the cart. Somewhere on the track, I think.`),
  S('herbs_rare', 'find', 'any', 'maybe-wolves', [1, 2], [500, 900], 'healing moss', 1.0, () => `Gather the healing moss`, () => `My daughter is ill and the wise woman wants moss from the old stones in the forest.`, { forest: true }),
  S('lost_bees', 'find', 'any', 'none', [0, 0], [300, 600], 'swarm of bees', 0.8, () => `Find the swarm that left the hive`, () => `My bees swarmed and flew off over the hedge. Find where they hang and I can take them back.`),

  // ---- hunt: beasts that trouble the place ----
  S('wolves_sheep', 'hunt', 'herder', 'wolves', [3, 4], [500, 900], 'wolf pack', 1.3, () => `Kill the wolves taking the sheep`, () => `Wolves have taken four lambs this week. Kill the pack and the whole village will drink to you.`),
  S('boar_fields', 'hunt', 'farmer', 'boars', [2, 3], [300, 700], 'boars', 1.1, () => `Kill the boars rooting the fields`, () => `Wild boar have torn up half my barley. Kill them, and you can keep the hams.`),
  S('wolf_old', 'hunt', 'any', 'wolves', [1, 1], [500, 900], 'old wolf', 1.0, () => `Kill the old grey wolf`, () => `There is an old grey wolf who takes our dogs. They say he cannot be killed. Prove them wrong.`, { forest: true }),
  S('boar_great', 'hunt', 'any', 'boars', [1, 1], [500, 900], 'great boar', 1.2, () => `Kill the great boar of the wood`, () => `A boar as big as a pony has killed a man in the wood. Nobody dares go there now.`, { forest: true }),
  S('wolves_road', 'hunt', 'trade', 'wolves', [3, 5], [600, 1100], 'wolves on the road', 1.4, () => `Clear the wolves from the road`, () => `Wolves are attacking carts on the road. No trade comes through. Clear them out.`),
  S('wolves_winter', 'hunt', 'clergy', 'wolves', [3, 4], [500, 900], 'wolves', 1.2, () => `Drive off the wolves at the chapel`, () => `Wolves come to the chapel door at night. The brothers are afraid to ring for matins.`),
  S('boars_orchard', 'hunt', 'any', 'boars', [2, 2], [300, 600], 'boars', 1.0, () => `Kill the boars in the orchard`, () => `Boar are in the orchard every night, eating the windfalls and breaking the young trees.`),
  S('wolves_mill', 'hunt', 'craft', 'wolves', [2, 3], [400, 700], 'wolves', 1.1, () => `Kill the wolves by the mill`, () => `Wolves den by the mill race. My wife will not go out to the hens.`),
  S('wolves_shepherd_dead', 'hunt', 'herder', 'wolves', [4, 5], [700, 1200], 'great pack', 1.7, () => `Destroy the great wolf pack`, () => `The pack killed my brother at his fold. There are more of them than I can count. Avenge him.`),
  S('boars_graveyard', 'hunt', 'clergy', 'boars', [1, 2], [200, 500], 'boars', 0.9, () => `Kill the boars rooting the graves`, () => `Boar are digging up the churchyard. It is a horror. Please, kill them.`),

  // ---- escort: walk someone to the next place; robbers lie in wait ----
  // the one who asks walks with you (a child is sent with you instead)
  S('escort_merchant', 'escort', 'trade', 'bandits', [2, 3], [0, 0], 'merchant', 1.4, (c) => `Escort ${c.g} and the silver to ${c.dest}`, (c) => `I must take my silver to ${c.dest} and the road is bad. Walk beside me and I'll pay you well.`),
  S('escort_bride', 'escort', 'woman', 'bandits', [2, 3], [0, 0], 'bride', 1.3, (c) => `See ${c.g} safe to her wedding in ${c.dest}`, (c) => `I am to be married in ${c.dest}, and the road passes the outlaws' wood. Will you walk with me?`),
  S('escort_priest', 'escort', 'clergy', 'bandits', [2, 2], [0, 0], 'priest', 1.1, (c) => `Escort ${c.g} with the sacrament to ${c.dest}`, (c) => `I must take the sacrament to ${c.dest}. Robbers do not respect the cloth: will you come?`),
  S('escort_healer', 'escort', 'any', 'maybe-wolves', [2, 3], [0, 0], 'healer', 1.0, (c) => `Take ${c.g} to the sick in ${c.dest}`, (c) => `There is fever in ${c.dest} and they ask for me, but the way runs through the wolf wood. Come with me?`),
  S('escort_tax', 'escort', 'trade', 'bandits', [3, 4], [0, 0], 'reeve with the rents', 1.6, (c) => `Guard ${c.g} and the rents to ${c.dest}`, (c) => `The rents go to ${c.dest} this week. Last time the whole purse was taken. Ride with me.`),
  S('escort_child', 'escort', 'parent', 'maybe-wolves', [1, 2], [0, 0], 'child', 0.9, (c) => `Take ${c.w} to kin in ${c.dest}`, (c) => `We send ${c.w} to my sister in ${c.dest} to learn a trade. I cannot leave the farm: take my child there.`),
  S('escort_minstrel', 'escort', 'any', 'bandits', [2, 2], [0, 0], 'minstrel', 1.0, (c) => `Escort ${c.g} the minstrel to ${c.dest}`, (c) => `I play at the feast in ${c.dest} tonight, but outlaws took my lute last time. A sword would be welcome.`),

  // ---- defend: robbers bother a farm at the edge of the place ----
  S('extortion_farm', 'defend', 'farmer', 'bandits', [2, 3], [200, 450], 'farm', 1.2, () => `Drive the robbers from the outlying farm`, () => `Robbers have taken over the outlying farm and demand bread from us every week. Drive them off.`),
  S('bandits_bridge', 'defend', 'trade', 'bandits', [3, 4], [300, 600], 'bridge', 1.4, () => `Clear the robbers holding the bridge`, () => `Brigands hold the bridge and take a toll from everyone. Not even the lord's men will go.`),
  S('deserters', 'defend', 'any', 'bandits', [3, 4], [400, 800], 'deserters', 1.5, () => `Deal with the deserters in the barn`, () => `Deserters from the last war live in the old barn and steal what they like. They are armed.`),
  S('poachers', 'defend', 'any', 'bandits', [2, 3], [400, 800], 'poachers', 1.1, () => `Catch the poachers in the lord's wood`, () => `Poachers shoot the lord's deer and threaten anyone who sees. Teach them a lesson.`, { forest: true }),
  S('raiders_mill', 'defend', 'craft', 'bandits', [2, 3], [300, 600], 'mill', 1.2, () => `Drive the raiders from the mill`, () => `Raiders have the mill! They are milling our own grain for themselves. Throw them out.`),
];

/** Who may ask a scenario of this kind. */
export function asks(p: Person, who: Who, hasChild: boolean): boolean {
  const c: CareerId = p.career;
  switch (who) {
    case 'any': return true;
    case 'parent': return hasChild;
    case 'woman': return p.sex === 'f';
    case 'farmer': return c === 'farmer' || c === 'cottar' || c === 'yeoman' || c === 'labourer' || c === 'miller';
    case 'herder': return c === 'shepherd' || c === 'swineherd' || c === 'farmer' || c === 'yeoman' || c === 'cottar';
    case 'craft': return ['smith', 'carpenter', 'mason', 'tanner', 'weaver', 'tailor', 'baker', 'miller', 'butcher', 'cooper', 'cobbler', 'potter', 'fuller', 'chandler', 'wheelwright', 'saddler'].includes(c);
    case 'trade': return c === 'merchant' || c === 'peddler' || c === 'shopkeeper' || c === 'tavern_keeper' || c === 'alewife' || c === 'bailiff' || c === 'steward';
    case 'clergy': return c === 'priest' || c === 'monk' || c === 'nun' || c === 'prior' || c === 'abbot' || c === 'clerk';
  }
}

/** Chance that a grown person of a place has a trouble to tell the hero about, on a given day. */
export const ASK_CHANCE = 0.14;

export interface ScenarioWorld {
  sim: Simulation;
  save: HeroSave;
  day: number;
  levelAt(x: number, z: number): number;
}

function childOf(sim: Simulation, p: Person, day: number): Person | undefined {
  const hh = sim.state.households.get(p.household);
  if (!hh) return undefined;
  for (const id of hh.members) {
    const k = sim.state.persons.get(id);
    if (k && !k.death && k.id !== p.id && p.children.includes(k.id) && ageYears(k, day) >= 5 && ageYears(k, day) < 13) return k;
  }
  return undefined;
}

/** The scenario a person has for the hero today, if any (the same all day). */
export function scenarioFor(w: ScenarioWorld, p: Person): { def: ScenarioDef; ward?: Person } | null {
  if (p.death || p.flags.captive || ageYears(p, w.day) < 18 || p.id === w.save.liege || p.id === w.save.person) return null;
  if (p.career === 'lord' || p.career === 'lady' || p.career === 'noble' || p.career === 'knight' || p.career === 'outlaw' || p.career === 'beggar') return null;
  const day = Math.floor(w.day);
  const rng = new Rng(`${w.sim.state.seed}:scenario:${p.id}:${day}`);
  if (rng.next() >= ASK_CHANCE) return null;
  const kid = childOf(w.sim, p, w.day);
  const fit = SCENARIOS.filter((s) => asks(p, s.who, !!kid));
  if (!fit.length) return null;
  const def = fit[Math.floor(rng.next() * fit.length)];
  // one of each a day: not twice from the same person
  if (w.save.tasks.some((t) => t.state === 'active' && t.giver === p.id && t.sc)) return null;
  return { def, ward: def.who === 'parent' ? kid : undefined };
}

/** A point out in the wild `d` metres from the place: on dry, passable ground, in the trees when wanted. */
export function spotNear(sim: Simulation, x: number, z: number, d: [number, number], forest: boolean, rng: Rng): { x: number; z: number } {
  const w = sim.world;
  let best = { x: x + d[0], z, score: -Infinity };
  for (let i = 0; i < 28; i++) {
    const a = rng.next() * Math.PI * 2, r = d[0] + rng.next() * (d[1] - d[0]);
    const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
    const cost = w.walkCostAt(px, pz);
    if (!Number.isFinite(cost) || w.waterSurfaceAt(px, pz) !== null) continue;
    const inPlace = w.settlementAt(px, pz);
    const score = (forest ? w.forestAt(px, pz) * 2 : 0) - Math.abs(cost - 1) - (inPlace ? 3 : 0) + rng.next() * 0.3;
    if (score > best.score) best = { x: px, z: pz, score };
  }
  return { x: best.x, z: best.z };
}

const FEMALE_THINGS = new Set(['wife']);
const MALE_THINGS = new Set(['woodcutter', 'pilgrim', 'shepherd boy', 'son', 'old father', 'drover']);

/** The one to bring home when the asker has nobody of their own named: a name, the same all day. */
export function strangerOf(sim: Simulation, giver: Person, def: ScenarioDef, day: number): { name: string; sex: 'm' | 'f' } | null {
  if (def.mech !== 'rescue') return null;
  const rng = new Rng(`${sim.state.seed}:scenario-ward:${giver.id}:${Math.floor(day)}`);
  const sex: 'm' | 'f' = FEMALE_THINGS.has(def.thing) ? 'f' : MALE_THINGS.has(def.thing) ? 'm' : rng.next() < 0.5 ? 'm' : 'f';
  const culture = sim.world.settlements[giver.settlement]?.culture ?? 'anglo';
  return { name: firstName(rng, culture as Parameters<typeof firstName>[1], sex), sex };
}

/** An escort's destination: the nearest place 900 m to 3 km off (not a house of religion), else −1. */
export function escortDest(sim: Simulation, homeId: number): number {
  const home = sim.world.settlements[homeId];
  if (!home) return -1;
  let dest = -1, bestD = Infinity;
  for (const s of sim.world.settlements) {
    if (s.id === home.id || s.kind === 'abbey' || s.kind === 'priory' || s.kind === 'nunnery') continue;
    const dd = Math.hypot(s.x - home.x, s.z - home.z);
    if (dd > 900 && dd < 3000 && dd < bestD) { bestD = dd; dest = s.id; }
  }
  return dest;
}

/** Builds the task for a scenario taken from `giver` (its spot, its ward, its pay). */
export function scenarioTask(w: ScenarioWorld, giver: Person, def: ScenarioDef, ward: Person | undefined): HeroTask | null {
  const sim = w.sim;
  const home = sim.world.settlements[giver.settlement];
  if (!home) return null;
  const rng = new Rng(`${sim.state.seed}:scenario-spot:${giver.id}:${Math.floor(w.day)}`);
  let dest = -1;
  let at = { x: home.x, z: home.z };
  if (def.mech === 'escort') {
    // the next place 900 m to 3 km away; the ambush lies half way
    dest = escortDest(sim, home.id);
    if (dest < 0) return null;
    const ds = sim.world.settlements[dest];
    at = { x: (home.x + ds.x) / 2 + rng.range(-60, 60), z: (home.z + ds.z) / 2 + rng.range(-60, 60) };
  } else at = spotNear(sim, home.x, home.z, def.d, !!def.forest, rng);
  const lvl = Math.max(1, Math.min(MAX_LEVEL, w.levelAt(at.x, at.z)));
  const threat = def.threat === 'maybe-wolves' ? (rng.next() < 0.6 ? 'wolves' : 'none') : def.threat;
  const n = threat === 'none' ? 0 : def.n[0] + Math.floor(rng.next() * (def.n[1] - def.n[0] + 1));
  const stranger = ward ? null : strangerOf(sim, giver, def, w.day);
  const wardName = ward?.first ?? stranger?.name ?? def.thing;
  const sc: ScenarioState = { tpl: def.id, x: at.x, z: at.z, phase: 'go', threat: threat as ScenarioState['threat'], count: Math.max(threat === 'none' ? 0 : 1, n), level: lvl, dest, home: home.id };
  if (ward) sc.ward = ward.id;
  else if (def.mech === 'escort') sc.ward = giver.id; // the asker walks with you
  else if (stranger) { sc.wardName = stranger.name; sc.wardSex = stranger.sex; }
  const ctx: Ctx = { g: giver.first, w: wardName || def.thing, place: home.name, dest: dest >= 0 ? sim.world.settlements[dest].name : '' };
  const kind = def.pay >= 1.4 ? 'mission' : 'job';
  const xp = Math.round(xpForTask(kind, Math.min(lvl, w.save.level + 2)) * (0.7 + 0.4 * def.pay));
  const pence = Math.round((10 + 5 * lvl + 4 * n) * def.pay);
  return {
    id: 0, kind: 'job', giver: giver.id, title: def.title(ctx), objective: 0, what: 'scenario', ref: 0, need: 1, have: 0, pence, xp, food: def.mech === 'hunt' && threat === 'boars' ? 2 : 0,
    loot: def.pay >= 1.3 ? 'quest' : null, lootLevel: lvl, dueDay: Math.floor(w.day) + (def.mech === 'escort' ? 2 : 3), state: 'active', at: home.id, sc,
    good: def.mech === 'hunt' && threat === 'boars' ? 'meat' : undefined,
  };
}

export function askLine(w: ScenarioWorld, giver: Person, def: ScenarioDef, ward: Person | undefined): string {
  const home = w.sim.world.settlements[giver.settlement];
  const dest = def.mech === 'escort' ? escortDest(w.sim, giver.settlement) : -1;
  const who = ward?.first ?? strangerOf(w.sim, giver, def, w.day)?.name ?? def.thing;
  return def.ask({ g: giver.first, w: who, place: home?.name ?? '', dest: dest >= 0 ? w.sim.world.settlements[dest].name : 'the next town' });
}

export function scenarioDef(id: string): ScenarioDef | undefined { return SCENARIOS.find((s) => s.id === id); }

// ---------------------------------------------------------------------------------------------
// Playing a scenario (each half second while the hero is out)
// ---------------------------------------------------------------------------------------------

export interface ScenarioPorts {
  sim: Simulation;
  hero: Person;
  /** The hero's men (they join a fight beside him). */
  retinue: readonly PersonId[];
  zone: {
    agent(id: PersonId): unknown;
    animals(): ReadonlyArray<{ id: number }>;
    summon?(id: PersonId, x: number, z: number, yaw?: number): void;
    dismiss?(id: PersonId): void;
    summonAnimal?(kind: AnimalKind, x: number, z: number, hostile: boolean): number;
    dismissAnimal?(id: number): void;
    command(id: PersonId, o: { kind: 'follow'; leader: PersonId; distance?: number } | { kind: 'resume' }): void;
    say(id: PersonId, text: string, seconds?: number): void;
    leadAnimal?(id: number, person: PersonId): { ok: boolean };
  } | undefined;
  combat: { engage(sides: Array<{ faction: string; people: PersonId[]; animals?: number[] }>, opts?: { at?: { x: number; z: number }; reason?: string }): number; isFighting(id: PersonId): boolean } | undefined;
  notify(kind: 'quest' | 'danger' | 'gain' | 'info' | 'warn', text: string): void;
  done(t: HeroTask): void;
  touch(): void;
}

const BEAST: Record<string, AnimalKind> = { wolves: 'wolf', boars: 'boar' };
/** When each scenario last started a fight (not saved: a reload simply allows the next one at once). */
const lastEngage = new Map<number, number>();

function raiseThreat(P: ScenarioPorts, t: HeroTask): void {
  const sc = t.sc!;
  if (sc.raised) return;
  sc.raised = true;
  const sim = P.sim;
  if (sc.threat === 'bandits') {
    const near = sim.world.nearestSettlement(sc.x, sc.z);
    const rng = sim.rng('hero.scenario');
    sc.men = [];
    for (let i = 0; i < sc.count; i++) {
      const p = createPerson(sim.state, rng, {
        culture: near.culture, sex: 'm', age: rng.range(18, 44), day: sim.absDay, settlement: near.id, settlementName: near.name,
        house: NONE, career: 'outlaw', stage: 0, tier: 2, estate: 'free',
      });
      p.flags.camp = true;
      p.lvl = Math.max(1, sc.level + (i === 0 ? 1 : 0));
      if (i % 3 === 2) p.inventory.shortbow = 1; // one in three is a poacher with his bow
      sim.state.touch(p);
      sc.men.push(p.id);
    }
  }
  if (sc.ward === undefined && (scenarioDef(sc.tpl)?.mech === 'rescue')) {
    // the one to bring home, if the asker has nobody of their own named: a stranger of the place
    const near = sim.world.settlements[sc.home];
    const rng = sim.rng('hero.scenario');
    const def = scenarioDef(sc.tpl);
    const old = def?.thing === 'old father', young = def?.thing === 'shepherd boy' || def?.thing === 'son';
    const p = createPerson(sim.state, rng, {
      culture: near.culture, sex: sc.wardSex ?? (rng.next() < 0.5 ? 'm' : 'f'), age: old ? rng.range(62, 75) : young ? rng.range(13, 17) : rng.range(18, 55), day: sim.absDay,
      settlement: near.id, settlementName: near.name, house: NONE, career: 'labourer', stage: 0, tier: 1, estate: 'free',
    });
    if (sc.wardName) p.first = sc.wardName;
    p.flags.camp = true;
    sim.state.touch(p);
    sc.ward = p.id;
    sc.strangerWard = true;
  }
  P.touch();
}

function summonThreat(P: ScenarioPorts, t: HeroTask): void {
  const sc = t.sc!;
  const zone = P.zone;
  if (!zone) return;
  (sc.men ?? []).forEach((id, i) => {
    const p = P.sim.state.persons.get(id);
    if (!p || p.death || zone.agent(id)) return;
    const a = (i / Math.max(1, sc.men!.length)) * Math.PI * 2;
    zone.summon?.(id, sc.x + Math.cos(a) * 4, sc.z + Math.sin(a) * 4);
  });
  if ((sc.threat === 'wolves' || sc.threat === 'boars') && zone.summonAnimal && sc.phase !== 'back') {
    // the beasts still owed: the first time, and again after a reload (summoned beasts are not saved)
    const live = new Set(zone.animals().map((a) => a.id));
    const have = (sc.beasts ?? []).filter((id) => live.has(id));
    const owed = sc.count - (sc.slain ?? 0) - have.length;
    if (owed > 0) {
      sc.beasts = have;
      for (let i = 0; i < owed; i++) {
        const a = (i / Math.max(1, owed)) * Math.PI * 2 + 0.7;
        sc.beasts.push(zone.summonAnimal(BEAST[sc.threat], sc.x + Math.cos(a) * 7, sc.z + Math.sin(a) * 7, true));
      }
      sc.fought = false;
    }
  }
  if (sc.ward && !zone.agent(sc.ward) && sc.phase !== 'back') {
    zone.summon?.(sc.ward, sc.x + 1.5, sc.z - 1.5);
  }
}

function threatAlive(P: ScenarioPorts, sc: ScenarioState): { men: PersonId[]; beasts: number[]; owed: number } {
  const men = (sc.men ?? []).filter((id) => { const p = P.sim.state.persons.get(id); return !!p && !p.death && !p.flags.captive; });
  const live = new Set((P.zone?.animals() ?? []).map((a) => a.id));
  const beasts = (sc.beasts ?? []).filter((id) => live.has(id));
  const owed = sc.threat === 'wolves' || sc.threat === 'boars' ? Math.max(0, sc.count - (sc.slain ?? 0)) : 0;
  return { men, beasts, owed };
}

/** A beast of a scenario's threat was killed (the hero's 'beast-slain' listener). */
export function beastKilled(tasks: readonly HeroTask[], id: number): boolean {
  for (const t of tasks) {
    const sc = t.sc;
    if (!sc || t.state !== 'active' || !sc.beasts?.includes(id)) continue;
    sc.slain = (sc.slain ?? 0) + 1;
    sc.beasts = sc.beasts.filter((b) => b !== id);
    return true;
  }
  return false;
}

export function scenarioTick(P: ScenarioPorts, t: HeroTask, x: number, z: number): void {
  const sc = t.sc;
  if (!sc || t.state !== 'active') return;
  const def = scenarioDef(sc.tpl);
  if (!def) return;
  const zone = P.zone;
  const dist = Math.hypot(sc.x - x, sc.z - z);
  const fighting = P.combat?.isFighting(P.hero.id) ?? false;
  if (sc.phase === 'go' && def.mech === 'escort') {
    // the ward walks with the hero from the start
    if (sc.ward && zone && !zone.agent(sc.ward)) { zone.summon?.(sc.ward, x + 2, z + 2); zone.command(sc.ward, { kind: 'follow', leader: P.hero.id, distance: 2.5 }); }
    else if (sc.ward && zone && !sc.following) { zone.command(sc.ward, { kind: 'follow', leader: P.hero.id, distance: 2.5 }); sc.following = true; }
    sc.phase = 'travel';
    P.touch();
  }
  if (sc.phase === 'go' || sc.phase === 'travel') {
    if (dist < 170) { raiseThreat(P, t); summonThreat(P, t); }
    const alive = threatAlive(P, sc);
    const any = alive.men.length + alive.beasts.length + alive.owed > 0;
    // engage when he comes close; again a few seconds after a fight broke off with the threat still there
    const since = (P.sim.absDay - (lastEngage.get(t.id) ?? -1)) * DAY_SECONDS;
    if (any && (alive.men.length || alive.beasts.length) && dist < 38 && !fighting && P.combat && (!sc.fought || since > 6)) {
      lastEngage.set(t.id, P.sim.absDay);
      const side = [P.hero.id, ...P.retinue.filter((id) => !P.combat!.isFighting(id))];
      const id = P.combat.engage([{ faction: 'player', people: side }, { faction: sc.threat === 'bandits' ? 'outlaws' : 'beasts', people: alive.men, animals: alive.beasts }], { at: { x: sc.x, z: sc.z }, reason: 'scenario' });
      if (id) {
        sc.fought = true;
        const nm = alive.men.length, nb = alive.beasts.length;
        P.notify('danger', sc.threat === 'bandits' ? (nm === 1 ? 'A robber comes at you!' : `${nm} robbers come at you!`)
          : nb === 1 ? `A ${sc.threat === 'wolves' ? 'wolf' : 'boar'} turns on you!` : `${nb} ${sc.threat === 'wolves' ? 'wolves' : 'boars'} turn on you!`);
        P.touch();
      }
      return;
    }
    if (any && sc.fought && !fighting && dist > 120) sc.fought = false; // he broke off: they wait for him again
    if (any) return;
    if (sc.raised && sc.count > 0 && !sc.cleared) {
      sc.cleared = true;
      P.touch();
    }
    if (def.mech === 'escort') {
      // on to the destination; paid on arrival
      const ds = P.sim.world.settlements[sc.dest];
      if (ds && Math.hypot(ds.x - x, ds.z - z) < ds.radius + 40) {
        if (sc.ward) zone?.command(sc.ward, { kind: 'resume' });
        if (sc.ward && zone && sc.ward !== t.giver) zone.dismiss?.(sc.ward); // the asker stays in the town he came to, for now
        t.have = 1; t.state = 'done';
        P.notify('quest', `You have brought ${def.thing === 'merchant' ? 'the merchant' : 'them'} safe to ${ds.name}.`);
        P.done(t);
      }
      return;
    }
    // at the spot, the trouble beaten: what was lost is found, the one lost follows
    if (dist < (def.mech === 'find' ? 8 : 16) || (sc.cleared && dist < 60)) {
      if (def.mech === 'rescue' && sc.ward) {
        zone?.say(sc.ward, 'Thank God you came! Take me home.', 4);
        zone?.command(sc.ward, { kind: 'follow', leader: P.hero.id, distance: 2.2 });
        sc.phase = 'back';
        P.notify('quest', `Bring them home to ${P.sim.world.settlements[sc.home]?.name ?? 'the village'}: they follow you.`);
      } else {
        if (def.cattle && zone?.summonAnimal) {
          sc.beasts = [];
          for (let i = 0; i < def.cattle; i++) {
            const id = zone.summonAnimal('cow', sc.x + i * 2, sc.z + 3, false);
            zone.leadAnimal?.(id, P.hero.id);
            sc.beasts.push(id);
          }
        }
        sc.phase = 'back';
        t.have = 1;
        P.notify('quest', def.mech === 'hunt' || def.mech === 'defend' ? `Done. Go back to ${P.sim.state.persons.get(t.giver)?.first ?? 'them'} for your reward.` : `You have the ${def.thing}. Take it back to ${P.sim.state.persons.get(t.giver)?.first ?? 'its owner'}.`);
      }
      P.touch();
    }
    return;
  }
  if (sc.phase === 'back' && def.mech === 'rescue' && sc.ward) {
    const home = P.sim.world.settlements[sc.home];
    if (home && Math.hypot(home.x - x, home.z - z) < home.radius + 30) {
      zone?.say(sc.ward, 'Home!', 3);
      zone?.dismiss?.(sc.ward);
      // a stranger with no home here keeps to himself (flags.camp): he goes his way
      t.have = 1;
      sc.phase = 'home';
      P.notify('quest', `${fullName(P.sim.state.persons.get(sc.ward) ?? P.hero)} is home. ${P.sim.state.persons.get(t.giver)?.first ?? 'Their family'} will want to thank you.`);
      P.touch();
    }
  }
}

/** On hand-in: the stray beasts and the cows go, the robbers' bodies are left to the crows. */
export function scenarioEnd(P: Pick<ScenarioPorts, 'zone'>, t: HeroTask): void {
  const sc = t.sc;
  if (!sc || !P.zone) return;
  for (const id of sc.beasts ?? []) P.zone.dismissAnimal?.(id);
}

/** People near the hero who have a trouble call out to him (once a day each). */
export function callOut(w: ScenarioWorld, zone: ScenarioPorts['zone'] & { agents(): ReadonlyArray<{ personId: PersonId; x: number; z: number; visible: boolean; control?: string }> }, x: number, z: number, heard: Set<string>): void {
  // (nobody speaks of his lost mare in the middle of a fight, nor in a place that is being stormed)
  if (!zone || w.sim.services.combat?.isFighting(w.sim.state.run.playerId)) return;
  const day = Math.floor(w.day);
  for (const a of zone.agents()) {
    // (a man under orders, a guard in his lord's hall or a rider in a company, has something else on his mind)
    if (!a.visible || a.control === 'script' || Math.abs(a.x - x) > 12 || Math.abs(a.z - z) > 12) continue;
    const key = `${a.personId}:${day}`;
    if (heard.has(key)) continue;
    const p = w.sim.state.persons.get(a.personId);
    if (!p || w.sim.services.military?.alertOf?.(p.settlement) === 'assault') continue;
    const sc = scenarioFor(w, p);
    heard.add(key);
    if (!sc) continue;
    zone.say(a.personId, askLine(w, p, sc.def, sc.ward), 7);
  }
  if (heard.size > 400) heard.clear();
}
