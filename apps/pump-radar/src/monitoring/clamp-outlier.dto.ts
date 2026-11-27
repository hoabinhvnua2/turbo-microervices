import { IsInt, IsNotEmpty, IsOptional, IsString, Max, Min } from 'class-validator';

/**
 * M-1: Runtime-validated body for `POST /metrics/quality/clamp`.
 * windowDays bounded [1, 365] so a huge/negative value can't blow up the
 * mean/std window query.
 */
export class ClampOutlierDto {
  @IsString()
  @IsNotEmpty()
  featureId!: string;

  @IsString()
  @IsNotEmpty()
  featureName!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(365)
  windowDays?: number;
}
