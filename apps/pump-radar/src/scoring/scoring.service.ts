import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { DEFAULT_MODEL_CONFIG } from '@repo/scoring-core';
import type { ScoreDto, SignalDto } from '@repo/contracts';

export interface PrecisionWindow {
  label: string; // "7d" | "14d" | "30d" | "60d" | "all"
  days: number | null;
  total: number;
  hits: number;
  precision: number;
  lift: number; // precision / baseRate (baseRate = 0.0775 from P0)
}

export interface FeatureDriftItem {
  feature: string;
  currentMean: number;
  prevMean: number;
  meanShift: number; // current - prev (normalised units)
  driftPct: number; // abs shift / prev if nonzero
}

export interface MonitorMetrics {
  windows: PrecisionWindow[];
  featureDrift: FeatureDriftItem[];
}

/** M-2: clamp a user-supplied list limit to a safe range, guarding DoS/OOM. */
export function clampLimit(limit: number, min = 1, max = 100): number {
  if (!Number.isFinite(limit)) return min;
  return Math.min(Math.max(Math.trunc(limit), min), max);
}

/** M-2: clamp a user-supplied day/window count to a safe range. */
export function clampWindowDays(days: number, min = 1, max = 365): number {
  if (!Number.isFinite(days)) return min;
  return Math.min(Math.max(Math.trunc(days), min), max);
}

@Injectable()
export class ScoringService {
  constructor(private readonly prisma: PrismaService) {}

  /** Lấy latest score của mỗi coin, sắp xếp theo pumpScore desc. */
  async getLatestScores(limit = 50): Promise<ScoreDto[]> {
    // Get the most recent date that has scores
    const latest = await this.prisma.score.findFirst({
      orderBy: { date: 'desc' },
      select: { date: true },
    });
    if (!latest) return [];

    const rows = await this.prisma.score.findMany({
      where: { date: latest.date, modelVersion: await this.activeModelVersion() },
      orderBy: { pumpScore: 'desc' },
      take: clampLimit(limit),
    });
    return rows.map((s: any) => this.mapScore(s));
  }

  /** Lấy latest score của một coin cụ thể. */
  async getScoreForSymbol(symbol: string): Promise<ScoreDto | null> {
    const score = await this.prisma.score.findFirst({
      where: { symbol, modelVersion: await this.activeModelVersion() },
      orderBy: { date: 'desc' },
    });
    if (!score) return null;
    return this.mapScore(score);
  }

  /** Lấy danh sách signals, lọc theo status nếu có. */
  async getSignals(limit = 20, status?: string): Promise<SignalDto[]> {
    const rows = await this.prisma.signal.findMany({
      where: status ? { status } : undefined,
      orderBy: { firedAt: 'desc' },
      take: clampLimit(limit),
    });
    return rows.map((s: any) => this.mapSignal(s));
  }

  /**
   * M-3: Version của model đang active để leaderboard không trộn version/trùng
   * symbol. Fallback về DEFAULT_MODEL_CONFIG.version khi chưa config nào active.
   */
  private async activeModelVersion(): Promise<string> {
    const active = await this.prisma.modelConfig.findFirst({
      where: { active: true },
      select: { version: true },
    });
    return active?.version ?? DEFAULT_MODEL_CONFIG.version;
  }

  /** Tính rolling precision từ các signal đã được evaluate. */
  async getRollingPrecision(): Promise<{ total: number; hits: number; precision10: number }> {
    const [total, hits] = await Promise.all([
      this.prisma.signal.count({ where: { outcome: { not: null } } }),
      this.prisma.signal.count({ where: { outcome: 'hit' } }),
    ]);
    const precision10 = total > 0 ? hits / total : 0;
    return { total, hits, precision10 };
  }

  /**
   * Multi-window rolling precision (7d / 14d / 30d / 60d / all).
   * Lift = precision / BASE_RATE (7.75% from P0 gate study).
   */
  async getMonitorMetrics(driftWindowDays = 14): Promise<MonitorMetrics> {
    const BASE_RATE = 0.0775;
    const WINDOWS: Array<{ label: string; days: number | null }> = [
      { label: '7d', days: 7 },
      { label: '14d', days: 14 },
      { label: '30d', days: 30 },
      { label: '60d', days: 60 },
      { label: 'all', days: null },
    ];
    const drift = clampWindowDays(driftWindowDays);

    // M-5(b): anchor windows on the latest fired signal (data clock), not
    // wall-clock — so a late/retried job does not shift the window boundary.
    const anchor = await this.signalAnchor();
    const windows: PrecisionWindow[] = await Promise.all(
      WINDOWS.map(async ({ label, days }) => {
        const since = days ? new Date(anchor.getTime() - days * 86_400_000) : undefined;
        const where = {
          outcome: { not: null as string | null },
          ...(since ? { firedAt: { gte: since } } : {}),
        };
        const [total, hits] = await Promise.all([
          this.prisma.signal.count({ where }),
          this.prisma.signal.count({ where: { ...where, outcome: 'hit' } }),
        ]);
        const precision = total > 0 ? hits / total : 0;
        return { label, days, total, hits, precision, lift: precision / BASE_RATE };
      }),
    );

    const featureDrift = await this.getFeatureDrift(drift);
    return { windows, featureDrift };
  }

  /**
   * M-5(b): Latest fired-signal timestamp used as the window anchor.
   * Falls back to wall-clock only when there are no signals yet.
   */
  private async signalAnchor(): Promise<Date> {
    const latest = await this.prisma.signal.findFirst({
      orderBy: { firedAt: 'desc' },
      select: { firedAt: true },
    });
    return latest?.firedAt ?? new Date();
  }

  /**
   * M-5(b): Latest ingested feature asOf — anchor for feature-drift windows so
   * the comparison is stable regardless of when the monitor query runs.
   */
  private async featureAnchor(): Promise<Date> {
    const latest = await this.prisma.feature.findFirst({
      orderBy: { asOf: 'desc' },
      select: { asOf: true },
    });
    return latest?.asOf ?? new Date();
  }

  /**
   * Feature drift: compare mean feature value for last `halfDays` vs the prior window.
   * Uses Feature table (raw, pre-normalization).
   */
  async getFeatureDrift(days = 14): Promise<FeatureDriftItem[]> {
    const win = clampWindowDays(days);
    // M-5(b): anchor on latest feature asOf (data clock) instead of wall-clock.
    const anchor = await this.featureAnchor();
    const cutMid = new Date(anchor.getTime() - win * 86_400_000);
    const cutOld = new Date(anchor.getTime() - 2 * win * 86_400_000);

    // Pull raw feature values for current and prior window
    const [currentRows, priorRows] = await Promise.all([
      this.prisma.feature.findMany({
        where: { asOf: { gte: cutMid } },
        select: { name: true, value: true },
      }),
      this.prisma.feature.findMany({
        where: { asOf: { gte: cutOld, lt: cutMid } },
        select: { name: true, value: true },
      }),
    ]);

    const mean = (rows: { value: number }[]) =>
      rows.length > 0 ? rows.reduce((s, r) => s + r.value, 0) / rows.length : 0;

    const byFeature = (rows: { name: string; value: number }[]) => {
      const m = new Map<string, number[]>();
      for (const r of rows) {
        if (!m.has(r.name)) m.set(r.name, []);
        m.get(r.name)!.push(r.value);
      }
      return m;
    };

    const cur = byFeature(currentRows);
    const pri = byFeature(priorRows);
    const allFeatures = new Set([...cur.keys(), ...pri.keys()]);

    const result: FeatureDriftItem[] = [];
    for (const feature of allFeatures) {
      const currentMean = mean((cur.get(feature) ?? []).map((v) => ({ value: v })));
      const prevMean = mean((pri.get(feature) ?? []).map((v) => ({ value: v })));
      const meanShift = currentMean - prevMean;
      const driftPct = prevMean !== 0 ? Math.abs(meanShift) / Math.abs(prevMean) : 0;
      result.push({ feature, currentMean, prevMean, meanShift, driftPct });
    }

    return result.sort((a, b) => b.driftPct - a.driftPct);
  }

  private mapScore(score: any): ScoreDto {
    return {
      symbol: score.symbol,
      date:
        score.date instanceof Date
          ? score.date.toISOString().slice(0, 10)
          : String(score.date).slice(0, 10),
      pumpScore: score.pumpScore,
      rank: score.rank,
      confidence: score.confidence as 'high' | 'low',
      technicalScore: score.technicalScore,
      derivativesScore: score.derivativesScore,
      onchainScore: score.onchainScore,
      narrativeScore: score.narrativeScore,
      fundamentalScore: score.fundamentalScore,
      regimeFactor: score.regimeFactor,
      modelVersion: score.modelVersion,
      reasons: (score.reasons as any[]) ?? [],
    };
  }

  private mapSignal(signal: any): SignalDto {
    return {
      id: signal.id,
      symbol: signal.symbol,
      firedAt:
        signal.firedAt instanceof Date ? signal.firedAt.toISOString() : String(signal.firedAt),
      pumpScore: signal.pumpScore,
      severity: signal.severity,
      reason: signal.reason,
      cooldownUntil: signal.cooldownUntil
        ? signal.cooldownUntil instanceof Date
          ? signal.cooldownUntil.toISOString()
          : String(signal.cooldownUntil)
        : undefined,
      status: signal.status,
      evaluatedAt: signal.evaluatedAt
        ? signal.evaluatedAt instanceof Date
          ? signal.evaluatedAt.toISOString()
          : String(signal.evaluatedAt)
        : undefined,
      forwardReturn: signal.forwardReturn ?? undefined,
      outcome: signal.outcome ?? undefined,
    };
  }
}
