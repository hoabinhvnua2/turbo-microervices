/** Shared DTOs cho Phase 5 monitoring / model-config / data-quality — dùng chung FE↔BE. */

// ─── Rolling precision / lift ────────────────────────────────────────────────

export interface PrecisionWindow {
  label: string;
  days: number | null;
  total: number;
  hits: number;
  precision: number;
  lift: number;
}

export interface FeatureDriftItem {
  feature: string;
  currentMean: number;
  prevMean: number;
  meanShift: number;
  driftPct: number;
}

export interface MonitorMetricsDto {
  windows: PrecisionWindow[];
  featureDrift: FeatureDriftItem[];
}

// ─── Collector health ────────────────────────────────────────────────────────

export interface CollectorHealthDto {
  date: string;
  expectedSymbols: number;
  foundSymbols: number;
  coveragePct: number;
  isHealthy: boolean;
}

// ─── Model config ────────────────────────────────────────────────────────────

export interface ModelConfigDto {
  version: string;
  active: boolean;
  cooldownDays: number;
  createdAt: string;
}

// ─── Data quality ────────────────────────────────────────────────────────────

export interface DataGapDto {
  date: string;
  featureCount: number;
  isGap: boolean;
}

export interface OutlierDto {
  id: string;
  symbol: string;
  feature: string;
  value: number;
  zScore: number;
  date: string;
}

// ─── Precision metric (precision@10 summary) ─────────────────────────────────

export interface PrecisionMetricDto {
  precision10: number;
  totalSignals: number;
  hits: number;
}
