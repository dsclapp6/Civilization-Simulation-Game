// CONTRACT (overhaul) — people carried off by raiders, and getting them back. Bandits who raid a place take some of its folk with
// them and sell them to a gaoler in a hostile place nearby, who holds them for ransom until a set day and then sells them on to
// slavers (they are lost). Their people may pay the ransom, bribe the gaoler, hire smugglers, or go there themselves after dark
// and smuggle them out (caught, they are taken in turn). Prisoners of war the military module keeps for the player's House are
// listed and may be smuggled out the same way. Implemented by src/sim/raids (`installRaids`), registered as `sim.services.raids`,
// saved in state.ext['raids'], deterministic (sim.rng streams).
import type { HouseId, PersonId } from '../state';

export interface Result { ok: boolean; reason?: string; message?: string }

/** One person held, as the screens and the journal see them. */
export interface TakenView {
  person: PersonId;
  name: string;
  /** 'raid': carried off by raiders and held for ransom by this module; 'war': a prisoner of war the military module keeps. */
  kind: 'raid' | 'war';
  /** Where they were taken from, where they are held now and in which building (-1: none to hold them in). */
  from: number;
  held: number;
  building: number;
  /** "the gaol of Dromore". */
  place: string;
  /** Absolute day taken; the absolute day they are sold off (Infinity for prisoners of war). */
  since: number;
  sellDay: number;
  ransom: number;
  /** Men watching them, and how wary the gaol is after a failed attempt (0..1). */
  guards: number;
  alarm: number;
  /** "Black Wat's band", "House Avenel". */
  band: string;
  /** Smugglers hired and on their way: the absolute day they try, what they were paid, their chance. */
  hired: { day: number; paid: number; chance: number } | null;
  /** One of the player's own: their household, their House, or a place they hold. */
  mine: boolean;
}

/** What a way of freeing someone costs and how likely it is to work, now. */
export interface FreeOffer { ok: boolean; reason?: string; cost: number; chance: number; days?: number }

export interface RaidsApi {
  /** Everyone held: of the player's (mine) and of other folk when `all`. */
  taken(all?: boolean): readonly TakenView[];
  takenOf(person: PersonId): TakenView | null;
  /** Where the person is held (for the schedule: the cell door), or null. */
  heldAt(person: PersonId): { settlement: number; building: number } | null;
  /** Pay the ransom from the payer's purse and their household's: they walk home. */
  payRansom(payer: PersonId, person: PersonId): Result;
  ransomOffer(payer: PersonId, person: PersonId): FreeOffer;
  /** Send smugglers: paid now, they try on `days` and the news comes back. */
  hireSmugglers(payer: PersonId, person: PersonId): Result;
  hireOffer(payer: PersonId, person: PersonId): FreeOffer;
  /** In person at the place: bribe the gaoler (any hour) or smuggle them out (after dark; the mini-game's hand counts). */
  bribeOffer(actor: PersonId, person: PersonId): FreeOffer;
  smuggleOffer(actor: PersonId, person: PersonId): FreeOffer;
  version(): number;
  /** Raiders carry off up to `count` folk of a settlement (the bandits' raid calls it). Returns who was taken. */
  carryOff?(settlement: number, count: number, band?: string): PersonId[];
}

/** What `installRaids` returns: the API plus what tests and tools need. */
export interface RaidsRuntime extends RaidsApi {
  /** Raiders carry off up to `count` folk of a settlement (the bandits' raid calls it; tests and tools too). Returns who was taken. */
  carryOff(settlement: number, count: number, band?: string): PersonId[];
  /** Runs the day's business now (ransoms, smugglers, sell-offs): tests. */
  daily(): void;
  dispose(): void;
}

/** The saved record of one person carried off. */
export interface TakenRec {
  p: PersonId;
  /** Taken from (settlement), their household then. */
  from: number;
  hh: number;
  /** Held at (settlement, building id or -1). */
  at: number;
  b: number;
  since: number;
  sell: number;
  ransom: number;
  guards: number;
  alarm: number;
  band: string;
  /** Smugglers hired: day they try, pence paid, chance. */
  hire?: [number, number, number];
  /** Warned that the sale is near. */
  warned?: boolean;
  /** The House of the place they were taken from (whose lord may care). */
  house: HouseId;
}

export interface RaidsData {
  v: number;
  taken: TakenRec[];
  /** Hired smugglers sent after prisoners of war (the military keeps the record): person → [day, paid, chance]. */
  warHire: Array<[PersonId, number, number, number]>;
  stats: { taken: number; ransomed: number; smuggled: number; bribed: number; sold: number; caught: number };
}
