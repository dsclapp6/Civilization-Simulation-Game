// The class skills as a progression chart (docs/HERO.md §Skills): it reads from left to right. First the basics, one under another; then a
// lane for each of the three paths, a column for each tier with the level it opens at over it. What is learned is lit, and so is the line
// that leads to it; what can be learned now glows; the rest waits. The layout is pure (tests/ui/skillTree.test.ts).
import { tierLevel } from '../../sim/hero/progress';
import type { HeroClass, SkillNode, Stats } from '../../sim/hero/types';
import type { IconName } from '../core/icons';

export const TREE_W = 1480;
export const TREE_H = 640;
/** The band with the levels, over the chart. */
const HEAD = 56;
/** Where the basics' lines come together before the three lanes part. */
const BUS = 172;
/** From this tier on only one path can be followed. */
const ONE_PATH = 3;

interface P { x: number; y: number }
export interface TreeSpot extends P { id: string; tier: number; path: string; r: number }
export interface TreeLimb { d: string; path: string; tier: number; w: number; from: string; to: string }
export interface TreeLane extends P { path: string; top: number; h: number }
export interface TreePlan { spots: TreeSpot[]; limbs: TreeLimb[]; lanes: TreeLane[]; /** The middle of each tier's column. */ cols: number[] }

const colX = (t: number): number => (t === 0 ? 80 : 275 + (t - 1) * 221);

export function treePlan(nodes: readonly SkillNode[], paths: readonly { id: string }[]): TreePlan {
  const spots: TreeSpot[] = [], limbs: TreeLimb[] = [], lanes: TreeLane[] = [];
  const mid = HEAD + (TREE_H - HEAD) / 2;
  const basics = nodes.filter((n) => !n.path), gap = (TREE_H - HEAD) / Math.max(1, basics.length);
  basics.forEach((n, i) => {
    const s: TreeSpot = { id: n.id, tier: 0, path: '', r: 23, x: colX(0), y: HEAD + gap * (i + 0.5) - 6 };
    spots.push(s);
    limbs.push({ d: `M${s.x},${s.y} H${BUS} V${mid}`, path: '', tier: 0, w: 5, from: n.id, to: '' });
  });
  const h = (TREE_H - HEAD) / Math.max(1, paths.length);
  paths.forEach((p, i) => {
    const top = HEAD + i * h, c = top + h / 2 + 4;
    lanes.push({ path: p.id, x: BUS + 22, y: top + 20, top, h });
    let last: TreeSpot[] = [];
    for (let t = 1; t <= 6; t++) {
      const row = nodes.filter((n) => n.path === p.id && n.tier === t);
      if (!row.length) continue;
      const here = row.map((n, k): TreeSpot => ({ id: n.id, tier: t, path: p.id, r: t === 6 ? 30 : t === 4 ? 27 : 23, x: colX(t), y: c + (k - (row.length - 1) / 2) * 90 }));
      for (const s of here) {
        for (const f of last.length ? last : [{ x: BUS, y: mid, id: '' }]) {
          const bend = last.length ? (f.x + s.x) / 2 : BUS;
          limbs.push({ d: `M${f.x},${f.y} H${bend} V${s.y} H${s.x}`, path: p.id, tier: t, w: 5, from: f.id, to: s.id });
        }
      }
      spots.push(...here);
      last = here;
    }
  });
  return { spots, limbs, lanes, cols: [0, 1, 2, 3, 4, 5, 6].map(colX) };
}

const STAT_ICON: Partial<Record<keyof Stats, IconName>> = {
  attack: 'swords', armour: 'armour', hp: 'heart', stamina: 'bolt', crit: 'target', critDmg: 'dagger', dodge: 'boot', accuracy: 'archery', stealth: 'eye_off',
  backstab: 'knife', speed: 'boot', block: 'shield', thrift: 'bread', holy: 'cross_holy', dread: 'skull', lifesteal: 'drop', regen: 'medicine', multishot: 'quiver', haggle: 'coin',
};
/** The sign on a skill: what it mostly gives, or a spark for one used in a fight. */
export function nodeIcon(n: SkillNode): IconName {
  if (n.ability) return 'sparkle';
  const first = (Object.keys(n.per) as Array<keyof Stats>)[0];
  return (first && STAT_ICON[first]) || 'star';
}

const TIERS = ['Basics', 'Tier 1', 'Tier 2', 'Tier 3', 'Peak', 'Mastery', 'Crown'];

/** The columns, the lanes and the lines behind the skills, as SVG markup. */
export function treeBackdrop(cls: HeroClass, plan: TreePlan, lit: (id: string) => boolean, open: (path: string) => boolean, level = 1): string {
  const out: string[] = [`<g class="mu-stree-${cls}">`];
  const edge = (t: number): number => (t <= 0 ? 0 : t === 1 ? BUS : t > 6 ? TREE_W : (plan.cols[t - 1] + plan.cols[t]) / 2);
  plan.lanes.forEach((l, i) => out.push(`<rect class="mu-stree-lane l${i}${open(l.path) ? '' : ' shut'}" x="${BUS}" y="${l.top}" width="${TREE_W - BUS}" height="${l.h}"/>`));
  plan.cols.forEach((x, t) => {
    const here = level >= tierLevel(t), a = edge(t), w = edge(t + 1) - a;
    if (!here) out.push(`<rect class="mu-stree-later" x="${a}" y="${HEAD}" width="${w}" height="${TREE_H - HEAD}"/>`);
    out.push(`<rect class="mu-stree-col${here ? ' on' : ''}" x="${a + 1}" y="0" width="${w - 2}" height="${HEAD - 4}"/>`);
    out.push(`<text class="mu-stree-tier${here ? ' on' : ''}" x="${t === 0 ? BUS / 2 : a + w / 2}" y="22">${TIERS[t]}</text>`);
    out.push(`<text class="mu-stree-level${here ? ' on' : ''}" x="${t === 0 ? BUS / 2 : a + w / 2}" y="42">${t === 0 ? 'open to all' : `level ${tierLevel(t)}`}</text>`);
  });
  const g = edge(ONE_PATH);
  out.push(`<path class="mu-stree-gate" d="M${g},${HEAD} V${TREE_H}"/>`);
  for (const l of plan.limbs) out.push(`<path class="mu-stree-limb" d="${l.d}" stroke-width="${l.w}"/>`);
  for (const l of plan.limbs) if (l.to ? lit(l.to) && (!l.from || lit(l.from)) : lit(l.from)) out.push(`<path class="mu-stree-sap" d="${l.d}" stroke-width="${l.w - 1}"/>`);
  out.push('</g>');
  return out.join('');
}
