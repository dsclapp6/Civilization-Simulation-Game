// The hero (docs/HERO.md): one knight, archer or thief for the whole run. Levels 1–40 from the experience of tasks and
// fights; gear of five rarities from kills, chests, armouries and great tasks; a class tree with three exclusive peaks;
// money spent on upgrades. Serves a liege who sends him on missions; works odd jobs for villagers and tasks for the
// monasteries; needs his lord's leave to roam. Saved in state.ext['hero']. Installs after territory and the campaign.
import { Rng } from '../../core/rng';
import type { ActionOption, ActionOutcome, ActionProvider, TargetRef } from '../actions';
import type { CareerId } from '../careers';
import { itemKey } from '../economy/types';
import { militaryContext } from '../military';
import { formatMoney } from '../money';
import { createPerson } from '../people';
import type { Simulation } from '../sim';
import type { Settlement } from '../../world/types';
import { NONE, ageYears, fullName, type BuildingState, type Person, type PersonId } from '../state';
import type { Wave3Deps } from '../wave3deps';
import { RARITY_LABEL, RARITY_MULT, itemDef, itemName, itemScore, itemStats, itemValue } from './catalog';
import { BEAST_DROPS, FOE_DROPS, foeKindOf, rollFoeDrop, rollLoot } from './loot';
import { addStats, mightOfStats, type HeroKit, type Might } from './might';
import { ABILITIES, abilityDef, classDef, levelStats, reforgeCost, upgradeCost, upgradeDef, UPGRADES, xpForKill, xpToNext } from './progress';
import { abilitiesOf, cannotTake, rankToLose, skillNode, skillStats } from './skills';
import { abbeyOffers, canGiveJob, conquerTask, isAbbeyGiver, jobKindOf, jobOffer, liegeOffers, type TaskWorld } from './tasks';
import * as C from './campaign';
import * as ST from './story';
import * as SC from './scenarios';
import * as BZ from './bazaar';
import type { GearSlot, HeroApi, HeroClass, HeroSave, HeroSite, HeroTask, ItemInst, LootSource, Rarity, Stats } from './types';
import { GEAR_SLOTS, MAX_LEVEL } from './types';
import { areaLevel, bandOf, generateSites, guardArms } from './world';
import { heroVisual } from './visual';

const d0cls = (d: HeroSave | null): HeroClass => d?.cls ?? 'knight';

/** The share of the purse a fall costs. */
export const FALL_PURSE = 0.2;
/** Stat names for the fall's notice ("a rank of Swordwork (-4 damage, -1 critical chance)"). */
const FALL_STAT: Partial<Record<keyof Stats, string>> = {
  attack: 'damage', crit: 'critical chance', critDmg: 'critical force', armour: 'armour', hp: 'health', stamina: 'stamina', block: 'block',
  dodge: 'dodge', accuracy: 'accuracy', speed: 'speed', stealth: 'stealth', backstab: 'backstab', regen: 'regeneration', holy: 'holy wrath',
  dread: 'dread', lifesteal: 'life drain', multishot: 'extra arrows',
};

export const HERO_KEY = 'hero';
export interface Result { ok: boolean; reason?: string; message?: string }

export interface ItemRow {
  uid: number; id: string; name: string; rarity: Rarity; slot: GearSlot; level: number; stats: Stats; value: number; score: number;
  family: string; cls: string; lore?: string; equipped: boolean;
  /** Why it cannot be worn (another class's, too high a level), or null. */
  cannot: string | null;
}

export interface HeroView {
  cls: HeroClass; className: string; level: number; xp: number; next: number; points: number; renown: number; money: number; peak: string;
  liege: { id: PersonId; name: string; place: string } | null; home: string; permitTo: number; deserter: boolean; away: boolean;
  stats: Stats; might: Might;
  equip: Array<{ slot: GearSlot; item: ItemRow | null }>;
  bag: ItemRow[]; bagCap: number;
  tasks: HeroTask[];
  abilities: Array<{ id: string; name: string; key: string; ready: number; desc: string }>;
  kills: number; deaths: number; skills: Record<string, number>; upgrades: Record<string, number>; donated: number;
  /** The price of falls: ranks lost so far, points owed, and what the last one took. */
  fall?: { lostRanks: number; debt: number; last?: { day: number; pence: number; rank: string } };
  /** Where the hero stands: a settlement (−1 = the wild) and what it offers (a smith to reforge, a market to sell). */
  here: { settlement: number; name: string; smith: boolean; market: boolean; abbey: boolean };
  /** Second round (campaign.ts): war and lands. */
  war: {
    conquests: number; ownFrom: number; held: Array<{ sid: number; name: string; people: number }>; rentTotal: number;
    targets: C.TargetView[]; urgeCost: number; urgeWhy: string | null;
    retinue: number; cap: number; wage: number; garrison: number;
  };
  /** The story (story.ts): the chapter, its objectives, a scene to read, the side quests; null in a run without it. */
  story: ST.StoryView | null;
  /** Second round (bazaar.ts): the market where the hero stands, if it has one. */
  bazaar: { name: string; tier: BZ.BazaarTier; books: number; wares: Array<{ index: number; kind: 'item' | 'book'; price: number; sold: boolean; name: string; item?: ItemRow }> } | null;
}

export interface HeroRuntime extends HeroApi {
  view(): HeroView | null;
  equip(uid: number): Result;
  unequip(slot: GearSlot): Result;
  sell(uid: number): Result;
  salvage(uid: number): Result;
  reforge(uid: number): Result;
  learn(node: string): Result;
  respec(): Result;
  buyUpgrade(id: string): Result;
  offers(giver: PersonId): HeroTask[];
  accept(giver: PersonId, index: number): Result;
  abandon(task: number): Result;
  turnIn(task: number): Result;
  askLeave(): Result;
  swear(lord: PersonId): Result;
  resupply(pence: number): Result;
  donate(pence: number): Result;
  sites(): readonly HeroSite[];
  /** Second round: urge the lord to take a place; hire a man at a tavern; pay off the hired men. */
  urge(sid: number): Result;
  hire(kind: C.HireKind): Result;
  payOff(): Result;
  /** Buy a piece or a book from the bazaar where the hero stands (an index of view().bazaar.wares). */
  buy(index: number): Result;
  /** The story (story.ts): put away the scene read, answer a choice, and the buttons its steps want. */
  story: { ack(): void; choose(key: string, choice: string): Result; march(): Result; found(): Result; own(): Result; scene(): ST.StoryScene | null; follow(side: string | null): void };
  /** Debug and tests: grant experience, an item. */
  debug: { xp(n: number): void; give(def: string, level: number): number; site(id: number): HeroSite | undefined; teleport(id: number): void };
  dispose(): void;
}

export interface HeroOptions {
  /** Is a campaign under way that the hero rides with (app/campaign.ts)? */
  inField?(): boolean;
  /** Raise the liege's host against a settlement, the hero riding with it (app/campaign.ts planAttack). */
  march?(lord: PersonId, target: number): { ok: boolean; reason?: string };
  /** The hero's own host (his house, his places' garrisons and levy, made up to `size`) marches on a settlement, he leading it. */
  marchOwn?(hero: PersonId, target: number, size: number): { ok: boolean; reason?: string };
}

const BASE_BAG = 24;
const RARITY_QUALITY: Record<Rarity, number> = { common: 1, uncommon: 2, rare: 3, legendary: 4, mythic: 4 };
const ARMOURY_KINDS: ReadonlySet<string> = new Set(['barracks', 'keep_stone', 'gatehouse', 'great_hall', 'manor_house']);
const SMITH_KINDS: ReadonlySet<string> = new Set(['smithy', 'bloomery']);
const MARKET_KINDS: ReadonlySet<string> = new Set(['market_stall', 'market_hall', 'market_cross', 'guildhall', 'warehouse']);
const PERMIT_DAYS = 8;
/** Seconds between the checks of where the hero stands (sites, borders). */
const TICK = 0.5;

class Hero implements C.HeroCore {
  rev = 1;
  private tickT = 0;
  private pendingFall = false;
  private warned = new Map<string, number>();
  /** Day each border was last defended against the hero (one fight a day). */
  private stopped = new Map<string, number>();
  /** Whose fight is whose: fight id → site. */
  private siteFights = new Map<number, number>();
  /** People who already called out their trouble today (scenarios.ts). */
  private heard = new Set<string>();
  private callT = 0;

  constructor(readonly sim: Simulation, readonly deps: Wave3Deps, readonly opts: HeroOptions) {}

  get state() { return this.sim.state; }
  get day(): number { return this.sim.absDay; }

  data(): HeroSave | null {
    const run = this.state.run;
    if (!run.hero) return null;
    const d = this.state.ext[HERO_KEY] as HeroSave | undefined;
    return d && d.v === 1 && d.person === run.playerId ? d : null;
  }
  touch(): void { this.state.touchExt(HERO_KEY); this.rev++; }
  me(): Person | undefined { return this.state.persons.get(this.state.run.playerId); }
  active(): boolean { const p = this.me(); return !!this.data() && !!p && !p.death && this.state.run.phase === 'alive'; }

  notify(kind: 'info' | 'gain' | 'loss' | 'warn' | 'danger' | 'quest', text: string): void {
    this.sim.events.emit('notify', { kind, text, person: this.state.run.playerId });
  }
  private once(key: string, days: number, kind: 'info' | 'warn' | 'danger' | 'quest' | 'gain', text: string): void {
    const last = this.warned.get(key) ?? -99;
    if (this.day - last < days) return;
    this.warned.set(key, this.day);
    this.notify(kind, text);
  }

  // ---------------------------------------------------------------------------------------------
  // Setup
  // ---------------------------------------------------------------------------------------------

  /** Makes the save on a hero run's first moment: the kit of the class, the liege, the map's sites. */
  ensure(): HeroSave | null {
    const run = this.state.run;
    if (!run.hero) return null;
    const have = this.data();
    if (have) return have;
    const p = this.me();
    if (!p || p.death) return null;
    const cls = run.hero.cls;
    const def = classDef(cls);
    const home = p.settlement;
    const s = this.sim.world.settlements[home];
    const liege = this.lordOf(home);
    const save: HeroSave = {
      v: 1, person: p.id, cls, level: 1, xp: 0, points: 1, skills: {}, peak: '', bag: [], equip: {}, nextUid: 1, upgrades: {},
      liege: liege !== p.id ? liege : 0, permitTo: 0, deserter: false, renown: 0, tasks: [], nextTask: 1,
      sites: s ? generateSites(this.sim.world, s.x, s.z, this.state.seed) : [], lastMission: -1, cooldowns: {}, kills: 0, donated: 0,
      wakeAt: liege, deaths: 0, home, away: false, given: {}, foes: [],
    };
    this.state.ext[HERO_KEY] = save;
    for (const id of def.kit) {
      if (!itemDef(id)) continue;
      const it: ItemInst = { uid: save.nextUid++, def: id, level: 1 };
      save.bag.push(it);
      const slot = itemDef(id)!.slot;
      if (save.equip[slot] === undefined) save.equip[slot] = it.uid;
    }
    // the class's natural bent, once
    p.trained.str += def.stats.str; p.trained.agi += def.stats.agi; p.trained.end += def.stats.end; p.trained.per += def.stats.per;
    p.money = Math.max(p.money, 24);
    p.inventory[itemKey('bread')] = (p.inventory[itemKey('bread')] ?? 0) + 3;
    if (cls === 'archer') p.inventory[itemKey('arrow', 1)] = (p.inventory[itemKey('arrow', 1)] ?? 0) + 40;
    this.state.touch(p);
    this.touch();
    this.recompute();
    const lord = save.liege ? this.state.persons.get(save.liege) : undefined;
    this.state.log(this.day, 'birth', `You are ${fullName(p)}, a ${def.name.toLowerCase()}${lord ? ` sworn to ${fullName(lord)}` : ''}${s ? ` at ${s.name}` : ''}.`, [p.id]);
    return save;
  }

  /** The liege is dead: whoever holds his lands after him has the hero's oath, and the missions he had given. */
  private newLiege(d: HeroSave): void {
    const old = d.liege ? this.state.persons.get(d.liege) : undefined;
    if (!d.liege || (old && !old.death)) return;
    const next = this.state.persons.get(this.lordOf(d.home));
    if (!next || next.death || next.id === d.person) return;
    for (const t of d.tasks) if (t.state === 'active' && t.giver === d.liege) t.giver = next.id;
    d.liege = next.id;
    this.notify('quest', `${old ? fullName(old) : 'Your lord'} is dead. ${fullName(next)} holds ${this.sim.world.settlements[d.home]?.name ?? 'his lands'} now, and your oath with it.`);
    this.touch();
  }

  lordOf(sid: number): PersonId {
    const o = this.sim.services.territory?.ownerOf?.(sid);
    return o?.lord || o?.holder || 0;
  }
  houseOfPerson(id: PersonId): number { return this.state.persons.get(id)?.house ?? 0; }

  // ---------------------------------------------------------------------------------------------
  // Might
  // ---------------------------------------------------------------------------------------------

  equipped(slot: GearSlot): ItemInst | undefined {
    const d = this.data();
    const uid = d?.equip[slot];
    return uid === undefined ? undefined : d!.bag.find((i) => i.uid === uid);
  }

  totalStats(): Stats {
    const d = this.data();
    const out: Stats = {};
    if (!d) return out;
    addStats(out, levelStats(d.level));
    for (const slot of GEAR_SLOTS) { const it = this.equipped(slot); if (it) addStats(out, itemStats(it)); }
    addStats(out, skillStats(d.skills));
    for (const [id, r] of Object.entries(d.upgrades)) {
      const u = upgradeDef(id);
      if (!u || r <= 0) continue;
      for (const [k, v] of Object.entries(u.per) as Array<[keyof Stats, number]>) out[k] = (out[k] ?? 0) + v * r;
    }
    return out;
  }

  /** The combat kit the equipped items stand for. */
  kit(): { kit: HeroKit; q: number } {
    const main = this.equipped('main'), off = this.equipped('off');
    const md = main ? itemDef(main.def) : undefined, od = off ? itemDef(off.def) : undefined;
    const kit: HeroKit = { shield: null, ranged: null, armour: [] };
    const ranged = !!md && (md.base === 'shortbow' || md.base === 'longbow' || md.base === 'crossbow');
    if (ranged) { kit.ranged = md!.base; kit.weapon = 'dagger'; } else kit.weapon = md?.base || 'fists';
    if (kit.weapon === 'axe') kit.weapon = 'war_axe';
    if (od && od.base.startsWith('shield')) kit.shield = od.base;
    for (const slot of ['body', 'head'] as const) { const b = this.equipped(slot); const bd = b ? itemDef(b.def) : undefined; if (bd?.base) kit.armour!.push(bd.base); }
    if (md) kit.name = md.name;
    const worn: Partial<Record<GearSlot, string>> = {};
    for (const slot of GEAR_SLOTS) { const it = this.equipped(slot); if (it) worn[slot] = it.def; }
    kit.look = heroVisual(d0cls(this.data()), worn);
    return { kit, q: md ? RARITY_QUALITY[md.rarity] : 1 };
  }

  recompute(): void {
    const d = this.data();
    const p = this.me();
    if (!d || !p) return;
    const m = mightOfStats(d.level, this.totalStats());
    const k = this.kit();
    m.kit = k.kit; m.kitQ = k.q;
    p.might = m;
    this.state.touch(p);
    this.rev++;
  }

  // ---------------------------------------------------------------------------------------------
  // Experience
  // ---------------------------------------------------------------------------------------------

  gainXp(n: number, why: string): void {
    const d = this.data();
    const p = this.me();
    if (!d || !p || n <= 0 || d.level >= MAX_LEVEL) return;
    const got = Math.max(1, Math.round(n * (p.might?.learning ?? 1)));
    d.xp += got;
    let up = 0;
    let paid = 0;
    while (d.level < MAX_LEVEL && d.xp >= xpToNext(d.level)) {
      d.xp -= xpToNext(d.level);
      d.level++;
      // a fall that found no point to take is paid out of the next ones earned
      if ((d.pointDebt ?? 0) > 0) { d.pointDebt = (d.pointDebt ?? 0) - 1; paid++; } else d.points++;
      up++;
    }
    if (d.level >= MAX_LEVEL) d.xp = 0;
    this.touch();
    if (up) {
      p.health.hp = 1;
      this.recompute();
      this.notify('gain', paid >= up
        ? `Level ${d.level}! More health and stamina; the skill point goes to pay for your fall.`
        : `Level ${d.level}! More health and stamina, and a skill point to spend (the Hero page, U).`);
      this.state.log(this.day, 'deed', `${fullName(p)} reached level ${d.level}.`, [p.id]);
      this.sim.requestSave('level up');
    } else if (why) this.notify('gain', `+${got} experience · ${why}`);
  }

  // ---------------------------------------------------------------------------------------------
  // The bag
  // ---------------------------------------------------------------------------------------------

  bagCap(): number { return BASE_BAG + (this.me()?.might?.carry ?? 0); }

  owned(): Set<string> {
    const d = this.data();
    const s = new Set<string>();
    if (d) for (const i of d.bag) s.add(i.def);
    return s;
  }

  addItem(def: string, level: number, why: string): number {
    const d = this.data();
    const p = this.me();
    const idef = itemDef(def);
    if (!d || !p || !idef) return 0;
    const it: ItemInst = { uid: d.nextUid++, def, level: Math.max(1, Math.min(MAX_LEVEL, Math.round(level))) };
    const label = `${RARITY_LABEL[idef.rarity]} ${idef.name} (level ${it.level})`;
    if (d.bag.length >= this.bagCap()) {
      // no room: its worth in coin from the next peddler (relics are never let go)
      if (idef.rarity === 'mythic' || idef.rarity === 'legendary') { d.bag.push(it); this.notify('warn', `Your pack is overfull, but you would not leave the ${idef.name} behind.`); }
      else {
        const v = Math.max(1, Math.round(itemValue(it) * 0.5));
        p.money += v;
        this.state.touch(p);
        this.notify('info', `No room in your pack for the ${label}: you take ${formatMoney(v)} for it.`);
        this.touch();
        return 0;
      }
    } else d.bag.push(it);
    this.touch();
    const kind = idef.rarity === 'mythic' || idef.rarity === 'legendary' ? 'quest' : 'gain';
    this.notify(kind, `${why ? `${why}: ` : ''}${label}.`);
    if (idef.rarity === 'mythic') this.state.log(this.day, 'deed', `${fullName(p)} won ${idef.name}.`, [p.id]);
    return it.uid;
  }

  giveLoot(source: LootSource, level: number, why: string): void {
    const d = this.data();
    if (!d) return;
    const drops = rollLoot(this.sim.rng('hero.loot'), source, d.cls, level, d.level, this.owned());
    for (const x of drops) this.addItem(x.def, x.level, why);
  }

  cannotWear(it: ItemInst): string | null {
    const d = this.data();
    const def = itemDef(it.def);
    if (!d || !def) return 'Unknown';
    if (def.cls !== 'any' && def.cls !== d.cls) return `For a ${def.cls}`;
    if (it.level > d.level + 3) return `Needs level ${it.level - 3}`;
    return null;
  }

  equip(uid: number): Result {
    const d = this.data();
    if (!d) return { ok: false, reason: 'No hero' };
    const it = d.bag.find((i) => i.uid === uid);
    if (!it) return { ok: false, reason: 'Not in your pack' };
    const why = this.cannotWear(it);
    if (why) return { ok: false, reason: why };
    if (this.sim.services.combat?.isFighting(d.person)) return { ok: false, reason: 'Not in the middle of a fight' };
    const slot = itemDef(it.def)!.slot;
    d.equip[slot] = uid;
    this.touch();
    this.recompute();
    return { ok: true, message: `You take up the ${itemName(it)}.` };
  }

  unequip(slot: GearSlot): Result {
    const d = this.data();
    if (!d || d.equip[slot] === undefined) return { ok: false, reason: 'Nothing there' };
    delete d.equip[slot];
    this.touch();
    this.recompute();
    return { ok: true };
  }

  private takeOut(uid: number): ItemInst | null {
    const d = this.data();
    if (!d) return null;
    const i = d.bag.findIndex((x) => x.uid === uid);
    if (i < 0) return null;
    const [it] = d.bag.splice(i, 1);
    for (const s of GEAR_SLOTS) if (d.equip[s] === uid) delete d.equip[s];
    return it;
  }

  sell(uid: number): Result {
    const here = this.here();
    if (here.settlement < 0) return { ok: false, reason: 'Nobody to sell to out here: go to a village or a town.' };
    const p = this.me();
    const d = this.data();
    const it = d?.bag.find((i) => i.uid === uid);
    if (!p || !d || !it) return { ok: false, reason: 'Not in your pack' };
    const def = itemDef(it.def)!;
    if (def.rarity === 'mythic') return { ok: false, reason: 'Nobody here could pay what it is worth.' };
    const v = Math.max(1, Math.round(itemValue(it) * (p.might?.sell ?? 1) * (here.market ? 1 : 0.75)));
    this.takeOut(uid);
    p.money += v;
    this.state.touch(p);
    this.touch();
    this.recompute();
    return { ok: true, message: `Sold the ${def.name} for ${formatMoney(v)}.` };
  }

  salvage(uid: number): Result {
    const p = this.me();
    const d = this.data();
    const it = d?.bag.find((i) => i.uid === uid);
    if (!p || !d || !it) return { ok: false, reason: 'Not in your pack' };
    const def = itemDef(it.def)!;
    if (def.rarity === 'mythic' || def.rarity === 'legendary') return { ok: false, reason: 'You would not break a relic for its rivets.' };
    const v = Math.max(1, Math.round(itemValue(it) * 0.3));
    this.takeOut(uid);
    p.money += v;
    this.state.touch(p);
    this.touch();
    this.recompute();
    return { ok: true, message: `Stripped the ${def.name} for ${formatMoney(v)} of metal and leather.` };
  }

  reforge(uid: number): Result {
    const here = this.here();
    if (!here.smith) return { ok: false, reason: 'You need a smithy (a forge in a village or a town).' };
    const p = this.me();
    const d = this.data();
    const it = d?.bag.find((i) => i.uid === uid);
    if (!p || !d || !it) return { ok: false, reason: 'Not in your pack' };
    if (it.level >= MAX_LEVEL) return { ok: false, reason: 'It cannot be bettered.' };
    if (it.level >= d.level + 3) return { ok: false, reason: 'The smith will not raise it past your own level.' };
    const def = itemDef(it.def)!;
    const cost = Math.round(reforgeCost(it.level, RARITY_MULT[def.rarity]) * (p.might?.buy ?? 1));
    if (p.money < cost) return { ok: false, reason: `It costs ${formatMoney(cost)}` };
    p.money -= cost;
    it.level++;
    this.state.touch(p);
    this.touch();
    this.recompute();
    return { ok: true, message: `The smith reforges your ${def.name}: level ${it.level}, for ${formatMoney(cost)}.` };
  }

  // ---------------------------------------------------------------------------------------------
  // Skills and upgrades
  // ---------------------------------------------------------------------------------------------

  learn(id: string): Result {
    const d = this.data();
    if (!d) return { ok: false, reason: 'No hero' };
    const why = cannotTake({ cls: d.cls, level: d.level, points: d.points, skills: d.skills, peak: d.peak }, id);
    if (why) return { ok: false, reason: why };
    const n = skillNode(id)!;
    d.skills[id] = (d.skills[id] ?? 0) + 1;
    d.points--;
    let msg = `${n.name} ${d.skills[id]}/${n.ranks}.`;
    if (n.tier >= 3 && !d.peak) { d.peak = n.path; msg += ' You have chosen your peak: the other paths\' heights are closed to you.'; }
    if (n.ability) msg += ` New skill: ${abilityDef(n.ability)?.name} (${abilityDef(n.ability)?.key === 'Q' ? 'Q' : 'V'} in a fight).`;
    this.touch();
    this.recompute();
    return { ok: true, message: msg };
  }

  private bazaarHere(): { s: Settlement; tier: BZ.BazaarTier; week: number; wares: BZ.Ware[] } | null {
    const d = this.data();
    const p = this.me();
    const here = this.here();
    if (!d || !p || here.settlement < 0) return null;
    const s = this.sim.world.settlements[here.settlement];
    const tier = s ? BZ.bazaarTier(s, here.market) : null;
    if (!s || !tier) return null;
    const week = Math.floor(this.day / 7);
    const wares = BZ.bazaarStock(this.state.seed, s, tier, week, d.cls, d.level, this.owned(), p.might?.buy ?? 1, d.books ?? 0, BZ.boughtAt(d, s.id, week));
    return { s, tier, week, wares };
  }

  buy(index: number): Result {
    const d = this.data();
    const p = this.me();
    const bz = this.bazaarHere();
    if (!d || !p) return { ok: false, reason: 'No hero' };
    if (!bz) return { ok: false, reason: 'No bazaar here: towns and cities have them, and villages with a market.' };
    const w = bz.wares.find((x) => x.index === index);
    if (!w || w.sold) return { ok: false, reason: 'Already sold.' };
    if (p.money < w.price) return { ok: false, reason: `It costs ${formatMoney(w.price)}.` };
    if (w.kind === 'item' && d.bag.length >= this.bagCap()) return { ok: false, reason: 'Your pack is full.' };
    p.money -= w.price;
    this.state.touch(p);
    BZ.boughtAt(d, bz.s.id, bz.week).push(index);
    if (w.kind === 'book') {
      d.books = (d.books ?? 0) + 1;
      d.points++;
      this.touch();
      return { ok: true, message: `You read ${BZ.wareName(w)} by candlelight: a skill point. (${d.books} of ${BZ.BOOKS_MAX} books of arms read.)` };
    }
    this.addItem(w.def!, w.level!, `Bought at ${bz.s.name}`);
    this.recompute();
    return { ok: true, message: `Bought for ${formatMoney(w.price)}.` };
  }

  respec(): Result {
    const d = this.data();
    const p = this.me();
    if (!d || !p) return { ok: false, reason: 'No hero' };
    if (!this.here().abbey) return { ok: false, reason: 'Only at a church or an abbey, after a vigil and a confession.' };
    const spent = Object.values(d.skills).reduce((a, b) => a + b, 0);
    if (!spent) return { ok: false, reason: 'You have learned nothing to unlearn.' };
    const cost = 20 * d.level;
    if (p.money < cost) return { ok: false, reason: `The vigil's offering is ${formatMoney(cost)}` };
    p.money -= cost;
    d.points += spent;
    d.skills = {};
    d.peak = '';
    this.state.touch(p);
    this.touch();
    this.recompute();
    return { ok: true, message: `After a night's vigil you are free to choose again: ${spent} points back, for ${formatMoney(cost)}.` };
  }

  buyUpgrade(id: string): Result {
    const d = this.data();
    const p = this.me();
    const u = upgradeDef(id);
    if (!d || !p || !u) return { ok: false, reason: 'No such thing' };
    if (this.here().settlement < 0) return { ok: false, reason: 'Teachers, smiths and physicians are found in villages and towns.' };
    const r = d.upgrades[id] ?? 0;
    if (r >= u.max) return { ok: false, reason: 'Mastered' };
    const cost = Math.round(upgradeCost(u, r) * (p.might?.buy ?? 1));
    if (p.money < cost) return { ok: false, reason: `It costs ${formatMoney(cost)}` };
    p.money -= cost;
    d.upgrades[id] = r + 1;
    this.state.touch(p);
    this.touch();
    this.recompute();
    return { ok: true, message: `${u.name} ${r + 1}/${u.max} for ${formatMoney(cost)}.` };
  }

  // ---------------------------------------------------------------------------------------------
  // Abilities
  // ---------------------------------------------------------------------------------------------

  abilityIn(slot: 1 | 2): string | null {
    const d = this.data();
    if (!d) return null;
    const have = abilitiesOf(d.skills);
    const want = slot === 1 ? 'Q' : 'R';
    for (const id of have) if (abilityDef(id)?.key === want) return id;
    return null;
  }
  abilityReady(id: string): string | null {
    const d = this.data();
    const left = d?.cooldowns[id] ?? 0;
    return left > 0 ? `${abilityDef(id)?.name ?? id} is ready in ${Math.ceil(left)} s.` : null;
  }
  spendAbility(id: string): number {
    const d = this.data();
    const a = abilityDef(id);
    if (!d || !a) return 0;
    d.cooldowns[id] = a.cooldown;
    this.rev++;
    return a.stamina;
  }

  // ---------------------------------------------------------------------------------------------
  // Levels of everyone else
  // ---------------------------------------------------------------------------------------------

  levelAt(x: number, z: number): number {
    const d = this.data();
    const s = d ? this.sim.world.settlements[d.home] : undefined;
    return s ? areaLevel(this.sim.world, s.x, s.z, x, z) : 1;
  }

  levelFor(id: PersonId): number {
    const d = this.data();
    if (!d) return 0;
    const p = this.state.persons.get(id);
    if (!p) return 0;
    if (p.might) return p.might.level;
    if (p.lvl) return p.lvl;
    const s = this.sim.world.settlements[p.settlement];
    let l = s ? this.levelAt(s.x, s.z) : 1;
    const bonus: Partial<Record<CareerId, number>> = { knight: 4, man_at_arms: 3, sergeant: 3, squire: 1, soldier: 1, archer: 1, crossbowman: 1, outlaw: 1, lord: 3 };
    l += bonus[p.career] ?? 0;
    const age = ageYears(p, this.day);
    if (age < 16 || age > 60) l -= 2;
    return Math.max(1, Math.min(MAX_LEVEL, Math.round(l)));
  }

  // ---------------------------------------------------------------------------------------------
  // Where the hero stands
  // ---------------------------------------------------------------------------------------------

  here(): HeroView['here'] {
    const b = this.deps.player?.body();
    const none = { settlement: -1, name: 'the wild', smith: false, market: false, abbey: false };
    if (!b) return none;
    const s = this.sim.world.settlementAt(b.x, b.z) ?? this.nearInside(b.x, b.z);
    if (!s) return none;
    const kinds = new Set<string>((this.state.buildingsAt.get(s.id) ?? []).map((x) => x.kind));
    const smith = [...SMITH_KINDS].some((k) => kinds.has(k));
    const market = s.market || [...MARKET_KINDS].some((k) => kinds.has(k)) || s.kind === 'town' || s.kind === 'city';
    const abbey = s.kind === 'abbey' || s.kind === 'priory' || s.kind === 'nunnery' || kinds.has('church') || kinds.has('chapel') || kinds.has('abbey_church') || kinds.has('cathedral');
    return { settlement: s.id, name: s.name, smith, market, abbey };
  }
  private nearInside(x: number, z: number) {
    const s = this.sim.world.nearestSettlement(x, z);
    return s && Math.hypot(s.x - x, s.z - z) < s.radius + 40 ? s : null;
  }

  // ---------------------------------------------------------------------------------------------
  // Sites: props, guards, fights, loot
  // ---------------------------------------------------------------------------------------------

  private addBuilding(kind: string, x: number, z: number, rot: number, near: { id: number; culture: string }, damage = 0): number {
    const st = this.state;
    const id = st.nextBuildingId++;
    const b = {
      id, plot: -1, kind: kind as BuildingState['kind'], level: 1, settlement: near.id, construction: 1, damage, onFire: false, owner: NONE, household: NONE,
      occupied: false, x, z, rot, culture: near.culture, seed: id,
    } as BuildingState;
    st.buildings.set(id, b);
    (st.buildingsAt.get(near.id) ?? st.buildingsAt.set(near.id, []).get(near.id)!).push(b);
    st.touchBuilding(b);
    return id;
  }

  /**
   * Owner's pass (Dec 2026): the town the hero starts in keeps a livery stable, horses tied at its rail for anyone to hire
   * (agents/animals.ts draws them, the player's provider hires them out). Raised once, on a spot the builders would choose for the
   * lord (his land, clear of roads and houses), as near the hero as one is found. A public stable the town has already is used as it is.
   */
  private liveryTries = 0;
  private ensureLivery(d: HeroSave, x: number, z: number): void {
    const s = this.sim.world.settlements[d.home];
    if (!s) return;
    const have = (this.state.buildingsAt.get(s.id) ?? []).find((b) => b.kind === 'stable' && b.household === NONE && b.owner === NONE);
    if (have) { d.stable = have.id; this.touch(); return; }
    const inside = Math.hypot(x - s.x, z - s.z) < s.radius + 60;
    const lord = d.liege ? this.state.persons.get(d.liege) : undefined;
    const who = lord && !lord.death ? lord.id : d.person;
    const spot = this.sim.services.construction?.suggestSpot(who, 'stable', s.id, inside ? { x, z } : undefined) ?? null;
    if (!spot || !spot.ok) {
      // the builders found nowhere yet (the land not read in): try again for a while, then give up for good
      if (++this.liveryTries >= 12) { d.stable = -1; this.touch(); }
      return;
    }
    d.stable = this.addBuilding('stable', spot.x, spot.z, spot.rot, s);
    this.touch();
    this.notify('info', `${s.name} keeps a livery stable: hire a horse at its rail (E) and ride her (F).`);
  }

  private ensureProps(site: HeroSite): void {
    if (site.props || site.kind === 'armoury') return;
    const near = this.sim.world.nearestSettlement(site.x, site.z);
    const props: number[] = [];
    if (site.kind === 'camp' || site.kind === 'rebels') {
      const n = 4 + (site.id % 3);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + site.id;
        const r = 10 + (i % 2) * 3;
        props.push(this.addBuilding('tent', site.x + Math.cos(a) * r, site.z + Math.sin(a) * r, -a + Math.PI / 2, near));
      }
    } else if (site.kind === 'chest') {
      props.push(this.addBuilding('market_cross', site.x + 3, site.z, site.id, near));
    } else if (site.kind === 'cache') {
      props.push(this.addBuilding('chapel', site.x + 6, site.z + 4, site.id * 0.7, near, 0.55));
    }
    site.props = props;
    this.touch();
  }

  private raiseGuards(site: HeroSite): void {
    if (site.men || site.guards <= 0) return;
    const near = this.sim.world.nearestSettlement(site.x, site.z);
    const rng = this.sim.rng('hero');
    const men: PersonId[] = [];
    for (let i = 0; i < site.guards; i++) {
      const arms = guardArms(site, i);
      const p = createPerson(this.state, rng, {
        culture: near.culture, sex: 'm', age: rng.range(19, 42), day: this.day, settlement: near.id, settlementName: near.name,
        house: NONE, career: arms.career, stage: arms.career === 'outlaw' ? 0 : arms.career === 'knight' ? 2 : 1, tier: arms.tier, estate: arms.career === 'knight' ? 'noble' : 'free',
      });
      p.flags.camp = true;
      if (arms.bow) p.inventory.shortbow = 1;
      if (arms.career === 'archer') p.skills.archery = Math.max(p.skills.archery, 2200);
      p.lvl = Math.min(MAX_LEVEL, site.level + (i === 0 && site.elite ? 3 : 0));
      this.state.touch(p);
      men.push(p.id);
    }
    site.men = men;
    this.touch();
  }

  private alive(site: HeroSite): PersonId[] {
    return (site.men ?? []).filter((id) => { const p = this.state.persons.get(id); return !!p && !p.death && !p.flags.captive; });
  }

  private summon(site: HeroSite, alive: PersonId[]): void {
    const zone = this.deps.zone;
    if (!zone?.summon) return;
    alive.forEach((id, i) => {
      if (zone.agent(id)) return;
      const a = (i / Math.max(1, alive.length)) * Math.PI * 2 + 0.4;
      const r = site.kind === 'camp' || site.kind === 'rebels' ? 4 + (i % 2) * 2 : 6;
      const x = site.x + Math.cos(a) * r, z = site.z + Math.sin(a) * r;
      zone.summon!(id, x, z, Math.atan2(site.x - x, site.z - z));
    });
  }

  private dismiss(site: HeroSite): void {
    const zone = this.deps.zone;
    for (const id of site.men ?? []) if (!this.sim.services.combat?.isFighting(id)) zone?.dismiss?.(id);
  }

  private siteTick(x: number, z: number): void {
    const d = this.data();
    const p = this.me();
    if (!d || !p) return;
    const combat = this.sim.services.combat;
    const fighting = combat?.isFighting(p.id) ?? false;
    for (const site of d.sites) {
      if (site.done) continue;
      const dist = Math.hypot(site.x - x, site.z - z);
      if (dist < 700) this.ensureProps(site);
      if (dist > 240) { if (site.men?.length && dist < 400) this.dismiss(site); continue; }
      if (site.guards > 0) {
        this.raiseGuards(site);
        const alive = this.alive(site);
        if (!alive.length) { this.cleared(site); continue; }
        if (dist < 110) this.summon(site, alive);
        // they see you: the better you hide, the nearer you come first
        const sees = 30 * (1 - Math.min(0.75, p.might?.stealth ?? 0));
        if (dist < sees && !alive.some((id) => combat?.isFighting(id)) && combat) {
          const id = combat.engage([{ faction: 'player', people: [p.id] }, { faction: bandOf(site).faction, people: alive }], { at: { x: site.x, z: site.z }, reason: site.kind });
          if (id) {
            this.siteFights.set(id, site.id);
            const what = site.kind === 'cache' ? `The wardens of ${site.label} bar your way!` : site.kind === 'chest' ? 'Robbers guard the summit!' : `The ${site.kind === 'rebels' ? 'rebels' : 'outlaws'} of ${site.label} take up arms!`;
            this.notify('danger', `${what} (level ${site.level})`);
          }
        } else if (dist < 110 && !fighting) this.once(`site${site.id}`, 0.3, 'warn', `${site.label}: ${alive.length} armed men, level ${site.level}.`);
        continue;
      }
      // open: the chest, the relic, the camp's spoils
      if (dist < 8 && !fighting) this.open(site);
    }
  }

  private cleared(site: HeroSite): void {
    site.guards = 0;
    this.touch();
    if (site.kind === 'camp' || site.kind === 'rebels') this.open(site);
    else this.notify('quest', `The guards of ${site.label} are beaten. ${site.kind === 'cache' ? 'The relic lies within.' : 'The chest is yours.'}`);
  }

  private open(site: HeroSite): void {
    const d = this.data();
    if (!d || site.done) return;
    site.done = true;
    this.touch();
    const src: LootSource = site.kind === 'cache' ? 'cache' : site.kind === 'chest' ? 'chest' : site.elite ? 'elite' : 'chest';
    const what = site.kind === 'cache' ? `In ${site.label}` : site.kind === 'chest' ? 'In the chest on the summit' : `In the spoils of ${site.label}`;
    this.giveLoot(src, site.level, what);
    const p = this.me();
    if (p && site.kind !== 'cache') {
      const coin = Math.round(site.level * (2 + this.sim.rng('hero.loot').next() * 4));
      p.money += coin;
      this.state.touch(p);
      this.notify('gain', `${formatMoney(coin)} in coin.`);
    }
    this.gainXp(Math.round(10 + site.level * (site.kind === 'cache' ? 30 : 6)), site.kind === 'cache' ? 'a relic won' : 'a place found');
    d.renown += site.kind === 'cache' ? 15 : site.kind === 'chest' ? 2 : 3;
    for (const t of d.tasks) if (t.state === 'active' && t.what === 'clear' && t.ref === site.id) { t.have = 1; this.notify('quest', `${t.title}: done. Go back to ${this.giverName(t)}.`); }
    this.sim.requestSave('site opened');
  }

  // ---------------------------------------------------------------------------------------------
  // Kills
  // ---------------------------------------------------------------------------------------------

  onSlain(victim: PersonId, killer: PersonId): void {
    const d = this.data();
    if (!d) return;
    const v = this.state.persons.get(victim);
    // a guard of a site: the site keeps count
    let site: HeroSite | undefined;
    for (const s of d.sites) if (s.men?.includes(victim)) { site = s; break; }
    if (killer !== d.person && !site) return;
    const p = this.me();
    if (killer === d.person && v) {
      const lvl = this.levelFor(victim);
      const elite = !!site?.elite && site.men?.[0] === victim;
      d.kills++;
      this.gainXp(xpForKill(lvl, d.level, elite || v.career === 'knight'), '');
      // each kind of foe has its own odds (loot.ts FOE_DROPS): a piece of gear, a purse
      const kind = foeKindOf(v.career, elite);
      const luck = Math.min(0.5, (this.totalStats().haggle ?? 0) / 40);
      const drop = rollFoeDrop(this.sim.rng('hero.loot'), kind, lvl, d.cls, d.level, this.owned(), luck);
      for (const x of drop.items) this.addItem(x.def, x.level, `${v.first} carried`);
      if (drop.pence > 0 && p) {
        p.money += drop.pence;
        this.state.touch(p);
        this.once(`purse${Math.floor(this.day * 24 * 6)}`, 0.01, 'gain', `${FOE_DROPS[kind].label}'s purse: ${formatMoney(drop.pence)}.`);
      }
    }
    if (site && !this.alive(site).length) this.cleared(site);
    this.touch();
  }

  /** Someone the tale still needs: the blow is stayed, and why. */
  spares(id: PersonId): string | null {
    const d = this.data();
    const s = d ? ST.storyOf(d) : null;
    if (!d || !s) return null;
    const p = this.state.persons.get(id);
    if (!p || p.death) return null;
    if (id === d.liege) return `${fullName(p)} is your lord. Your hand will not close on the hilt.`;
    return ST.storyNeeds(s, id) ? `Not ${p.first}. You have need of each other yet.` : null;
  }

  /** A beast killed by the hero (or one of his men): its pelt and its meat. */
  onBeastSlain(kind: string, killer: PersonId): void {
    const d = this.data();
    const p = this.me();
    if (!d || !p || (killer !== d.person && !(d.retinue ?? []).includes(killer))) return;
    const t = BEAST_DROPS[kind];
    if (!t) return;
    const rng = this.sim.rng('hero.loot');
    const got: string[] = [];
    // where the wilds keep the carcass, its meat is taken from it by hand (sim/wilds)
    for (const g of this.sim.services.wilds ? [] : t.goods) {
      if (!rng.chance(g.chance)) continue;
      const n = rng.int(g.n[0], g.n[1]);
      p.inventory[itemKey(g.good)] = (p.inventory[itemKey(g.good)] ?? 0) + n;
      got.push(`${n} ${g.good === 'hide' ? (n === 1 ? 'hide' : 'hides') : 'pounds of meat'}`);
    }
    if (killer === d.person) {
      const b = this.deps.player?.body();
      const lvl = b ? this.levelAt(b.x, b.z) : 1;
      d.kills++;
      this.gainXp(Math.round(xpForKill(lvl, d.level, false) * (kind === 'boar' ? 1.2 : kind === 'wolf' ? 1 : 0.4)), '');
    }
    if (got.length) { this.state.touch(p); this.notify('gain', `${t.label}: ${got.join(' and ')}.`); }
    this.touch();
  }

  onFell(): void {
    // knocked down in a bout between friends: nothing is lost but his footing (the bout's end mends him: story.ts storyFightEnded)
    if (ST.inBout(this.data())) return;
    this.pendingFall = true;
  }

  private recover(): void {
    this.pendingFall = false;
    const d = this.data();
    const p = this.me();
    if (!d || !p) return;
    const combat = this.sim.services.combat;
    const fight = combat?.fightOf?.(p.id) ?? 0;
    if (fight) combat?.disperse?.(fight);
    // the price of a fall (docs/HERO.md §Death): a fifth of the purse and a rank of the tree, the blows first
    const lost = Math.round(p.money * FALL_PURSE);
    p.money -= lost;
    d.deaths++;
    const rank = this.payForFall(d);
    d.lastFall = { day: this.day, pence: lost, rank };
    p.health.hp = Math.max(p.health.hp, 0.45);
    // wake at the liege's hall, else the nearest abbey, else home
    const lord = d.liege ? this.state.persons.get(d.liege) : undefined;
    let sid = lord && !lord.death ? lord.settlement : d.home;
    const b = this.deps.player?.body();
    if (b) {
      let best = Infinity;
      for (const s of this.sim.world.settlements) {
        if (s.kind !== 'abbey' && s.kind !== 'priory' && s.kind !== 'nunnery') continue;
        const dd = Math.hypot(s.x - b.x, s.z - b.z);
        if (dd < best && dd < 2500) { best = dd; sid = s.id; }
      }
    }
    for (const site of d.sites) this.dismiss(site);
    const s = this.sim.world.settlements[sid];
    if (s) this.deps.player?.placeAt(s.x + 6, s.z + 6);
    if (d.deserter && sid === d.home) { d.deserter = false; d.renown = Math.max(0, d.renown - 10); }
    this.state.touch(p);
    this.touch();
    this.notify('danger', `You fall… and wake at ${s?.name ?? 'a stranger\'s fire'}, bandaged. ${lost > 0 ? `${formatMoney(lost)} of your purse is gone, and` : 'You have lost'} ${rank}.`);
    this.state.log(this.day, 'deed', `${fullName(p)} fell in a fight and lost ${rank}.`, [p.id]);
    this.sim.requestSave('hero fell');
  }

  /** Takes a fall's skill point: a rank of the tree (the blows first), else an unspent point, else the next one earned. Says what went. */
  private payForFall(d: HeroSave): string {
    const id = rankToLose(d.cls, d.skills);
    const n = id ? skillNode(id) : undefined;
    if (id && n) {
      d.skills[id] = (d.skills[id] ?? 0) - 1;
      if (d.skills[id] <= 0) delete d.skills[id];
      d.lostRanks = (d.lostRanks ?? 0) + 1;
      this.recompute();
      const what = (Object.entries(n.per) as Array<[keyof Stats, number]>).filter(([, v]) => v).map(([k, v]) => `-${v} ${FALL_STAT[k] ?? k}`).join(', ');
      return `a rank of ${n.name}${what ? ` (${what})` : ''}`;
    }
    if (d.points > 0) { d.points--; return 'an unspent skill point'; }
    d.pointDebt = (d.pointDebt ?? 0) + 1;
    return 'the next skill point you earn';
  }

  // ---------------------------------------------------------------------------------------------
  // Leave, desertion, other lords' men
  // ---------------------------------------------------------------------------------------------

  private borderTick(x: number, z: number): void {
    const d = this.data();
    const p = this.me();
    const terr = this.sim.services.territory;
    if (!d || !p || !terr) return;
    const sid = terr.settlementOf(x, z);
    const home = this.sim.world.settlements[d.home];
    const outside = !home || Math.hypot(home.x - x, home.z - z) > terr.landsRadius(d.home) + 60;
    const leave = this.leaveUntil();
    if (this.onTheTale()) {
      // the tale sends him all over the country: nobody calls him a deserter for it
      if (d.away || d.deserter) { d.away = false; d.deserter = false; this.touch(); }
    } else if (d.liege && outside && !d.away) {
      d.away = true;
      this.touch();
      if (leave < this.day) {
        d.deserter = true;
        this.notify('danger', `You have left your lord's lands without his leave. His men will take you for a deserter when you come back. (Ask him for leave before you go.)`);
      } else this.notify('info', `You ride out on your lord's leave, until day ${Math.floor(leave)}.`);
    } else if (outside && d.away && d.liege && !d.deserter && leave < this.day) {
      d.deserter = true;
      this.touch();
      this.notify('danger', 'Your leave has run out. Go back to your lord, or be named a deserter.');
    } else if (!outside && d.away) {
      d.away = false;
      this.touch();
      if (d.deserter) this.stopAt(d.home, `Deserter! ${this.lordName(d.liege)}'s men come for you.`);
    }
    // the men of a lord the hero broke faith with
    if (sid >= 0 && d.foes.length) {
      const lord = this.lordOf(sid);
      if (lord && d.foes.includes(lord)) this.stopAt(sid, `You are in the lands of ${this.lordName(lord)}, whose service you left. His men take up arms!`);
    }
  }

  /** Is the hero in the middle of the story (and so on his lord's business wherever he goes)? */
  onTheTale(): boolean {
    const s = ST.storyOf(this.data());
    return !!s && !ST.storyTold(s);
  }

  leaveUntil(): number {
    const d = this.data();
    if (!d) return 0;
    if (this.onTheTale()) return Math.floor(this.day) + 99;
    let until = d.permitTo;
    // a mission away is its own leave
    for (const t of d.tasks) if (t.state === 'active' && t.giver === d.liege && t.kind !== 'job') until = Math.max(until, t.dueDay);
    return until;
  }

  /** The lord's men of a place fall on the hero (once a day). */
  private stopAt(sid: number, text: string): void {
    const d = this.data();
    const p = this.me();
    const combat = this.sim.services.combat;
    const body = this.deps.player?.body();
    if (!d || !p || !combat || !body || combat.isFighting(p.id)) return;
    const key = `s${sid}`;
    if ((this.stopped.get(key) ?? -9) > this.day - 1) return;
    this.stopped.set(key, this.day);
    const men: PersonId[] = [];
    const want: ReadonlySet<string> = new Set(['soldier', 'man_at_arms', 'sergeant', 'archer', 'crossbowman', 'squire']);
    for (const r of this.state.residentsOf(sid)) {
      if (men.length >= 3) break;
      if (r.death || r.flags.player || r.flags.captive || !want.has(r.career) || combat.isFighting(r.id)) continue;
      men.push(r.id);
    }
    if (!men.length) return;
    const zone = this.deps.zone;
    men.forEach((id, i) => { const a = body.yaw + Math.PI + (i - 1) * 0.5; zone?.summon?.(id, body.x + Math.sin(a) * 14, body.z + Math.cos(a) * 14, a + Math.PI); });
    const lord = this.lordOf(sid);
    const id = combat.engage([{ faction: 'player', people: [p.id] }, { faction: `house:${this.houseOfPerson(lord)}`, people: men }], { at: { x: body.x, z: body.z }, reason: 'deserter', intent: 'subdue' });
    if (id) this.notify('danger', text);
  }

  onFightEnded(id: number, winner: string | null, dead: PersonId[]): void {
    const d = this.data();
    const p = this.me();
    if (!d || !p) return;
    this.siteFights.delete(id);
    const sp = this.storyPorts();
    if (sp) ST.storyFightEnded(sp, id, winner);
    if (winner === 'player' && d.deserter && !dead.includes(p.id)) {
      const b = this.deps.player?.body();
      const sid = b ? this.sim.services.territory?.settlementOf(b.x, b.z) ?? -1 : -1;
      if (sid === d.home && d.liege) {
        // beat your own lord's men: there is no going back
        d.foes.push(d.liege);
        this.notify('danger', `You have fought your way free of ${this.lordName(d.liege)}'s men. You serve no lord now: swear to another.`);
        d.liege = 0;
        d.deserter = false;
        this.touch();
      }
    }
  }

  askLeave(): Result {
    const d = this.data();
    if (!d || !d.liege) return { ok: false, reason: 'You serve no lord.' };
    if (d.deserter) return { ok: false, reason: 'A deserter asks no leave: come back and take your punishment, or swear to another lord.' };
    d.permitTo = Math.floor(this.day) + PERMIT_DAYS;
    this.touch();
    return { ok: true, message: `"Go, and be back within ${PERMIT_DAYS} days." You have leave to travel until day ${d.permitTo}.` };
  }

  swear(lordId: PersonId): Result {
    const d = this.data();
    const lord = this.state.persons.get(lordId);
    if (!d || !lord || lord.death) return { ok: false, reason: 'No such lord' };
    if (lordId === d.liege) return { ok: false, reason: 'You already serve him.' };
    if (d.foes.includes(lordId)) return { ok: false, reason: 'He remembers that you left him.' };
    if (!this.state.titlesHeldBy(lordId).size) return { ok: false, reason: 'He holds no lands to keep a knight on.' };
    const need = 10 + d.level * 2;
    if (d.renown < need && d.liege) return { ok: false, reason: `He has not heard of you: renown ${d.renown} of ${need}.` };
    const old = d.liege;
    const honourable = !old || (d.permitTo >= this.day && !d.deserter);
    if (old && !honourable) d.foes.push(old);
    d.liege = lordId;
    d.home = lord.settlement;
    d.wakeAt = lordId;
    d.deserter = false;
    d.away = false;
    d.permitTo = 0;
    for (const t of d.tasks) if (t.state === 'active' && t.giver === old) t.state = 'failed';
    this.touch();
    const s = this.sim.world.settlements[lord.settlement];
    return { ok: true, message: `You kneel and swear fealty to ${fullName(lord)}. ${s ? `${s.name} is your home now.` : ''}${old && !honourable ? ` ${this.lordName(old)} will call you oathbreaker.` : ''}` };
  }

  lordName(id: PersonId): string { const p = this.state.persons.get(id); return p ? fullName(p) : 'your lord'; }

  // ---------------------------------------------------------------------------------------------
  // Tasks
  // ---------------------------------------------------------------------------------------------

  taskWorld(): TaskWorld | null {
    const d = this.data();
    const p = this.me();
    if (!d || !p) return null;
    const liegeHouse = this.houseOfPerson(d.liege);
    let realm: ReturnType<typeof militaryContext>['realm'] | null = null;
    try { realm = militaryContext(this.sim).realm; } catch { realm = null; }
    return {
      state: this.state, world: this.sim.world, day: this.day, save: d, hero: p,
      levelAt: (x, z) => this.levelAt(x, z),
      lordOf: (sid) => this.lordOf(sid),
      targets: () => C.targets(this),
      enemyHouseOf: (sid) => {
        const h = this.sim.services.territory?.ownerOf?.(sid)?.house ?? 0;
        if (!h || !liegeHouse || h === liegeHouse) return 0;
        if (realm && (realm.chain(liegeHouse).includes(h) || realm.chain(h).includes(liegeHouse))) return 0;
        return h;
      },
    };
  }

  scenarioWorld(): SC.ScenarioWorld | null {
    const d = this.data();
    return d ? { sim: this.sim, save: d, day: this.day, levelAt: (x, z) => this.levelAt(x, z) } : null;
  }

  private scenarioPorts(): SC.ScenarioPorts | null {
    const d = this.data();
    const p = this.me();
    if (!d || !p) return null;
    return {
      sim: this.sim, hero: p, retinue: d.retinue ?? [],
      zone: this.deps.zone as SC.ScenarioPorts['zone'],
      combat: this.sim.services.combat as SC.ScenarioPorts['combat'],
      notify: (k, text) => this.notify(k, text),
      done: (t) => this.reward(t),
      touch: () => this.touch(),
    };
  }

  /** Ends a scenario that is given up or failed: the one waiting out there goes home, the beasts go. */
  private endScenario(t: HeroTask): void {
    if (!t.sc) return;
    const zone = this.deps.zone;
    SC.scenarioEnd({ zone: zone as SC.ScenarioPorts['zone'] }, t);
    if (t.sc.ward && t.sc.ward === t.giver) zone?.command(t.sc.ward, { kind: 'resume' });
    else if (t.sc.ward) zone?.dismiss?.(t.sc.ward);
    for (const id of t.sc.men ?? []) if (!this.sim.services.combat?.isFighting(id)) zone?.dismiss?.(id);
  }

  /** The House of a settlement's holder if it lies outside the liege's realm (a place he may make war on), else 0. */
  foreignHouseOf(sid: number): number {
    const d = this.data();
    if (!d) return 0;
    const liegeHouse = this.houseOfPerson(d.liege);
    const h = this.sim.services.territory?.ownerOf?.(sid)?.house ?? 0;
    if (!h || !liegeHouse || h === liegeHouse) return 0;
    try {
      const realm = militaryContext(this.sim).realm;
      if (realm.chain(liegeHouse).includes(h) || realm.chain(h).includes(liegeHouse)) return 0;
    } catch { /* no military module: any other House will do */ }
    return h;
  }

  /** Why the hero cannot urge a war now, or null. */
  /** What the story asks of the world (story.ts). */
  storyPorts(): ST.StoryPorts | null {
    const d = this.data();
    if (!d || !this.me()) return null;
    const b = this.deps.player?.body();
    return {
      H: this, zone: this.deps.zone as ST.StoryZone | undefined, combat: this.sim.services.combat as ST.StoryCombat | undefined,
      at: b ? { x: b.x, z: b.z, yaw: b.yaw } : null,
      lordOf: (sid) => this.lordOf(sid),
      addItem: (def, level, why) => this.addItem(def, level, why),
      giveLoot: (src, level, why) => this.giveLoot(src, level, why),
      owned: () => this.owned(),
      recompute: () => this.recompute(),
      march: (sid) => this.marchStory(sid),
      settleWar: () => { for (const t of d.tasks) if (t.state === 'active' && t.what === 'conquer' && t.giver === d.liege && this.ready(t)) this.turnIn(t.id); },
      marchOwn: (sid, size) => this.opts.marchOwn?.(d.person, sid, size) ?? { ok: false, reason: 'There is no host to raise here.' },
      open: () => this.sim.events.emit('ui', { panel: 'ext', name: 'scene' }),
      mounted: () => this.deps.player?.mounted?.() ?? false,
      count: (goods) => goods.reduce((n, g) => n + this.countGood(g), 0),
      take: (goods, n) => { let left = n; for (const g of goods) { const k = Math.min(left, this.countGood(g)); if (k > 0) this.takeGood(g, k); left -= k; } },
      bush: (x, z) => this.nearBush(x, z),
      carriage: this.sim.services.wilds?.raise ? {
        raise: (from, label) => this.sim.services.wilds?.raise?.('noble', { from, label }) ?? 0,
        get: (id) => this.sim.services.wilds?.parties().find((p) => p.id === id) ?? null,
      } : undefined,
      wreck: (at) => this.sim.services.wilds?.wreck?.(at),
      standing: (sid, by, why) => this.sim.services.standing?.change(sid, by, why),
      horse: () => this.giveHorse(),
      crown: (court) => this.crown(court),
      settlementAt: (x, z) => this.sim.services.territory?.settlementOf(x, z) ?? -1,
      realmChanged: () => { try { militaryContext(this.sim).realm.invalidate(); } catch { /* no military in this world */ } },
      inHost: () => { if (this.opts.inField) return this.opts.inField(); try { return militaryContext(this.sim).armyOfPerson.has(d.person); } catch { return false; } },
    };
  }

  private nearBush(x: number, z: number): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null, bd = Infinity;
    for (const r of [140, 420, 900]) {
      for (const t of this.sim.services.wilds?.near(x, z, r) ?? []) {
        if (t.kind !== 'berries') continue;
        const d = Math.hypot(t.x - x, t.z - z);
        if (d < bd) { bd = d; best = { x: t.x, z: t.z }; }
      }
      if (best) return best;
    }
    return null;
  }

  /** A horse of the hero's own, in his household's stable. */
  private giveHorse(): void {
    const p = this.me();
    const hh = p ? this.state.households.get(p.household) : undefined;
    if (!p || !hh) return;
    const key = itemKey('horse', 1);
    hh.stores[key] = (hh.stores[key] ?? 0) + 1;
    this.state.touchHousehold(hh);
    this.notify('gain', 'A horse of your own. Hold F and she comes to you; F beside her to mount.');
  }

  /** The realm whose head is this city has a new king. */
  private crown(court: number): void {
    const p = this.me();
    const w = this.sim.world;
    const s = w.settlements[court];
    if (!p || !s) return;
    const k = w.kingdoms.find((x) => x.capital === court) ?? w.kingdoms.find((x) => x.counties.some((c) => w.counties[c]?.settlements.includes(court)));
    const t = k ? this.state.titleFor('kingdom', k.id) : undefined;
    const pol = this.sim.services.politics as { bestow?(title: number, to: PersonId, liege: PersonId, why: string): Result } | undefined;
    if (t && pol?.bestow) pol.bestow(t.id, p.id, 0, 'taken with the crown');
    p.estate = 'noble';
    p.rankTier = 7;
    this.state.touch(p);
    this.notify('quest', k ? `${k.name} is yours to keep.` : 'The realm is yours to keep.');
    this.touch();
  }

  /** What to do now: the tale's step, else the first task in hand. */
  private card: { at: number; rev: number; v: ST.StoryCard | null } | null = null;
  tale(): ST.StoryCard | null {
    const at = Math.floor(this.day * 1800 * 4);
    if (this.card && this.card.at === at && this.card.rev === this.rev) return this.card.v;
    const sp = this.storyPorts();
    const v = (sp ? ST.storyTale(sp) : null) ?? this.taskCard();
    this.card = { at, rev: this.rev, v };
    return v;
  }
  private taskCard(): ST.StoryCard | null {
    const d = this.data();
    const t = d?.tasks.find((x) => x.state === 'active');
    if (!d || !t) return null;
    const ready = this.ready(t);
    const g = this.state.persons.get(t.giver);
    const w = this.sim.world;
    const site = t.what === 'clear' ? d.sites.find((s) => s.id === t.ref) : undefined;
    const to = t.sc && !ready ? { x: t.sc.x, z: t.sc.z, label: t.title }
      : ready && g ? null
        : site ? { x: site.x, z: site.z, label: site.label }
          : t.what === 'reach' || t.what === 'conquer' ? (w.settlements[t.ref] ? { x: w.settlements[t.ref].x, z: w.settlements[t.ref].z, label: w.settlements[t.ref].name } : null) : null;
    const who = t.what === 'deliver' ? this.state.persons.get(t.ref) : g;
    const pos = who ? (this.deps.zone?.agent(who.id) ?? (this.deps.zone as ST.StoryZone | undefined)?.whereabouts?.(who.id) ?? w.settlements[who.settlement]) : undefined;
    const target = to ? { kind: 'place' as const, id: -1, ...to } : who && pos ? { kind: 'person' as const, id: who.id, x: pos.x, z: pos.z, label: fullName(who) } : undefined;
    return {
      key: `t:${t.id}`, title: t.title, why: g ? `Asked by ${fullName(g)}.` : '',
      steps: [{ text: ready ? `Go back to ${this.giverName(t)}` : t.title, done: false, target, ...(t.need > 1 ? { progress: Math.min(t.need, t.what === 'fetch' ? this.countGood(t.good ?? '') : t.have), goal: t.need } : {}) }],
      reward: `${formatMoney(t.pence)}, ${t.xp} experience`,
    };
  }

  /** The tale sends the liege's host to war (story.ts storyMarch): as an urging, without the renown it costs. */
  marchStory(sid: number): Result {
    const d = this.data();
    const w = this.taskWorld();
    if (!d || !w) return { ok: false, reason: 'No hero' };
    if (!d.liege) return { ok: false, reason: 'You serve no lord.' };
    if (d.tasks.some((t) => t.state === 'active' && t.what === 'conquer')) return { ok: false, reason: 'He already has a war in hand.' };
    const r = this.opts.march?.(d.liege, sid) ?? { ok: false, reason: 'There is no host to raise here.' };
    if (!r.ok) return { ok: false, reason: r.reason };
    C.stiffen(this.sim, sid);
    const t = conquerTask(w, d.liege, sid, this.state.persons.get(d.liege)?.settlement ?? -1);
    t.id = d.nextTask++;
    d.tasks.push(t);
    this.touch();
    return { ok: true, message: `The host marches on ${this.sim.world.settlements[sid]?.name}. Ride with it.` };
  }

  urgeWhy(): string | null {
    const d = this.data();
    if (!d) return 'No hero';
    if (!d.liege) return 'You serve no lord.';
    if (d.level < 3) return 'Your lord does not take counsel from a green recruit: come back at level 3.';
    if (d.renown < C.urgeCost(d)) return `Renown ${d.renown} of ${C.urgeCost(d)}: do him more service first.`;
    if (d.tasks.some((t) => t.state === 'active' && t.what === 'conquer')) return 'He already has a war in hand.';
    return null;
  }

  urge(sid: number): Result {
    const d = this.data();
    const w = this.taskWorld();
    if (!d || !w) return { ok: false, reason: 'No hero' };
    const why = this.urgeWhy();
    if (why) return { ok: false, reason: why };
    if (!C.targets(this, 12).some((t) => t.sid === sid)) return { ok: false, reason: 'He will not march on that place.' };
    const r = this.opts.march?.(d.liege, sid) ?? { ok: false, reason: 'There is no host to raise here.' };
    if (!r.ok) return { ok: false, reason: r.reason };
    C.stiffen(this.sim, sid); // the place's lord sends for men: spearmen, archers and a knight or two hold it
    const t = conquerTask(w, d.liege, sid, this.state.persons.get(d.liege)?.settlement ?? -1);
    t.id = d.nextTask++;
    d.tasks.push(t);
    d.renown -= 8;
    this.touch();
    return { ok: true, message: `Your lord heeds you: the host marches on ${this.sim.world.settlements[sid]?.name}. Ride with it.` };
  }

  offers(giver: PersonId): HeroTask[] {
    const d = this.data();
    const w = this.taskWorld();
    const g = this.state.persons.get(giver);
    if (!d || !w || !g || g.death) return [];
    if ((d.given[String(giver)] ?? -9) >= Math.floor(this.day) && giver !== d.liege) return [];
    let list: HeroTask[] = [];
    if (giver === d.liege) list = liegeOffers(w, g);
    else if (isAbbeyGiver(w, g)) list = abbeyOffers(w, g);
    else {
      // a trouble of their own (scenarios.ts), then the day's work
      const sw = this.scenarioWorld();
      const sc = sw ? SC.scenarioFor(sw, g) : null;
      const st = sc && sw ? SC.scenarioTask(sw, g, sc.def, sc.ward) : null;
      if (st) list.push(st);
      if (canGiveJob(w, g)) { const j = jobOffer(w, g); if (j) list.push(j); }
    }
    // nothing twice: what is already taken from the same giver
    return list.filter((t) => !d.tasks.some((x) => x.state === 'active' && x.giver === giver && x.title === t.title));
  }

  accept(giver: PersonId, index: number): Result {
    const d = this.data();
    if (!d) return { ok: false, reason: 'No hero' };
    const t = this.offers(giver)[index];
    if (!t) return { ok: false, reason: 'That is no longer asked of you.' };
    if (d.tasks.filter((x) => x.state === 'active').length >= 8) return { ok: false, reason: 'You have enough on your hands (8 tasks).' };
    if (t.what === 'conquer') {
      const r = this.opts.march?.(giver, t.ref) ?? { ok: false, reason: 'There is no host to raise here.' };
      if (!r.ok) return { ok: false, reason: r.reason };
      C.stiffen(this.sim, t.ref);
    }
    t.id = d.nextTask++;
    d.tasks.push(t);
    if (giver !== d.liege) d.given[String(giver)] = Math.floor(this.day);
    this.touch();
    return { ok: true, message: `Taken: ${t.title}.` };
  }

  abandon(id: number): Result {
    const d = this.data();
    const t = d?.tasks.find((x) => x.id === id && x.state === 'active');
    if (!d || !t) return { ok: false, reason: 'No such task' };
    t.state = 'failed';
    if (t.giver === d.liege) d.renown = Math.max(0, d.renown - 3);
    this.endScenario(t);
    this.touch();
    return { ok: true, message: `You give up: ${t.title}.` };
  }

  giverName(t: HeroTask): string { const g = this.state.persons.get(t.giver); return g ? g.first : 'whoever asked'; }

  ready(t: HeroTask): boolean {
    if (t.state !== 'active') return false;
    if (t.what === 'fetch') return this.countGood(t.good ?? '') >= t.need;
    return t.have >= t.need;
  }

  countGood(good: string): number {
    const p = this.me();
    if (!p || !good) return 0;
    let n = 0;
    for (const [k, q] of Object.entries(p.inventory)) if (k === good || k.startsWith(`${good}#`)) n += q;
    return Math.floor(n);
  }

  private takeGood(good: string, qty: number): void {
    const p = this.me();
    if (!p) return;
    let left = qty;
    for (const k of Object.keys(p.inventory)) {
      if (left <= 0) break;
      if (k !== good && !k.startsWith(`${good}#`)) continue;
      const take = Math.min(left, p.inventory[k]);
      p.inventory[k] -= take;
      left -= take;
      if (p.inventory[k] <= 1e-6) delete p.inventory[k];
    }
    this.state.touch(p);
  }

  turnIn(id: number): Result {
    const d = this.data();
    const p = this.me();
    const t = d?.tasks.find((x) => x.id === id);
    if (!d || !p || !t || t.state !== 'active') return { ok: false, reason: 'No such task' };
    if (!this.ready(t)) return { ok: false, reason: t.what === 'fetch' ? `You have ${this.countGood(t.good ?? '')} of ${t.need}.` : 'Not done yet.' };
    if (t.what === 'fetch') this.takeGood(t.good ?? '', t.need);
    t.state = 'done';
    if (t.sc) { this.endScenario(t); d.scenarios = (d.scenarios ?? 0) + 1; }
    this.reward(t);
    return { ok: true, message: `Done: ${t.title}.` };
  }

  reward(t: HeroTask): void {
    const d = this.data();
    const p = this.me();
    if (!d || !p) return;
    p.money += t.pence;
    if (t.food > 0 && t.good) p.inventory[itemKey(t.good)] = (p.inventory[itemKey(t.good)] ?? 0) + t.food;
    else if (t.food > 0) p.inventory[itemKey('bread')] = (p.inventory[itemKey('bread')] ?? 0) + t.food;
    this.state.touch(p);
    d.renown += t.kind === 'job' ? 1 : t.kind === 'great' ? 20 : t.what === 'conquer' ? 25 : 4;
    this.notify('gain', `${this.giverName(t)} gives you ${formatMoney(t.pence)}${t.food ? ` and ${t.food} ${t.good ?? 'bread'}` : ''}.`);
    this.gainXp(t.xp, t.title);
    if (t.loot) this.giveLoot(t.loot, t.lootLevel, 'A reward');
    this.touch();
    this.sim.requestSave('task done');
  }

  private taskTick(x: number, z: number): void {
    const d = this.data();
    if (!d) return;
    const ports = d.tasks.some((t) => t.state === 'active' && t.sc) ? this.scenarioPorts() : null;
    for (const t of d.tasks) {
      if (t.state !== 'active') continue;
      if (t.sc && ports) { SC.scenarioTick(ports, t, x, z); continue; }
      if (t.what === 'reach' && t.have < t.need) {
        const s = this.sim.world.settlements[t.ref];
        if (s && Math.hypot(s.x - x, s.z - z) < s.radius + 120) {
          t.have = 1;
          this.touch();
          this.notify('quest', `You have seen ${s.name}. Ride back to ${this.giverName(t)} with the news.`);
        }
      }
    }
  }

  hourly(): void {
    const d = this.data();
    const p = this.me();
    if (!d || !p) return;
    // the seat's garrison, the lads who join it, the rents and the wages (campaign.ts)
    C.ensureGarrison(this);
    C.trainLads(this);
    C.daily(this);
    // regeneration out of a fight
    const m = p.might;
    if (m && m.regen > 0 && !this.sim.services.combat?.isFighting(p.id) && p.health.hp < 1) {
      p.health.hp = Math.round(Math.min(1, p.health.hp + m.regen * 1.25) * 1000) / 1000;
      this.state.touch(p);
    }
    // tasks run out
    for (const t of d.tasks) {
      if (t.state === 'active' && this.day > t.dueDay + 0.99 && !this.ready(t)) {
        t.state = 'failed';
        if (t.giver === d.liege) d.renown = Math.max(0, d.renown - 4);
        this.endScenario(t);
        this.notify('warn', `Too late: ${t.title}.`);
        this.touch();
      }
    }
    // old finished tasks are forgotten
    if (d.tasks.length > 30) d.tasks = d.tasks.filter((t) => t.state === 'active').concat(d.tasks.filter((t) => t.state !== 'active').slice(-12));
  }

  onSiegeFell(sid: number, besieger: number): void {
    const d = this.data();
    if (!d) return;
    const sp = this.storyPorts();
    if (sp) ST.storySiegeFell(sp, sid, besieger);
    const lh = this.houseOfPerson(d.liege);
    if (!lh || besieger !== lh) return;
    let mine = false;
    for (const t of d.tasks) if (t.state === 'active' && t.what === 'conquer' && t.ref === sid) { t.have = 1; mine = true; this.notify('quest', `${this.sim.world.settlements[sid]?.name} is taken! Go to your lord for your reward.`); }
    if (mine) C.conquered(this, sid);
    // its armoury is the knight's to search
    if (!d.sites.some((s) => s.kind === 'armoury' && s.settlement === sid && !s.done)) {
      const s = this.sim.world.settlements[sid];
      if (s) {
        d.sites.push({ id: (d.sites.reduce((m, x) => Math.max(m, x.id), 0) + 1), kind: 'armoury', x: s.x, z: s.z, level: Math.max(d.level, this.levelAt(s.x, s.z)), guards: 0, done: false, label: `the armoury of ${s.name}`, settlement: sid });
        this.notify('quest', `The armoury of ${s.name} is open to you: search its barracks or keep.`);
      }
    }
    this.touch();
  }

  // ---------------------------------------------------------------------------------------------
  // Supplies and scholars
  // ---------------------------------------------------------------------------------------------

  resupply(pence: number): Result {
    const p = this.me();
    const d = this.data();
    if (!p || !d) return { ok: false, reason: 'No hero' };
    let M: ReturnType<typeof militaryContext>;
    try { M = militaryContext(this.sim); } catch { return { ok: false, reason: 'There is no host to feed.' }; }
    const lh = this.houseOfPerson(d.liege);
    const armyId = this.sim.services.military?.armyOf(p.id) ?? 0;
    const a = (armyId ? M.army(armyId) : undefined) ?? M.data.armies.find((x) => x.house === lh && x.task === 'siege');
    if (!a) return { ok: false, reason: 'Your lord has no host in the field.' };
    const pay = Math.min(Math.floor(pence), Math.floor(p.money));
    if (pay <= 0) return { ok: false, reason: 'Your purse is empty.' };
    p.money -= pay;
    a.supplies += pay / 0.4;
    M.touch();
    this.state.touch(p);
    d.renown += Math.floor(pay / 40);
    this.touch();
    const days = a.men.length ? Math.round((pay / 0.4) / (a.men.length * 0.5)) : 0;
    return { ok: true, message: `A cart of bread and salt meat goes to the host: about ${days} more day${days === 1 ? '' : 's'} before the walls, for ${formatMoney(pay)}.` };
  }

  donate(pence: number): Result {
    const p = this.me();
    const d = this.data();
    if (!p || !d) return { ok: false, reason: 'No hero' };
    const pay = Math.min(Math.floor(pence), Math.floor(p.money));
    if (pay <= 0) return { ok: false, reason: 'Your purse is empty.' };
    const lh = this.houseOfPerson(d.liege);
    const realm = this.sim.services.realm as { fundResearch?(house: number, pence: number): boolean } | undefined;
    const used = realm?.fundResearch?.(lh, pay) ?? false;
    if (!used) {
      // no scholars at work: the gift goes to the abbey's school, and teaches you something
      this.gainXp(Math.round(pay * 0.6), 'learning bought');
    }
    p.money -= pay;
    d.donated += pay;
    d.renown += Math.floor(pay / 60);
    this.state.touch(p);
    this.touch();
    return { ok: true, message: used ? `${formatMoney(pay)} to your lord's scholars: their work goes faster.` : `${formatMoney(pay)} to the masters of the school; you sit at their lessons a while.` };
  }

  // ---------------------------------------------------------------------------------------------
  // The step
  // ---------------------------------------------------------------------------------------------

  step(dt: number): void {
    const d = this.data();
    if (!d) return;
    if (this.pendingFall) this.recover();
    let any = false;
    for (const k of Object.keys(d.cooldowns)) {
      const v = d.cooldowns[k] - dt;
      if (v <= 0) delete d.cooldowns[k]; else d.cooldowns[k] = v;
      any = true;
    }
    if (any) this.rev++;
    this.tickT -= dt;
    if (this.tickT > 0 || this.sim.clock.skip) return;
    this.tickT = TICK;
    const b = this.deps.player?.body();
    if (!b || !this.active()) return;
    if (d.stable === undefined) this.ensureLivery(d, b.x, b.z);
    this.siteTick(b.x, b.z);
    this.taskTick(b.x, b.z);
    this.newLiege(d);
    const sp = this.storyPorts();
    if (sp && ST.ensureStory(sp)) ST.storyTick(sp);
    this.borderTick(b.x, b.z);
    C.retinueStep(this, this.deps.zone as Parameters<typeof C.retinueStep>[1], b, this.sim.services.combat);
    // people with a trouble call out to the hero as he passes (scenarios.ts)
    this.callT -= TICK;
    if (this.callT <= 0) {
      this.callT = 2;
      const sw = this.scenarioWorld();
      if (sw) SC.callOut(sw, this.deps.zone as Parameters<typeof SC.callOut>[1], b.x, b.z, this.heard);
    }
  }

  view(): HeroView | null {
    const d = this.data();
    const p = this.me();
    if (!d || !p) return null;
    const row = (it: ItemInst): ItemRow => {
      const def = itemDef(it.def)!;
      return {
        uid: it.uid, id: it.def, name: def.name, rarity: def.rarity, slot: def.slot, level: it.level, stats: itemStats(it), value: itemValue(it),
        score: itemScore(it), family: def.family, cls: def.cls, lore: def.lore, equipped: Object.values(d.equip).includes(it.uid), cannot: this.cannotWear(it),
      };
    };
    const lord = d.liege ? this.state.persons.get(d.liege) : undefined;
    const ls = lord ? this.sim.world.settlements[lord.settlement] : undefined;
    return {
      cls: d.cls, className: classDef(d.cls).name, level: d.level, xp: d.xp, next: xpToNext(d.level), points: d.points, renown: d.renown,
      money: p.money, peak: d.peak,
      liege: lord ? { id: lord.id, name: fullName(lord), place: ls?.name ?? '' } : null,
      home: this.sim.world.settlements[d.home]?.name ?? '', permitTo: this.leaveUntil(), deserter: d.deserter, away: d.away,
      stats: this.totalStats(), might: p.might ?? mightOfStats(d.level, {}),
      equip: GEAR_SLOTS.map((slot) => { const it = this.equipped(slot); return { slot, item: it ? row(it) : null }; }),
      bag: d.bag.filter((i) => itemDef(i.def)).map(row), bagCap: this.bagCap(),
      tasks: d.tasks.filter((t) => t.state === 'active'),
      abilities: abilitiesOf(d.skills).map((id) => { const a = abilityDef(id)!; return { id, name: a.name, key: a.key === 'Q' ? 'Q' : 'V', ready: d.cooldowns[id] ?? 0, desc: a.desc }; }),
      kills: d.kills, deaths: d.deaths, skills: d.skills, upgrades: d.upgrades, donated: d.donated, here: this.here(),
      fall: { lostRanks: d.lostRanks ?? 0, debt: d.pointDebt ?? 0, last: d.lastFall },
      war: {
        conquests: d.conquests ?? 0, ownFrom: C.OWN_FROM, rentTotal: d.rentTotal ?? 0,
        held: C.heldPlaces(this).map((sid) => ({ sid, name: this.sim.world.settlements[sid]?.name ?? '?', people: this.state.residentsOf(sid).length })),
        targets: C.targets(this), urgeCost: C.urgeCost(d), urgeWhy: this.urgeWhy(),
        retinue: (d.retinue ?? []).length, cap: C.retinueCap(this), wage: C.retinueWage(this), garrison: C.soldiersAt(this.sim, d.home).length,
      },
      story: (() => { const sp = this.storyPorts(); return sp ? ST.storyView(sp) : null; })(),
      bazaar: (() => {
        const bz = this.bazaarHere();
        if (!bz) return null;
        return {
          name: bz.s.name, tier: bz.tier, books: d.books ?? 0,
          wares: bz.wares.map((w) => ({ index: w.index, kind: w.kind, price: w.price, sold: w.sold, name: BZ.wareName(w), item: w.kind === 'item' ? { ...row({ uid: -1 - w.index, def: w.def!, level: w.level! }), equipped: false } : undefined })),
        };
      })(),
    };
  }
}

// ---------------------------------------------------------------------------------------------
// Actions on people and buildings
// ---------------------------------------------------------------------------------------------

function provider(H: Hero): ActionProvider {
  const opt = (o: Omit<ActionOption, 'provider' | 'category' | 'enabled' | 'seconds' | 'range' | 'priority'> & Partial<ActionOption>): ActionOption => ({
    provider: 'hero', category: 'talk', enabled: true, seconds: 0, range: 4, priority: 60, repeat: false, ...o,
  });
  return {
    id: 'hero',
    list(_ctx, actor, target, out) {
      const d = H.data();
      if (!d || actor !== H.state.run.playerId) return;
      if (target.kind === 'building') {
        const b = H.state.buildings.get(target.id);
        if (!b) return;
        const sp = H.storyPorts();
        for (const o of sp ? ST.storyBuildingOptions(sp, b) : []) {
          out.push(opt({ id: o.id, label: o.label, category: 'use', target, seconds: o.seconds ?? 0, anim: o.seconds ? 'kneel' : undefined, range: 14, priority: 99, enabled: o.enabled, reason: o.reason, preview: o.preview, data: { key: o.key } }));
        }
        const site = d.sites.find((s) => s.kind === 'armoury' && !s.done && s.settlement === b.settlement);
        if (site && ARMOURY_KINDS.has(b.kind)) out.push(opt({ id: 'hero.armoury', label: `Search the armoury`, category: 'use', target, seconds: 8, anim: 'kneel', range: 14, priority: 85, preview: `Arms and armour, level ${site.level}`, data: { site: site.id } }));
        // sellswords drink at the taverns and alehouses (campaign.ts)
        if (b.kind === 'tavern' || b.kind === 'alehouse') {
          for (const kind of ['levy', 'archer', 'man_at_arms', 'knight'] as const) {
            const def = C.HIRE[kind];
            const why = C.cannotHire(H, kind);
            out.push(opt({ id: `hero.hire.${kind}`, label: `Hire ${def.label} (${formatMoney(def.price)})`, target, range: 10, priority: 60, enabled: !why, reason: why ?? undefined,
              preview: `${formatMoney(def.weekly)} a week · follows you and fights at your side`, data: { kind } }));
          }
          if ((d.retinue?.length ?? 0) > 0) out.push(opt({ id: 'hero.payoff', label: `Pay off your ${d.retinue!.length} men`, target, range: 10, priority: 20 }));
        }
        // the bazaar's stalls (bazaar.ts)
        if (MARKET_KINDS.has(b.kind) || SMITH_KINDS.has(b.kind)) {
          out.push(opt({ id: 'hero.bazaar', label: 'Browse the bazaar', target, range: 12, priority: 70, preview: 'Arms, armour and books of arms for sale' }));
        }
        return;
      }
      if (target.kind === 'strip') {
        const sp = H.storyPorts();
        for (const o of sp ? ST.storyStripOptions(sp, target.id) : []) {
          out.push(opt({ id: o.id, label: o.label, category: 'work', target, seconds: o.seconds, anim: 'work_hoe', mainHand: 'hoe', range: 16, priority: 99, preview: o.preview, data: { key: o.key } }));
        }
        return;
      }
      if (target.kind !== 'person') return;
      const g = H.state.persons.get(target.id);
      if (!g || g.death || g.id === actor) return;
      // the tale: the step that is to speak with him, the side quest he tells (story.ts)
      const sp = H.storyPorts();
      for (const o of sp ? ST.storyPersonOptions(sp, g.id) : []) {
        out.push(opt({ id: o.id, label: o.label, target, priority: o.id === 'story.offer' ? 75 : 99, enabled: o.enabled, reason: o.reason, preview: o.preview, data: { key: o.key } }));
      }
      // hand in what is ready, and the work in hand for this giver
      for (const t of d.tasks) {
        if (t.state !== 'active') continue;
        if (t.giver === g.id && H.ready(t)) out.push(opt({ id: 'hero.turnin', label: `Hand in: ${t.title}`, target, priority: 92, preview: `${formatMoney(t.pence)} · ${t.xp} experience`, data: { task: t.id } }));
        else if (t.giver === g.id && t.what === 'work') {
          const k = jobKindOf(g);
          out.push(opt({
            id: 'hero.work', label: `${t.title} (${t.have + 1} of ${t.need})`, category: 'work', target, seconds: 40, range: 6, priority: 88,
            anim: k?.anim ?? 'work_lift', mainHand: k?.hand ?? 'none', preview: `Half an hour's work · ${formatMoney(t.pence)} when done`, data: { task: t.id },
          }));
        } else if (t.what === 'deliver' && t.ref === g.id) {
          out.push(opt({ id: 'hero.deliver', label: `Give ${g.first} your lord's letter`, target, priority: 90, data: { task: t.id } }));
        } else if (t.giver === g.id && t.what === 'fetch') {
          out.push(opt({ id: 'hero.turnin', label: `Hand in: ${t.title}`, target, enabled: false, reason: `You have ${H.countGood(t.good ?? '')} of ${t.need}`, priority: 40, data: { task: t.id } }));
        }
      }
      // the liege: missions, leave
      if (g.id === d.liege) {
        out.push(opt({ id: 'hero.missions', label: 'Ask your lord for a mission', target, priority: 80, data: { giver: g.id } }));
        if (!H.onTheTale()) out.push(opt({ id: 'hero.leave', label: d.permitTo > H.day ? `Ask for more leave (until day ${d.permitTo})` : 'Ask leave to travel', target, priority: 50 }));
        return;
      }
      // another lord: service
      if (H.state.titlesHeldBy(g.id).size && g.rankTier >= 5) {
        const need = 10 + d.level * 2;
        const ok = d.renown >= need || !d.liege;
        out.push(opt({ id: 'hero.swear', label: `Swear fealty to ${g.first}`, target, enabled: ok, reason: ok ? undefined : `Renown ${d.renown} of ${need}`, priority: 30, data: { lord: g.id },
          preview: d.liege ? (d.permitTo >= H.day && !d.deserter ? 'Leave your lord in good standing' : 'Without leave: your old lord will call you oathbreaker') : 'Serve him' }));
      }
      // villagers and monks: a job
      const offers = H.offers(g.id);
      offers.slice(0, 2).forEach((t, i) => {
        if (t.kind === 'mission' || t.kind === 'great') return;
        out.push(opt({
          id: `hero.take.${i}`, label: `Take the task: ${t.title}`, target, priority: 45 - i,
          preview: `${formatMoney(t.pence)}${t.food ? ` + ${t.food} ${t.good ?? 'bread'}` : ''} · ${t.xp} experience`, data: { giver: g.id, index: i },
        }));
      });
    },
    check(_ctx, _actor, option) {
      const task = Number((option.data as { task?: number } | undefined)?.task ?? 0);
      if (option.id === 'hero.work' && !H.data()?.tasks.some((t) => t.id === task && t.state === 'active')) return 'The job is gone';
      return null;
    },
    complete(_ctx, _actor, option): ActionOutcome {
      const d = H.data();
      const data = (option.data ?? {}) as { task?: number; giver?: number; index?: number; lord?: number; site?: number; key?: string };
      if (!d) return { ok: false };
      if (option.id.startsWith('story.')) {
        const sp = H.storyPorts();
        if (!sp) return { ok: false };
        const key = data.key ?? '';
        if (option.id === 'story.work') return { ok: true }; // counted with every other job, from the 'action' event
        const sr = option.id === 'story.talk' ? ST.storyTalk(sp, key) : option.id === 'story.offer' ? ST.storyOffer(sp, key)
          : option.id === 'story.march' ? ST.storyMarch(sp) : option.id === 'story.own' ? ST.storyOwnMarch(sp) : ST.storyVigil(sp, key);
        if (!sr.ok) return { ok: false, message: sr.reason };
        return { ok: true, message: sr.message }; // a scene opens itself (story.ts showPending)
      }
      let r: Result;
      switch (option.id) {
        case 'hero.turnin': r = H.turnIn(data.task ?? 0); break;
        case 'hero.work': {
          const t = d.tasks.find((x) => x.id === data.task);
          if (!t) return { ok: false, message: 'The job is gone' };
          t.have++;
          H.touch();
          if (t.have >= t.need) { t.state = 'done'; H.reward(t); r = { ok: true, message: `Done: ${t.title}.` }; }
          else r = { ok: true, message: `${t.have} of ${t.need} done.` };
          break;
        }
        case 'hero.deliver': {
          const t = d.tasks.find((x) => x.id === data.task);
          if (!t) return { ok: false };
          t.have = 1;
          t.state = 'done';
          H.reward(t);
          r = { ok: true, message: 'The letter is given; a reply and a purse come back with you.' };
          break;
        }
        case 'hero.missions':
          return { ok: true, ui: { panel: 'ext', name: 'hero', data: { tab: 'tasks', giver: data.giver } } };
        case 'hero.leave': r = H.askLeave(); break;
        case 'hero.payoff': C.dismissRetinue(H); r = { ok: true, message: 'Your men are paid off.' }; break;
        case 'hero.bazaar': return { ok: true, ui: { panel: 'ext', name: 'hero', data: { tab: 'bazaar' } } };
        case 'hero.swear': r = H.swear(data.lord ?? 0); break;
        case 'hero.armoury': {
          const site = d.sites.find((s) => s.id === data.site);
          if (!site || site.done) return { ok: false, message: 'Already searched' };
          site.done = true;
          H.touch();
          H.giveLoot('armoury', site.level, `From ${site.label}`);
          H.gainXp(20 + site.level * 4, 'the armoury searched');
          r = { ok: true, message: `You search ${site.label}.` };
          break;
        }
        default:
          if (option.id.startsWith('hero.take.')) r = H.accept(data.giver ?? 0, data.index ?? 0);
          else if (option.id.startsWith('hero.hire.')) r = C.hire(H, option.id.slice('hero.hire.'.length) as C.HireKind);
          else r = { ok: false, reason: 'Nothing happens' };
      }
      return { ok: r.ok, message: r.ok ? r.message : r.reason };
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Install
// ---------------------------------------------------------------------------------------------

export function installHero(sim: Simulation, deps: Wave3Deps, opts: HeroOptions = {}): HeroRuntime {
  ST.resetStory();
  const H = new Hero(sim, deps, opts);
  const offs: Array<() => void> = [];
  const start = (): void => {
    if (!H.ensure()) return;
    H.recompute();
    // saves made when a hero could still be outlawed the whole realm over: what each place thinks of him stands in for it
    const me = H.me();
    if (me?.flags.outlaw) { delete me.flags.outlaw; sim.state.touch(me); }
    // the tale begins with the run (or with the first load of a hero save made before it)
    const sp = H.storyPorts();
    if (sp) ST.ensureStory(sp);
  };
  start();
  offs.push(sim.events.on('runStarted', start));
  offs.push(sim.events.on('slain', (e) => H.onSlain(e.victim, e.killer)));
  offs.push(sim.events.on('beast-slain', (e) => { if (e.id !== undefined) { const d = H.data(); if (d && (SC.beastKilled(d.tasks, e.id) || ST.storyBeastSlain(ST.storyOf(d), e.id))) H.touch(); } H.onBeastSlain(e.kind, e.killer); }));
  offs.push(sim.events.on('action', (e) => {
    if (e.type !== 'completed' || e.actor !== sim.state.run.playerId || !e.outcome.ok) return;
    const sp = H.storyPorts();
    if (sp) ST.storyAction(sp, e.option.id);
  }));
  offs.push(sim.events.on('heroFell', () => H.onFell()));
  offs.push(sim.events.on('fightEnded', (r) => H.onFightEnded(r.id, r.winner, r.dead)));
  offs.push(sim.events.on('siege', (e) => { if (e.phase === 'fell') H.onSiegeFell(e.settlement, e.besieger); }));
  offs.push(sim.registerSystem({ name: 'hero.step', phase: 'perStep', order: 70, run: (_c, info) => H.step(info.dt) }));
  offs.push(sim.registerSystem({ name: 'hero.hour', phase: 'hourly', order: 66, run: () => H.hourly() }));
  offs.push(sim.actions.register(provider(H)));
  const api: HeroRuntime = {
    active: () => H.active(),
    save: () => H.data(),
    version: () => H.rev,
    levelFor: (id) => H.levelFor(id),
    abilityIn: (slot) => H.abilityIn(slot),
    abilityReady: (id) => H.abilityReady(id),
    spendAbility: (id) => H.spendAbility(id),
    loot: (source, level, why) => H.giveLoot(source, level, why),
    spares: (id) => H.spares(id),
    company: (id) => ST.atHeel(id) || !!H.data()?.retinue?.includes(id),
    noHorse: () => {
      const s = H.active() ? ST.storyOf(H.data()) : null;
      return s && !s.flags.sworn ? 'Your lord\'s horses are not for trainees. The stable hires one out for a few pence.' : null;
    },
    tale: () => (H.active() ? H.tale() : null),
    marks: () => { const sp = H.active() ? H.storyPorts() : null; return sp ? ST.storyMarks(sp) : []; },
    view: () => H.view(),
    equip: (uid) => H.equip(uid),
    unequip: (slot) => H.unequip(slot),
    sell: (uid) => H.sell(uid),
    salvage: (uid) => H.salvage(uid),
    reforge: (uid) => H.reforge(uid),
    learn: (id) => H.learn(id),
    respec: () => H.respec(),
    buyUpgrade: (id) => H.buyUpgrade(id),
    offers: (g) => H.offers(g),
    accept: (g, i) => H.accept(g, i),
    abandon: (id) => H.abandon(id),
    turnIn: (id) => H.turnIn(id),
    askLeave: () => H.askLeave(),
    swear: (lord) => H.swear(lord),
    resupply: (pence) => H.resupply(pence),
    donate: (pence) => H.donate(pence),
    sites: () => H.data()?.sites ?? [],
    urge: (sid) => H.urge(sid),
    hire: (kind) => C.hire(H, kind),
    payOff: () => { C.dismissRetinue(H); return { ok: true, message: 'Your men are paid off.' }; },
    buy: (i) => H.buy(i),
    story: {
      scene: () => { const sp = H.storyPorts(); return sp ? ST.storyScene(sp) : null; },
      follow: (id) => { const sp = H.storyPorts(); if (sp) ST.storyFollow(sp, id); },
      ack: () => { const sp = H.storyPorts(); if (sp) ST.storyAck(sp); },
      choose: (key, choice) => { const sp = H.storyPorts(); return sp ? ST.storyChoose(sp, key, choice) : { ok: false }; },
      march: () => { const sp = H.storyPorts(); return sp ? ST.storyMarch(sp) : { ok: false }; },
      found: () => { const sp = H.storyPorts(); return sp ? ST.storyFound(sp) : { ok: false }; },
      own: () => { const sp = H.storyPorts(); return sp ? ST.storyOwnMarch(sp) : { ok: false }; },
    },
    debug: {
      xp: (n) => H.gainXp(n, 'debug'),
      give: (def, level) => H.addItem(def, level, 'debug'),
      site: (id) => H.data()?.sites.find((s) => s.id === id),
      teleport: (id) => { const s = H.data()?.sites.find((x) => x.id === id); if (s) deps.player?.placeAt(s.x + 40, s.z + 40); },
    },
    dispose: () => {
      for (const off of offs.splice(0)) off();
      if (sim.services.hero === api) delete sim.services.hero;
    },
  };
  sim.services.hero = api;
  return api;
}

export { ABILITIES, UPGRADES, upgradeCost };
export type { HeroSave, HeroTask, HeroSite } from './types';
void Rng; void ({} as TargetRef);
