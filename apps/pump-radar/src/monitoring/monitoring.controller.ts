import {
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { CollectorHealthService } from './collector-health.service';
import { ModelCalibrationService } from './model-calibration.service';
import { DataQualityService } from './data-quality.service';
import { ScoringService } from '../scoring/scoring.service';
import { CreateModelConfigDto } from './create-model-config.dto';
import { ClampOutlierDto } from './clamp-outlier.dto';

@Controller()
export class MonitoringController {
  constructor(
    private readonly health: CollectorHealthService,
    private readonly calibration: ModelCalibrationService,
    private readonly quality: DataQualityService,
    private readonly scoring: ScoringService,
  ) {}

  // ─── P5-1: Monitor dashboard ──────────────────────────────────────────────

  @Get('metrics/monitor')
  getMonitor(@Query('driftDays', new DefaultValuePipe(14), ParseIntPipe) driftDays: number) {
    return this.scoring.getMonitorMetrics(driftDays);
  }

  // ─── P5-2: Collector health ───────────────────────────────────────────────

  @Get('metrics/health')
  getHealth(
    @Query('days', new DefaultValuePipe(7), ParseIntPipe) days: number,
    @Query('expected', new DefaultValuePipe(60), ParseIntPipe) expected: number,
  ) {
    return this.health.getRecentHealth(days, expected);
  }

  // ─── P5-3: Model calibration ──────────────────────────────────────────────

  @Get('model-config')
  listModelConfigs() {
    return this.calibration.listConfigs();
  }

  @Post('model-config')
  createModelConfig(@Body() body: CreateModelConfigDto) {
    return this.calibration.createConfig(body);
  }

  @Post('model-config/:version/activate')
  @HttpCode(200)
  activateModelConfig(@Param('version') version: string) {
    return this.calibration.activateConfig(version);
  }

  @Get('model-config/compare')
  compareModelVersions(@Query('versionA') versionA: string, @Query('versionB') versionB: string) {
    return this.calibration.compareVersions(versionA, versionB);
  }

  // ─── P5-4: Data quality ───────────────────────────────────────────────────

  @Get('metrics/quality/gaps')
  getDataGaps(@Query('from') from: string, @Query('to') to: string) {
    return this.quality.getDataGapReport(new Date(from), new Date(to));
  }

  @Get('metrics/quality/outliers')
  getOutliers(
    @Query('feature') feature: string,
    @Query('window', new DefaultValuePipe(30), ParseIntPipe) window: number,
  ) {
    return this.quality.detectOutliers(feature, window);
  }

  @Post('metrics/quality/clamp')
  @HttpCode(200)
  clampOutlier(@Body() body: ClampOutlierDto) {
    return this.quality.clampOutlier(body.featureId, body.featureName, body.windowDays);
  }
}
