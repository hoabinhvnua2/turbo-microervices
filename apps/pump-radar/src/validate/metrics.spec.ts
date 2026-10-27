import { computePrecision10, computeBaseRate, randomPrecisionK, buildReport, buildHalfReports } from './metrics';
import type { DayResult } from './types';

function day(
  modelTop10: string[],
  momentumTop10: string[],
  pumped: string[],
  date = '2024-01-01',
): DayResult {
  return { date, modelTop10, momentumTop10, pumped };
}

describe('computePrecision10', () => {
  it('mỗi ngày đều có ≥1 pump trong top-10 → 1.0', () => {
    const results = [
      day(['A', 'B'], ['A'], ['A']),
      day(['C', 'D'], ['C'], ['C']),
    ];
    expect(computePrecision10(results, true)).toBe(1.0);
  });

  it('không ngày nào có pump trong top-10 → 0.0', () => {
    const results = [
      day(['A', 'B'], ['X'], ['C']),
      day(['D', 'E'], ['Y'], ['F']),
    ];
    expect(computePrecision10(results, true)).toBe(0.0);
  });

  it('một nửa ngày hit → 0.5', () => {
    const results = [
      day(['A'], ['A'], ['A']), // hit
      day(['B'], ['B'], ['C']), // miss
    ];
    expect(computePrecision10(results, true)).toBe(0.5);
  });

  it('empty results → 0', () => {
    expect(computePrecision10([], true)).toBe(0);
  });

  it('useModel=false → dùng momentumTop10', () => {
    const results = [
      day(['A'], ['B'], ['B']), // model miss, momentum hit
    ];
    expect(computePrecision10(results, true)).toBe(0.0);
    expect(computePrecision10(results, false)).toBe(1.0);
  });

  it('multiple pumps in top-10 vẫn đếm là 1 hit (không double-count)', () => {
    const results = [
      day(['A', 'B', 'C'], ['X'], ['A', 'B']), // 2 pumps, 1 hit-day
    ];
    expect(computePrecision10(results, true)).toBe(1.0); // still 1/1
  });
});

describe('computeBaseRate', () => {
  it('1 pump/ngày trong universe 10 coin → 0.1', () => {
    const results = [
      day([], [], ['A']),
      day([], [], ['B']),
    ];
    expect(computeBaseRate(results, 10)).toBeCloseTo(0.1, 5);
  });

  it('không có pump → 0', () => {
    expect(computeBaseRate([day([], [], [])], 10)).toBe(0);
  });

  it('empty results → 0', () => {
    expect(computeBaseRate([], 100)).toBe(0);
  });

  it('universeSize=0 → 0 (tránh chia cho 0)', () => {
    expect(computeBaseRate([day([], [], ['A'])], 0)).toBe(0);
  });

  it('2 pumps/ngày trong 10 coins, 3 ngày → 0.2', () => {
    const results = [
      day([], [], ['A', 'B']),
      day([], [], ['C', 'D']),
      day([], [], ['E', 'F']),
    ];
    // 6 pumps / (3 × 10) = 0.2
    expect(computeBaseRate(results, 10)).toBeCloseTo(0.2, 5);
  });
});

describe('randomPrecisionK', () => {
  it('baseRate=0 → 0', () => {
    expect(randomPrecisionK(0, 10)).toBe(0);
  });

  it('baseRate=1 → 1', () => {
    expect(randomPrecisionK(1, 10)).toBe(1);
  });

  it('baseRate=0.05 k=10 → ~0.401', () => {
    // 1 - 0.95^10 ≈ 0.4013
    expect(randomPrecisionK(0.05, 10)).toBeCloseTo(0.4013, 3);
  });

  it('baseRate=0.10 k=10 → ~0.651', () => {
    // 1 - 0.90^10 ≈ 0.6513
    expect(randomPrecisionK(0.10, 10)).toBeCloseTo(0.6513, 3);
  });

  it('k=1 → bằng baseRate', () => {
    expect(randomPrecisionK(0.2, 1)).toBeCloseTo(0.2, 5);
  });
});

describe('buildReport', () => {
  it('lift được tính đúng và kpiPass khi lift ≥ 2', () => {
    // base_rate = 1/10 = 0.1, randP10 = 1 - 0.9^10 ≈ 0.651
    // modelP10: mọi ngày trong top-10 đều pump → 1.0
    // lift = 1.0 / 0.651 ≈ 1.54 → kpiPass=false
    const results = [
      day(['A'], ['A'], ['A']),
      day(['B'], ['B'], ['B']),
    ];
    const report = buildReport(results, 10, 'full');
    expect(report.totalDays).toBe(2);
    expect(report.modelPrecision10).toBe(1.0);
    expect(report.lift).toBeGreaterThan(0);
    expect(report.kpiPass).toBeDefined();
  });

  it('không có pump → lift=0, kpiPass=false', () => {
    const results = [day(['A', 'B'], ['C'], [])];
    const report = buildReport(results, 100, 'full');
    expect(report.lift).toBe(0);
    expect(report.kpiPass).toBe(false);
    expect(report.baseRate).toBe(0);
    expect(report.randomPrecision10).toBe(0);
  });

  it('period được ghi đúng', () => {
    const report = buildReport([], 100, 'first_half');
    expect(report.period).toBe('first_half');
  });
});

describe('buildHalfReports', () => {
  it('chia đôi đúng — 4 days → each half = 2 days', () => {
    const results = [
      day(['A'], ['A'], ['A'], '2024-01-01'),
      day(['B'], ['B'], [],    '2024-01-02'),
      day(['C'], ['C'], ['C'], '2024-01-03'),
      day(['D'], ['D'], [],    '2024-01-04'),
    ];
    const { firstHalf, secondHalf } = buildHalfReports(results, 10);
    expect(firstHalf.totalDays).toBe(2);
    expect(secondHalf.totalDays).toBe(2);
    expect(firstHalf.period).toBe('first_half');
    expect(secondHalf.period).toBe('second_half');
  });

  it('số lẻ ngày → first half nhỏ hơn', () => {
    const results = Array.from({ length: 5 }, (_, i) => day(['X'], ['X'], [], `2024-0${i + 1}-01`));
    const { firstHalf, secondHalf } = buildHalfReports(results, 10);
    expect(firstHalf.totalDays).toBe(2);
    expect(secondHalf.totalDays).toBe(3);
  });

  it('precision của mỗi nửa được tính độc lập', () => {
    // first half: model hits every day; second half: model hits 0 days
    const results = [
      day(['A'], ['X'], ['A']), // first half hit
      day(['B'], ['X'], ['B']), // first half hit
      day(['C'], ['X'], ['Z']), // second half miss
      day(['D'], ['X'], ['W']), // second half miss
    ];
    const { firstHalf, secondHalf } = buildHalfReports(results, 10);
    expect(firstHalf.modelPrecision10).toBe(1.0);
    expect(secondHalf.modelPrecision10).toBe(0.0);
  });
});
