import { computeLabel, maxRunupVsBtc, computeUniverseLabels } from './label';

describe('maxRunupVsBtc', () => {
  it('coin +40% vs BTC +10% → +30% excess', () => {
    const coin = [100, 140]; // +40%
    const btc  = [100, 110]; // +10%
    expect(maxRunupVsBtc(coin, btc, 0, 1)).toBeCloseTo(0.30, 5);
  });

  it('picks max over horizon (day 2 is better than day 1)', () => {
    const coin = [100, 115, 160]; // d1: +15%, d2: +60%
    const btc  = [100, 110, 115]; // d1: +10%, d2: +15%
    // d1 excess: 15-10=5%; d2 excess: 60-15=45%
    expect(maxRunupVsBtc(coin, btc, 0, 2)).toBeCloseTo(0.45, 5);
  });

  it('no future data → -Infinity', () => {
    const coin = [100];
    const btc  = [100];
    expect(maxRunupVsBtc(coin, btc, 0, 14)).toBe(-Infinity);
  });

  it('partial horizon (only 3 future days, requested 14)', () => {
    const coin = [100, 130, 140, 150]; // last index = 3
    const btc  = [100, 100, 100, 100];
    // best excess = max(30%, 40%, 50%) = 50%
    expect(maxRunupVsBtc(coin, btc, 0, 14)).toBeCloseTo(0.50, 5);
  });

  it('BTC pumps more than coin → excess negative', () => {
    const coin = [100, 110]; // +10%
    const btc  = [100, 130]; // +30%
    expect(maxRunupVsBtc(coin, btc, 0, 1)).toBeCloseTo(-0.20, 5);
  });

  it('coinClose=0 → -Infinity (guards division by zero)', () => {
    expect(maxRunupVsBtc([0, 100], [100, 200], 0, 1)).toBe(-Infinity);
  });
});

describe('computeLabel', () => {
  it('excess ≥ 30% → 1', () => {
    const coin = [100, 140]; // +40% vs BTC +5% = 35% excess
    const btc  = [100, 105];
    expect(computeLabel(coin, btc, 0, 0.30, 1)).toBe(1);
  });

  it('excess exactly 30% → 1 (inclusive threshold)', () => {
    const coin = [100, 130]; // +30%, BTC flat
    const btc  = [100, 100];
    expect(computeLabel(coin, btc, 0, 0.30, 1)).toBe(1);
  });

  it('excess < 30% → 0', () => {
    const coin = [100, 125]; // +25%, BTC flat
    const btc  = [100, 100];
    expect(computeLabel(coin, btc, 0, 0.30, 1)).toBe(0);
  });

  it('no future data → 0', () => {
    expect(computeLabel([100], [100], 0, 0.30, 14)).toBe(0);
  });

  it('pump only on day 14 → caught by horizon', () => {
    const coin = [100, ...Array<number>(13).fill(100), 135]; // pumps day 14
    const btc  = [100, ...Array<number>(13).fill(100), 100];
    expect(computeLabel(coin, btc, 0, 0.30, 14)).toBe(1);
  });

  it('pump on day 15 is outside horizon → 0', () => {
    // only 14-day horizon, pump on day 15 not counted
    const coin = [100, ...Array<number>(14).fill(100), 135];
    const btc  = [100, ...Array<number>(14).fill(100), 100];
    expect(computeLabel(coin, btc, 0, 0.30, 14)).toBe(0);
  });

  it('BTC also pumps 30% → excess=0 → label=0', () => {
    const coin = [100, 130]; // +30%
    const btc  = [100, 130]; // +30% — same as coin
    expect(computeLabel(coin, btc, 0, 0.30, 1)).toBe(0);
  });

  it('uses index i correctly (not always index 0)', () => {
    const coin = [80, 100, 135]; // at i=1: close=100, future close=135 → +35%
    const btc  = [90, 100, 100]; // BTC flat
    expect(computeLabel(coin, btc, 1, 0.30, 1)).toBe(1); // 35% excess ≥ 30%
    expect(computeLabel(coin, btc, 0, 0.30, 1)).toBe(0); // only 25% excess at i=0
  });
});

describe('computeUniverseLabels', () => {
  it('returns map of symbol → label', () => {
    const coins = [
      { symbol: 'NEAR', coinCloses: [100, 140], btcCloses: [100, 100] },
      { symbol: 'ZEC',  coinCloses: [100, 110], btcCloses: [100, 100] },
    ];
    const labels = computeUniverseLabels(coins, 0, 0.30, 1);
    expect(labels['NEAR']).toBe(1); // +40% excess
    expect(labels['ZEC']).toBe(0);  // +10% excess only
  });

  it('empty coins array → empty object', () => {
    expect(computeUniverseLabels([], 0)).toEqual({});
  });
});
