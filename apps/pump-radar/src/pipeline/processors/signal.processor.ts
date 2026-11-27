import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { Job } from 'bullmq';
import { EVENTS, JOB_NAMES, QUEUES, SERVICES, type CoinSignalFiredEvent } from '@repo/contracts';
import { shouldFireSignal, DEFAULT_MODEL_CONFIG } from '@repo/scoring-core';
import type { PumpScoreResult } from '@repo/scoring-core';
import { PrismaService } from '../../prisma/prisma.service';

export interface SignalJobData {
  runId: string;
  date: string;
}

@Processor(QUEUES.PIPELINE)
export class SignalProcessor extends WorkerHost {
  private readonly logger = new Logger(SignalProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(SERVICES.NOTIFICATION) private readonly events: ClientProxy,
  ) {
    super();
  }

  async process(job: Job<SignalJobData>): Promise<void> {
    if (job.name !== JOB_NAMES.FIRE_SIGNAL) return;
    const date = new Date(job.data.date);
    const runId = job.data.runId;

    this.logger.log(`[${runId}] signal check for ${date.toISOString().slice(0, 10)}`);

    const config = DEFAULT_MODEL_CONFIG;

    // Lấy scores vừa tính
    const scores = await this.prisma.score.findMany({
      where: { date, modelVersion: config.version },
      orderBy: { pumpScore: 'desc' },
    });

    const now = new Date();
    let fired = 0;

    // H-4: idempotency — coin đã có signal cho ngày D này rồi thì bỏ qua (retry/race-safe).
    const alreadyFiredToday = new Set(
      (await this.prisma.signal.findMany({ where: { dateD: date }, select: { symbol: true } })).map(
        (s) => s.symbol,
      ),
    );

    for (const score of scores) {
      if (alreadyFiredToday.has(score.symbol)) continue;

      // Kiểm tra cooldown
      const existing = await this.prisma.signal.findFirst({
        where: {
          symbol: score.symbol,
          status: 'open',
          cooldownUntil: { gt: now },
        },
      });
      if (existing) continue;

      const result = {
        pumpScore: score.pumpScore,
        rawScore: score.pumpScore,
        regimeFactor: score.regimeFactor,
        activeGroups: this.countActiveGroups(score),
        subScores: {
          technicalScore: score.technicalScore,
          derivativesScore: score.derivativesScore,
          onchainScore: score.onchainScore,
          narrativeScore: score.narrativeScore,
          fundamentalScore: score.fundamentalScore,
        },
        confidence: score.confidence as 'high' | 'low',
        reasons: (score.reasons as any[]) ?? [],
      } satisfies PumpScoreResult;

      if (!shouldFireSignal(result, config)) continue;

      const severity = score.pumpScore >= 85 ? 'high' : score.pumpScore >= 75 ? 'medium' : 'low';
      const cooldownUntil = new Date(now.getTime() + config.cooldownDays * 24 * 60 * 60 * 1000);
      const topReason = (score.reasons as any[])?.[0]?.feature ?? 'multiple signals';

      const created = await this.prisma.signal.create({
        data: {
          symbol: score.symbol,
          dateD: date, // H-4: ngày D canonical — khớp @@unique([symbol, dateD])
          firedAt: now,
          pumpScore: score.pumpScore,
          severity,
          reason: `PumpScore ${score.pumpScore.toFixed(1)} — leading: ${topReason}`,
          cooldownUntil,
          status: 'open',
        },
      });
      fired++;
      this.logger.log(
        `🚀 Signal fired: ${score.symbol} (score=${score.pumpScore.toFixed(1)}, ${severity})`,
      );

      // Publish Redis event → notification-service
      const payload: CoinSignalFiredEvent = {
        signalId: created.id,
        symbol: score.symbol,
        firedAt: now.toISOString(),
        pumpScore: score.pumpScore,
        severity,
        reason: `PumpScore ${score.pumpScore.toFixed(1)} — leading: ${topReason}`,
      };
      this.events.emit(EVENTS.COIN_SIGNAL_FIRED, payload);
    }

    this.logger.log(`[${runId}] signal done: ${fired} signals fired`);
  }

  private countActiveGroups(score: {
    technicalScore: number;
    derivativesScore: number;
    onchainScore: number;
    narrativeScore: number;
    fundamentalScore: number;
  }): number {
    // Nhóm "active" = sub-score khác giá trị neutral (50)
    return [
      score.technicalScore,
      score.derivativesScore,
      score.onchainScore,
      score.narrativeScore,
      score.fundamentalScore,
    ].filter((s) => Math.abs(s - 50) > 5).length;
  }
}
