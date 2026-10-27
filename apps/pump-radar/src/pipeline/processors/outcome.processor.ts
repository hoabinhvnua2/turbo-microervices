import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { JOB_NAMES, QUEUES } from '@repo/contracts';
import { PrismaService } from '../../prisma/prisma.service';

export interface OutcomeJobData {
  runId: string;
  date: string; // ngày bắn signal
}

/**
 * Outcome loop — delayed job chạy sau N ngày (mặc định 14d).
 * Đo forward return thực tế → cập nhật Signal.outcome + rolling precision.
 */
@Processor(QUEUES.PIPELINE)
export class OutcomeProcessor extends WorkerHost {
  private readonly logger = new Logger(OutcomeProcessor.name);

  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async process(job: Job<OutcomeJobData>): Promise<void> {
    if (job.name !== JOB_NAMES.EVAL_OUTCOME) return;
    const signalDate = new Date(job.data.date);
    const now = new Date();
    const runId = job.data.runId;

    this.logger.log(`[${runId}] outcome eval for signals fired around ${signalDate.toISOString().slice(0, 10)}`);

    // Lấy các signal "open" đã đủ 14 ngày
    const signals = await this.prisma.signal.findMany({
      where: {
        status: 'open',
        firedAt: { lte: new Date(now.getTime() - 13 * 24 * 60 * 60 * 1000) },
      },
    });

    for (const signal of signals) {
      // Placeholder: so sánh giá firedAt vs now từ feature store / market data
      // Phase 1: đọc PriceCandle → tính forward return
      const forwardReturn = await this.computeForwardReturn(signal.symbol, signal.firedAt, now);

      if (forwardReturn === null) {
        // Chưa có data → giữ nguyên
        continue;
      }

      // Label: +30% vs BTC trong 14 ngày (D1 đã chốt)
      // Placeholder: chưa trừ BTC return → sẽ implement đầy đủ ở Phase 1
      const outcome = forwardReturn >= 0.3 ? 'hit' : 'miss';

      await this.prisma.signal.update({
        where: { id: signal.id },
        data: {
          evaluatedAt: now,
          forwardReturn,
          outcome,
          status: 'played_out',
        },
      });

      this.logger.log(`Signal ${signal.symbol} evaluated: ${outcome} (fwd=${(forwardReturn * 100).toFixed(1)}%)`);
    }
  }

  private async computeForwardReturn(symbol: string, from: Date, to: Date): Promise<number | null> {
    const [coinCandles, btcCandles] = await Promise.all([
      this.prisma.priceCandle.findMany({
        where: { symbol, openTime: { gte: from, lte: to } },
        orderBy: { openTime: 'asc' },
        select: { close: true },
      }),
      this.prisma.priceCandle.findMany({
        where: { symbol: 'BTC', openTime: { gte: from, lte: to } },
        orderBy: { openTime: 'asc' },
        select: { close: true },
      }),
    ]);

    if (coinCandles.length < 2 || btcCandles.length < 2) return null;

    const coinReturn = coinCandles[coinCandles.length - 1].close / coinCandles[0].close - 1;
    const btcReturn = btcCandles[btcCandles.length - 1].close / btcCandles[0].close - 1;
    return coinReturn - btcReturn;
  }
}
