import { Test, TestingModule } from '@nestjs/testing';
import { PipelineScheduler } from './pipeline.scheduler';
import { PipelineService } from './pipeline.service';

const pipelineServiceMock = {
  startPipelineRun: jest.fn().mockResolvedValue({ runId: 'run-2024-04-01' }),
};

describe('PipelineScheduler', () => {
  let scheduler: PipelineScheduler;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PipelineScheduler,
        { provide: PipelineService, useValue: pipelineServiceMock },
      ],
    }).compile();
    scheduler = module.get(PipelineScheduler);
  });

  it('triggerDailyPipeline — calls startPipelineRun with runId matching /^run-\\d{4}-\\d{2}-\\d{2}$/', async () => {
    await scheduler.triggerDailyPipeline();

    expect(pipelineServiceMock.startPipelineRun).toHaveBeenCalledTimes(1);
    const args = pipelineServiceMock.startPipelineRun.mock.calls[0][0];
    expect(args.runId).toMatch(/^run-\d{4}-\d{2}-\d{2}$/);
    expect(args.date).toBeInstanceOf(Date);
  });

  it('triggerDailyPipeline — runId contains current date', async () => {
    const todayStr = new Date().toISOString().slice(0, 10);
    await scheduler.triggerDailyPipeline();

    const args = pipelineServiceMock.startPipelineRun.mock.calls[0][0];
    expect(args.runId).toBe(`run-${todayStr}`);
  });
});
