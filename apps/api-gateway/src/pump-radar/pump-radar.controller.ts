import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { ScoreDto, SignalDto } from '@repo/contracts';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { AdminGuard } from '../common/admin.guard';
import { CreateModelConfigDto } from './create-model-config.dto';
import { ClampOutlierDto } from './clamp-outlier.dto';
import {
  CompareVersionsQueryDto,
  DataGapsQueryDto,
  HealthQueryDto,
  LimitQueryDto,
  MonitorQueryDto,
  OutliersQueryDto,
  SignalsQueryDto,
} from './pump-radar-query.dto';

const PUMP_RADAR_URL = process.env['PUMP_RADAR_URL'] ?? 'http://localhost:4002';
/** Timeout cho mỗi call proxy sang pump-radar — tránh treo request của web. */
const UPSTREAM_TIMEOUT_MS = 8000;

async function upstream<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${PUMP_RADAR_URL}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch (err) {
    // Timeout (TimeoutError) hoặc lỗi mạng → 504 Gateway Timeout, không để lộ stack.
    const msg =
      (err as Error).name === 'TimeoutError'
        ? `pump-radar không phản hồi trong ${UPSTREAM_TIMEOUT_MS}ms`
        : `pump-radar không truy cập được`;
    throw new HttpException(msg, 504);
  }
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
  getCoins(@Query() q: LimitQueryDto): Promise<ScoreDto[]> {
    return upstream<ScoreDto[]>(`/scores?limit=${q.limit}`);
  }

  /** GET /api/coins/:symbol — single coin latest score. */
  @Get('coins/:symbol')
  getCoin(@Param('symbol') symbol: string): Promise<ScoreDto> {
    return upstream<ScoreDto>(`/scores/${encodeURIComponent(symbol.toUpperCase())}`);
  }

  /** GET /api/signals — recent signal feed. */
  @Get('signals')
  getSignals(@Query() q: SignalsQueryDto): Promise<SignalDto[]> {
    const qs = q.status
      ? `?limit=${q.limit}&status=${encodeURIComponent(q.status)}`
      : `?limit=${q.limit}`;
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
  getMonitor(@Query() q: MonitorQueryDto) {
    return upstream(`/metrics/monitor?driftDays=${q.driftDays}`);
  }

  /** GET /api/metrics/health — collector coverage for recent days. */
  @Get('metrics/health')
  getHealth(@Query() q: HealthQueryDto) {
    return upstream(`/metrics/health?days=${q.days}&expected=${q.expected}`);
  }

  /** GET /api/model-config — list all model config versions. */
  @Get('model-config')
  listModelConfigs() {
    return upstream(`/model-config`);
  }

  /**
   * POST /api/model-config — create new model config version.
   * P0-6: admin-only (JwtAuthGuard + AdminGuard) — write route bóp méo pipeline.
   */
  @Post('model-config')
  @UseGuards(JwtAuthGuard, AdminGuard)
  createModelConfig(@Body() body: CreateModelConfigDto) {
    return upstream(`/model-config`, { method: 'POST', body: JSON.stringify(body) });
  }

  /** POST /api/model-config/:version/activate — activate a config version (admin-only). */
  @Post('model-config/:version/activate')
  @UseGuards(JwtAuthGuard, AdminGuard)
  @HttpCode(200)
  activateModelConfig(@Param('version') version: string) {
    return upstream(`/model-config/${encodeURIComponent(version)}/activate`, { method: 'POST' });
  }

  /** GET /api/model-config/compare — A/B comparison. */
  @Get('model-config/compare')
  compareModelVersions(@Query() q: CompareVersionsQueryDto) {
    return upstream(
      `/model-config/compare?versionA=${encodeURIComponent(q.versionA)}&versionB=${encodeURIComponent(q.versionB)}`,
    );
  }

  /** GET /api/metrics/quality/gaps — data gap report. */
  @Get('metrics/quality/gaps')
  getDataGaps(@Query() q: DataGapsQueryDto) {
    return upstream(
      `/metrics/quality/gaps?from=${encodeURIComponent(q.from)}&to=${encodeURIComponent(q.to)}`,
    );
  }

  /** GET /api/metrics/quality/outliers — outlier detection. */
  @Get('metrics/quality/outliers')
  getOutliers(@Query() q: OutliersQueryDto) {
    return upstream(
      `/metrics/quality/outliers?feature=${encodeURIComponent(q.feature)}&window=${q.window}`,
    );
  }

  /**
   * POST /api/metrics/quality/clamp — clamp a specific outlier (admin-only).
   * P0-6: admin-only (JwtAuthGuard + AdminGuard).
   */
  @Post('metrics/quality/clamp')
  @UseGuards(JwtAuthGuard, AdminGuard)
  @HttpCode(200)
  clampOutlier(@Body() body: ClampOutlierDto) {
    return upstream(`/metrics/quality/clamp`, { method: 'POST', body: JSON.stringify(body) });
  }
}
