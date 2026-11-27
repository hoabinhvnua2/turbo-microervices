import { Type } from 'class-transformer';
import {
  IsIn,
  IsISO8601,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import type { SignalStatus } from '@repo/contracts';

// Query DTOs cho các proxy endpoint pump-radar (G-2). Validate query/param
// trước khi forward xuống service — chặn giá trị lạ/thiếu + clamp số nguyên.

const SIGNAL_STATUSES: SignalStatus[] = ['open', 'played_out', 'expired', 'invalidated'];

/** Shared limit: integer, default + clamp [1,100] để tránh truy vấn quá tải. */
export class LimitQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 50;
}

/** GET /api/signals — limit + optional status (phải thuộc enum). */
export class SignalsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;

  @IsOptional()
  @IsIn(SIGNAL_STATUSES, { message: `status phải là một trong: ${SIGNAL_STATUSES.join(', ')}` })
  status?: SignalStatus;
}

/** GET /api/metrics/monitor — driftDays clamp [1,365]. */
export class MonitorQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  driftDays = 14;
}

/** GET /api/metrics/health — days [1,365], expected [1,10000]. */
export class HealthQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  days = 7;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  expected = 60;
}

/** GET /api/model-config/compare — hai version bắt buộc, non-empty. */
export class CompareVersionsQueryDto {
  @IsString()
  @IsNotEmpty()
  versionA!: string;

  @IsString()
  @IsNotEmpty()
  versionB!: string;
}

/** GET /api/metrics/quality/gaps — from/to bắt buộc, ISO-8601. */
export class DataGapsQueryDto {
  @IsISO8601()
  from!: string;

  @IsISO8601()
  to!: string;
}

/** GET /api/metrics/quality/outliers — feature bắt buộc + window clamp [1,365]. */
export class OutliersQueryDto {
  @IsString()
  @IsNotEmpty()
  feature!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  window = 30;
}
