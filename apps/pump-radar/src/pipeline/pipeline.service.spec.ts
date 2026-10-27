import { Test, TestingModule } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { PipelineService } from './pipeline.service';
import { QUEUES } from '@repo/contracts';

const queueMock = {
  add: jest.fn().mockResolvedValue({ id: 'mock-job-id' }),
};

describe('PipelineService', () => {
  let service: PipelineService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PipelineService,
        { provide: getQueueToken(QUEUES.PIPELINE), useValue: queueMock },
      ],
    }).compile();
    service = module.get(PipelineService);
  });

  it('startPipelineRun — enqueue đúng 5 job stages', async () => {
    await service.startPipelineRun({ runId: 'run-1', date: new Date('2024-01-01') });
    // ingest:market, ingest:onchain, ingest:social, normalize, score, signal, outcome = 7 jobs
    expect(queueMock.add).toHaveBeenCalledTimes(7);
  });

  it('startPipelineRun — job ingest:market có đúng jobId prefix', async () => {
    const runId = 'test-run';
    await service.startPipelineRun({ runId, date: new Date('2024-01-01') });
    const calls = queueMock.add.mock.calls as [string, unknown, { jobId: string }][];
    const marketJobId = calls.find((c) => c[2]?.jobId?.includes('ingest:market'))?.[2]?.jobId;
    expect(marketJobId).toBe(`${runId}:ingest:market`);
  });

  it('startPipelineRun — outcome job có delay ≥ 14 ngày', async () => {
    await service.startPipelineRun({ runId: 'r', date: new Date() });
    const calls = queueMock.add.mock.calls as [string, unknown, { jobId: string; delay?: number }][];
    const outcomeCall = calls.find((c) => c[2]?.jobId?.includes('outcome'));
    const delay = outcomeCall?.[2]?.delay ?? 0;
    expect(delay).toBeGreaterThanOrEqual(14 * 24 * 60 * 60 * 1000);
  });

  it('startPipelineRun — trả về runId', async () => {
    const result = await service.startPipelineRun({ runId: 'abc', date: new Date() });
    expect(result).toEqual({ runId: 'abc' });
  });
});
