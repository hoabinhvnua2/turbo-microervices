/** Shared DTOs cho domain coin/score/signal/feature — dùng chung FE↔BE. */

export interface CoinDto {
  symbol: string;
  name: string;
  exchangeSymbol?: string;
  chain?: string;
  categories: string[];
  rank?: number;
  marketCap?: number;
  athPrice?: number;
}

export interface UniverseSnapshotDto {
  date: string; // ISO date
  symbol: string;
  rank: number;
  marketCap: number;
}

// ─── Feature ────────────────────────────────────────────────────────────────

export type FeatureGroup = 'market' | 'onchain' | 'social' | 'fundamental' | 'derivatives';
export type Confidence = 'high' | 'low';

export interface FeatureDto {
  symbol: string;
  group: FeatureGroup;
  name: string;
  value: number;
  confidence: Confidence;
  eventDate: string; // ISO
  asOf: string;      // point-in-time: thời điểm giá trị này được biết
}

/** Wide-format snapshot đã resolve as-of + normalize — scoring/dashboard đọc từ đây. */
export interface FeatureSnapshotDto {
  symbol: string;
  scoredAt: string;
  features: Record<string, number>; // { rsVsBtc: 0.82, oiAccel: 0.91, ... }
  confidence: Confidence;
}

// ─── Score ───────────────────────────────────────────────────────────────────

export interface ScoreReasonItem {
  feature: string;
  contribution: number; // 0..1
  percentile: number;   // cross-sectional percentile
}

export interface ScoreDto {
  symbol: string;
  date: string;
  pumpScore: number;
  onchainScore: number;
  technicalScore: number;
  narrativeScore: number;
  derivativesScore: number;
  fundamentalScore: number;
  regimeFactor: number;
  rank: number;
  confidence: Confidence;
  modelVersion: string;
  reasons: ScoreReasonItem[];
}

// ─── Signal ──────────────────────────────────────────────────────────────────

export type SignalStatus = 'open' | 'played_out' | 'expired' | 'invalidated';
export type SignalSeverity = 'low' | 'medium' | 'high';
export type SignalOutcome = 'hit' | 'miss';

export interface SignalDto {
  id: string;
  symbol: string;
  firedAt: string;
  pumpScore: number;
  severity: SignalSeverity;
  reason: string;
  cooldownUntil?: string;
  status: SignalStatus;
  evaluatedAt?: string;
  forwardReturn?: number;
  outcome?: SignalOutcome;
}

/** Redis event payload khi signal bắn — consumed bởi notification-service. */
export interface CoinSignalFiredEvent {
  signalId: string;
  symbol: string;
  firedAt: string;    // ISO string
  pumpScore: number;
  severity: SignalSeverity;
  reason: string;
}
