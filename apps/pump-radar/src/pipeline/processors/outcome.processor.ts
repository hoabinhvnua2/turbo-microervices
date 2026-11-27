import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { JOB_NAMES, QUEUES } from '@repo/contracts';
import { PrismaService } from '../../prisma/prisma.service';
import {
  OUTCOME_HORIZON_MS,
  addUtcDays,
  startOfUtcDay,
  OUTCOME_HORIZON_DAYS,
} from '../pipeline.util';

export interface OutcomeJobData {
  runId: string;
  date: string; // ngày bắn signal
}

/**
 * Outcome loop — delayed job chạy sau horizon ngày (14d).
 * Đo forward return thực tế (coin − BTC) → cập nhật Signal.outcome + rolling precision.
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

    this.logger.log(
      `[${runId}] outcome eval for signals fired around ${signalDate.toISOString().slice(0, 10)}`,
    );

    // Lấy các signal "open" đã đủ horizon ngày (firedAt <= now - 14d)
    const dueBefore = new Date(now.getTime() - OUTCOME_HORIZON_MS);
    const signals = await this.prisma.signal.findMany({
      where: { status: 'open', firedAt: { lte: dueBefore } },
    });

    for (const signal of signals) {
      const forwardReturn = await this.computeForwardReturn(signal.symbol, signal.firedAt);

      if (forwardReturn === null) {
        // Chưa đủ data trong cửa sổ → giữ nguyên, thử lại lần sau
        continue;
      }

      // Label: coin − BTC ≥ +30% trong horizon (D1 đã chốt)
      const outcome = forwardReturn >= 0.3 ? 'hit' : 'miss';

      // H-4: updateMany có điều kiện status='open' → nếu một outcome job khác đã
      // xử lý signal này (race giữa các run), update ở đây là no-op (count=0).
      const { count } = await this.prisma.signal.updateMany({
        where: { id: signal.id, status: 'open' },
        data: {
          evaluatedAt: now,
          forwardReturn,
          outcome,
          status: 'played_out',
        },
      });
      if (count === 0) continue; // đã bị job khác xử lý

      this.logger.log(
        `Signal ${signal.symbol} evaluated: ${outcome} (fwd=${(forwardReturn * 100).toFixed(1)}%)`,
      );
    }
  }

  /**
   * Forward return coin−BTC trên cửa sổ CỐ ĐỊNH [D0, D0+horizon] theo UTC-day,
   * KHÔNG phụ thuộc `now` (tránh cửa sổ co giãn khi job retry trễ).
   *   - D0 = startOfUtcDay(firedAt) → baseline tính TỪ ngày bắn (bao gồm candle D0).
   *   - Align coin & BTC theo cùng UTC-day: chỉ dùng ngày có đủ cả hai → không lệch pha.
   */
  private async computeForwardReturn(symbol: string, firedAt: Date): Promise<number | null> {
    const start = startOfUtcDay(firedAt);
    const end = addUtcDays(start, OUTCOME_HORIZON_DAYS);

    const [coinCandles, btcCandles] = await Promise.all([
      this.prisma.priceCandle.findMany({
        where: { symbol, openTime: { gte: start, lte: end } },
        orderBy: { openTime: 'asc' },
        select: { openTime: true, close: true },
      }),
      this.prisma.priceCandle.findMany({
        where: { symbol: 'BTC', openTime: { gte: start, lte: end } },
        orderBy: { openTime: 'asc' },
        select: { openTime: true, close: true },
      }),
    ]);

    // Align theo UTC-day: chỉ giữ ngày có cả coin lẫn BTC.
    const btcByDay = new Map<number, number>(
      btcCandles.map((c) => [startOfUtcDay(c.openTime).getTime(), c.close]),
    );
    const aligned: { day: number; coin: number; btc: number }[] = [];
    for (const c of coinCandles) {
      const day = startOfUtcDay(c.openTime).getTime();
      const btc = btcByDay.get(day);
      if (btc !== undefined && c.close > 0 && btc > 0) {
        aligned.push({ day, coin: c.close, btc });
      }
    }

    if (aligned.length < 2) return null;

    const first = aligned[0];
    const last = aligned[aligned.length - 1];
    const coinReturn = last.coin / first.coin - 1;
    const btcReturn = last.btc / first.btc - 1;
    return coinReturn - btcReturn;
  }
}
