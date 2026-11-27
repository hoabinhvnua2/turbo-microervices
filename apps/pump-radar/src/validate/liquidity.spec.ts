import { passesLiquidityFilter } from './liquidity';

const MIN = 2_000_000; // DEFAULT_MODEL_CONFIG.thresholds.minQuoteVol

describe('passesLiquidityFilter (M-4)', () => {
  it('passes when quoteVol >= minQuoteVol', () => {
    expect(passesLiquidityFilter(2_000_000, MIN)).toBe(true);
    expect(passesLiquidityFilter(5_000_000, MIN)).toBe(true);
  });

  it('fails when quoteVol < minQuoteVol (micro-cap excluded)', () => {
    expect(passesLiquidityFilter(1_999_999, MIN)).toBe(false);
    expect(passesLiquidityFilter(0, MIN)).toBe(false);
  });

  it('fails on missing/NaN quoteVol (no data → not in universe)', () => {
    expect(passesLiquidityFilter(undefined, MIN)).toBe(false);
    expect(passesLiquidityFilter(NaN, MIN)).toBe(false);
  });

  it('matches live universe: same threshold admits/excludes the same coins', () => {
    const coins = [
      { symbol: 'LIQUID', quoteVol: 10_000_000 },
      { symbol: 'MICRO', quoteVol: 500_000 },
      { symbol: 'EDGE', quoteVol: MIN }, // exactly at threshold → included
    ];
    const admitted = coins
      .filter((c) => passesLiquidityFilter(c.quoteVol, MIN))
      .map((c) => c.symbol);
    expect(admitted).toEqual(['LIQUID', 'EDGE']);
  });
});
