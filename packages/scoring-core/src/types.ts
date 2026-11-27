/** Tất cả types cho scoring-core — không import Nest/Prisma/DB. */

// ─── Feature names ────────────────────────────────────────────────────────────
export type FeatureName =
  // Nhóm E — Technical (free, Binance klines)
  | 'rsVsBtc' // relative strength vs BTC (7d return diff)
  | 'volSurge' // volume hôm nay / SMA30 volume
  | 'volAccel' // volume 3d avg / volume 20d avg
  | 'breakoutDist' // close / max(high, 55d) - 1  (gần đỉnh = dương)
  | 'bbSqueeze' // 1 - percentile(bbWidth, 180d)  (cao = tight = sắp nổ)
  | 'ma200Reclaim' // close / SMA200 - 1
  | 'mcVsAth' // 1 - (price / athPrice)  (cao = rẻ so ATH, nhiều room)
  // Nhóm B — Derivatives (free, Binance futures)
  | 'oiAccel' // OI change % 7d
  | 'funding' // funding rate trung bình 3 ngày gần nhất
  | 'longShortRatio' // long/short ratio
  // Nhóm A — On-chain (Glassnode/CryptoQuant — paid)
  | 'exchangeNetflow' // âm = rút ròng (bullish)
  | 'supplyLockedPct' // % supply staked/locked/shielded
  | 'smartMoneyNetflow' // net accumulation của ví smart money
  | 'stablecoinInflow' // stablecoin vào hệ sinh thái
  // Nhóm C — Social/Narrative
  | 'mindshare' // share of voice (LunarCrush)
  | 'googleTrends' // Google Trends score (0-100)
  | 'sectorRs' // relative strength của toàn sector vs BTC
  | 'catalystNearby' // upcoming high-certainty events next 14d (0..1)
  // Nhóm D — Fundamental (free: GitHub, DefiLlama)
  | 'githubCommits' // commits 30d
  | 'tvlChange' // TVL change % 7d
  | 'activeAddresses'; // active addresses 7d change %

export type FeatureGroup =
  'technical' | 'derivatives' | 'onchain' | 'social' | 'narrative' | 'fundamental';

// ─── Confidence ────────────────────────────────────────────────────────────────
/** Độ tin cậy của một feature (nguồn ổn định = high, nguồn bất ổn/unofficial = low). */
export type Confidence = 'high' | 'low';

/** Confidence per-feature (thiếu = coi như 'high'). */
export type FeatureConfidences = Partial<Record<FeatureName, Confidence>>;

/** Trọng số áp cho feature 'low' confidence khi tính score (giảm ảnh hưởng còn 1/2). */
export const LOW_CONFIDENCE_WEIGHT = 0.5;

/**
 * Confidence mặc định theo nguồn khi ingest.
 * Các nguồn unofficial/bất ổn (Google Trends unofficial API, LunarCrush social) → 'low'.
 * Phần còn lại → 'high'. Collector có thể override khi degrade.
 */
export const DEFAULT_FEATURE_CONFIDENCE: Record<FeatureName, Confidence> = {
  rsVsBtc: 'high',
  volSurge: 'high',
  volAccel: 'high',
  breakoutDist: 'high',
  bbSqueeze: 'high',
  ma200Reclaim: 'high',
  mcVsAth: 'high',
  oiAccel: 'high',
  funding: 'high',
  longShortRatio: 'high',
  exchangeNetflow: 'high',
  supplyLockedPct: 'high',
  smartMoneyNetflow: 'high',
  stablecoinInflow: 'high',
  mindshare: 'low', // LunarCrush social — best-effort
  googleTrends: 'low', // unofficial widget API, hay bị chặn/đổi schema
  sectorRs: 'high',
  catalystNearby: 'high',
  githubCommits: 'high',
  tvlChange: 'high',
  activeAddresses: 'high',
};

/** Map feature → nhóm (để tính sub-score). */
export const FEATURE_GROUP: Record<FeatureName, FeatureGroup> = {
  rsVsBtc: 'technical',
  volSurge: 'technical',
  volAccel: 'technical',
  breakoutDist: 'technical',
  bbSqueeze: 'technical',
  ma200Reclaim: 'technical',
  mcVsAth: 'technical',
  oiAccel: 'derivatives',
  funding: 'derivatives',
  longShortRatio: 'derivatives',
  exchangeNetflow: 'onchain',
  supplyLockedPct: 'onchain',
  smartMoneyNetflow: 'onchain',
  stablecoinInflow: 'onchain',
  mindshare: 'social',
  googleTrends: 'social',
  sectorRs: 'social',
  catalystNearby: 'narrative',
  githubCommits: 'fundamental',
  tvlChange: 'fundamental',
  activeAddresses: 'fundamental',
};

// ─── Raw features (giá trị thô từ collector) ─────────────────────────────────
export type RawFeatures = Partial<Record<FeatureName, number>>;

// ─── Normalized snapshot (đầu vào của scoring) ───────────────────────────────
/**
 * Mỗi feature đã được normalize về [0..1]:
 *   normalized = 0.5 * sigmoid(0.6 * zscore_vs_own_history) + 0.5 * cross_sectional_percentile
 * "Coin này bất thường so với chính nó" × "Coin này nổi bật so với phần còn lại".
 */
export type NormalizedFeatures = Partial<Record<FeatureName, number>>;

// ─── Sub-scores ───────────────────────────────────────────────────────────────
export interface SubScores {
  technicalScore: number; // Nhóm E
  derivativesScore: number; // Nhóm B
  onchainScore: number; // Nhóm A
  narrativeScore: number; // Nhóm C (social + sector rotation)
  fundamentalScore: number; // Nhóm D
}

// ─── Model config (versioned — đọc từ DB, không hardcode) ────────────────────
export interface ModelWeights {
  technical: number; // default 0.25
  derivatives: number; // default 0.15
  onchain: number; // default 0.25
  narrative: number; // default 0.20
  fundamental: number; // default 0.15
}

export interface ModelThresholds {
  fire: number; // default 75 — PumpScore để bắn signal
  minRegimeFactor: number; // default 0.5
  minQuoteVol: number; // default 2_000_000 USD — lọc coin thanh khoản thấp
  confluenceGroups: number; // default 2 — số nhóm tối thiểu cùng "sáng"
}

export interface ModelConfig {
  version: string;
  weights: ModelWeights;
  thresholds: ModelThresholds;
  cooldownDays: number; // default 7
}

export const DEFAULT_MODEL_CONFIG: ModelConfig = {
  version: 'v1',
  weights: { technical: 0.25, derivatives: 0.15, onchain: 0.25, narrative: 0.2, fundamental: 0.15 },
  thresholds: { fire: 75, minRegimeFactor: 0.5, minQuoteVol: 2_000_000, confluenceGroups: 2 },
  cooldownDays: 7,
};

// ─── Pump score result ────────────────────────────────────────────────────────
export interface ReasonItem {
  feature: FeatureName;
  normalizedValue: number; // 0..1
  contribution: number; // đóng góp vào pumpScore (0..100)
}

export interface PumpScoreResult {
  pumpScore: number; // 0..100 (sau × regimeFactor)
  rawScore: number; // trước × regimeFactor
  subScores: SubScores;
  regimeFactor: number; // 0..1
  confidence: 'high' | 'low';
  /** Top feature đóng góp nhiều nhất — cho explainability. */
  reasons: ReasonItem[];
  /** Số nhóm có ít nhất 1 feature được cung cấp. */
  activeGroups: number;
}
