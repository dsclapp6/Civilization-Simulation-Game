// Class trees (docs/HERO.md §Skills). Each class has a trunk anyone of it can take, and three paths. The first two tiers
// of every path are open to all (some overlap); the peak (tiers 3 and 4) can be climbed in one path only: taking a tier 3
// node commits the hero to that path for good.
//   Knight: Templar (holy light, healing, protection) · Dark Knight (lifesteal, dread) · Warlord (shield wall, charge)
//   Archer: Marksman (the one great arrow) · Volley (many arrows) · Ranger (on the move, close quarters)
//   Thief:  Assassin (the killing blow from hiding) · Shadow (unseen, untouchable) · Duelist (blades, bleeding, ripostes)
import type { HeroClass, PathDef, SkillNode, Stats } from './types';

const N = (cls: HeroClass, path: string, tier: number, id: string, name: string, ranks: number, per: Stats, desc: string, extra: Partial<SkillNode> = {}): SkillNode => ({
  id: `${cls}.${path || 'trunk'}.${id}`, cls, path, tier, name, desc, ranks, per, ...extra,
});

export const PATHS: readonly PathDef[] = [
  { id: 'templar', cls: 'knight', name: 'Templar', blurb: 'Holy light and the shield of faith: heal on the blow, burn the wicked, stand when others fall.' },
  { id: 'dark', cls: 'knight', name: 'Dark Knight', blurb: 'Drink the life of the struck, break their courage, fight on past mortal wounds.' },
  { id: 'warlord', cls: 'knight', name: 'Warlord', blurb: 'Shield and charge: block everything, ride them down, rally the line.' },
  { id: 'marksman', cls: 'archer', name: 'Marksman', blurb: 'One arrow, aimed, that goes through mail and the man behind it.' },
  { id: 'volley', cls: 'archer', name: 'Volley', blurb: 'Arrows in sheaves: more of them, faster, raining on a crowd.' },
  { id: 'ranger', cls: 'archer', name: 'Ranger', blurb: 'Light on the feet: dodge, mark the quarry, fight at knife length when they close.' },
  { id: 'assassin', cls: 'thief', name: 'Assassin', blurb: 'The blow from the dark that ends the fight before it starts.' },
  { id: 'shadow', cls: 'thief', name: 'Shadow', blurb: 'Unseen and untouched: longer hiding, smoke, slipping every blow.' },
  { id: 'duelist', cls: 'thief', name: 'Duelist', blurb: 'Two blades in the open: quick cuts, bleeding wounds, a riposte for every parry.' },
];

const NODES: SkillNode[] = [
  // ======================= knight =======================
  N('knight', '', 0, 'vigour', 'Vigour', 5, { hp: 4 }, 'Hardened by drill: more health.'),
  N('knight', '', 0, 'swordwork', 'Swordwork', 5, { attack: 4, crit: 1 }, 'Cleaner cuts.'),
  N('knight', '', 0, 'harness', 'Wearing Harness', 5, { armour: 5, stamina: 2 }, 'Armour sits easier.'),
  N('knight', '', 0, 'bash', 'Shield Bash', 1, {}, 'Q: drive the shield into the man in front, staggering him.', { ability: 'bash' }),
  // Templar
  N('knight', 'templar', 1, 'faith', 'Faith', 3, { holy: 5, hp: 2 }, 'Your blows burn the wicked.'),
  N('knight', 'templar', 2, 'lay_hands', 'Laying On of Hands', 3, { regen: 1.5 }, 'Wounds close as you rest between blows.'),
  N('knight', 'templar', 3, 'aegis', 'Aegis', 3, { armour: 10, block: 5 }, 'The shield of faith.'),
  N('knight', 'templar', 4, 'holy_light', 'Holy Light', 1, { holy: 10 }, 'R: a burst of light that heals you by a third and dazzles those near.', { ability: 'holy_light' }),
  // Dark Knight
  N('knight', 'dark', 1, 'dread', 'Dread', 3, { dread: 4 }, 'Your blows strike fear.'),
  N('knight', 'dark', 2, 'blood_price', 'Blood Price', 3, { lifesteal: 3 }, 'You drink a little of the life you take.'),
  N('knight', 'dark', 3, 'unbroken', 'Unbroken', 3, { hp: 6, critDmg: 8 }, 'You fight on past wounds that fell others.'),
  N('knight', 'dark', 4, 'soul_rend', 'Soul Rend', 1, { lifesteal: 4 }, 'R: your next blows drain half the harm they do.', { ability: 'soul_rend' }),
  // Warlord
  N('knight', 'warlord', 1, 'shield_wall', 'Shield Wall', 3, { block: 5, armour: 3 }, 'The shield takes more.'),
  N('knight', 'warlord', 2, 'charge', 'Thunder of Hooves', 3, { attack: 4, speed: 2 }, 'Harder blows from the saddle and on the run.'),
  N('knight', 'warlord', 3, 'iron_will', 'Iron Will', 3, { stamina: 8, armour: 6 }, 'You do not tire.'),
  N('knight', 'warlord', 4, 'war_cry', 'War Cry', 1, { dread: 6 }, 'R: a roar that breaks the courage of every foe around you.', { ability: 'war_cry' }),

  // ======================= archer =======================
  N('archer', '', 0, 'draw', 'Strong Draw', 5, { attack: 4 }, 'A heavier bow, a harder arrow.'),
  N('archer', '', 0, 'eye', 'Keen Eye', 5, { accuracy: 4, crit: 1 }, 'Less scatter.'),
  N('archer', '', 0, 'nimble', 'Nimble', 5, { dodge: 2, speed: 1 }, 'Quick on the feet: dodge more often.'),
  N('archer', '', 0, 'volley_shot', 'Volley', 1, { multishot: 1 }, 'Q: loose several arrows at once, fanned.', { ability: 'volley' }),
  // Marksman
  N('archer', 'marksman', 1, 'steady', 'Steady Hands', 3, { accuracy: 6 }, 'The bow does not shake.'),
  N('archer', 'marksman', 2, 'vital', 'Vital Spot', 3, { crit: 4, critDmg: 10 }, 'You find the gap in the mail.'),
  N('archer', 'marksman', 3, 'bodkin', 'Bodkin Points', 3, { attack: 8 }, 'Needle points that go through plate.'),
  N('archer', 'marksman', 4, 'piercing', 'Piercing Shot', 1, { critDmg: 15 }, 'R: an arrow at triple force that no armour stops.', { ability: 'piercing' }),
  // Volley
  N('archer', 'volley', 1, 'quick_nock', 'Quick Nock', 3, { stamina: 5, attack: 2 }, 'Arrows to the string faster.'),
  N('archer', 'volley', 2, 'sheaf', 'Sheaf of Arrows', 2, { multishot: 1 }, 'One more arrow in every volley.'),
  N('archer', 'volley', 3, 'hail', 'Hail of Shafts', 3, { attack: 4, crit: 2 }, 'Every arrow of the volley strikes harder.'),
  N('archer', 'volley', 4, 'arrow_storm', 'Arrow Storm', 1, { multishot: 1 }, 'R: a storm of a dozen arrows on the ground you aim at.', { ability: 'arrow_storm' }),
  // Ranger
  N('archer', 'ranger', 1, 'fleet', 'Fleet of Foot', 3, { speed: 3, dodge: 2 }, 'Hard to catch.'),
  N('archer', 'ranger', 2, 'knife', 'Knife Work', 3, { attack: 3, crit: 2 }, 'When they close, the knife.'),
  N('archer', 'ranger', 3, 'woodcraft', 'Woodcraft', 3, { stealth: 6, dodge: 3 }, 'You vanish among trees.'),
  N('archer', 'ranger', 4, 'hunters_mark', 'Hunter\'s Mark', 1, { crit: 5 }, 'R: mark the nearest foe: he takes half again from everything you do.', { ability: 'hunters_mark' }),

  // ======================= thief =======================
  N('thief', '', 0, 'quick_hands', 'Quick Hands', 5, { attack: 3, crit: 2 }, 'Faster, surer cuts.'),
  N('thief', '', 0, 'evasion', 'Evasion', 5, { dodge: 3 }, 'Slip the blow.'),
  N('thief', '', 0, 'sneak', 'Sneaking', 5, { stealth: 4, backstab: 8 }, 'Soft steps.'),
  N('thief', '', 0, 'hide', 'Melt Away', 1, {}, 'Q: vanish from the sight of those fighting you; the first blow from hiding is a backstab.', { ability: 'stealth' }),
  // Assassin
  N('thief', 'assassin', 1, 'from_behind', 'From Behind', 3, { backstab: 20 }, 'A blow from the back does far more.'),
  N('thief', 'assassin', 2, 'poison', 'Poisoned Edge', 3, { critDmg: 12, crit: 2 }, 'The blade is never clean.'),
  N('thief', 'assassin', 3, 'silent', 'Silent Kill', 3, { backstab: 30, stealth: 4 }, 'They die without a sound.'),
  N('thief', 'assassin', 4, 'death_mark', 'Death Mark', 1, { backstab: 30 }, 'R: your next blow is certain death to anyone not in plate.', { ability: 'death_mark' }),
  // Shadow
  N('thief', 'shadow', 1, 'dark_step', 'Dark Step', 3, { stealth: 6 }, 'Hide longer, closer.'),
  N('thief', 'shadow', 2, 'tumble', 'Tumble', 3, { dodge: 4, speed: 2 }, 'Roll away from anything.'),
  N('thief', 'shadow', 3, 'ghost', 'Ghost', 3, { dodge: 4, stealth: 6 }, 'Blows pass through where you were.'),
  N('thief', 'shadow', 4, 'smoke', 'Smoke Bomb', 1, { dodge: 4 }, 'R: smoke: everyone near is blinded and stunned, and you vanish.', { ability: 'smoke' }),
  // Duelist
  N('thief', 'duelist', 1, 'two_blades', 'Two Blades', 3, { attack: 4, block: 3 }, 'The off-hand blade parries and stabs.'),
  N('thief', 'duelist', 2, 'bleed', 'Open Veins', 3, { critDmg: 10, lifesteal: 1 }, 'Cuts that keep bleeding.'),
  N('thief', 'duelist', 3, 'riposte', 'Riposte', 3, { crit: 4, block: 4 }, 'A parry is half a kill.'),
  N('thief', 'duelist', 4, 'flurry', 'Flurry', 1, { crit: 5 }, 'R: three blows in the time of one.', { ability: 'flurry' }),
];

// Second round (docs/HERO.md §Skills): a deeper tree. Two more trunk skills per class, a second skill at tier 2 of every path,
// and two tiers above the peak: tier 5 (level 28) and the path's crown at tier 6 (level 35), for the path whose peak you took.
NODES.push(
  // knight
  N('knight', '', 0, 'endurance', 'Long Marches', 5, { stamina: 4, thrift: 2 }, 'Days in the saddle: more stamina, less hunger.'),
  N('knight', '', 0, 'parry', 'Parry', 5, { block: 3, attack: 1 }, 'Turn the blade with your own.'),
  N('knight', 'templar', 2, 'vigil', 'Night Vigil', 3, { regen: 0.8, hp: 3 }, 'Prayer before battle steels the body.'),
  N('knight', 'templar', 5, 'crusader', 'Crusader', 3, { holy: 8, armour: 6, hp: 4 }, 'Faith made iron.'),
  N('knight', 'templar', 6, 'saint', 'Living Saint', 1, { holy: 20, regen: 3, hp: 10 }, 'Wounds close of themselves; the wicked burn at your touch.'),
  N('knight', 'dark', 2, 'cruelty', 'Cruelty', 3, { critDmg: 6, dread: 2 }, 'You strike where it hurts most.'),
  N('knight', 'dark', 5, 'revenant', 'Revenant', 3, { lifesteal: 3, hp: 6, dread: 3 }, 'Death has tried you and failed.'),
  N('knight', 'dark', 6, 'deathless', 'Deathless', 1, { lifesteal: 8, critDmg: 20 }, 'Every blow feeds you; every wound you give is deeper.'),
  N('knight', 'warlord', 2, 'banner', 'Under the Banner', 3, { stamina: 4, block: 3 }, 'Men stand where you stand.'),
  N('knight', 'warlord', 5, 'marshal', 'Marshal of the Host', 3, { armour: 8, attack: 4 }, 'A commander in full harness.'),
  N('knight', 'warlord', 6, 'unbreakable', 'The Wall', 1, { block: 15, armour: 15 }, 'Nothing gets past your shield.'),
  // archer
  N('archer', '', 0, 'fletching', 'Fletching', 5, { accuracy: 2, attack: 2 }, 'Arrows you made yourself fly truer.'),
  N('archer', '', 0, 'tracker', 'Tracker', 5, { stealth: 2, speed: 1 }, 'Read the ground; walk unheard.'),
  N('archer', 'marksman', 2, 'wind', 'Read the Wind', 3, { accuracy: 5, crit: 1 }, 'Allow for the wind and the drop.'),
  N('archer', 'marksman', 5, 'longshot', 'Long Shot', 3, { accuracy: 6, critDmg: 12 }, 'A hit at two hundred paces.'),
  N('archer', 'marksman', 6, 'deadeye', 'Deadeye', 1, { crit: 12, critDmg: 30 }, 'Every arrow finds the eye or the heart.'),
  N('archer', 'volley', 2, 'quiver', 'Deep Quiver', 3, { stamina: 4, attack: 2 }, 'More arrows, loosed faster.'),
  N('archer', 'volley', 5, 'rain', 'Black Rain', 3, { multishot: 1, attack: 3 }, 'The sky darkens with your shafts.'),
  N('archer', 'volley', 6, 'tempest', 'Tempest', 1, { multishot: 2, crit: 4 }, 'Two more arrows in every loosing.'),
  N('archer', 'ranger', 2, 'trapper', 'Trapper', 3, { attack: 2, dodge: 2 }, 'You know where they will step.'),
  N('archer', 'ranger', 5, 'beastmaster', 'Wild Heart', 3, { speed: 3, stealth: 4, dodge: 3 }, 'At home in any wood.'),
  N('archer', 'ranger', 6, 'phantom', 'Phantom of the Wood', 1, { dodge: 10, stealth: 10 }, 'They never see the bow that kills them.'),
  // thief
  N('thief', '', 0, 'cutpurse', 'Light Fingers', 5, { haggle: 2, crit: 1 }, 'Better prices, and a sharper eye for an opening.'),
  N('thief', '', 0, 'acrobat', 'Acrobat', 5, { dodge: 2, speed: 1 }, 'Over walls and under blades.'),
  N('thief', 'assassin', 2, 'garrotte', 'Garrotte', 3, { backstab: 15 }, 'Quiet work from behind.'),
  N('thief', 'assassin', 5, 'shadow_blade', 'Shadow Blade', 3, { backstab: 25, critDmg: 10 }, 'The blade finds the heart.'),
  N('thief', 'assassin', 6, 'reaper', 'The Reaper', 1, { backstab: 60, crit: 6 }, 'One blow. Always one.'),
  N('thief', 'shadow', 2, 'misdirect', 'Misdirection', 3, { dodge: 3, stealth: 3 }, 'They strike where you seem to be.'),
  N('thief', 'shadow', 5, 'nightwalker', 'Nightwalker', 3, { stealth: 8, speed: 2 }, 'The dark is your cloak.'),
  N('thief', 'shadow', 6, 'unseen', 'The Unseen', 1, { stealth: 20, dodge: 8 }, 'You are a rumour.'),
  N('thief', 'duelist', 2, 'feint', 'Feint', 3, { crit: 3, attack: 2 }, 'Show high, cut low.'),
  N('thief', 'duelist', 5, 'bladesong', 'Bladesong', 3, { attack: 5, block: 4 }, 'Two blades, one dance.'),
  N('thief', 'duelist', 6, 'master_blade', 'Master of Blades', 1, { crit: 10, critDmg: 25, block: 6 }, 'None has ever beaten you blade to blade.'),
);

const BY_ID = new Map(NODES.map((n) => [n.id, n]));

export function skillNodes(cls?: HeroClass): readonly SkillNode[] { return cls ? NODES.filter((n) => n.cls === cls) : NODES; }
export function skillNode(id: string): SkillNode | undefined { return BY_ID.get(id); }
export function pathsOf(cls: HeroClass): readonly PathDef[] { return PATHS.filter((p) => p.cls === cls); }
export function pathDef(id: string): PathDef | undefined { return PATHS.find((p) => p.id === id); }

/** Points needed in a path (its own lower tiers) before a tier opens: tier 1 needs 2 in the trunk, then 2 more per tier. */
export function pointsToOpen(tier: number): number { return tier <= 0 ? 0 : tier === 1 ? 2 : 2 + (tier - 1) * 2; }

export interface SkillHolder { cls: string; level: number; points: number; skills: Record<string, number>; peak: string }

/** Why a rank of the node cannot be taken now, or null when it can. */
export function cannotTake(h: SkillHolder, id: string): string | null {
  const n = BY_ID.get(id);
  if (!n || n.cls !== h.cls) return 'Not of your class.';
  const have = h.skills[id] ?? 0;
  if (have >= n.ranks) return 'Already mastered.';
  if (h.points <= 0) return 'No skill points left (one each level).';
  if (n.tier === 0) return null;
  const trunk = sumIn(h, n.cls, '');
  if (n.tier >= 1 && trunk < 2) return 'Put 2 points into the trunk first.';
  const inPath = sumIn(h, n.cls, n.path);
  const need = pointsToOpen(n.tier) - 2;
  if (inPath < need) return `Needs ${need} points in ${pathDef(n.path)?.name ?? n.path} first.`;
  if (n.tier >= 3 && h.peak && h.peak !== n.path) return `You climbed the ${pathDef(h.peak)?.name} peak: the others are closed.`;
  const opensAt = n.tier === 3 ? 12 : n.tier === 4 ? 20 : n.tier === 5 ? 28 : n.tier >= 6 ? 35 : 0;
  if (h.level < opensAt) return `Opens at level ${opensAt}.`;
  if (n.tier >= 5 && h.peak !== n.path) return `Only for the path whose peak you climbed.`;
  return null;
}

export function sumIn(h: SkillHolder, cls: string, path: string): number {
  let s = 0;
  for (const [id, r] of Object.entries(h.skills)) {
    const n = BY_ID.get(id);
    if (n && n.cls === cls && n.path === path) s += r;
  }
  return s;
}

/** Stats of all the ranks taken. */
export function skillStats(skills: Record<string, number>): Stats {
  const out: Stats = {};
  for (const [id, r] of Object.entries(skills)) {
    const n = BY_ID.get(id);
    if (!n || r <= 0) continue;
    for (const [k, v] of Object.entries(n.per) as Array<[keyof Stats, number]>) out[k] = (out[k] ?? 0) + v * r;
  }
  return out;
}

/** Abilities the ranks taken grant. */
export function abilitiesOf(skills: Record<string, number>): string[] {
  const out: string[] = [];
  for (const [id, r] of Object.entries(skills)) {
    const n = BY_ID.get(id);
    if (n?.ability && r > 0) out.push(n.ability);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// The price of a fall (docs/HERO.md §Death): a fall costs a rank of the tree, the blows first
// ---------------------------------------------------------------------------------------------

/** Does the node's rank add to the blows (damage, a crit, the force of a crit)? */
export function isBlowNode(n: SkillNode): boolean { return (n.per.attack ?? 0) > 0 || (n.per.crit ?? 0) > 0 || (n.per.critDmg ?? 0) > 0; }

/**
 * The rank a fall takes, or null when none can go without unseating another: only the highest-tier taken node of its path can
 * lose a rank (what lies above it never needed it), the trunk only while 2 points stay in it or no path has any, and a skill that
 * grants an ability keeps its last rank. Ranks that add to the blows go first, then the higher tiers, then the fuller nodes.
 */
export function rankToLose(cls: string, skills: Record<string, number>): string | null {
  const taken = Object.entries(skills).map(([id, r]) => ({ n: BY_ID.get(id), r })).filter((x): x is { n: SkillNode; r: number } => !!x.n && x.n.cls === cls && x.r > 0);
  if (!taken.length) return null;
  const topOf = new Map<string, number>();
  for (const { n } of taken) if (n.path) topOf.set(n.path, Math.max(topOf.get(n.path) ?? 0, n.tier));
  const trunk = taken.filter((x) => !x.n.path).reduce((s, x) => s + x.r, 0);
  const anyPath = taken.some((x) => !!x.n.path);
  let best: { id: string; score: number } | null = null;
  for (const { n, r } of taken) {
    if (n.ability && r <= 1) continue;
    if (n.path) { if (n.tier < (topOf.get(n.path) ?? 0)) continue; }
    else if (anyPath && trunk - 1 < 2) continue;
    const score = (isBlowNode(n) ? 1000 : 0) + n.tier * 10 + r;
    if (!best || score > best.score || (score === best.score && n.id < best.id)) best = { id: n.id, score };
  }
  return best?.id ?? null;
}
