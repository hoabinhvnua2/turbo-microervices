import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from './prisma/prisma.module';
import { FeatureStoreModule } from './feature-store/feature-store.module';
import { PipelineModule } from './pipeline/pipeline.module';
import { CollectorsModule } from './collectors/collectors.module';
import { ScoringModule } from './scoring/scoring.module';
import { MonitoringModule } from './monitoring/monitoring.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env'] }),

    // BullMQ — dùng Redis sẵn có
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: { url: config.getOrThrow<string>('REDIS_URL') },
        defaultJobOptions: { removeOnComplete: 100, removeOnFail: 200 },
      }),
    }),

    ScheduleModule.forRoot(),
    PrismaModule,
    FeatureStoreModule,
    CollectorsModule,
    PipelineModule,
    ScoringModule,
    MonitoringModule,
  ],
})
export class AppModule {}
