// Treaties a hero signs with other places (docs/HERO.md §Treaties). At the hall of a place that is not his lord's he can ask for
// three things, one after the other: safe conduct (its watch lets him be), trade (its market pays him a share of the tolls), and
// sworn aid (it pays him a captain's fee to come when it is attacked, and lets two more of its men take his pay). Each asks for a
// gift and for a better name there than the one before. They pay every day into his purse, so a man with friends can keep knights
// and archers. War between their lord and his stops the pay; harm done there tears the treaty up.
import type { HeroCore } from './campaign';
import { RENT } from './campaign';
import type { Treaty, TreatyKind } from './types';
import { formatMoney } from '../money';
import { reliefTask } from './missions';

/** Chance a day that a place he is sworn to is attacked, and sends for him. */
export const CALL_CHANCE = 0.06;

export const RUNGS: readonly TreatyKind[] = ['passage', 'trade', 'aid'];
export const TREATY_NAME: Record<TreatyKind, string> = { passage: 'Safe conduct', trade: 'A treaty of trade', aid: 'Sworn aid' };
/** Per resident a day, against the rent of a place of his own (RENT). */
const SHARE: Record<TreatyKind, number> = { passage: 0.15, trade: 0.6, aid: 1 };
const TERMS: Record<TreatyKind, { standing: number; level: number; days: number; gift: number }> = {
  passage: { standing: -20, level: 1, days: 0, gift: 8 },
  trade: { standing: 5, level: 3, days: 1, gift: 24 },
  aid: { standing: 25, level: 8, days: 4, gift: 60 },
};
/** A place that hates him this much tears it up. */
export const TORN_BELOW = -30;
/** Each place sworn to aid lets this many more of its men take his pay. */
export const AID_MEN = 2;
/** What the seal does for his name there. */
const GOODWILL: Record<TreatyKind, number> = { passage: 8, trade: 10, aid: 12 };

const people = (H: HeroCore, sid: number): number => H.sim.state.residentsOf(sid).length;
const standingAt = (H: HeroCore, sid: number): number => H.sim.services.standing?.of(sid) ?? 0;

export function treaties(H: HeroCore): readonly Treaty[] { return H.data()?.treaties ?? []; }
export function treatyWith(H: HeroCore, sid: number): Treaty | undefined { return treaties(H).find((t) => t.sid === sid); }
export function aidCount(H: HeroCore): number { return treaties(H).filter((t) => t.kind === 'aid').length; }

/** Are their lord and his at war? */
export function atOdds(H: HeroCore, sid: number): boolean {
  const theirs = H.foreignHouseOf(sid), d = H.data();
  const mine = H.me()?.house || (d?.liege ? H.sim.state.persons.get(d.liege)?.house ?? 0 : 0);
  if (!theirs || !mine) return false;
  try { return H.sim.services.politics?.stance(mine, theirs) === 'war'; } catch { return false; }
}

/** What the treaty is worth a day (pence). */
export function worth(H: HeroCore, sid: number, kind: TreatyKind): number { return Math.round(Math.max(20, people(H, sid)) * RENT * SHARE[kind] * 100) / 100; }

export function giftFor(H: HeroCore, sid: number, kind: TreatyKind): number {
  return Math.round((TERMS[kind].gift + people(H, sid) * 0.06 * (1 + RUNGS.indexOf(kind))) * (H.me()?.might?.buy ?? 1));
}

/** The next thing he could ask of the place, with what it costs and why not yet; null when there is nothing (more) to ask. */
export function nextTreaty(H: HeroCore, sid: number): { kind: TreatyKind; gift: number; pays: number; why: string | null } | null {
  const d = H.data(), me = H.me(), s = H.sim.world.settlements[sid];
  if (!d || !me || !s || !treatable(H, sid)) return null;
  const have = treatyWith(H, sid);
  const kind = RUNGS[have ? RUNGS.indexOf(have.kind) + 1 : 0];
  if (!kind) return null;
  const t = TERMS[kind], gift = giftFor(H, sid, kind), st = standingAt(H, sid);
  const why = atOdds(H, sid) ? `${s.name}'s lord is at war with yours.`
    : d.level < t.level ? `They will talk of that with a man of level ${t.level}.`
      : st < t.standing ? `They do not think well enough of you in ${s.name} yet: do them some good first.`
        : have && H.day - have.since < t.days ? `Let the ink dry: ask again in ${Math.ceil(t.days - (H.day - have.since))} day${Math.ceil(t.days - (H.day - have.since)) === 1 ? '' : 's'}.`
          : me.money < gift ? `A gift is looked for: ${formatMoney(gift)}.` : null;
  return { kind, gift, pays: worth(H, sid, kind), why };
}

/** Can a treaty be made with this place at all: another's, with people in it, neither his home nor his own. */
export function treatable(H: HeroCore, sid: number): boolean {
  const d = H.data(), s = H.sim.world.settlements[sid];
  return !!d && !!s && sid !== d.home && !(d.held ?? []).includes(sid) && (s.kind === 'village' || s.kind === 'town' || s.kind === 'city' || s.kind === 'hamlet' || s.kind === 'castle');
}

export function sign(H: HeroCore, sid: number): { ok: boolean; reason?: string; message?: string } {
  const n = nextTreaty(H, sid), d = H.data(), me = H.me(), s = H.sim.world.settlements[sid];
  if (!n || !d || !me || !s) return { ok: false, reason: 'There is nothing to be agreed here.' };
  if (n.why) return { ok: false, reason: n.why };
  me.money -= n.gift;
  H.sim.state.touch(me);
  const have = treatyWith(H, sid);
  if (have) { have.kind = n.kind; have.since = H.day; } else (d.treaties ??= []).push({ sid, kind: n.kind, since: H.day, paid: 0 });
  H.sim.services.standing?.change(sid, GOODWILL[n.kind], 'a treaty sealed');
  d.renown += 1 + RUNGS.indexOf(n.kind);
  H.touch();
  const what = n.kind === 'passage' ? `the watch of ${s.name} lets you be` : n.kind === 'trade' ? `the market of ${s.name} pays you a share of its tolls` : `${s.name} pays you a captain's fee, and ${AID_MEN} more of its men may take your pay`;
  return { ok: true, message: `Sealed: ${what}. ${formatMoney(Math.round(n.pays * 7))} a week.` };
}

/** Torn up: harm done there, or he took the place himself. */
export function tear(H: HeroCore, sid: number, why: string): void {
  const d = H.data();
  if (!d?.treaties?.some((t) => t.sid === sid)) return;
  d.treaties = d.treaties.filter((t) => t.sid !== sid);
  H.touch();
  H.notify('loss', `${H.sim.world.settlements[sid]?.name ?? 'The place'} tears up its treaty with you: ${why}.`);
}

/** Every day: the pay, less any place at war with his lord; and what no longer holds is struck out. Returns the pence. */
export function treatyDay(H: HeroCore): number {
  const d = H.data();
  if (!d?.treaties?.length) return 0;
  for (const t of [...d.treaties]) {
    if (!treatable(H, t.sid)) { d.treaties = d.treaties.filter((x) => x !== t); H.touch(); }
    else if (standingAt(H, t.sid) < TORN_BELOW) tear(H, t.sid, 'you are hated there');
  }
  let sum = 0;
  for (const t of d.treaties) {
    if (atOdds(H, t.sid)) continue;
    const w = worth(H, t.sid, t.kind);
    t.paid = Math.round((t.paid + w) * 100) / 100;
    sum += w;
    if (t.kind === 'aid' && H.sim.rng('hero.treaty').chance(CALL_CHANCE)) callOn(H, t.sid);
  }
  return Math.round(sum * 100) / 100;
}

/** The place is attacked, and he is sworn to come (missions.ts plays it). Its riders wait for him; there is no shame in one call at a time. */
export function callOn(H: HeroCore, sid: number): boolean {
  const d = H.data(), s = H.sim.world.settlements[sid];
  if (!d || !s || d.tasks.some((t) => t.state === 'active' && t.what === 'relief')) return false;
  const task = reliefTask(H, 0, s, 0);
  task.id = d.nextTask++;
  d.tasks.push(task);
  H.touch();
  H.notify('quest', `A rider from ${s.name}: they are attacked, and you are sworn to their aid. Ride there before it is lost!`);
  return true;
}

export interface TreatyView { sid: number; name: string; kind: TreatyKind; word: string; pays: number; paid: number; stopped: boolean }
export function treatyView(H: HeroCore): TreatyView[] {
  return treaties(H).map((t) => ({ sid: t.sid, name: H.sim.world.settlements[t.sid]?.name ?? '?', kind: t.kind, word: TREATY_NAME[t.kind], pays: worth(H, t.sid, t.kind), paid: t.paid, stopped: atOdds(H, t.sid) }));
}
