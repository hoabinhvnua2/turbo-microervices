import { IsInt, IsNotEmpty, IsOptional, IsString, Max, Min } from 'class-validator';

// Validate body cho POST /api/metrics/quality/clamp (admin, P0-6).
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
