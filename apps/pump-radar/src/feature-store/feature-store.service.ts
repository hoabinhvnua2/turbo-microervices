import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  DEFAULT_FEATURE_CONFIDENCE,
  type FeatureConfidences,
  type FeatureName,
  type RawFeatures,
} from '@repo/scoring-core';
import type { Confidence } from '@repo/contracts';

/** Giá trị + confidence của một feature trong wide-format snapshot JSON. */
type SnapshotCell = { value: number; confidence: Confidence };

@Injectable()
export class FeatureStoreService {
  private readonly logger = new Logger(FeatureStoreService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Ghi feature point-in-time (upsert — idempotent).
   * `confidence` mặc định theo nguồn ({@link DEFAULT_FEATURE_CONFIDENCE}) nếu không truyền —
   * collector có thể override 'low' khi degrade.
   */
  async upsertFeature(params: {
    symbol: string;
    group: string;
    name: FeatureName;
    value: number;
    confidence?: Confidence;
    eventDate: Date;
    asOf: Date;
  }) {
    const confidence = params.confidence ?? DEFAULT_FEATURE_CONFIDENCE[params.name];
    return this.prisma.feature.upsert({
      where: {
        symbol_name_eventDate_asOf: {
          symbol: params.symbol,
          name: params.name,
          eventDate: params.eventDate,
          asOf: params.asOf,
        },
      },
      create: { ...params, confidence },
      update: { value: params.value, confidence },
    });
  }

  /**
   * Lấy giá trị + confidence as-of D cho từng feature của một coin.
   * POINT-IN-TIME: chỉ lấy asOf <= date.
   */
  async getLatestFeaturesAsOf(
    symbol: string,
    date: Date,
  ): Promise<{ features: RawFeatures; confidences: FeatureConfidences }> {
    // Lấy record mới nhất cho mỗi (symbol, name) có asOf <= date
    const rows = await this.prisma.$queryRaw<{ name: string; value: number; confidence: string }[]>`
      SELECT DISTINCT ON (name) name, value, confidence
      FROM "Feature"
      WHERE symbol = ${symbol} AND "asOf" <= ${date}
      ORDER BY name, "asOf" DESC
    `;

    const features: RawFeatures = {};
    const confidences: FeatureConfidences = {};
    for (const row of rows) {
      features[row.name as FeatureName] = row.value;
      confidences[row.name as FeatureName] = row.confidence === 'low' ? 'low' : 'high';
    }
    return { features, confidences };
  }

  /**
   * Lấy lịch sử feature của coin để tính z-score (tối đa 90 obs gần nhất).
   * H-1: mỗi eventDate chỉ lấy MỘT giá trị = bản revise mới nhất có asOf ≤ D
   * (DISTINCT ON eventDate) → không lẫn nhiều revision cùng ngày.
   */
  async getFeatureHistory(
    symbol: string,
    name: FeatureName,
    asOf: Date,
    limit = 90,
  ): Promise<number[]> {
    const rows = await this.prisma.$queryRaw<{ value: number }[]>`
      SELECT DISTINCT ON ("eventDate") value
      FROM "Feature"
      WHERE symbol = ${symbol} AND name = ${name} AND "asOf" <= ${asOf}
      ORDER BY "eventDate" DESC, "asOf" DESC
      LIMIT ${limit}
    `;
    return rows.map((r: { value: number }) => r.value).reverse(); // chronological order
  }

  /**
   * Lưu wide-format snapshot sau normalize (read-model).
   * `features` giờ là map name → {value, confidence} để scoring down-weight feature 'low'.
   */
  async upsertSnapshot(params: {
    symbol: string;
    scoredAt: Date;
    features: Record<string, SnapshotCell>;
    confidence: Confidence;
  }) {
    return this.prisma.featureSnapshot.upsert({
      where: { symbol_scoredAt: { symbol: params.symbol, scoredAt: params.scoredAt } },
      create: { ...params },
      update: { features: params.features, confidence: params.confidence },
    });
  }

  /** H-3: Upsert nhiều snapshot trong MỘT transaction (atomic — tránh snapshot nửa vời). */
  async upsertSnapshotsAtomic(
    items: Array<{
      symbol: string;
      scoredAt: Date;
      features: Record<string, SnapshotCell>;
      confidence: Confidence;
    }>,
  ): Promise<void> {
    if (items.length === 0) return;
    await this.prisma.$transaction(
      items.map((p) =>
        this.prisma.featureSnapshot.upsert({
          where: { symbol_scoredAt: { symbol: p.symbol, scoredAt: p.scoredAt } },
          create: {
            symbol: p.symbol,
            scoredAt: p.scoredAt,
            features: p.features,
            confidence: p.confidence,
          },
          update: { features: p.features, confidence: p.confidence },
        }),
      ),
    );
  }

  /**
   * Lấy snapshot mới nhất của toàn universe tại một thời điểm.
   * Trả value-map + confidence-map cho mỗi coin (tách từ wide-format JSON).
   * Chấp nhận cả shape cũ (name → number) lẫn mới (name → {value, confidence}).
   */
  async getLatestSnapshots(
    scoredAt: Date,
  ): Promise<Map<string, { features: RawFeatures; confidences: FeatureConfidences }>> {
    const rows = await this.prisma.featureSnapshot.findMany({
      where: { scoredAt },
      select: { symbol: true, features: true },
    });
    const map = new Map<string, { features: RawFeatures; confidences: FeatureConfidences }>();
    for (const row of rows) {
      const stored = row.features as Record<string, number | SnapshotCell>;
      const features: RawFeatures = {};
      const confidences: FeatureConfidences = {};
      for (const [name, cell] of Object.entries(stored)) {
        if (typeof cell === 'number') {
          features[name as FeatureName] = cell;
          confidences[name as FeatureName] = 'high';
        } else {
          features[name as FeatureName] = cell.value;
          confidences[name as FeatureName] = cell.confidence === 'low' ? 'low' : 'high';
        }
      }
      map.set(row.symbol, { features, confidences });
    }
    return map;
  }

  /**
   * Symbols that have Features upserted in last `dayLookback` days before `date`.
   * Dùng để detect universe đang active (sau ingest).
   */
  async getActiveSymbolsAsOf(date: Date, dayLookback = 2): Promise<string[]> {
    const since = new Date(date.getTime() - dayLookback * 24 * 60 * 60 * 1000);
    const rows = await this.prisma.$queryRaw<{ symbol: string }[]>`
      SELECT DISTINCT symbol FROM "Feature"
      WHERE "asOf" >= ${since} AND "asOf" <= ${date}
    `;
    return rows.map((r: { symbol: string }) => r.symbol);
  }

  /**
   * Batch lấy lịch sử features cho toàn universe (dùng trong normalize barrier).
   * Trả Map<symbol, Map<featureName, values[]>> (chronological order).
   */
  async getUniverseHistoriesBatch(
    symbols: string[],
    date: Date,
    limit = 90,
  ): Promise<Map<string, Partial<Record<FeatureName, number[]>>>> {
    if (symbols.length === 0) return new Map();

    // H-1: DISTINCT ON (symbol, name, eventDate) → một giá trị / ngày (latest asOf),
    // nhất quán với getFeatureHistory. Order eventDate DESC để JS lấy 90 ngày gần nhất.
    const rows = await this.prisma.$queryRaw<{ symbol: string; name: string; value: number }[]>`
      SELECT DISTINCT ON (symbol, name, "eventDate") symbol, name, value
      FROM "Feature"
      WHERE symbol = ANY(${symbols}) AND "asOf" <= ${date}
      ORDER BY symbol, name, "eventDate" DESC, "asOf" DESC
    `;

    // Build map: symbol → feature → values (DESC order from query, need to reverse per group)
    const tempMap = new Map<string, Map<string, number[]>>();
    for (const row of rows) {
      let symMap = tempMap.get(row.symbol);
      if (!symMap) {
        symMap = new Map();
        tempMap.set(row.symbol, symMap);
      }
      let vals = symMap.get(row.name);
      if (!vals) {
        vals = [];
        symMap.set(row.name, vals);
      }
      if (vals.length < limit) vals.push(row.value);
    }

    const result = new Map<string, Partial<Record<FeatureName, number[]>>>();
    for (const [symbol, symMap] of tempMap.entries()) {
      const featureHistories: Partial<Record<FeatureName, number[]>> = {};
      for (const [name, vals] of symMap.entries()) {
        // vals are DESC ordered — reverse to get chronological
        featureHistories[name as FeatureName] = [...vals].reverse();
      }
      result.set(symbol, featureHistories);
    }
    return result;
  }

  /**
   * Store price candles in bulk (idempotent — skips duplicates).
   */
  async storePriceCandles(
    symbol: string,
    candles: Array<{
      date: string;
      open: number;
      high: number;
      low: number;
      close: number;
      volume: number;
      quoteVol: number;
    }>,
  ): Promise<void> {
    if (candles.length === 0) return;
    await this.prisma.priceCandle.createMany({
      skipDuplicates: true,
      data: candles.map((c) => ({
        symbol,
        interval: '1d',
        openTime: new Date(c.date),
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        quoteVolume: c.quoteVol,
      })),
    });
  }

  /**
   * BTC daily closes up to `asOf` (for regime computation).
   * Returns in chronological order.
   */
  async getBtcClosesAsOf(asOf: Date, limit = 60): Promise<number[]> {
    const rows = await this.prisma.priceCandle.findMany({
      where: { symbol: 'BTC', openTime: { lte: asOf } },
      orderBy: { openTime: 'desc' },
      take: limit,
      select: { close: true },
    });
    // rows are DESC — reverse to get chronological order
    return rows.map((r: { close: number }) => r.close).reverse();
  }
}
