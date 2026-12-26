// The class tree drawn as a tree (docs/HERO.md §Skills): the trunk's skills are its roots, the three paths its boughs, the first two
// tiers low on the bough, the peak where it narrows, Mastery and the Crown among the leaves. What is learned is lit with sap from the
// root up; what may be learned now glows; the rest is bare wood with a lock on it. The layout is pure (tests/ui/skillTree.test.ts).
import type { HeroClass, SkillNode, Stats } from '../../sim/hero/types';
import type { IconName } from '../core/icons';

export const TREE_W = 1240;
export const TREE_H = 690;
/** Where the ground lies (y): roots under it, boughs above. */
export const GROUND_Y = 556;
const FORK: P = { x: TREE_W / 2, y: 470 };

interface P { x: number; y: number }
export interface TreeSpot extends P { id: string; tier: number; path: string; r: number }
export interface TreeLimb { d: string; path: string; tier: number; w: number; from: string; to: string }
export interface TreePlan { spots: TreeSpot[]; limbs: TreeLimb[]; crowns: Array<P & { path: string }> }

/** The height of each tier's row on a bough. */
const TIER_Y = [0, 440, 362, 284, 212, 140, 68];
/** How far a bough has leaned out by each tier. */
const LEAN = [0, 0.5, 0.78, 0.94, 1, 1, 0.97];

export function treePlan(nodes: readonly SkillNode[], paths: readonly { id: string }[]): TreePlan {
  const spots: TreeSpot[] = [], limbs: TreeLimb[] = [], crowns: TreePlan['crowns'] = [];
  const roots = nodes.filter((n) => !n.path);
  const gap = Math.min(176, (TREE_W - 180) / Math.max(1, roots.length - 1));
  roots.forEach((n, i) => {
    const off = i - (roots.length - 1) / 2;
    const s: TreeSpot = { id: n.id, tier: 0, path: '', r: 25, x: TREE_W / 2 + off * gap, y: 626 - Math.abs(off) * 7 };
    spots.push(s);
    limbs.push({ d: `M${s.x},${s.y} C${s.x},${s.y - 42} ${FORK.x + off * 14},${GROUND_Y + 22} ${FORK.x + off * 5},${GROUND_Y - 22}`, path: '', tier: 0, w: 11 - Math.abs(off) * 1.4, from: n.id, to: '' });
  });
  paths.forEach((p, i) => {
    const side = i - (paths.length - 1) / 2, reach = side * 415;
    let last: TreeSpot[] = [];
    for (let t = 1; t <= 6; t++) {
      const row = nodes.filter((n) => n.path === p.id && n.tier === t);
      const cx = TREE_W / 2 + reach * LEAN[t];
      const here = row.map((n, k): TreeSpot => ({ id: n.id, tier: t, path: p.id, r: t === 6 ? 30 : t === 4 ? 27 : 23, x: cx + (k - (row.length - 1) / 2) * 172, y: TIER_Y[t] + (k % 2) * 6 }));
      for (const s of here) {
        const from: P[] = last.length ? last : [FORK];
        for (const f of from) {
          const my = (f.y + s.y) / 2;
          limbs.push({ d: `M${f.x},${f.y} C${f.x},${my} ${s.x},${my} ${s.x},${s.y}`, path: p.id, tier: t, w: Math.max(3, 15 - t * 2 - (row.length > 1 ? 2 : 0)), from: (f as TreeSpot).id ?? '', to: s.id });
        }
      }
      spots.push(...here);
      if (here.length) last = here;
    }
    crowns.push({ path: p.id, x: TREE_W / 2 + reach, y: 120 });
  });
  return { spots, limbs, crowns };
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

/** The leaves and the ground behind the skills: one still picture for a class, as SVG markup. */
export function treeBackdrop(cls: HeroClass, plan: TreePlan, lit: (id: string) => boolean, open: (path: string) => boolean): string {
  let seed = cls.charCodeAt(0) * 7919 + cls.length * 131;
  const rnd = (): number => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const c = TREE_W / 2;
  const out: string[] = [];
  for (const k of plan.crowns) {
    const alive = open(k.path);
    for (let i = 0; i < 34; i++) {
      const a = rnd() * 6.283, r = Math.sqrt(rnd());
      out.push(`<ellipse class="mu-stree-leaf${alive ? '' : ' bare'}" cx="${(k.x + Math.cos(a) * r * 188).toFixed(0)}" cy="${(k.y + 40 + Math.sin(a) * r * 130).toFixed(0)}" rx="${(30 + rnd() * 34).toFixed(0)}" ry="${(18 + rnd() * 20).toFixed(0)}" style="opacity:${(0.1 + rnd() * 0.16).toFixed(2)}"/>`);
    }
  }
  out.push(`<path class="mu-stree-soil" d="M-700,${GROUND_Y + 6} L0,${GROUND_Y} C${c * 0.5},${GROUND_Y - 16} ${c * 0.8},${GROUND_Y + 8} ${c},${GROUND_Y - 4} S${c * 1.6},${GROUND_Y + 12} ${TREE_W},${GROUND_Y - 6} L${TREE_W + 700},${GROUND_Y} V${TREE_H + 40} H-700 Z"/>`);
  out.push(`<path class="mu-stree-trunk" d="M${c - 44},${GROUND_Y + 14} C${c - 22},${GROUND_Y - 24} ${c - 20},${FORK.y + 40} ${c - 17},${FORK.y - 6} L${c + 17},${FORK.y - 6} C${c + 20},${FORK.y + 40} ${c + 22},${GROUND_Y - 24} ${c + 44},${GROUND_Y + 14} Z"/>`);
  for (const l of plan.limbs) out.push(`<path class="mu-stree-limb" d="${l.d}" stroke-width="${l.w.toFixed(1)}"/>`);
  for (const l of plan.limbs) if (l.to ? lit(l.to) && (!l.from || lit(l.from)) : lit(l.from)) out.push(`<path class="mu-stree-sap" d="${l.d}" stroke-width="${Math.max(2, l.w * 0.34).toFixed(1)}"/>`);
  return out.join('');
}
