import { normalizeFeature } from './indicators.js';
import type { FeatureName, NormalizedFeatures, RawFeatures } from './types.js';

/**
 * Normalize một feature về [0..1] dùng z-score vs lịch sử coin + cross-sectional rank.
 * POINT-IN-TIME: history chỉ chứa dữ liệu t <= D (caller đảm bảo).
 */
export function normalizeOne(
  value: number,
  history: number[],   // lịch sử của chính coin, tối đa ~90 obs
  population: number[], // tất cả coin trong universe cùng ngày D
): number {
  return normalizeFeature(value, history, population);
}

/**
 * Chuẩn hóa bộ feature của 1 coin.
 * @param rawFeatures   - giá trị thô của coin
 * @param histories     - lịch sử từng feature của coin (per-feature, t <= D)
 * @param populations   - tất cả giá trị cùng feature, cùng ngày, toàn universe
 * @returns NormalizedFeatures (0..1 mỗi feature), missing → undefined
 */
export function normalizeCoin(
  rawFeatures: RawFeatures,
  histories: Partial<Record<FeatureName, number[]>>,
  populations: Partial<Record<FeatureName, number[]>>,
): NormalizedFeatures {
  const result: NormalizedFeatures = {};
  for (const [name, value] of Object.entries(rawFeatures) as [FeatureName, number][]) {
    if (!isFinite(value)) continue;
    const hist = histories[name] ?? [];
    const pop = populations[name] ?? [];
    result[name] = normalizeOne(value, hist, pop);
  }
  return result;
}

/**
 * Cross-sectional barrier: nhận raw features của toàn universe 1 ngày →
 * trả NormalizedFeatures cho mỗi coin.
 *
 * Đây là bước cần ĐỦ TẤT CẢ coin trước khi chạy (barrier trong pipeline).
 *
 * @param universe - Map symbol → RawFeatures
 * @param histories - Map symbol → Map featureName → lịch sử t<=D
 */
export function normalizeUniverse(
  universe: Map<string, RawFeatures>,
  histories: Map<string, Partial<Record<FeatureName, number[]>>>,
): Map<string, NormalizedFeatures> {
  // Bước 1: thu thập population per feature từ toàn universe
  const populations: Partial<Record<FeatureName, number[]>> = {};
  for (const [, raw] of universe) {
    for (const [name, value] of Object.entries(raw) as [FeatureName, number][]) {
      if (!isFinite(value)) continue;
      (populations[name] ??= []).push(value);
    }
  }

  // Bước 2: normalize từng coin
  const result = new Map<string, NormalizedFeatures>();
  for (const [symbol, raw] of universe) {
    const hist = histories.get(symbol) ?? {};
    result.set(symbol, normalizeCoin(raw, hist, populations));
  }
  return result;
}
