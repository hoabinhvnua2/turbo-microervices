import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import type { CreateModelConfigInput } from './model-calibration.service';

/**
 * M-1: Runtime-validated body for `POST /model-config`.
 * Replaces the untyped `CreateModelConfigInput` interface so the global
 * ValidationPipe actually rejects malformed / over-posted payloads.
 *
 * All weight/threshold fields are optional (service merges with defaults),
 * but when present they must be sane numbers in range.
 */

class ModelWeightsDto {
  @IsOptional() @IsNumber() @Min(0) @Max(1) technical?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1) derivatives?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1) onchain?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1) narrative?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1) fundamental?: number;
}

class ModelThresholdsDto {
  @IsOptional() @IsNumber() @Min(0) @Max(100) fire?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1) minRegimeFactor?: number;
  @IsOptional() @IsNumber() @Min(0) minQuoteVol?: number;
  @IsOptional() @IsInt() @Min(1) confluenceGroups?: number;
}

export class CreateModelConfigDto implements CreateModelConfigInput {
  @IsString()
  @IsNotEmpty()
  @Matches(/^[A-Za-z0-9._-]+$/, {
    message: 'version must be alphanumeric with . _ - only (e.g. "v2")',
  })
  version!: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => ModelWeightsDto)
  weights?: ModelWeightsDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => ModelThresholdsDto)
  thresholds?: ModelThresholdsDto;

  @IsOptional()
  @IsInt()
  @Min(0)
  cooldownDays?: number;
}
