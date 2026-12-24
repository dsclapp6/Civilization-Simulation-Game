// The rest of both hosts (docs/WAR.md §Fresh men). A storm is fought by some sixty men a side at a time: as many as a gate, a ditch and four
// ladders have room for, and as many as can be seen. The others are not gone: they stand in the camp behind, or in the yard and the hall
// within, and come up file by file as men fall, until there is nobody left behind those who fight. So a castle with two hundred in it has to
// be fought for two hundred men deep. The place is not taken while fresh men are still to come (hold.ts counts them), and courage counts
// them too: a line that is thinned with a hundred behind it does not lose heart like one that is alone.
import type { PersonId } from '../sim/state';
import type { Arena, Fight } from './arena';

/** Men in a file; how many must have fallen before one comes; seconds between two, and when a side is all but swept away. */
export const FILE = 8, ROOM = 5, BEAT = 7, HASTE = 3;
/** Those who storm a place come on in a body, not in driblets: so many times a file. */
const BODY = 1.75;
/** Below this share of what it had on the field a side sends more, and sooner. */
const THIN = 0.45;
/** Seconds a storm may go on longer for each man who stands behind it. */
export const LONGER = 2.4, LONGEST = 1300;

export interface FreshMen {
  /** Who still waits, by side; how many of a side fight at once; seconds to its next file. */
  waiting: PersonId[][];
  cap: number[];
  t: number[];
  /** Who has come in (the battle's own record: sim/military/battle.ts). */
  fielded?(person: PersonId, side: number): void;
  told: boolean[];
}

export function freshMen(fight: Fight, reserves: readonly (readonly PersonId[])[], fielded?: FreshMen['fielded']): FreshMen {
  return {
    waiting: fight.sides.map((_, i) => [...(reserves[i] ?? [])]), cap: fight.sides.map((s) => s.members.length), t: fight.sides.map((_, i) => BEAT + i * 2),
    fielded, told: fight.sides.map(() => false),
  };
}

export function waitingOf(fight: Fight, side: number): number { return fight.fresh?.waiting[side]?.length ?? 0; }

/** Every look at the fight (0.4 s): where a side has room, its next file comes up. */
export function feed(a: Arena, fight: Fight, span: number): void {
  const F = fight.fresh, scene = fight.scene;
  if (!F || !scene) return;
  for (let si = 0; si < fight.sides.length; si++) {
    F.t[si] -= span;
    const w = F.waiting[si];
    if (!w.length || F.t[si] > 0) continue;
    const up = fight.sides[si].members.filter((m) => m.active && !m.gone).length;
    const room = F.cap[si] - up, thin = up < F.cap[si] * THIN;
    const many = scene.attackerSide === si ? BODY : 1;
    if (room < Math.min(Math.round(ROOM * many), w.length)) continue;
    const n = Math.min(w.length, room, Math.round(FILE * many * (thin ? 1.5 : 1)));
    const from = scene.comesFrom(si);
    let k = 0;
    for (const id of w.splice(0, n)) {
      if (!a.join(id, fight.id, si)) continue;
      const f = a.fighterOf(id);
      if (f) scene.receive(f, from, k++);
      F.fielded?.(id, si);
    }
    F.t[si] = thin ? HASTE : BEAT;
    if (k) { fight.quiet = 0; tell(a, fight, si, w.length); }
  }
}

function tell(a: Arena, fight: Fight, side: number, left: number): void {
  const F = fight.fresh!, me = a.player;
  if (!me || me.fight !== fight.id) return;
  const mine = me.side === side, storming = fight.scene!.attackerSide === side;
  if (left === 0) { a.env.notify(mine ? 'warn' : 'info', mine ? 'Those are the last of our men: nobody stands behind them now.' : 'Those are the last of theirs: nobody is left behind them.', me.personId); return; }
  if (F.told[side]) return;
  F.told[side] = true;
  a.env.notify('info', mine ? (storming ? `Fresh men come up from the camp, and ${left} more stand behind them.` : `Fresh men run out to the walls, and ${left} more behind them.`)
    : (storming ? `More of them come on: ${left} still stand behind.` : `Fresh men come out to the walls: ${left} still within.`), me.personId);
}
