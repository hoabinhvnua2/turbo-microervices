import { describe, it, expect } from 'vitest';
import { normalizeOne, normalizeCoin, normalizeUniverse } from '../normalizer.js';
import type { RawFeatures } from '../types.js';

// ─── normalizeOne ─────────────────────────────────────────────────────────────
describe('normalizeOne', () => {
  it('kết quả trong [0, 1]', () => {
    const history = Array.from({ length: 20 }, (_, i) => i);
    const population = Array.from({ length: 50 }, (_, i) => i);
    const v = normalizeOne(25, history, population);
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThanOrEqual(1);
  });
  it('cold-start (history rỗng) → dựa hoàn toàn vào cross-sectional', () => {
    // history rỗng → zscore = 0 → sigmoid(0) = 0.5
    // value = max population → percentileRank = 1.0
    // result ≈ 0.5 * 0.5 + 0.5 * 1.0 = 0.75
    const v = normalizeOne(100, [], [10, 50, 100]);
    expect(v).toBeCloseTo(0.75, 1);
  });
  it('population rỗng → dựa hoàn toàn vào z-score', () => {
    const history = Array.from({ length: 20 }, () => 10);
    // value = 10, mean=10, std=0 → zscore=0 → sigmoid(0)=0.5
    // population rỗng → percentileRank = 0.5
    // result = 0.5 * 0.5 + 0.5 * 0.5 = 0.5
    const v = normalizeOne(10, history, []);
    expect(v).toBeCloseTo(0.5, 1);
  });
});

// ─── normalizeCoin ────────────────────────────────────────────────────────────
describe('normalizeCoin', () => {
  const raw: RawFeatures = { rsVsBtc: 0.05, volSurge: 1.5, oiAccel: 0.2 };
  const histories = {
    rsVsBtc: Array.from({ length: 20 }, () => 0.01),
    volSurge: Array.from({ length: 20 }, () => 1.0),
    oiAccel: Array.from({ length: 20 }, () => 0.1),
  };
  const populations = {
    rsVsBtc: [-0.05, 0, 0.01, 0.02, 0.05, 0.08],
    volSurge: [0.5, 0.8, 1.0, 1.2, 1.5, 2.0],
    oiAccel: [-0.1, 0, 0.1, 0.2, 0.3],
  };

  it('trả về feature đã normalize (0..1) cho từng feature', () => {
    const result = normalizeCoin(raw, histories, populations);
    for (const [, v] of Object.entries(result)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it('feature NaN bị bỏ qua, không xuất hiện trong kết quả', () => {
    const withNaN: RawFeatures = { rsVsBtc: NaN, volSurge: 1.0 };
    const result = normalizeCoin(withNaN, histories, populations);
    expect(result.rsVsBtc).toBeUndefined();
    expect(result.volSurge).toBeDefined();
  });

  it('mọi feature raw undefined → kết quả rỗng', () => {
    const result = normalizeCoin({}, {}, {});
    expect(Object.keys(result)).toHaveLength(0);
  });
});

// ─── normalizeUniverse (barrier) ──────────────────────────────────────────────
describe('normalizeUniverse', () => {
  const makeRaw = (rs: number, vol: number): RawFeatures => ({ rsVsBtc: rs, volSurge: vol });

  const universe = new Map<string, RawFeatures>([
    ['NEAR', makeRaw(0.1, 2.0)],
    ['ZEC', makeRaw(0.05, 1.5)],
    ['SOL', makeRaw(-0.02, 0.8)],
  ]);

  const histories = new Map([
    [
      'NEAR',
      {
        rsVsBtc: Array.from({ length: 20 }, () => 0.02),
        volSurge: Array.from({ length: 20 }, () => 1.0),
      },
    ],
    [
      'ZEC',
      {
        rsVsBtc: Array.from({ length: 20 }, () => 0.01),
        volSurge: Array.from({ length: 20 }, () => 1.0),
      },
    ],
    [
      'SOL',
      {
        rsVsBtc: Array.from({ length: 20 }, () => 0.0),
        volSurge: Array.from({ length: 20 }, () => 1.0),
      },
    ],
  ]);

  it('trả đúng số coin', () => {
    const result = normalizeUniverse(universe, histories);
    expect(result.size).toBe(3);
  });

  it('mỗi coin có feature trong [0..1]', () => {
    const result = normalizeUniverse(universe, histories);
    for (const [, feats] of result) {
      for (const [, v] of Object.entries(feats)) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });

  it('coin RS cao nhất (NEAR) → percentile rsVsBtc cao hơn coin RS thấp nhất (SOL)', () => {
    const result = normalizeUniverse(universe, histories);
    const nearRs = result.get('NEAR')?.rsVsBtc ?? 0;
    const solRs = result.get('SOL')?.rsVsBtc ?? 1;
    expect(nearRs).toBeGreaterThan(solRs);
  });

  it('universe rỗng → Map rỗng', () => {
    const result = normalizeUniverse(new Map(), new Map());
    expect(result.size).toBe(0);
  });

  it('no-look-ahead: histories chỉ chứa t<=D (caller đảm bảo)', () => {
    // Test kiến trúc: normalizeCoin KHÔNG tự query future data
    // Chứng minh bằng cách truyền history ngắn (cold-start) → vẫn cho kết quả
    const shortHistories = new Map([
      ['NEAR', { rsVsBtc: [0.01, 0.02], volSurge: [1.0, 1.1] }], // chưa đủ 5 obs
    ]);
    const singleUniverse = new Map([['NEAR', makeRaw(0.1, 2.0)]]);
    const result = normalizeUniverse(singleUniverse, shortHistories);
    // Không throw; cold-start → zscore=0, chỉ dựa cross-sectional
    expect(result.get('NEAR')).toBeDefined();
  });
});
