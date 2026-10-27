import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { BullModule } from '@nestjs/bullmq';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { ScheduleModule } from '@nestjs/schedule';
import { SERVICES } from '@repo/contracts';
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

    // Redis publisher — emit domain events tới notification-service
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
