import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { JOB_NAMES, QUEUES } from '@repo/contracts';
import { computePumpScore, computeRegimeFactor, DEFAULT_MODEL_CONFIG } from '@repo/scoring-core';
import type { ModelConfig, NormalizedFeatures } from '@repo/scoring-core';
import { FeatureStoreService } from '../../feature-store/feature-store.service';
import { PrismaService } from '../../prisma/prisma.service';
import { Prisma } from '../../generated/prisma';

export interface ScoreJobData {
  runId: string;
  date: string;
}

@Processor(QUEUES.PIPELINE)
export class ScoreProcessor extends WorkerHost {
  private readonly logger = new Logger(ScoreProcessor.name);

  constructor(
    private readonly featureStore: FeatureStoreService,
    private readonly prisma: PrismaService,
  ) {
    super();
  }

  async process(job: Job<ScoreJobData>): Promise<void> {
    if (job.name !== JOB_NAMES.SCORE) return;
    const date = new Date(job.data.date);
    const runId = job.data.runId;

    this.logger.log(`[${runId}] score for ${date.toISOString().slice(0, 10)}`);

    // Get active model config from DB, fall back to default
    const dbConfig = await this.prisma.modelConfig.findFirst({ where: { active: true } });
    const config: ModelConfig = dbConfig
      ? {
          version: dbConfig.version,
          weights: dbConfig.weights as unknown as ModelConfig['weights'],
          thresholds: dbConfig.thresholds as unknown as ModelConfig['thresholds'],
          cooldownDays: dbConfig.cooldownDays,
        }
      : DEFAULT_MODEL_CONFIG;

    // Get BTC closes for regime computation
    const btcCloses = await this.featureStore.getBtcClosesAsOf(date, 60);
    const regimeFactor =
      btcCloses.length >= 50 ? computeRegimeFactor(btcCloses, btcCloses.length - 1) : 1.0; // default risk-on if insufficient data

    // Get normalized snapshots of universe
    const snapshots = await this.featureStore.getLatestSnapshots(date);
    if (snapshots.size === 0) {
      this.logger.warn(`[${runId}] Không có snapshot — bỏ qua score`);
      return;
    }

    const scores = [...snapshots.entries()].map(([symbol, { features, confidences }]) => {
      const result = computePumpScore(
        features as NormalizedFeatures,
        regimeFactor,
        config,
        confidences,
      );
      return {
        symbol,
        date,
        pumpScore: result.pumpScore,
        technicalScore: result.subScores.technicalScore,
        derivativesScore: result.subScores.derivativesScore,
        onchainScore: result.subScores.onchainScore,
        narrativeScore: result.subScores.narrativeScore,
        fundamentalScore: result.subScores.fundamentalScore,
        regimeFactor: result.regimeFactor,
        rank: 0, // will be updated after sort
        confidence: result.confidence,
        modelVersion: config.version,
        reasons: result.reasons,
      };
    });

    // Sort + assign rank
    scores.sort((a, b) => b.pumpScore - a.pumpScore);
    scores.forEach((s, i) => {
      s.rank = i + 1;
    });

    // H-3: upsert atomic trong 1 transaction — scores của ngày D ghi all-or-nothing,
    // downstream signal không đọc được bảng rank nửa vời.
    await this.prisma.$transaction(
      scores.map((s) =>
        this.prisma.score.upsert({
          where: {
            symbol_date_modelVersion: {
              symbol: s.symbol,
              date: s.date,
              modelVersion: s.modelVersion,
            },
          },
          create: { ...s, reasons: s.reasons as unknown as Prisma.InputJsonValue },
          update: {
            pumpScore: s.pumpScore,
            rank: s.rank,
            reasons: s.reasons as unknown as Prisma.InputJsonValue,
          },
        }),
      ),
    );

    this.logger.log(
      `[${runId}] scored ${scores.length} coins, top: ${scores[0]?.symbol} (${scores[0]?.pumpScore.toFixed(1)})`,
    );
  }
}
