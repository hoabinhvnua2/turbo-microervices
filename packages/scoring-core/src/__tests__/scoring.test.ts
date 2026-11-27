import { describe, it, expect } from 'vitest';
import { computePumpScore, shouldFireSignal } from '../scoring.js';
import {
  DEFAULT_FEATURE_CONFIDENCE,
  DEFAULT_MODEL_CONFIG,
  type ModelConfig,
  type NormalizedFeatures,
} from '../types.js';

// ─── helpers ─────────────────────────────────────────────────────────────────
const allHigh: NormalizedFeatures = {
  rsVsBtc: 0.9,
  volSurge: 0.9,
  volAccel: 0.9,
  breakoutDist: 0.8,
  bbSqueeze: 0.8,
  oiAccel: 0.9,
  funding: 0.7,
  githubCommits: 0.8,
  tvlChange: 0.75,
};

const allMid: NormalizedFeatures = {
  rsVsBtc: 0.5,
  volSurge: 0.5,
  oiAccel: 0.5,
};

const allLow: NormalizedFeatures = {
  rsVsBtc: 0.1,
  volSurge: 0.1,
  oiAccel: 0.1,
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
    const rLow = computePumpScore(allLow, 1.0);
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

  // ─── S-1: social được tính vào narrativeScore ───────────────────────────────
  it('S-1: feature social (mindshare/googleTrends/sectorRs) nâng narrativeScore', () => {
    const noSocial = computePumpScore({ rsVsBtc: 0.9 }, 1.0);
    const withSocial = computePumpScore(
      { rsVsBtc: 0.9, mindshare: 0.95, googleTrends: 0.9, sectorRs: 0.9 },
      1.0,
    );
    expect(noSocial.subScores.narrativeScore).toBe(50); // không có data → neutral
    expect(withSocial.subScores.narrativeScore).toBeGreaterThan(80); // social kéo lên
  });

  it('S-1: social đóng góp vào activeGroups/confluence', () => {
    // chỉ technical + social → 2 nhóm có trọng số (technical, narrative) → confidence high
    const r = computePumpScore({ rsVsBtc: 0.9, mindshare: 0.9 }, 1.0);
    expect(r.activeGroups).toBe(2);
    expect(r.confidence).toBe('high');
  });

  it('S-1: social feature xuất hiện trong reasons', () => {
    const r = computePumpScore({ mindshare: 0.95, rsVsBtc: 0.9 }, 1.0);
    expect(r.reasons.some((x) => x.feature === 'mindshare')).toBe(true);
  });

  // ─── S-3: re-normalize — nhóm thiếu KHÔNG kéo về 50 ──────────────────────────
  it('S-3: coin chỉ mạnh technical không bị pha loãng bởi nhóm trống', () => {
    // technical avg = 0.9 → subScore 90. Re-normalize: rawScore = 90 (chỉ 1 nhóm present).
    const r = computePumpScore({ rsVsBtc: 0.9, volSurge: 0.9, volAccel: 0.9 }, 1.0);
    expect(r.subScores.technicalScore).toBeCloseTo(90, 5);
    expect(r.rawScore).toBeCloseTo(90, 5); // KHÔNG phải 90*0.25 + 50*0.75
  });

  it('S-3: rawScore = weighted-avg re-normalized trên các nhóm có data', () => {
    // technical(0.8→80, w0.25) + onchain(exchangeNetflow 0.6→60, w0.25)
    // wsum = 0.5 → rawScore = (80*0.25 + 60*0.25)/0.5 = 70
    const r = computePumpScore({ rsVsBtc: 0.8, exchangeNetflow: 0.6 }, 1.0);
    expect(r.rawScore).toBeCloseTo(70, 5);
  });

  it('S-3: không có nhóm nào có data → rawScore neutral 50', () => {
    const r = computePumpScore({}, 1.0);
    expect(r.rawScore).toBeCloseTo(50, 5);
  });

  // ─── S-2: reasons khớp shape contracts (normalizedValue + contribution, không percentile)
  it('S-2: reasons item có normalizedValue + contribution, không có percentile', () => {
    const r = computePumpScore({ rsVsBtc: 0.9, mindshare: 0.8 }, 1.0);
    for (const item of r.reasons) {
      expect(item).toHaveProperty('feature');
      expect(item).toHaveProperty('normalizedValue');
      expect(item).toHaveProperty('contribution');
      expect(item).not.toHaveProperty('percentile');
      expect(item.normalizedValue).toBeGreaterThanOrEqual(0);
      expect(item.normalizedValue).toBeLessThanOrEqual(1);
    }
  });

  // ─── Đợt 2: confidence thật — down-weight feature 'low' ──────────────────────
  describe('confidence down-weighting', () => {
    it('bỏ qua confidences → giống hệt coi tất cả high (backward compat)', () => {
      const feats: NormalizedFeatures = { rsVsBtc: 0.9, volSurge: 0.2, mindshare: 0.7 };
      const withoutArg = computePumpScore(feats, 1.0);
      const allHighArg = computePumpScore(feats, 1.0, DEFAULT_MODEL_CONFIG, {
        rsVsBtc: 'high',
        volSurge: 'high',
        mindshare: 'high',
      });
      expect(allHighArg.pumpScore).toBeCloseTo(withoutArg.pumpScore, 10);
    });

    it('trong nhóm: feature value-thấp mà low-confidence bị giảm ảnh hưởng → subScore cao hơn', () => {
      // technical: rsVsBtc=0.9, volSurge=0.1
      const feats: NormalizedFeatures = { rsVsBtc: 0.9, volSurge: 0.1 };
      const bothHigh = computePumpScore(feats, 1.0); // avg = 0.5 → 50
      const volLow = computePumpScore(feats, 1.0, DEFAULT_MODEL_CONFIG, { volSurge: 'low' });
      // (0.9*1 + 0.1*0.5)/1.5 = 0.633 → 63.3
      expect(bothHigh.subScores.technicalScore).toBeCloseTo(50, 5);
      expect(volLow.subScores.technicalScore).toBeCloseTo(63.333, 2);
      expect(volLow.subScores.technicalScore).toBeGreaterThan(bothHigh.subScores.technicalScore);
    });

    it('liên nhóm: nhóm toàn low-confidence đóng góp ít hơn vào rawScore', () => {
      const feats: NormalizedFeatures = { rsVsBtc: 0.5, mindshare: 1.0 };
      const narrativeHigh = computePumpScore(feats, 1.0, DEFAULT_MODEL_CONFIG, {
        mindshare: 'high',
      });
      const narrativeLow = computePumpScore(feats, 1.0, DEFAULT_MODEL_CONFIG, { mindshare: 'low' });
      // narrativeHigh: (50*0.25 + 100*0.20)/0.45 ≈ 72.2
      // narrativeLow:  (50*0.25 + 100*0.10)/0.35 ≈ 64.3
      expect(narrativeHigh.rawScore).toBeCloseTo(72.222, 2);
      expect(narrativeLow.rawScore).toBeCloseTo(64.286, 2);
      expect(narrativeLow.rawScore).toBeLessThan(narrativeHigh.rawScore);
    });

    it('low-confidence KHÔNG đổi activeGroups/confidence (chỉ giảm trọng số)', () => {
      const feats: NormalizedFeatures = { rsVsBtc: 0.9, mindshare: 0.9 };
      const r = computePumpScore(feats, 1.0, DEFAULT_MODEL_CONFIG, {
        rsVsBtc: 'low',
        mindshare: 'low',
      });
      expect(r.activeGroups).toBe(2);
      expect(r.confidence).toBe('high');
    });

    it('DEFAULT_FEATURE_CONFIDENCE đánh dấu googleTrends + mindshare là low', () => {
      expect(DEFAULT_FEATURE_CONFIDENCE.googleTrends).toBe('low');
      expect(DEFAULT_FEATURE_CONFIDENCE.mindshare).toBe('low');
      expect(DEFAULT_FEATURE_CONFIDENCE.rsVsBtc).toBe('high');
    });
  });
});

// ─── shouldFireSignal ─────────────────────────────────────────────────────────
describe('shouldFireSignal', () => {
  const makeResult = (pumpScore: number, regimeFactor: number, activeGroups: number) => ({
    pumpScore,
    rawScore: pumpScore,
    regimeFactor,
    activeGroups,
    subScores: {
      technicalScore: 50,
      derivativesScore: 50,
      onchainScore: 50,
      narrativeScore: 50,
      fundamentalScore: 50,
    },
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
