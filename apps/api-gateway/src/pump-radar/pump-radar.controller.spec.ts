import { Test, TestingModule } from '@nestjs/testing';
import { HttpException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PumpRadarController } from './pump-radar.controller';

const mockScore = { symbol: 'NEAR', pumpScore: 82, rank: 1 };
const mockSignal = { symbol: 'NEAR', severity: 'high', status: 'open' };
const mockPrecision = { precision10: 0.45, totalSignals: 20, hits: 9 };

function mockFetch(data: unknown, ok = true, status = 200) {
  return jest.fn().mockResolvedValue({
    ok,
    status,
    statusText: ok ? 'OK' : 'Not Found',
    json: jest.fn().mockResolvedValue(data),
    text: jest.fn().mockResolvedValue(JSON.stringify(data)),
  } as any);
}

describe('PumpRadarController', () => {
  let controller: PumpRadarController;
  let fetchSpy: jest.SpyInstance;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [PumpRadarController],
      // Admin write routes use @UseGuards(JwtAuthGuard, AdminGuard); JwtAuthGuard
      // needs JwtService to instantiate. These tests call handlers directly so the
      // guards never run — a stub satisfies DI. Guard behaviour: admin.guard.spec.ts.
      providers: [{ provide: JwtService, useValue: { verify: jest.fn() } }],
    }).compile();
    controller = module.get(PumpRadarController);
    fetchSpy = jest.spyOn(globalThis, 'fetch');
  });

  afterEach(() => jest.restoreAllMocks());

  it('getCoins — proxy to /scores', async () => {
    fetchSpy.mockImplementation(mockFetch([mockScore]));
    const result = await controller.getCoins({ limit: 50 });
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/scores?limit=50'),
      expect.anything(),
    );
    expect(result).toEqual([mockScore]);
  });

  it('getCoin — proxy to /scores/:symbol (uppercase)', async () => {
    fetchSpy.mockImplementation(mockFetch(mockScore));
    const result = await controller.getCoin('near');
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/scores/NEAR'),
      expect.anything(),
    );
    expect(result).toEqual(mockScore);
  });

  it('getCoin — throws HttpException on 404', async () => {
    fetchSpy.mockImplementation(mockFetch({ message: 'Not found' }, false, 404));
    await expect(controller.getCoin('UNKNOWN')).rejects.toBeInstanceOf(HttpException);
  });

  it('passes an AbortSignal (timeout) to fetch', async () => {
    fetchSpy.mockImplementation(mockFetch([mockScore]));
    await controller.getCoins({ limit: 50 });
    const [, init] = fetchSpy.mock.calls[0];
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('maps upstream timeout → HttpException 504', async () => {
    const timeoutErr = Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    fetchSpy.mockRejectedValue(timeoutErr);
    await expect(controller.getCoins({ limit: 50 })).rejects.toMatchObject({ status: 504 });
  });

  it('maps upstream network error → HttpException 504', async () => {
    fetchSpy.mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(controller.getPrecision()).rejects.toMatchObject({ status: 504 });
  });

  it('getSignals — proxy to /signals with optional status', async () => {
    fetchSpy.mockImplementation(mockFetch([mockSignal]));
    const result = await controller.getSignals({ limit: 20, status: 'open' });
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('status=open'),
      expect.anything(),
    );
    expect(result).toEqual([mockSignal]);
  });

  it('getSignals — no status param omits qs status', async () => {
    fetchSpy.mockImplementation(mockFetch([mockSignal]));
    await controller.getSignals({ limit: 20 });
    const url = fetchSpy.mock.calls[0][0] as string;
    expect(url).not.toContain('status=');
  });

  it('getPrecision — proxy to /metrics/precision', async () => {
    fetchSpy.mockImplementation(mockFetch(mockPrecision));
    const result = await controller.getPrecision();
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/metrics/precision'),
      expect.anything(),
    );
    expect(result).toEqual(mockPrecision);
  });

  // ─── Phase 5 endpoints ───────────────────────────────────────────────────

  it('getMonitor — proxy to /metrics/monitor with driftDays', async () => {
    const mockMonitor = { windows: [], featureDrift: [] };
    fetchSpy.mockImplementation(mockFetch(mockMonitor));
    const result = await controller.getMonitor({ driftDays: 14 });
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/metrics/monitor?driftDays=14'),
      expect.anything(),
    );
    expect(result).toEqual(mockMonitor);
  });

  it('getHealth — proxy to /metrics/health', async () => {
    fetchSpy.mockImplementation(mockFetch([]));
    await controller.getHealth({ days: 7, expected: 60 });
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/metrics/health?days=7&expected=60'),
      expect.anything(),
    );
  });

  it('listModelConfigs — proxy to /model-config', async () => {
    fetchSpy.mockImplementation(mockFetch([]));
    await controller.listModelConfigs();
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/model-config'),
      expect.anything(),
    );
  });

  it('createModelConfig — POST to /model-config', async () => {
    fetchSpy.mockImplementation(mockFetch({ version: 'v2' }));
    await controller.createModelConfig({ version: 'v2' });
    const [, init] = fetchSpy.mock.calls[0];
    expect(init?.method).toBe('POST');
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/model-config'),
      expect.anything(),
    );
  });

  it('activateModelConfig — POST to /model-config/:version/activate', async () => {
    fetchSpy.mockImplementation(mockFetch({ active: true }));
    await controller.activateModelConfig('v2');
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/model-config/v2/activate'),
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('compareModelVersions — proxy with query params', async () => {
    fetchSpy.mockImplementation(mockFetch({ winner: 'B' }));
    const result = await controller.compareModelVersions({ versionA: 'v1', versionB: 'v2' });
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('versionA=v1'),
      expect.anything(),
    );
    expect(result).toEqual({ winner: 'B' });
  });

  it('getDataGaps — proxy with from/to', async () => {
    fetchSpy.mockImplementation(mockFetch([]));
    await controller.getDataGaps({ from: '2024-01-01', to: '2024-01-07' });
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('from=2024-01-01'),
      expect.anything(),
    );
  });

  it('getOutliers — proxy with feature + window', async () => {
    fetchSpy.mockImplementation(mockFetch([]));
    await controller.getOutliers({ feature: 'rsVsBtc', window: 30 });
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('feature=rsVsBtc'),
      expect.anything(),
    );
  });

  it('clampOutlier — POST /metrics/quality/clamp', async () => {
    fetchSpy.mockImplementation(mockFetch({ id: 'f1', oldValue: 100, newValue: 3 }));
    const result = await controller.clampOutlier({ featureId: 'f1', featureName: 'rsVsBtc' });
    const [, init] = fetchSpy.mock.calls[0];
    expect(init?.method).toBe('POST');
    expect(result).toEqual({ id: 'f1', oldValue: 100, newValue: 3 });
  });
});
