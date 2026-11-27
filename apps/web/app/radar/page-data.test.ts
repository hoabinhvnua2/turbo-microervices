import { describe, it, expect } from 'vitest';
import type { ScoreDto, PrecisionMetricDto } from '@repo/contracts';
import { resolveRadarData } from './page-data';

const scores: ScoreDto[] = [
  {
    symbol: 'BTC',
    date: '2026-10-28',
    pumpScore: 80,
    onchainScore: 50,
    technicalScore: 50,
    narrativeScore: 50,
    derivativesScore: 50,
    fundamentalScore: 50,
    regimeFactor: 1,
    rank: 1,
    confidence: 'high',
    modelVersion: '1',
    reasons: [],
  },
];
const precision: PrecisionMetricDto = { precision10: 0.5, totalSignals: 10, hits: 5 };

const fulfilled = <T>(value: T): PromiseSettledResult<T> => ({ status: 'fulfilled', value });
const rejected = (reason: unknown): PromiseSettledResult<never> => ({ status: 'rejected', reason });

describe('resolveRadarData', () => {
  it('both succeed → scores + precision, no error', () => {
    const r = resolveRadarData(fulfilled(scores), fulfilled(precision));
    expect(r.scores).toEqual(scores);
    expect(r.precision).toEqual(precision);
    expect(r.error).toBeNull();
  });

  it('precision fails → stats hidden (precision null), NO error banner', () => {
    const r = resolveRadarData(fulfilled(scores), rejected(new Error('precision down')));
    expect(r.scores).toEqual(scores);
    expect(r.precision).toBeNull();
    expect(r.error).toBeNull();
  });

  it('scores fail → error banner shown, scores empty', () => {
    const r = resolveRadarData(rejected(new Error('gateway down')), fulfilled(precision));
    expect(r.scores).toEqual([]);
    expect(r.error).toBe('gateway down');
    // precision still shown if it succeeded
    expect(r.precision).toEqual(precision);
  });

  it('both fail → error from scores, precision null', () => {
    const r = resolveRadarData(rejected(new Error('boom')), rejected(new Error('other')));
    expect(r.scores).toEqual([]);
    expect(r.precision).toBeNull();
    expect(r.error).toBe('boom');
  });

  it('non-Error scores rejection falls back to generic message', () => {
    const r = resolveRadarData(rejected('string reason'), fulfilled(precision));
    expect(r.error).toBe('Cannot reach API');
  });
});
