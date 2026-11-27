import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { JOB_NAMES, QUEUES } from '@repo/contracts';
import { normalizeUniverse, FEATURE_GROUP, type FeatureName } from '@repo/scoring-core';
import type { RawFeatures, NormalizedFeatures, FeatureConfidences } from '@repo/scoring-core';
import { FeatureStoreService } from '../../feature-store/feature-store.service';

export interface NormalizeJobData {
  runId: string;
  date: string;
}

/**
 * Normalize — BARRIER trong pipeline.
 * Chỉ chạy sau khi tất cả ingest job hoàn thành (đảm bảo bởi BullMQ job ordering).
 * Cross-sectional: cần đủ tất cả coin của universe trong ngày.
 */
@Processor(QUEUES.PIPELINE)
export class NormalizeProcessor extends WorkerHost {
  private readonly logger = new Logger(NormalizeProcessor.name);

  constructor(private readonly featureStore: FeatureStoreService) {
    super();
  }

  async process(job: Job<NormalizeJobData>): Promise<void> {
    if (job.name !== JOB_NAMES.NORMALIZE) return;
    const date = new Date(job.data.date);
    const runId = job.data.runId;

    this.logger.log(`[${runId}] normalize barrier for ${date.toISOString().slice(0, 10)}`);

    // Get real active symbols from feature store
    const symbols = await this.featureStore.getActiveSymbolsAsOf(date);
    if (symbols.length === 0) {
      this.logger.warn(`[${runId}] Universe rỗng — bỏ qua normalize`);
      return;
    }

    // Raw features + per-feature confidence for each coin (as-of D)
    const universe = new Map<string, RawFeatures>();
    const confidenceBySymbol = new Map<string, FeatureConfidences>();
    for (const symbol of symbols) {
      const { features, confidences } = await this.featureStore.getLatestFeaturesAsOf(symbol, date);
      if (Object.keys(features).length > 0) {
        universe.set(symbol, features);
        confidenceBySymbol.set(symbol, confidences);
      }
    }

    if (universe.size === 0) {
      this.logger.warn(`[${runId}] Universe rỗng sau getLatestFeaturesAsOf — bỏ qua normalize`);
      return;
    }

    // Histories batch for z-score computation
    const histories = await this.featureStore.getUniverseHistoriesBatch(
      Array.from(universe.keys()),
      date,
    );

    // Normalize (cross-sectional barrier)
    const normalized = normalizeUniverse(universe, histories);

    // Confidence: high if >= 2 active feature groups, else low
    const confidenceFor = (f: NormalizedFeatures): 'high' | 'low' => {
      const active = new Set(Object.keys(f).map((k) => FEATURE_GROUP[k as FeatureName])).size;
      return active >= 2 ? 'high' : 'low';
    };

    // H-3: ghi atomic trong 1 transaction — không để snapshot nửa vời cho downstream đọc.
    // Wide-format lưu {value, confidence} mỗi feature → scoring down-weight feature 'low'.
    await this.featureStore.upsertSnapshotsAtomic(
      [...normalized.entries()].map(([symbol, features]) => {
        const conf = confidenceBySymbol.get(symbol) ?? {};
        const cells: Record<string, { value: number; confidence: 'high' | 'low' }> = {};
        for (const [name, value] of Object.entries(features) as [FeatureName, number][]) {
          cells[name] = { value, confidence: conf[name] === 'low' ? 'low' : 'high' };
        }
        return { symbol, scoredAt: date, features: cells, confidence: confidenceFor(features) };
      }),
    );

    this.logger.log(`[${runId}] normalize done: ${normalized.size} coins`);
  }
}
