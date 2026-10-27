/**
 * Metrics thuần cho validation gate — không I/O.
 * precision@10: tỷ lệ ngày có ≥1 trong top-10 coin pump.
 * lift: precision@10_model / precision@10_random.
 * KPI: lift ≥ 2.0.
 */

import type { DayResult, PrecisionReport } from './types';

/**
 * Proportion of days where ≥1 top-10 coin pumped.
 * @param useModel true → dùng modelTop10; false → dùng momentumTop10
 */
export function computePrecision10(results: DayResult[], useModel = true): number {
  if (results.length === 0) return 0;
  let hits = 0;
  for (const r of results) {
    const top10 = useModel ? r.modelTop10 : r.momentumTop10;
    const pumped = new Set(r.pumped);
    if (top10.some((s) => pumped.has(s))) hits++;
  }
  return hits / results.length;
}

/**
 * Mean fraction of universe coins pumping per day.
 * base_rate = total_pumps / (days × universeSize)
 */
export function computeBaseRate(results: DayResult[], universeSize: number): number {
  if (results.length === 0 || universeSize === 0) return 0;
  const totalPumps = results.reduce((s, r) => s + r.pumped.length, 0);
  return totalPumps / (results.length * universeSize);
}

/**
 * Expected precision@k nếu chọn ngẫu nhiên (không có model).
 * P(≥1 pumped in k) = 1 - (1 - baseRate)^k
 */
export function randomPrecisionK(baseRate: number, k = 10): number {
  if (baseRate <= 0) return 0;
  if (baseRate >= 1) return 1;
  return 1 - Math.pow(1 - baseRate, k);
}

/** Build full report cho một slice kết quả. */
export function buildReport(
  results: DayResult[],
  universeSize: number,
  period: PrecisionReport['period'],
): PrecisionReport {
  const baseRate = computeBaseRate(results, universeSize);
  const randP10 = randomPrecisionK(baseRate, 10);
  const modelP10 = computePrecision10(results, true);
  const momentumP10 = computePrecision10(results, false);
  const lift = randP10 > 0 ? modelP10 / randP10 : 0;

  return {
    period,
    totalDays: results.length,
    universeSize,
    baseRate,
    randomPrecision10: randP10,
    modelPrecision10: modelP10,
    momentumPrecision10: momentumP10,
    lift,
    kpiPass: lift >= 2.0,
  };
}

/** Chia kết quả làm 2 nửa thời gian (chống data-snooping). */
export function buildHalfReports(
  results: DayResult[],
  universeSize: number,
): { firstHalf: PrecisionReport; secondHalf: PrecisionReport } {
  const mid = Math.floor(results.length / 2);
  return {
    firstHalf: buildReport(results.slice(0, mid), universeSize, 'first_half'),
    secondHalf: buildReport(results.slice(mid), universeSize, 'second_half'),
  };
}
