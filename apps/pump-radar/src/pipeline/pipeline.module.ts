import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { QUEUES, SERVICES } from '@repo/contracts';
import { PipelineService, PIPELINE_FLOW } from './pipeline.service';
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
    BullModule.registerFlowProducer({ name: PIPELINE_FLOW }),
    FeatureStoreModule,
    CollectorsModule,
    // Redis publisher — SignalProcessor emit domain events tới notification-service
    ClientsModule.registerAsync([
      {
        name: SERVICES.NOTIFICATION,
        inject: [ConfigService],
        useFactory: (config: ConfigService) => {
          const url = new URL(config.getOrThrow<string>('REDIS_URL'));
          return {
            transport: Transport.REDIS,
            options: {
              host: url.hostname,
              port: Number(url.port || 6379),
              password: url.password || undefined,
            },
          };
        },
      },
    ]),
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
