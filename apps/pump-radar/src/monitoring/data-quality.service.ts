import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { clampWindowDays } from '../scoring/scoring.service';

export interface DataGapDay {
  date: string; // "YYYY-MM-DD"
  featureCount: number; // 0 = no ingest ran
  isGap: boolean; // featureCount < MIN_FEATURES_PER_DAY
}

export interface OutlierItem {
  id: string;
  symbol: string;
  feature: string;
  value: number;
  zScore: number;
  date: string;
}

/** Minimum features expected per day for a healthy pipeline run. */
const MIN_FEATURES_PER_DAY = 60;
/** (Robust) z-score threshold above which a value is considered an outlier. */
const OUTLIER_Z_THRESHOLD = 3;

/** Median of a numeric array (copy-sort, không mutate input). Trả NaN nếu rỗng. */
function median(arr: number[]): number {
  if (arr.length === 0) return NaN;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

@Injectable()
export class DataQualityService {
  private readonly logger = new Logger(DataQualityService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * P5-4: Scan for days with missing feature ingestion in [fromDate, toDate].
   * A day is a "gap" if it has fewer than MIN_FEATURES_PER_DAY rows.
   */
  async getDataGapReport(fromDate: Date, toDate: Date): Promise<DataGapDay[]> {
    const result: DataGapDay[] = [];
    const cursor = new Date(
      Date.UTC(fromDate.getUTCFullYear(), fromDate.getUTCMonth(), fromDate.getUTCDate()),
    );
    const end = new Date(
      Date.UTC(toDate.getUTCFullYear(), toDate.getUTCMonth(), toDate.getUTCDate()),
    );

    while (cursor <= end) {
      const dayEnd = new Date(cursor.getTime() + 86_400_000);
      const count = await this.prisma.feature.count({
        where: { eventDate: { gte: cursor, lt: dayEnd } },
      });
      result.push({
        date: cursor.toISOString().slice(0, 10),
        featureCount: count,
        isGap: count < MIN_FEATURES_PER_DAY,
      });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }

    const gaps = result.filter((r) => r.isGap);
    if (gaps.length > 0) {
      this.logger.warn(`Data gaps detected: ${gaps.map((g) => g.date).join(', ')}`);
    }
    return result;
  }

  /**
   * P5-4: Detect feature values that are outliers (|z| > OUTLIER_Z_THRESHOLD).
   * Uses the last `window` days of data to compute mean and std.
   *
   * @param featureName  - e.g. "rsVsBtc"
   * @param windowDays   - rolling window size in days (default 30)
   */
  async detectOutliers(featureName: string, windowDays = 30): Promise<OutlierItem[]> {
    const since = new Date(Date.now() - clampWindowDays(windowDays) * 86_400_000);
    const rows = await this.prisma.feature.findMany({
      where: { name: featureName, asOf: { gte: since } },
      select: { id: true, symbol: true, name: true, value: true, eventDate: true },
      orderBy: { asOf: 'asc' },
    });

    if (rows.length < 2) return [];

    // Robust z-score (median + MAD) thay vì mean/std: median/MAD KHÔNG bị chính outlier
    // kéo lệch (mean/std gồm cả outlier → che chính nó). Khi MAD=0 (đa số trùng giá trị)
    // fallback sang mean-absolute-deviation để vẫn phát hiện 1 giá trị cực trị.
    const values = rows.map((r) => r.value);
    const med = median(values);
    const mad = median(values.map((v) => Math.abs(v - med)));

    let robustZ: (v: number) => number;
    if (mad > 0) {
      robustZ = (v) => (0.6745 * (v - med)) / mad;
    } else {
      const meanAd = values.reduce((s, v) => s + Math.abs(v - med), 0) / values.length;
      if (meanAd === 0) return []; // mọi giá trị bằng nhau → không có outlier
      robustZ = (v) => (v - med) / (1.253314 * meanAd);
    }

    return rows
      .map((r) => ({
        id: r.id,
        symbol: r.symbol,
        feature: r.name,
        value: r.value,
        zScore: robustZ(r.value),
        date:
          r.eventDate instanceof Date
            ? r.eventDate.toISOString().slice(0, 10)
            : String(r.eventDate).slice(0, 10),
      }))
      .filter((r) => Math.abs(r.zScore) > OUTLIER_Z_THRESHOLD);
  }

  /**
   * P5-4: Clamp an outlier feature value to mean ± OUTLIER_Z_THRESHOLD * std.
   * Returns the clamped value that was written.
   */
  async clampOutlier(
    featureId: string,
    featureName: string,
    windowDays = 30,
  ): Promise<{ id: string; oldValue: number; newValue: number }> {
    const row = await this.prisma.feature.findUnique({ where: { id: featureId } });
    if (!row) throw new Error(`Feature ${featureId} not found`);

    const since = new Date(Date.now() - clampWindowDays(windowDays) * 86_400_000);
    const peers = await this.prisma.feature.findMany({
      where: { name: featureName, asOf: { gte: since }, id: { not: featureId } },
      select: { value: true },
    });

    if (peers.length < 2) return { id: featureId, oldValue: row.value, newValue: row.value };

    const values = peers.map((p) => p.value);
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    const std = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length);

    const clampedValue = Math.max(
      mean - OUTLIER_Z_THRESHOLD * std,
      Math.min(mean + OUTLIER_Z_THRESHOLD * std, row.value),
    );

    if (Math.abs(clampedValue - row.value) < 1e-9) {
      return { id: featureId, oldValue: row.value, newValue: row.value };
    }

    await this.prisma.feature.update({
      where: { id: featureId },
      data: { value: clampedValue },
    });

    this.logger.log(
      `Clamped ${featureName} for ${row.symbol} on ${String(row.eventDate).slice(0, 10)}: ${row.value.toFixed(4)} → ${clampedValue.toFixed(4)}`,
    );
    return { id: featureId, oldValue: row.value, newValue: clampedValue };
  }
}
