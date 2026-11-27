import { sigmoid } from './indicators.js';
import {
  DEFAULT_MODEL_CONFIG,
  FEATURE_GROUP,
  LOW_CONFIDENCE_WEIGHT,
  type FeatureConfidences,
  type FeatureGroup,
  type FeatureName,
  type ModelConfig,
  type NormalizedFeatures,
  type PumpScoreResult,
  type ReasonItem,
  type SubScores,
} from './types.js';

/** Trọng số theo confidence: feature 'low' ảnh hưởng ít hơn ('high' mặc định). */
function confidenceWeight(name: FeatureName, confidences?: FeatureConfidences): number {
  return confidences?.[name] === 'low' ? LOW_CONFIDENCE_WEIGHT : 1;
}

/**
 * Precompute nhóm-có-trọng-số → danh sách feature (dựng 1 lần ở module-load).
 * Tránh quét toàn bộ FEATURE_GROUP (21 feature × 5 nhóm = 105 vòng) MỖI coin.
 */
const GROUP_FEATURES: Record<WeightedGroup, FeatureName[]> = (() => {
  const m: Record<WeightedGroup, FeatureName[]> = {
    technical: [],
    derivatives: [],
    onchain: [],
    narrative: [],
    fundamental: [],
  };
  for (const [name, grp] of Object.entries(FEATURE_GROUP) as [FeatureName, FeatureGroup][]) {
    m[weightedGroupOf(grp)].push(name);
  }
  return m;
})();

/** 5 nhóm có trọng số (khớp SubScores + ModelWeights + Score DB). */
type WeightedGroup = keyof ModelConfig['weights']; // technical|derivatives|onchain|narrative|fundamental

/**
 * Nhóm feature → nhóm có trọng số. 'social' được gộp vào 'narrative'
 * (narrativeScore = narrative + social, khớp comment SubScores + Score.narrativeScore).
 */
function weightedGroupOf(grp: FeatureGroup): WeightedGroup {
  return grp === 'social' ? 'narrative' : grp;
}

/**
 * Tính sub-score (0..100) cho một nhóm có trọng số từ normalized features.
 * `count`      = số feature thật có mặt (dùng để re-normalize + đo confluence).
 * `confWeight` = trung bình trọng số confidence của các feature có mặt
 *                (1.0 nếu toàn 'high', 0.5 nếu toàn 'low', ở giữa khi lẫn lộn).
 *
 * Confidence tác động 2 lớp:
 *   1) Trong nhóm: feature 'low' kéo sub-score ít hơn (weighted average theo confidence).
 *   2) Liên nhóm: nhóm toàn 'low' đóng góp ít hơn vào rawScore (xem computePumpScore).
 */
function groupScore(
  features: NormalizedFeatures,
  group: WeightedGroup,
  confidences?: FeatureConfidences,
): { score: number; count: number; confWeight: number } {
  let acc = 0;
  let wsum = 0;
  let count = 0;
  for (const name of GROUP_FEATURES[group]) {
    const v = features[name];
    if (v === undefined || !isFinite(v)) continue;
    const w = confidenceWeight(name, confidences);
    acc += v * w;
    wsum += w;
    count += 1;
  }
  if (count === 0) return { score: 50, count: 0, confWeight: 1 }; // neutral nếu thiếu data
  return { score: (acc / wsum) * 100, count, confWeight: wsum / count };
}

/**
 * Tính PumpScore từ normalized features + regimeFactor.
 *
 * Công thức (re-normalize theo nhóm CÓ data — nhóm thiếu KHÔNG kéo về 50):
 *   rawScore = Σ(weight_i × subScore_i) / Σ(weight_i)   với i ∈ nhóm có ≥1 feature
 *   pumpScore = rawScore × regimeFactor
 * Nhờ vậy một coin chỉ mạnh ở technical không bị pha loãng bởi các nhóm trống.
 *
 * Confidence = 'low' nếu < 2 nhóm có data thật (cold-start / nguồn thiếu).
 */
export function computePumpScore(
  normalizedFeatures: NormalizedFeatures,
  regimeFactor: number,
  config: ModelConfig = DEFAULT_MODEL_CONFIG,
  confidences?: FeatureConfidences,
): PumpScoreResult {
  const { weights } = config;

  const tech = groupScore(normalizedFeatures, 'technical', confidences);
  const deriv = groupScore(normalizedFeatures, 'derivatives', confidences);
  const onchain = groupScore(normalizedFeatures, 'onchain', confidences);
  const narrative = groupScore(normalizedFeatures, 'narrative', confidences); // gồm cả social
  const fundamental = groupScore(normalizedFeatures, 'fundamental', confidences);

  const subScores: SubScores = {
    technicalScore: tech.score,
    derivativesScore: deriv.score,
    onchainScore: onchain.score,
    narrativeScore: narrative.score,
    fundamentalScore: fundamental.score,
  };

  // Re-normalize: chỉ gộp các nhóm thực sự có data (tránh neutral-50 làm loãng).
  // Trọng số hiệu dụng = weight cấu hình × confWeight nhóm → nhóm toàn 'low' đóng góp ít hơn.
  const groups: { g: { score: number; count: number; confWeight: number }; w: number }[] = [
    { g: tech, w: weights.technical },
    { g: deriv, w: weights.derivatives },
    { g: onchain, w: weights.onchain },
    { g: narrative, w: weights.narrative },
    { g: fundamental, w: weights.fundamental },
  ];
  const present = groups
    .filter((x) => x.g.count > 0)
    .map((x) => ({ ...x, effW: x.w * x.g.confWeight }));
  const wsum = present.reduce((s, x) => s + x.effW, 0);
  const rawScore = wsum > 0 ? present.reduce((s, x) => s + x.g.score * x.effW, 0) / wsum : 50; // không có nhóm nào có data → neutral

  const clampedRegime = Math.max(0, Math.min(1, regimeFactor));
  const pumpScore = Math.max(0, Math.min(100, rawScore * clampedRegime));

  const activeGroups = present.length;
  const confidence: 'high' | 'low' = activeGroups >= 2 ? 'high' : 'low';

  const reasons = buildReasons(normalizedFeatures, weights);

  return {
    pumpScore,
    rawScore,
    subScores,
    regimeFactor: clampedRegime,
    confidence,
    reasons,
    activeGroups,
  };
}

/** Top features đóng góp (cho explainability). */
function buildReasons(features: NormalizedFeatures, weights: ModelConfig['weights']): ReasonItem[] {
  // Chỉ xét các feature thật sự có mặt (hữu hạn).
  const present = (Object.entries(features) as [FeatureName, number][]).filter(([, v]) =>
    isFinite(v),
  );

  // Số feature có mặt trong mỗi nhóm có trọng số — để chia đều trọng số nhóm.
  const presentPerGroup = new Map<WeightedGroup, number>();
  for (const [name] of present) {
    const wg = weightedGroupOf(FEATURE_GROUP[name]);
    presentPerGroup.set(wg, (presentPerGroup.get(wg) ?? 0) + 1);
  }

  const items: ReasonItem[] = [];
  for (const [name, value] of present) {
    const wg = weightedGroupOf(FEATURE_GROUP[name]);
    const gw = weights[wg] ?? 0;
    const featsInGroup = presentPerGroup.get(wg) ?? 1;
    const contribution = (value * gw * 100) / featsInGroup;
    items.push({ feature: name, normalizedValue: value, contribution });
  }

  return items.sort((a, b) => b.contribution - a.contribution).slice(0, 5);
}

/**
 * Kiểm tra tín hiệu có đủ điều kiện bắn không.
 * Trả `true` nếu coin đạt ngưỡng + đủ regime + đủ confluence.
 */
export function shouldFireSignal(
  result: PumpScoreResult,
  config: ModelConfig = DEFAULT_MODEL_CONFIG,
): boolean {
  const { thresholds } = config;
  return (
    result.pumpScore >= thresholds.fire &&
    result.regimeFactor >= thresholds.minRegimeFactor &&
    result.activeGroups >= thresholds.confluenceGroups
  );
}

export { sigmoid };
