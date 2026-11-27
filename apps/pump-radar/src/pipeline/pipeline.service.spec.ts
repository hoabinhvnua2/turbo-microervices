import { Test, TestingModule } from '@nestjs/testing';
import { getQueueToken, getFlowProducerToken } from '@nestjs/bullmq';
import { PipelineService, PIPELINE_FLOW } from './pipeline.service';
import { QUEUES, JOB_NAMES } from '@repo/contracts';
import { OUTCOME_HORIZON_MS } from './pipeline.util';

const queueMock = {
  add: jest.fn().mockResolvedValue({ id: 'outcome-job-id' }),
};
const flowMock = {
  add: jest.fn().mockResolvedValue({ job: { id: 'signal-root-id' } }),
};

describe('PipelineService', () => {
  let service: PipelineService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PipelineService,
        { provide: getQueueToken(QUEUES.PIPELINE), useValue: queueMock },
        { provide: getFlowProducerToken(PIPELINE_FLOW), useValue: flowMock },
      ],
    }).compile();
    service = module.get(PipelineService);
  });

  const lastFlow = () => flowMock.add.mock.calls[0][0];

  it('builds a barrier flow tree: signal → score → normalize → [3 ingest]', async () => {
    await service.startPipelineRun({ runId: 'run-1', date: new Date('2026-10-28T12:00:00Z') });

    expect(flowMock.add).toHaveBeenCalledTimes(1);
    const root = lastFlow();
    // Root = signal (cha ngoài cùng)
    expect(root.name).toBe(JOB_NAMES.FIRE_SIGNAL);
    const score = root.children[0];
    expect(score.name).toBe(JOB_NAMES.SCORE);
    const normalize = score.children[0];
    expect(normalize.name).toBe(JOB_NAMES.NORMALIZE);
    // Barrier thật: normalize có đúng 3 ingest children
    expect(normalize.children).toHaveLength(3);
    expect(normalize.children.map((c: any) => c.name).sort()).toEqual(
      [JOB_NAMES.INGEST_MARKET, JOB_NAMES.INGEST_ONCHAIN, JOB_NAMES.INGEST_SOCIAL].sort(),
    );
  });

  it('all flow jobs go to the PIPELINE queue with stable jobIds', async () => {
    await service.startPipelineRun({ runId: 'r', date: new Date('2026-10-28T00:00:00Z') });
    const root = lastFlow();
    const normalize = root.children[0].children[0];
    expect(root.queueName).toBe(QUEUES.PIPELINE);
    expect(root.opts.jobId).toBe('r:signal');
    expect(root.children[0].opts.jobId).toBe('r:score');
    expect(normalize.opts.jobId).toBe('r:normalize');
    expect(normalize.children.map((c: any) => c.opts.jobId).sort()).toEqual([
      'r:ingest:market',
      'r:ingest:onchain',
      'r:ingest:social',
    ]);
  });

  it('normalizes date to UTC-midnight in every job payload (P0-2 idempotency)', async () => {
    await service.startPipelineRun({ runId: 'r', date: new Date('2026-10-28T13:45:03.123Z') });
    const root = lastFlow();
    const normalize = root.children[0].children[0];
    const ingest = normalize.children[0];
    expect(root.data.date).toBe('2026-10-28T00:00:00.000Z');
    expect(normalize.data.date).toBe('2026-10-28T00:00:00.000Z');
    expect(ingest.data.date).toBe('2026-10-28T00:00:00.000Z');
    // Outcome job cũng dùng cùng ngày canonical
    expect(queueMock.add.mock.calls[0][1].date).toBe('2026-10-28T00:00:00.000Z');
  });

  it('enqueues outcome as a delayed job (horizon) outside the barrier tree', async () => {
    await service.startPipelineRun({ runId: 'r', date: new Date('2026-10-28T00:00:00Z') });
    expect(queueMock.add).toHaveBeenCalledTimes(1);
    const [name, , opts] = queueMock.add.mock.calls[0];
    expect(name).toBe(JOB_NAMES.EVAL_OUTCOME);
    expect(opts.delay).toBe(OUTCOME_HORIZON_MS);
    expect(opts.jobId).toBe('r:outcome');
  });

  it('returns runId', async () => {
    const result = await service.startPipelineRun({
      runId: 'abc',
      date: new Date('2026-10-28T00:00:00Z'),
    });
    expect(result).toEqual({ runId: 'abc' });
  });
});
