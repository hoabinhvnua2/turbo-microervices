import { Test, TestingModule } from '@nestjs/testing';
import { MonitoringController } from './monitoring.controller';
import { CollectorHealthService } from './collector-health.service';
import { ModelCalibrationService } from './model-calibration.service';
import { DataQualityService } from './data-quality.service';
import { ScoringService } from '../scoring/scoring.service';

const mockMonitorMetrics = {
  windows: [
    { label: '7d', days: 7, total: 5, hits: 3, precision: 0.6, lift: 7.7 },
    { label: 'all', days: null, total: 20, hits: 10, precision: 0.5, lift: 6.45 },
  ],
  featureDrift: [
    { feature: 'rsVsBtc', currentMean: 0.7, prevMean: 0.4, meanShift: 0.3, driftPct: 0.75 },
  ],
};

const scoringMock = { getMonitorMetrics: jest.fn().mockResolvedValue(mockMonitorMetrics) };
const healthMock = { getRecentHealth: jest.fn().mockResolvedValue([]) };
const calibrationMock = {
  listConfigs: jest.fn().mockResolvedValue([]),
  createConfig: jest.fn(),
  activateConfig: jest.fn(),
  compareVersions: jest.fn(),
};
const qualityMock = {
  getDataGapReport: jest.fn().mockResolvedValue([]),
  detectOutliers: jest.fn().mockResolvedValue([]),
  clampOutlier: jest.fn(),
};

describe('MonitoringController', () => {
  let controller: MonitoringController;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [MonitoringController],
      providers: [
        { provide: ScoringService,             useValue: scoringMock },
        { provide: CollectorHealthService,     useValue: healthMock },
        { provide: ModelCalibrationService,    useValue: calibrationMock },
        { provide: DataQualityService,         useValue: qualityMock },
      ],
    }).compile();
    controller = module.get(MonitoringController);
  });

  it('getMonitor — calls getMonitorMetrics with driftDays param', async () => {
    const result = await controller.getMonitor(14);
    expect(scoringMock.getMonitorMetrics).toHaveBeenCalledWith(14);
    expect(result).toEqual(mockMonitorMetrics);
  });

  it('getHealth — calls getRecentHealth', async () => {
    await controller.getHealth(7, 60);
    expect(healthMock.getRecentHealth).toHaveBeenCalledWith(7, 60);
  });

  it('listModelConfigs — delegates to calibration', async () => {
    await controller.listModelConfigs();
    expect(calibrationMock.listConfigs).toHaveBeenCalledTimes(1);
  });

  it('createModelConfig — delegates to calibration', async () => {
    calibrationMock.createConfig.mockResolvedValue({ version: 'v2' });
    const result = await controller.createModelConfig({ version: 'v2' });
    expect(calibrationMock.createConfig).toHaveBeenCalledWith({ version: 'v2' });
    expect(result).toEqual({ version: 'v2' });
  });

  it('activateModelConfig — delegates to calibration', async () => {
    calibrationMock.activateConfig.mockResolvedValue({ version: 'v2', active: true });
    await controller.activateModelConfig('v2');
    expect(calibrationMock.activateConfig).toHaveBeenCalledWith('v2');
  });

  it('compareModelVersions — delegates with versionA + versionB', async () => {
    calibrationMock.compareVersions.mockResolvedValue({ winner: 'tie' });
    const result = await controller.compareModelVersions('v1', 'v2');
    expect(calibrationMock.compareVersions).toHaveBeenCalledWith('v1', 'v2');
    expect(result).toEqual({ winner: 'tie' });
  });

  it('getDataGaps — parses dates and delegates to quality service', async () => {
    await controller.getDataGaps('2024-01-01', '2024-01-07');
    expect(qualityMock.getDataGapReport).toHaveBeenCalledWith(
      new Date('2024-01-01'),
      new Date('2024-01-07'),
    );
  });

  it('getOutliers — delegates to quality service', async () => {
    await controller.getOutliers('rsVsBtc', 30);
    expect(qualityMock.detectOutliers).toHaveBeenCalledWith('rsVsBtc', 30);
  });

  it('clampOutlier — delegates to quality service', async () => {
    qualityMock.clampOutlier.mockResolvedValue({ id: 'f1', oldValue: 100, newValue: 3 });
    const result = await controller.clampOutlier({ featureId: 'f1', featureName: 'rsVsBtc' });
    expect(qualityMock.clampOutlier).toHaveBeenCalledWith('f1', 'rsVsBtc', undefined);
    expect(result).toEqual({ id: 'f1', oldValue: 100, newValue: 3 });
  });
});
