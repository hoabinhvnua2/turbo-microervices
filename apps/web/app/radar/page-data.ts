/** Pure resolution of radar page data from settled fetch results.
 * Kept separate so the error/stats policy is unit-testable without rendering
 * the async Server Component. */

import type { ScoreDto, PrecisionMetricDto } from '@repo/contracts';

export interface RadarData {
  scores: ScoreDto[];
  precision: PrecisionMetricDto | null;
  error: string | null;
}

/**
 * Policy:
 * - scores fail → show error banner (scores stay []).
 * - precision fail → silently hide the stats strip (precision = null), NO banner.
 */
export function resolveRadarData(
  scoresResult: PromiseSettledResult<ScoreDto[]>,
  precisionResult: PromiseSettledResult<PrecisionMetricDto>,
): RadarData {
  let scores: ScoreDto[] = [];
  let error: string | null = null;
  let precision: PrecisionMetricDto | null = null;

  if (scoresResult.status === 'fulfilled') {
    scores = scoresResult.value;
  } else {
    const e = scoresResult.reason;
    error = e instanceof Error ? e.message : 'Cannot reach API';
  }

  if (precisionResult.status === 'fulfilled') {
    precision = precisionResult.value;
  }

  return { scores, precision, error };
}
