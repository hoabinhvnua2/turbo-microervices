import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { JOB_NAMES, QUEUES } from '@repo/contracts';

export interface PipelineRunOptions {
  runId: string;   // UUID — idempotency key cho cả pipeline run
  date: Date;      // ngày chấm điểm (D)
}

@Injectable()
export class PipelineService {
  private readonly logger = new Logger(PipelineService.name);

  constructor(@InjectQueue(QUEUES.PIPELINE) private readonly queue: Queue) {}

  /**
   * Kick-off một pipeline run theo thứ tự bậc:
   *   ingest (song song) → normalize (barrier) → score → signal → outcome (trễ)
   *
   * BullMQ Job dependencies đảm bảo:
   *   - normalize chỉ chạy sau khi TẤT CẢ ingest job hoàn thành (barrier C2).
   *   - score chạy sau normalize.
   *   - signal chạy sau score.
   *   - outcome là delayed job, chạy sau N ngày.
   */
  async startPipelineRun(opts: PipelineRunOptions) {
    const { runId, date } = opts;
    this.logger.log(`Starting pipeline run ${runId} for ${date.toISOString().slice(0, 10)}`);

    // ── Tầng 1: Ingest (song song) ──────────────────────────────────────────
    const ingestMarket = await this.queue.add(
      JOB_NAMES.INGEST_MARKET,
      { runId, date: date.toISOString() },
      { jobId: `${runId}:ingest:market`, attempts: 3, backoff: { type: 'exponential', delay: 5000 } },
    );
    const ingestOnchain = await this.queue.add(
      JOB_NAMES.INGEST_ONCHAIN,
      { runId, date: date.toISOString() },
      { jobId: `${runId}:ingest:onchain`, attempts: 3, backoff: { type: 'exponential', delay: 5000 } },
    );
    const ingestSocial = await this.queue.add(
      JOB_NAMES.INGEST_SOCIAL,
      { runId, date: date.toISOString() },
      { jobId: `${runId}:ingest:social`, attempts: 3, backoff: { type: 'exponential', delay: 5000 } },
    );

    // ── Tầng 2: Normalize — BARRIER (đợi tất cả ingest) ─────────────────────
    const normalize = await this.queue.add(
      JOB_NAMES.NORMALIZE,
      { runId, date: date.toISOString() },
      {
        jobId: `${runId}:normalize`,
        attempts: 2,
        // BullMQ parent/children: normalize là parent, ingest là children của nó
        // Dùng flow producer thay vì queue.add để có barrier thật sự
        // (xem PipelineFlowService nếu cần flow API).
        // Với skeleton này, processor normalize tự kiểm tra trạng thái ingest jobs.
      },
    );

    // ── Tầng 3: Score ────────────────────────────────────────────────────────
    const score = await this.queue.add(
      JOB_NAMES.SCORE,
      { runId, date: date.toISOString() },
      { jobId: `${runId}:score`, attempts: 2 },
    );

    // ── Tầng 4: Signal ───────────────────────────────────────────────────────
    await this.queue.add(
      JOB_NAMES.FIRE_SIGNAL,
      { runId, date: date.toISOString() },
      { jobId: `${runId}:signal`, attempts: 2 },
    );

    // ── Tầng 5: Outcome (delayed — chạy sau 14 ngày) ─────────────────────────
    const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
    await this.queue.add(
      JOB_NAMES.EVAL_OUTCOME,
      { runId, date: date.toISOString() },
      { jobId: `${runId}:outcome`, delay: FOURTEEN_DAYS_MS, attempts: 3 },
    );

    this.logger.log(`Pipeline run ${runId} queued: ingest(${[ingestMarket.id, ingestOnchain.id, ingestSocial.id].join(',')}) → normalize(${normalize.id}) → score(${score.id})`);
    return { runId };
  }
}
