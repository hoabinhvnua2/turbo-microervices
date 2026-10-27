import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PipelineService } from './pipeline.service';

@Injectable()
export class PipelineScheduler {
  private readonly logger = new Logger(PipelineScheduler.name);

  constructor(private readonly pipelineService: PipelineService) {}

  @Cron('15 0 * * *', { timeZone: 'UTC', name: 'daily-pipeline' })
  async triggerDailyPipeline() {
    const today = new Date().toISOString().slice(0, 10);
    const runId = `run-${today}`;
    this.logger.log(`Triggering daily pipeline: ${runId}`);
    await this.pipelineService.startPipelineRun({ runId, date: new Date() });
  }
}
