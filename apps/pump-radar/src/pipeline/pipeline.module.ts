import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ClientsModule } from '@nestjs/microservices';
import { QUEUES, SERVICES } from '@repo/contracts';
import { PipelineService } from './pipeline.service';
import { PipelineScheduler } from './pipeline.scheduler';
import { IngestProcessor } from './processors/ingest.processor';
import { NormalizeProcessor } from './processors/normalize.processor';
import { ScoreProcessor } from './processors/score.processor';
import { SignalProcessor } from './processors/signal.processor';
import { OutcomeProcessor } from './processors/outcome.processor';
import { FeatureStoreModule } from '../feature-store/feature-store.module';
import { CollectorsModule } from '../collectors/collectors.module';

@Module({
  imports: [
    BullModule.registerQueue({ name: QUEUES.PIPELINE }),
    FeatureStoreModule,
    CollectorsModule,
    // Re-export ClientProxy từ AppModule để SignalProcessor inject được
    ClientsModule,
  ],
  providers: [
    PipelineService,
    PipelineScheduler,
    IngestProcessor,
    NormalizeProcessor,
    ScoreProcessor,
    SignalProcessor,
    OutcomeProcessor,
  ],
  exports: [PipelineService],
})
export class PipelineModule {}
