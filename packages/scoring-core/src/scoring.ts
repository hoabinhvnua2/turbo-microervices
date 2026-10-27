import { sigmoid } from './indicators.js';
import {
  DEFAULT_MODEL_CONFIG,
  FEATURE_GROUP,
  type FeatureGroup,
  type FeatureName,
  type ModelConfig,
  type NormalizedFeatures,
  type PumpScoreResult,
  type ReasonItem,
  type SubScores,
} from './types.js';

/** Tính sub-score (0..100) cho một nhóm từ normalized features. */
function groupScore(
  features: NormalizedFeatures,
  group: FeatureGroup,
): { score: number; count: number } {
  const vals: number[] = [];
  for (const [name, grp] of Object.entries(FEATURE_GROUP) as [FeatureName, FeatureGroup][]) {
    if (grp !== group) continue;
    const v = features[name];
    if (v !== undefined && isFinite(v)) vals.push(v);
  }
  if (vals.length === 0) return { score: 50, count: 0 }; // neutral nếu thiếu data
  const avg = vals.reduce((s, v) => s + v, 0) / vals.length;
  return { score: avg * 100, count: vals.length };
}

/**
 * Tính PumpScore từ normalized features + regimeFactor.
 *
 * Công thức:
 *   rawScore = weighted_avg(sub-scores)  // 0..100
 *   pumpScore = rawScore × regimeFactor
 *
 * Confidence = 'low' nếu < 2 nhóm có data thật (cold-start / nguồn thiếu).
 */
export function computePumpScore(
  normalizedFeatures: NormalizedFeatures,
  regimeFactor: number,
  config: ModelConfig = DEFAULT_MODEL_CONFIG,
): PumpScoreResult {
  const { weights } = config;

  const tech = groupScore(normalizedFeatures, 'technical');
  const deriv = groupScore(normalizedFeatures, 'derivatives');
  const onchain = groupScore(normalizedFeatures, 'onchain');
  const narrative = groupScore(normalizedFeatures, 'narrative');
  const fundamental = groupScore(normalizedFeatures, 'fundamental');

  const subScores: SubScores = {
    technicalScore: tech.score,
    derivativesScore: deriv.score,
    onchainScore: onchain.score,
    narrativeScore: narrative.score,
    fundamentalScore: fundamental.score,
  };

  const rawScore =
    tech.score * weights.technical +
    deriv.score * weights.derivatives +
    onchain.score * weights.onchain +
    narrative.score * weights.narrative +
    fundamental.score * weights.fundamental;

  const clampedRegime = Math.max(0, Math.min(1, regimeFactor));
  const pumpScore = Math.max(0, Math.min(100, rawScore * clampedRegime));

  const activeGroups = [tech, deriv, onchain, narrative, fundamental].filter((g) => g.count > 0).length;
  const confidence: 'high' | 'low' = activeGroups >= 2 ? 'high' : 'low';

  const reasons = buildReasons(normalizedFeatures, weights);

  return { pumpScore, rawScore, subScores, regimeFactor: clampedRegime, confidence, reasons, activeGroups };
}

/** Top features đóng góp (cho explainability). */
function buildReasons(
  features: NormalizedFeatures,
  weights: ModelConfig['weights'],
): ReasonItem[] {
  const groupWeightMap: Record<FeatureGroup, number> = {
    technical: weights.technical,
    derivatives: weights.derivatives,
    onchain: weights.onchain,
    social: weights.narrative, // social features contribute to narrative sub-score
    narrative: weights.narrative,
    fundamental: weights.fundamental,
  };

  const items: ReasonItem[] = [];
  for (const [name, value] of Object.entries(features) as [FeatureName, number][]) {
    if (!isFinite(value)) continue;
    const grp = FEATURE_GROUP[name];
    const gw = groupWeightMap[grp] ?? 0;

    // số feature trong nhóm (để chia đều trọng số nhóm)
    const featsInGroup = (Object.values(FEATURE_GROUP) as FeatureGroup[]).filter((g) => g === grp).length;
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
