import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { FeatureName, RawFeatures } from '@repo/scoring-core';
import type { Confidence } from '@repo/contracts';

@Injectable()
export class FeatureStoreService {
  private readonly logger = new Logger(FeatureStoreService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Ghi feature point-in-time (upsert — idempotent). */
  async upsertFeature(params: {
    symbol: string;
    group: string;
    name: FeatureName;
    value: number;
    confidence: Confidence;
    eventDate: Date;
    asOf: Date;
  }) {
    return this.prisma.feature.upsert({
      where: {
        symbol_name_eventDate_asOf: {
          symbol: params.symbol,
          name: params.name,
          eventDate: params.eventDate,
          asOf: params.asOf,
        },
      },
      create: { ...params },
      update: { value: params.value, confidence: params.confidence },
    });
  }

  /**
   * Lấy giá trị as-of D cho từng feature của một coin.
   * POINT-IN-TIME: chỉ lấy asOf <= date.
   */
  async getLatestFeaturesAsOf(symbol: string, date: Date): Promise<RawFeatures> {
    // Lấy record mới nhất cho mỗi (symbol, name) có asOf <= date
    const rows = await this.prisma.$queryRaw<
      { name: string; value: number }[]
    >`
      SELECT DISTINCT ON (name) name, value
      FROM "Feature"
      WHERE symbol = ${symbol} AND "asOf" <= ${date}
      ORDER BY name, "asOf" DESC
    `;

    const features: RawFeatures = {};
    for (const row of rows) {
      features[row.name as FeatureName] = row.value;
    }
    return features;
  }

  /** Lấy lịch sử feature của coin để tính z-score (tối đa 90 obs gần nhất). */
  async getFeatureHistory(symbol: string, name: FeatureName, asOf: Date, limit = 90): Promise<number[]> {
    const rows = await this.prisma.$queryRaw<{ value: number }[]>`
      SELECT value FROM "Feature"
      WHERE symbol = ${symbol} AND name = ${name} AND "asOf" <= ${asOf}
      ORDER BY "eventDate" DESC
      LIMIT ${limit}
    `;
    return rows.map((r: { value: number }) => r.value).reverse(); // chronological order
  }

  /** Lưu wide-format snapshot sau normalize (read-model). */
  async upsertSnapshot(params: {
    symbol: string;
    scoredAt: Date;
    features: Record<string, number>;
    confidence: Confidence;
  }) {
    return this.prisma.featureSnapshot.upsert({
      where: { symbol_scoredAt: { symbol: params.symbol, scoredAt: params.scoredAt } },
      create: { ...params },
      update: { features: params.features, confidence: params.confidence },
    });
  }

  /** Lấy snapshot mới nhất của toàn universe tại một thời điểm. */
  async getLatestSnapshots(scoredAt: Date): Promise<Map<string, Record<string, number>>> {
    const rows = await this.prisma.featureSnapshot.findMany({
      where: { scoredAt },
      select: { symbol: true, features: true },
    });
    const map = new Map<string, Record<string, number>>();
    for (const row of rows) map.set(row.symbol, row.features as Record<string, number>);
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

    const rows = await this.prisma.$queryRaw<{ symbol: string; name: string; value: number }[]>`
      SELECT symbol, name, value
      FROM "Feature"
      WHERE symbol = ANY(${symbols}) AND "asOf" <= ${date}
      ORDER BY symbol, name, "asOf" DESC
    `;

    // Build map: symbol → feature → values (DESC order from query, need to reverse per group)
    const tempMap = new Map<string, Map<string, number[]>>();
    for (const row of rows) {
      let symMap = tempMap.get(row.symbol);
      if (!symMap) { symMap = new Map(); tempMap.set(row.symbol, symMap); }
      let vals = symMap.get(row.name);
      if (!vals) { vals = []; symMap.set(row.name, vals); }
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
    candles: Array<{ date: string; open: number; high: number; low: number; close: number; volume: number; quoteVol: number }>,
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
