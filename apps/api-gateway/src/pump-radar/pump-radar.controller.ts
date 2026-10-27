import {
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  HttpCode,
  HttpException,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import type { ScoreDto, SignalDto } from '@repo/contracts';

const PUMP_RADAR_URL = process.env['PUMP_RADAR_URL'] ?? 'http://localhost:4002';

async function upstream<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${PUMP_RADAR_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new HttpException(body || res.statusText, res.status);
  }
  if (res.status === 204) return undefined as unknown as T;
  return res.json() as Promise<T>;
}

/** Proxy pump-radar scoring API → web/consumers. */
@Controller()
export class PumpRadarController {
  /** GET /api/coins — universe ranked by PumpScore. */
  @Get('coins')
  getCoins(
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number,
  ): Promise<ScoreDto[]> {
    return upstream<ScoreDto[]>(`/scores?limit=${limit}`);
  }

  /** GET /api/coins/:symbol — single coin latest score. */
  @Get('coins/:symbol')
  getCoin(@Param('symbol') symbol: string): Promise<ScoreDto> {
    return upstream<ScoreDto>(`/scores/${encodeURIComponent(symbol.toUpperCase())}`);
  }

  /** GET /api/signals — recent signal feed. */
  @Get('signals')
  getSignals(
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
    @Query('status') status?: string,
  ): Promise<SignalDto[]> {
    const qs = status ? `?limit=${limit}&status=${encodeURIComponent(status)}` : `?limit=${limit}`;
    return upstream<SignalDto[]>(`/signals${qs}`);
  }

  /** GET /api/metrics/precision — rolling precision stats. */
  @Get('metrics/precision')
  getPrecision(): Promise<{ precision10: number; totalSignals: number; hits: number }> {
    return upstream(`/metrics/precision`);
  }

  // ─── Phase 5 monitoring endpoints ─────────────────────────────────────────

  /** GET /api/metrics/monitor — rolling precision windows + feature drift. */
  @Get('metrics/monitor')
  getMonitor(
    @Query('driftDays', new DefaultValuePipe(14), ParseIntPipe) driftDays: number,
  ) {
    return upstream(`/metrics/monitor?driftDays=${driftDays}`);
  }

  /** GET /api/metrics/health — collector coverage for recent days. */
  @Get('metrics/health')
  getHealth(
    @Query('days', new DefaultValuePipe(7), ParseIntPipe) days: number,
    @Query('expected', new DefaultValuePipe(60), ParseIntPipe) expected: number,
  ) {
    return upstream(`/metrics/health?days=${days}&expected=${expected}`);
  }

  /** GET /api/model-config — list all model config versions. */
  @Get('model-config')
  listModelConfigs() {
    return upstream(`/model-config`);
  }

  /** POST /api/model-config — create new model config version. */
  @Post('model-config')
  createModelConfig(@Body() body: object) {
    return upstream(`/model-config`, { method: 'POST', body: JSON.stringify(body) });
  }

  /** POST /api/model-config/:version/activate — activate a config version. */
  @Post('model-config/:version/activate')
  @HttpCode(200)
  activateModelConfig(@Param('version') version: string) {
    return upstream(`/model-config/${encodeURIComponent(version)}/activate`, { method: 'POST' });
  }

  /** GET /api/model-config/compare — A/B comparison. */
  @Get('model-config/compare')
  compareModelVersions(
    @Query('versionA') versionA: string,
    @Query('versionB') versionB: string,
  ) {
    return upstream(`/model-config/compare?versionA=${encodeURIComponent(versionA)}&versionB=${encodeURIComponent(versionB)}`);
  }

  /** GET /api/metrics/quality/gaps — data gap report. */
  @Get('metrics/quality/gaps')
  getDataGaps(
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    return upstream(`/metrics/quality/gaps?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
  }

  /** GET /api/metrics/quality/outliers — outlier detection. */
  @Get('metrics/quality/outliers')
  getOutliers(
    @Query('feature') feature: string,
    @Query('window', new DefaultValuePipe(30), ParseIntPipe) window: number,
  ) {
    return upstream(`/metrics/quality/outliers?feature=${encodeURIComponent(feature)}&window=${window}`);
  }

  /** POST /api/metrics/quality/clamp — clamp a specific outlier. */
  @Post('metrics/quality/clamp')
  @HttpCode(200)
  clampOutlier(@Body() body: object) {
    return upstream(`/metrics/quality/clamp`, { method: 'POST', body: JSON.stringify(body) });
  }
}
