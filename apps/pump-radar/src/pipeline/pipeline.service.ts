import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue, InjectFlowProducer } from '@nestjs/bullmq';
import { FlowProducer, Queue } from 'bullmq';
import { JOB_NAMES, QUEUES } from '@repo/contracts';
import { OUTCOME_HORIZON_MS, startOfUtcDay } from './pipeline.util';

export const PIPELINE_FLOW = 'pump-radar-pipeline-flow';

export interface PipelineRunOptions {
  runId: string; // UUID — idempotency key cho cả pipeline run
  date: Date; // ngày chấm điểm (D); sẽ được chuẩn hóa về UTC-midnight
}

@Injectable()
export class PipelineService {
  private readonly logger = new Logger(PipelineService.name);

  constructor(
    @InjectQueue(QUEUES.PIPELINE) private readonly queue: Queue,
    @InjectFlowProducer(PIPELINE_FLOW) private readonly flow: FlowProducer,
  ) {}

  /**
   * Kick-off một pipeline run theo thứ tự bậc:
   *   ingest (song song) → normalize (barrier) → score → signal → outcome (trễ)
   *
   * BARRIER THẬT (C2): dùng BullMQ FlowProducer — một job cha chỉ chạy sau khi
   * TẤT CẢ job con hoàn thành. Cây phụ thuộc (cha ở trên, con ở dưới):
   *   signal → score → normalize → [ingestMarket, ingestOnchain, ingestSocial]
   * Nhờ vậy normalize (cross-sectional) chắc chắn thấy đủ universe đã ingest.
   *
   * outcome là delayed job độc lập (chạy sau horizon ngày), không nằm trong cây.
   *
   * Mọi tầng dùng chung "ngày D canonical" = UTC-midnight để join theo ngày
   * (scoredAt / Score.date / Signal) khớp và idempotent khi re-run cùng ngày.
   */
  async startPipelineRun(opts: PipelineRunOptions) {
    const { runId } = opts;
    const dayD = startOfUtcDay(opts.date);
    const date = dayD.toISOString();
    const data = { runId, date };
    this.logger.log(`Starting pipeline run ${runId} for ${date.slice(0, 10)}`);

    const backoff = { type: 'exponential' as const, delay: 5000 };

    // ── Cây barrier: signal(cha) → score → normalize → 3×ingest(lá) ──────────
    const tree = await this.flow.add({
      name: JOB_NAMES.FIRE_SIGNAL,
      queueName: QUEUES.PIPELINE,
      data,
      opts: { jobId: `${runId}:signal`, attempts: 2 },
      children: [
        {
          name: JOB_NAMES.SCORE,
          queueName: QUEUES.PIPELINE,
          data,
          opts: { jobId: `${runId}:score`, attempts: 2 },
          children: [
            {
              name: JOB_NAMES.NORMALIZE,
              queueName: QUEUES.PIPELINE,
              data,
              opts: { jobId: `${runId}:normalize`, attempts: 2 },
              children: [
                {
                  name: JOB_NAMES.INGEST_MARKET,
                  queueName: QUEUES.PIPELINE,
                  data,
                  opts: { jobId: `${runId}:ingest:market`, attempts: 3, backoff },
                },
                {
                  name: JOB_NAMES.INGEST_ONCHAIN,
                  queueName: QUEUES.PIPELINE,
                  data,
                  opts: { jobId: `${runId}:ingest:onchain`, attempts: 3, backoff },
                },
                {
                  name: JOB_NAMES.INGEST_SOCIAL,
                  queueName: QUEUES.PIPELINE,
                  data,
                  opts: { jobId: `${runId}:ingest:social`, attempts: 3, backoff },
                },
              ],
            },
          ],
        },
      ],
    });

    // ── Outcome (delayed — chạy sau horizon ngày, độc lập với cây barrier) ────
    await this.queue.add(JOB_NAMES.EVAL_OUTCOME, data, {
      jobId: `${runId}:outcome`,
      delay: OUTCOME_HORIZON_MS,
      attempts: 3,
    });

    this.logger.log(`Pipeline run ${runId} queued (flow root signal=${tree.job.id})`);
    return { runId };
  }
}
