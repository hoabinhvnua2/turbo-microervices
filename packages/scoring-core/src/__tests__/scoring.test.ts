import { describe, it, expect } from 'vitest';
import { computePumpScore, shouldFireSignal } from '../scoring.js';
import { DEFAULT_MODEL_CONFIG, type ModelConfig, type NormalizedFeatures } from '../types.js';

// ─── helpers ─────────────────────────────────────────────────────────────────
const allHigh: NormalizedFeatures = {
  rsVsBtc: 0.9, volSurge: 0.9, volAccel: 0.9, breakoutDist: 0.8, bbSqueeze: 0.8,
  oiAccel: 0.9, funding: 0.7,
  githubCommits: 0.8, tvlChange: 0.75,
};

const allMid: NormalizedFeatures = {
  rsVsBtc: 0.5, volSurge: 0.5, oiAccel: 0.5,
};

const allLow: NormalizedFeatures = {
  rsVsBtc: 0.1, volSurge: 0.1, oiAccel: 0.1,
};

// ─── computePumpScore ─────────────────────────────────────────────────────────
describe('computePumpScore', () => {
  it('pumpScore trong [0, 100]', () => {
    const r = computePumpScore(allHigh, 1.0);
    expect(r.pumpScore).toBeGreaterThanOrEqual(0);
    expect(r.pumpScore).toBeLessThanOrEqual(100);
  });

  it('feature cao × regime 1.0 → pumpScore cao', () => {
    const r = computePumpScore(allHigh, 1.0);
    expect(r.pumpScore).toBeGreaterThan(60);
  });

  it('feature cao × regime 0.0 → pumpScore = 0', () => {
    const r = computePumpScore(allHigh, 0);
    expect(r.pumpScore).toBe(0);
  });

  it('regime clamp: regime > 1 → clamped về 1', () => {
    const r1 = computePumpScore(allMid, 1.0);
    const r2 = computePumpScore(allMid, 999);
    expect(r2.pumpScore).toBeCloseTo(r1.pumpScore, 5);
  });

  it('regime clamp: regime < 0 → pumpScore = 0', () => {
    const r = computePumpScore(allHigh, -0.5);
    expect(r.pumpScore).toBe(0);
  });

  it('feature thấp → pumpScore thấp', () => {
    const rHigh = computePumpScore(allHigh, 1.0);
    const rLow  = computePumpScore(allLow, 1.0);
    expect(rHigh.pumpScore).toBeGreaterThan(rLow.pumpScore);
  });

  it('features rỗng → confidence=low, pumpScore hợp lệ', () => {
    const r = computePumpScore({}, 1.0);
    expect(r.confidence).toBe('low');
    expect(r.pumpScore).toBeGreaterThanOrEqual(0);
  });

  it('sub-scores trong [0, 100]', () => {
    const r = computePumpScore(allHigh, 1.0);
    expect(r.subScores.technicalScore).toBeGreaterThanOrEqual(0);
    expect(r.subScores.technicalScore).toBeLessThanOrEqual(100);
    expect(r.subScores.derivativesScore).toBeGreaterThanOrEqual(0);
    expect(r.subScores.onchainScore).toBeGreaterThanOrEqual(0);
    expect(r.subScores.narrativeScore).toBeGreaterThanOrEqual(0);
    expect(r.subScores.fundamentalScore).toBeGreaterThanOrEqual(0);
  });

  it('rawScore = pumpScore / regimeFactor (khi regime > 0)', () => {
    const regime = 0.7;
    const r = computePumpScore(allHigh, regime);
    expect(r.rawScore * regime).toBeCloseTo(r.pumpScore, 5);
  });

  it('reasons có ≤ 5 phần tử', () => {
    const r = computePumpScore(allHigh, 1.0);
    expect(r.reasons.length).toBeLessThanOrEqual(5);
  });

  it('reasons đã sắp xếp theo contribution giảm dần', () => {
    const r = computePumpScore(allHigh, 1.0);
    for (let i = 1; i < r.reasons.length; i++) {
      expect(r.reasons[i - 1].contribution).toBeGreaterThanOrEqual(r.reasons[i].contribution);
    }
  });

  it('regimeFactor được expose trong kết quả', () => {
    const r = computePumpScore(allMid, 0.6);
    expect(r.regimeFactor).toBeCloseTo(0.6);
  });

  it('activeGroups đếm đúng nhóm có data', () => {
    // allHigh có technical + derivatives + fundamental → 3 nhóm
    const r = computePumpScore(allHigh, 1.0);
    expect(r.activeGroups).toBeGreaterThanOrEqual(2);
  });

  it('confidence=high khi ≥ 2 nhóm có data', () => {
    const r = computePumpScore(allHigh, 1.0);
    expect(r.confidence).toBe('high');
  });

  it('confidence=low khi chỉ 1 nhóm', () => {
    const r = computePumpScore({ rsVsBtc: 0.9 }, 1.0); // chỉ technical
    expect(r.confidence).toBe('low');
  });

  it('custom config override weights', () => {
    const customConfig: ModelConfig = {
      ...DEFAULT_MODEL_CONFIG,
      weights: { technical: 1.0, derivatives: 0, onchain: 0, narrative: 0, fundamental: 0 },
    };
    const r = computePumpScore({ rsVsBtc: 0.8, volSurge: 0.9 }, 1.0, customConfig);
    // 100% từ technical
    expect(r.subScores.onchainScore).toBe(50); // neutral (không có data)
    expect(r.pumpScore).toBeGreaterThan(0);
  });
});

// ─── shouldFireSignal ─────────────────────────────────────────────────────────
describe('shouldFireSignal', () => {
  const makeResult = (
    pumpScore: number,
    regimeFactor: number,
    activeGroups: number,
  ) => ({
    pumpScore, rawScore: pumpScore, regimeFactor, activeGroups,
    subScores: { technicalScore: 50, derivativesScore: 50, onchainScore: 50, narrativeScore: 50, fundamentalScore: 50 },
    confidence: 'high' as const,
    reasons: [],
  });

  it('đủ điều kiện → fire = true', () => {
    const r = makeResult(80, 1.0, 3);
    expect(shouldFireSignal(r)).toBe(true);
  });

  it('score thấp → không fire', () => {
    const r = makeResult(50, 1.0, 3);
    expect(shouldFireSignal(r)).toBe(false);
  });

  it('regime thấp → không fire', () => {
    const r = makeResult(80, 0.3, 3); // < minRegimeFactor (0.5)
    expect(shouldFireSignal(r)).toBe(false);
  });

  it('confluence không đủ → không fire', () => {
    const r = makeResult(80, 1.0, 1); // < 2 nhóm
    expect(shouldFireSignal(r)).toBe(false);
  });

  it('tất cả biên → đúng ngưỡng = fire', () => {
    // Đúng ngưỡng: fire=75, regime=0.5, confluenceGroups=2
    const r = makeResult(75, 0.5, 2);
    expect(shouldFireSignal(r)).toBe(true);
  });

  it('custom config override ngưỡng', () => {
    const config: ModelConfig = {
      ...DEFAULT_MODEL_CONFIG,
      thresholds: { ...DEFAULT_MODEL_CONFIG.thresholds, fire: 90 },
    };
    const r = makeResult(80, 1.0, 3);
    expect(shouldFireSignal(r, config)).toBe(false); // 80 < 90
  });
});
