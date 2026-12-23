// What his scouts tell a captain before he gives his orders (docs/WAR.md §Battle mode): how many stand against him and of what kind,
// how far off, how good they are and in what heart; and the ways to come at them — in the field head on, round either flank or from
// behind; at a place by its gate, by a breach, or over the wall on each side of it — each weighed by the ground, the bows and the
// horse that cover it, with the best one named. `wayOrder` turns a way into the order a group gets: it marches round first (`via`)
// and falls on when it is there (`then`). Pure over the groups' views and a few questions about the ground, so tests need no fight.
import { compassWord } from '../placenames';
import type { BattleGroupView, GroupKey, GroupOrder } from '../wave3';
import type { SiegeStatus, WallSide } from './war';

export interface P2 { x: number; z: number }

/** The ground, as the scouts see it. */
export interface Ground { height(x: number, z: number): number; walkable(x: number, z: number): boolean }

export type WayId = 'front' | 'left' | 'right' | 'rear' | 'gate' | 'breach' | `wall${number}`;

export interface AttackWay {
  id: WayId;
  label: string;
  /** 0 = an open door, 1 = madness. */
  risk: number;
  word: 'good' | 'fair' | 'hard' | 'barred';
  why: string;
  /** The points a party marches through; the last is where it falls on. */
  path: P2[];
  /** At a place: the side of the wall the ladders would go to. */
  side?: number;
}

export interface ScoutReport {
  title: string;
  lines: string[];
  ways: AttackWay[];
  best: WayId | null;
  /** 0..1: how it looks, numbers, quality and heart together (0.5 = even). */
  odds: number;
  verdict: string;
}

export interface ScoutInput {
  own: readonly BattleGroupView[];
  enemy: readonly BattleGroupView[];
  storm: SiegeStatus | null;
  /** Everybody on his feet, his own not counted, on either side (his own side is more than the men he commands). */
  beside: number;
  facing: number;
  /** Mean levels; 0 when nobody knows. */
  myLevel: number;
  theirLevel: number;
  leader?: string;
  ground: Ground;
}

const BOWSHOT = 85;
/** What one man of a kind is worth in the open: foot, archers, horse. */
const WORTH: Partial<Record<GroupKey, number>> = { foot: 1, archers: 0.9, horse: 2.1 };
const NAME: Record<GroupKey, [string, string]> = { all: ['man', 'men'], foot: ['man on foot', 'men on foot'], archers: ['archer', 'archers'], horse: ['rider', 'riders'] };

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const say = (n: number, k: GroupKey): string => `${n} ${NAME[k][n === 1 ? 0 : 1]}`;
const wordOf = (risk: number): AttackWay['word'] => (risk < 0.38 ? 'good' : risk < 0.6 ? 'fair' : 'hard');

function centre(list: readonly BattleGroupView[]): (P2 & { n: number; morale: number }) | null {
  let x = 0, z = 0, m = 0, n = 0;
  for (const g of list) { if (g.key === 'all' || g.count === 0) continue; x += g.x * g.count; z += g.z * g.count; m += g.morale * g.count; n += g.count; }
  return n > 0 ? { x: x / n, z: z / n, n, morale: m / n } : null;
}

const heart = (m: number): string => (m > 0.75 ? 'in good heart' : m > 0.5 ? 'uneasy' : m > 0.3 ? 'shaken' : 'ready to run');

function odds(inp: ScoutInput, mine: number, theirs: number): number {
  const power = (list: readonly BattleGroupView[], n: number, lvl: number): number => {
    let w = 0, c = 0, m = 0;
    for (const g of list) { if (g.key === 'all' || !g.count) continue; w += (WORTH[g.key] ?? 1) * g.count; c += g.count; m += g.morale * g.count; }
    return Math.max(0.1, n * (c ? w / c : 1) * (0.7 + 0.03 * Math.max(1, lvl)) * (0.55 + 0.45 * (c ? m / c : 1)));
  };
  const a = power(inp.own, mine, inp.myLevel), b = power(inp.enemy, theirs, inp.theirLevel);
  return clamp(a ** 1.4 / (a ** 1.4 + b ** 1.4), 0.02, 0.98);
}

const verdictOf = (o: number): string => (o > 0.72 ? 'They should not stand against you.' : o > 0.56 ? 'You have the better of it.' : o > 0.44 ? 'It could go either way.' : o > 0.28 ? 'They have the better of it: pick your ground.' : 'They are too many to meet head on.');

/** The four ways at a line in the open field. */
function fieldWays(inp: ScoutInput, me: P2, foe: P2): AttackWay[] {
  const dx = foe.x - me.x, dz = foe.z - me.z, d = Math.hypot(dx, dz) || 1;
  const f = { x: dx / d, z: dz / d };
  // his right hand, seen by a man who looks at them (yaw 0 looks along +z; right of it is −x)
  const r = { x: -f.z, z: f.x };
  let half = 12;
  for (const g of inp.enemy) if (g.count) half = Math.max(half, Math.abs((g.x - foe.x) * r.x + (g.z - foe.z) * r.z) + Math.sqrt(g.count) * 1.6);
  const at = (fx: number, rx: number): P2 => ({ x: foe.x + f.x * fx + r.x * rx, z: foe.z + f.z * fx + r.z * rx });
  const wide = half + 26;
  const plans: Array<{ id: WayId; label: string; base: number; path: P2[]; from: P2; far: boolean }> = [
    { id: 'front', label: 'Head on', base: 0.52, path: [at(0, 0)], from: at(-40, 0), far: false },
    { id: 'left', label: 'Round their right, on your left hand', base: 0.36, path: [at(-d * 0.45, -wide), at(0, -wide), at(0, 0)], from: at(0, -wide), far: false },
    { id: 'right', label: 'Round their left, on your right hand', base: 0.36, path: [at(-d * 0.45, wide), at(0, wide), at(0, 0)], from: at(0, wide), far: false },
    { id: 'rear', label: 'From behind them', base: 0.4, path: [at(-d * 0.4, wide), at(6, wide + 6), at(44, 0), at(0, 0)], from: at(44, 0), far: true },
  ];
  const top = inp.ground.height(foe.x, foe.z);
  return plans.map((p) => {
    const why: string[] = [];
    let risk = p.base;
    // the ground on the way: water and cliffs
    let bad = 0, n = 0, prev: P2 = me;
    for (const q of p.path) { for (let k = 1; k <= 6; k++) { n++; if (!inp.ground.walkable(prev.x + ((q.x - prev.x) * k) / 6, prev.z + ((q.z - prev.z) * k) / 6)) bad++; } prev = q; }
    const share = bad / Math.max(1, n);
    if (share > 0.4) return { id: p.id, label: p.label, risk: 1, word: 'barred' as const, why: 'water or steep ground bars the way', path: p.path };
    if (share > 0.12) { risk += 0.12; why.push('broken ground on the way'); }
    const rise = top - inp.ground.height(p.from.x, p.from.z);
    if (rise > 1.6) { risk += clamp(rise / 22, 0.05, 0.22); why.push('uphill'); } else if (rise < -1.6) { risk -= clamp(-rise / 22, 0.05, 0.16); why.push('downhill'); }
    for (const g of inp.enemy) {
      if (!g.count) continue;
      const near = Math.hypot(g.x - p.from.x, g.z - p.from.z), mid = Math.hypot(foe.x - p.from.x, foe.z - p.from.z);
      if (g.key === 'horse' && near < mid - 4) { risk += 0.2; why.push('their horse stand there'); }
      if (g.key === 'archers' && near < mid - 4 && p.id !== 'front') { risk -= 0.12; why.push('it comes straight on to their archers'); }
      if (g.key === 'archers' && p.id === 'front' && near > mid + 2) { risk += 0.06; why.push('under their bows all the way'); }
      if (g.key === 'foot' && p.id === 'front' && (g.formation === 'shield_wall' || g.order === 'hold')) { risk += g.formation === 'shield_wall' ? 0.14 : 0.05; why.push(g.formation === 'shield_wall' ? 'into a shield wall' : 'they are waiting for it'); }
    }
    if (p.id === 'front' && inp.beside + 1 > inp.facing * 1.8) { risk -= 0.22; why.push('you are many enough to walk over them'); }
    if (p.far) { risk += 0.06; why.push('a long way round: hold them in front meanwhile'); }
    if (!why.length) why.push(p.id === 'front' ? 'the shortest way, and the one they look for' : 'open ground, and nobody watches it');
    risk = clamp(risk, 0.05, 0.95);
    return { id: p.id, label: p.label, risk, word: wordOf(risk), why: why.join(', '), path: p.path };
  });
}

/** The ways into a walled place: its gate, a breach, and over the wall on each side. */
function stormWays(s: SiegeStatus, me: P2): AttackWay[] {
  const out: AttackWay[] = [];
  const sides = s.sides ?? [];
  const thick = Math.max(1, ...sides.map((q) => q.men / Math.max(1, q.posts)));
  const round = (q: WallSide): P2[] => {
    // the way round stays out of bowshot of the walls until it turns in
    const list: P2[] = [], cx = q.cx, cz = q.cz, R = Math.hypot(q.x - cx, q.z - cz) + 24;
    const a0 = Math.atan2(me.x - cx, me.z - cz), a1 = Math.atan2(q.x - cx, q.z - cz);
    let da = a1 - a0; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
    const steps = Math.floor(Math.abs(da) / 0.7);
    for (let i = 1; i <= steps; i++) { const a = a0 + (da * i) / (steps + 1); list.push({ x: cx + Math.sin(a) * R, z: cz + Math.cos(a) * R }); }
    list.push({ x: q.x, z: q.z });
    return list;
  };
  const gate = sides.find((q) => q.gate);
  if (gate && s.gate !== 'none') {
    const open = s.gate !== 'shut';
    const risk = clamp(open ? 0.28 : 0.42 + 0.3 * s.gateIntegrity - 0.09 * s.rams, 0.1, 0.9);
    out.push({ id: 'gate', label: `The gate, on the ${gate.dir}`, risk, word: wordOf(risk), path: [{ x: gate.gx ?? gate.x, z: gate.gz ?? gate.z }],
      why: open ? (s.gate === 'broken' ? 'it lies broken' : 'it stands open') : s.rams ? `shut (${Math.round(s.gateIntegrity * 100)}% whole); ${s.rams === 1 ? 'a ram is' : `${s.rams} rams are`} at work` : `shut, and no ram to break it` });
  }
  for (const q of sides) {
    if (q.breach) {
      const risk = clamp(0.3 + 0.12 * (q.men / Math.max(1, q.posts)) / thick, 0.1, 0.9);
      out.push({ id: 'breach', label: `The breach, on the ${q.dir}`, risk, word: wordOf(risk), why: 'the wall is down there', path: round(q), side: q.id });
    }
    if (!q.climb) continue;
    const load = q.men / Math.max(1, q.posts) / thick;
    const far = round(q).length > 1;
    const risk = clamp(0.4 + 0.34 * load + (q.men === 0 ? -0.1 : 0) + (far ? 0.03 : 0) - 0.05 * q.ladders, 0.08, 0.95);
    out.push({ id: `wall${q.id}`, label: `Over the wall on the ${q.dir}`, risk, word: wordOf(risk), path: round(q), side: q.id,
      why: `${q.men === 0 ? 'nobody watches it' : `${q.men} on ${q.posts === 1 ? 'the one post' : `${q.posts} posts`}`}${q.ladders ? `, ${q.ladders} ladder${q.ladders === 1 ? '' : 's'} up` : ''}${far ? ', a march round' : ''}` });
  }
  return out;
}

export function scoutReport(inp: ScoutInput, me: P2): ScoutReport | null {
  const foe = centre(inp.enemy);
  // (a village with neither wall nor gate is fought for in the open, whatever the fight is called)
  const s = inp.storm && ((inp.storm.sides ?? []).some((q) => q.posts > 0 || q.gate) || !foe) ? inp.storm : null;
  if (!foe && !s) return null;
  const ours = centre(inp.own);
  const from: P2 = ours ?? me;
  const mine = Math.max(inp.beside + 1, (ours?.n ?? 0) + 1), theirs = Math.max(inp.facing, foe?.n ?? 0);
  const lines: string[] = [];
  const kinds = (['foot', 'archers', 'horse'] as const).map((k) => [k, inp.enemy.reduce((n, g) => n + (g.key === k ? g.count : 0), 0)] as const).filter(([, n]) => n > 0);
  lines.push(`${theirs} against your ${mine}${kinds.length ? `: ${kinds.map(([k, n]) => say(n, k)).join(', ')}${kinds.reduce((n, [, c]) => n + c, 0) < theirs - 1 ? ' in sight' : ''}` : ''}.`);
  if (foe) {
    const d = Math.hypot(foe.x - me.x, foe.z - me.z);
    const bows = inp.enemy.filter((g) => g.key === 'archers' && g.count > 0).map((g) => Math.hypot(g.x - me.x, g.z - me.z));
    lines.push(`${Math.round(d / 5) * 5} m off to the ${compassWord(me.x, me.z, foe.x, foe.z)}, ${heart(foe.morale)}${bows.length ? (Math.min(...bows) < BOWSHOT ? '; you stand within bowshot' : '; out of their bowshot') : ''}.`);
  }
  if (inp.theirLevel > 0) lines.push(`Their men are of level ${Math.round(inp.theirLevel)} or so, yours of ${Math.max(1, Math.round(inp.myLevel))}.${inp.leader ? ` ${inp.leader} leads them.` : ''}`);
  if (s) {
    const gate = s.gate === 'broken' ? 'the gate is broken' : s.gate === 'open' ? 'the gate stands open' : s.gate === 'none' ? 'there is no gate' : `the gate is shut (${Math.round(s.gateIntegrity * 100)}% whole)`;
    lines.push(`${gate[0].toUpperCase()}${gate.slice(1)}; ${s.stationed} shoot from the walls; ${s.breaches ? `${s.breaches} breach${s.breaches === 1 ? '' : 'es'}` : 'no breach yet'}.`);
  }
  const defending = !!s && s.attacking === false;
  const ways = defending ? [] : s ? stormWays(s, from) : foe ? fieldWays(inp, from, foe) : [];
  const usable = ways.filter((w) => w.word !== 'barred').sort((a, b) => a.risk - b.risk);
  let o = odds(inp, mine, theirs);
  if (s) o = clamp(defending ? o + 0.18 : o - 0.14 + (usable[0] ? 0.2 * (0.5 - usable[0].risk) : 0), 0.02, 0.98);
  return { title: s ? (defending ? 'They come against your walls' : 'The place before you') : 'What you are up against', lines, ways, best: usable[0]?.id ?? null, odds: o, verdict: verdictOf(o) };
}

/**
 * The order a group gets when the attack goes in by a way. Told to everyone at once, the bows pin them from the front while the
 * rest go round; a group told by itself goes the way it is told.
 */
export function wayOrder(way: AttackWay, group: GroupKey, all: boolean, from: P2, storm: boolean): GroupOrder {
  const end = way.path[way.path.length - 1];
  if (group === 'archers' && (all || storm)) {
    const d = Math.hypot(end.x - from.x, end.z - from.z) || 1, keep = Math.min(d, storm ? 34 : 46);
    if (!storm) return { kind: 'advance', at: { x: end.x + ((from.x - end.x) / d) * keep, z: end.z + ((from.z - end.z) / d) * keep }, then: 'loose' };
  }
  const via = way.path.slice(1).map((p) => ({ ...p }));
  return { kind: 'advance', at: { ...way.path[0] }, ...(via.length ? { via } : {}), then: group === 'archers' ? 'loose' : 'charge' };
}
