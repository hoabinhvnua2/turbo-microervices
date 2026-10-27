import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ScoringModule } from '../scoring/scoring.module';
import { CollectorHealthService } from './collector-health.service';
import { ModelCalibrationService } from './model-calibration.service';
import { DataQualityService } from './data-quality.service';
import { MonitoringController } from './monitoring.controller';

@Module({
  imports: [PrismaModule, ScoringModule],
  providers: [CollectorHealthService, ModelCalibrationService, DataQualityService],
  controllers: [MonitoringController],
  exports: [CollectorHealthService, DataQualityService],
})
export class MonitoringModule {}
