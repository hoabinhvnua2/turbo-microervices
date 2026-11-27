/**
 * M-4: Liquidity gate used by the backtest harness so its universe matches live.
 *
 * Live scoring filters coins below `thresholds.minQuoteVol` (see
 * DEFAULT_MODEL_CONFIG). The backtest previously scored EVERY coin with enough
 * history, including illiquid micro-caps, which inflates precision@10 / lift
 * (an edge that does not exist in production). Applying the same quote-volume
 * gate as-of day D keeps the backtest universe == live universe.
 *
 * Pure function — no Nest/Prisma — so it is unit-testable in isolation.
 *
 * @param quoteVol    Quote-asset (USDT) volume for the coin AS-OF day D. NaN /
 *                    undefined (missing data) → treated as failing the gate.
 * @param minQuoteVol Minimum quote volume threshold (USD).
 * @returns true if the coin is liquid enough to be in the scoring universe.
 */
export function passesLiquidityFilter(quoteVol: number | undefined, minQuoteVol: number): boolean {
  if (quoteVol === undefined || !Number.isFinite(quoteVol)) return false;
  return quoteVol >= minQuoteVol;
}
