// Levels, experience, money upgrades and abilities (docs/HERO.md §Progress).
import type { HeroClass, Stats, UpgradeDef } from './types';
import { MAX_LEVEL } from './types';

/** Experience from level L to L+1: 150 at level 1, ≈ 4 100 at 10, ≈ 11 300 at 20, ≈ 30 000 at 39 (≈ 470 000 to the cap). */
export function xpToNext(level: number): number {
  if (level >= MAX_LEVEL) return Infinity;
  return Math.round(120 * level ** 1.5 + 30 * level);
}

/** Total experience to reach a level from 1. */
export function xpTotal(level: number): number {
  let t = 0;
  for (let l = 1; l < level; l++) t += xpToNext(l);
  return t;
}

/** Experience for beating a foe of `foe` level at `hero` level: less for the weak, more for the strong. */
export function xpForKill(foe: number, hero: number, elite = false): number {
  const gap = foe - hero;
  const k = gap >= 0 ? 1 + 0.12 * Math.min(gap, 8) : Math.max(0.04, 1 + 0.17 * gap);
  return Math.max(1, Math.round((8 + 4 * foe) * k * (elite ? 3 : 1)));
}

/** Experience for a task of `level` (the giver's area): a village job is a fraction of a lord's mission. */
export function xpForTask(kind: 'job' | 'mission' | 'abbey' | 'great', level: number): number {
  const base = kind === 'job' ? 18 : kind === 'abbey' ? 45 : kind === 'mission' ? 70 : 220;
  return Math.round(base * (1 + 0.22 * (level - 1)));
}

// ---------------------------------------------------------------------------------------------
// What a level opens (docs/HERO.md §What a level opens): the tiers of the tree, men to lead, ranks of the upgrades
// ---------------------------------------------------------------------------------------------

/** The level a tier of the class tree opens at (0: the trunk). */
export const TIER_LEVEL: readonly number[] = [1, 3, 7, 14, 22, 30, 36];
export function tierLevel(tier: number): number { return TIER_LEVEL[Math.max(0, Math.min(TIER_LEVEL.length - 1, tier))]; }

/** From this level so many men will follow him on his own name (places held and treaties add to it: campaign.ts retinueCap). */
export const MEN_LEVEL: ReadonlyArray<readonly [level: number, men: number]> = [[1, 1], [4, 2], [7, 3], [10, 4], [13, 5], [17, 6], [21, 7], [25, 8], [29, 10], [33, 12], [38, 14]];
export function menAtLevel(level: number): number { let n = 0; for (const [l, m] of MEN_LEVEL) if (level >= l) n = m; return n; }
/** The next level that brings another man, or null. */
export function nextMenLevel(level: number): number | null { return MEN_LEVEL.find(([l]) => l > level)?.[0] ?? null; }

/** The war map (marshal.ts) opens at this level, or before it at the tale's word. */
export const COMMAND_LEVEL = 12;

/** Who will take his coin, by level. */
export const HIRE_OPENS = { levy: 4, archer: 6, man_at_arms: 10, knight: 18 } as const;

/** The level the next rank of an upgrade asks for (`rank`: those he has). */
export function upgradeLevel(rank: number): number { return rank <= 0 ? 1 : 1 + rank * 3; }

/** What reaching this level opens, in a few words each. */
export function opensAtLevel(level: number): string[] {
  const out: string[] = [];
  const men = MEN_LEVEL.find(([l]) => l === level);
  if (men && level > 1) out.push(`you can lead ${men[1]} men`);
  for (const [k, l] of Object.entries(HIRE_OPENS)) if (l === level) out.push(`${{ levy: 'spearmen', archer: 'archers', man_at_arms: 'men-at-arms', knight: 'knights' }[k as keyof typeof HIRE_OPENS]} will follow you`);
  if (level === COMMAND_LEVEL) out.push('you can call out a host and send it (C, the war map)');
  const t = TIER_LEVEL.indexOf(level);
  if (t > 0) out.push(t >= 5 ? 'a higher tier of your path' : t === 4 ? 'the peak of your path' : `tier ${t} of the skill tree`);
  return out;
}

/** What each level gives on its own: health and stamina. */
/** What a saint gives for a day (wilds/folk.ts BLESSINGS): a small thing, a little more to a man who has come far. */
export function blessingStats(what: string, level: number): Stats {
  const k = 1 + level / 40;
  const r = (n: number): number => Math.round(n * k * 10) / 10;
  if (what === 'michael') return { attack: r(8), crit: r(3), holy: r(5) };
  if (what === 'maurice') return { armour: r(8), hp: r(6) };
  if (what === 'christopher') return { speed: r(4), stamina: r(10), thrift: r(10) };
  return { attack: r(4), armour: r(4), hp: r(4), stamina: r(5), regen: r(2) };
}

export function levelStats(level: number): Stats {
  return { hp: (level - 1) * 5, stamina: (level - 1) * 2 };
}

// ---------------------------------------------------------------------------------------------
// Upgrades bought with money at a trainer, a smith or a church (the "Upgrades" page)
// ---------------------------------------------------------------------------------------------

export const UPGRADES: readonly UpgradeDef[] = [
  { id: 'vigour', name: 'Vigour', desc: 'A trainer\'s regimen: more health.', per: { hp: 4 }, max: 10, base: 18 },
  { id: 'wind', name: 'Second Wind', desc: 'Run and fight longer: more stamina.', per: { stamina: 5 }, max: 10, base: 14 },
  { id: 'thrift', name: 'Lean Living', desc: 'Hunger and thirst come slower.', per: { thrift: 6 }, max: 8, base: 12 },
  { id: 'recovery', name: 'Physician\'s Care', desc: 'Wounds mend faster out of a fight.', per: { regen: 0.8 }, max: 8, base: 20 },
  { id: 'pack', name: 'A Bigger Pack', desc: 'Four more places in the bag.', per: { carry: 4 }, max: 10, base: 10 },
  { id: 'haggling', name: 'Haggling', desc: 'Better prices with merchants and smiths.', per: { haggle: 3 }, max: 8, base: 16 },
  { id: 'fleet', name: 'Fleet Foot', desc: 'Quicker on foot.', per: { speed: 2 }, max: 6, base: 22 },
  { id: 'eye', name: 'Hawk\'s Eye', desc: 'More critical blows.', per: { crit: 1.5 }, max: 8, base: 24 },
  { id: 'hide', name: 'Iron Skin', desc: 'A drillmaster\'s toughening: armor counts for more.', per: { armour: 4 }, max: 10, base: 22 },
  { id: 'study', name: 'Studies', desc: 'A clerk\'s lessons: more experience from everything.', per: { learning: 4 }, max: 6, base: 30 },
];

export function upgradeDef(id: string): UpgradeDef | undefined { return UPGRADES.find((u) => u.id === id); }

/** Price (pence) of the next rank: 18d for the first rank of Vigour, ≈ £1 by its tenth. */
export function upgradeCost(u: UpgradeDef, rank: number): number {
  return Math.round(u.base * (1 + rank) ** 1.6);
}

/** Price of raising an item one level at a smith (pence). */
export function reforgeCost(level: number, rarityMult: number): number {
  return Math.round((6 + level * 3) * rarityMult ** 2);
}

// ---------------------------------------------------------------------------------------------
// Abilities (pressed with Q and R in a fight; combat/heroAbilities.ts does them)
// ---------------------------------------------------------------------------------------------

export interface AbilityDef { id: string; cls: HeroClass; name: string; key: 'Q' | 'R'; cooldown: number; stamina: number; desc: string }

export const ABILITIES: readonly AbilityDef[] = [
  { id: 'bash', cls: 'knight', name: 'Shield Bash', key: 'Q', cooldown: 6, stamina: 14, desc: 'Stagger the man in front.' },
  { id: 'holy_light', cls: 'knight', name: 'Holy Light', key: 'R', cooldown: 45, stamina: 10, desc: 'Heal a third of your health; dazzle those near.' },
  { id: 'soul_rend', cls: 'knight', name: 'Soul Rend', key: 'R', cooldown: 40, stamina: 10, desc: 'For 8 seconds your blows drain half the harm they do.' },
  { id: 'war_cry', cls: 'knight', name: 'War Cry', key: 'R', cooldown: 40, stamina: 12, desc: 'Every foe within 12 m loses heart.' },
  { id: 'volley', cls: 'archer', name: 'Volley', key: 'Q', cooldown: 5, stamina: 16, desc: 'Loose a fan of arrows at once.' },
  { id: 'piercing', cls: 'archer', name: 'Piercing Shot', key: 'R', cooldown: 20, stamina: 14, desc: 'Your next arrow flies at triple force through any armor.' },
  { id: 'arrow_storm', cls: 'archer', name: 'Arrow Storm', key: 'R', cooldown: 35, stamina: 20, desc: 'A dozen arrows fall where you aim.' },
  { id: 'hunters_mark', cls: 'archer', name: 'Hunter\'s Mark', key: 'R', cooldown: 25, stamina: 8, desc: 'The nearest foe takes half again from you for 15 seconds.' },
  { id: 'stealth', cls: 'thief', name: 'Melt Away', key: 'Q', cooldown: 12, stamina: 12, desc: 'Vanish from the sight of your foes; your next blow is a backstab.' },
  { id: 'death_mark', cls: 'thief', name: 'Death Mark', key: 'R', cooldown: 40, stamina: 14, desc: 'Your next blow kills anyone not in plate.' },
  { id: 'smoke', cls: 'thief', name: 'Smoke Bomb', key: 'R', cooldown: 30, stamina: 14, desc: 'Blind and stun everyone within 6 m, and vanish.' },
  { id: 'flurry', cls: 'thief', name: 'Flurry', key: 'R', cooldown: 18, stamina: 18, desc: 'Three blows in the time of one.' },
];

export function abilityDef(id: string): AbilityDef | undefined { return ABILITIES.find((a) => a.id === id); }

// ---------------------------------------------------------------------------------------------
// Classes
// ---------------------------------------------------------------------------------------------

export interface ClassDef {
  id: HeroClass;
  name: string;
  blurb: string;
  /** Natural strengths added to the rolled stats (str, agi, end, per). */
  stats: { str: number; agi: number; end: number; per: number };
  /** Starting kit: catalogue ids at level 1. */
  kit: string[];
  /** Skill that leads (melee or archery or stealth). */
  skills: Array<[string, number]>;
}

export const CLASSES: readonly ClassDef[] = [
  {
    id: 'knight', name: 'Knight', blurb: 'Armor, sword and shield. Stands in the press and breaks it. Slow to tire, hard to kill.',
    stats: { str: 3, agi: 0, end: 3, per: 0 },
    kit: ['knight_arming_sword.2', 'knight_round_shield.1', 'knight_gambeson.2', 'knight_nasal_helm.1', 'knight_riding_boots.1'],
    skills: [['melee', 6], ['riding', 4]],
  },
  {
    id: 'archer', name: 'Archer', blurb: 'Bow first, knife when they close. Accurate, quick on the feet, fights from afar.',
    stats: { str: 2, agi: 2, end: 1, per: 3 },
    kit: ['archer_hunting_bow.2', 'archer_quiver.1', 'archer_jack.1', 'archer_archers_hood.1', 'archer_forest_boots.1'],
    skills: [['archery', 6], ['melee', 2]],
  },
  {
    id: 'thief', name: 'Thief', blurb: 'Daggers and the dark. Hides, slips every blow, kills from behind.',
    stats: { str: 0, agi: 4, end: 1, per: 2 },
    kit: ['thief_dagger.2', 'thief_parrying_dagger.1', 'thief_dark_doublet.1', 'thief_cowl.1', 'thief_soft_boots.1'],
    skills: [['melee', 4], ['stealth', 6]],
  },
];

export function classDef(id: HeroClass): ClassDef { return CLASSES.find((c) => c.id === id) ?? CLASSES[0]; }
