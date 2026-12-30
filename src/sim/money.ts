// Money (docs/HERO.md §Coins): what everyone sees and pays is coins, one plain kind of them: bread is about 3, water 2, meat 10.
// The realm's books are kept in pence (a labourer's day is about two); a penny is eight coins, which divides exactly.
export const PENCE_PER_SHILLING = 12;
export const PENCE_PER_POUND = 240;
export const COINS_PER_PENNY = 8;

/** So many coins, in the pence of the books; and the other way (whole coins). */
export function penceOf(coins: number): number { return coins / COINS_PER_PENNY; }
export function coinsOf(pence: number): number { return Math.round(pence * COINS_PER_PENNY); }

/** "3 coins", "1 coin", "1,480 coins"; negative amounts get a minus sign. */
export function formatMoney(pence: number): string {
  const n = Math.abs(coinsOf(pence));
  const big = n >= 1_000_000 ? `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace(/\.0$/, '')} million` : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${pence < 0 && n > 0 ? '−' : ''}${big} coin${n === 1 ? '' : 's'}`;
}
