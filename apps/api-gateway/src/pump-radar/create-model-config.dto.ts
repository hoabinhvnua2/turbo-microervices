import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

// NOTE: shape shared type (CreateModelConfigInput) hiện sống trong pump-radar
// service, chưa ở @repo/contracts (F-3 — Đợt 3). DTO này đứng độc lập ở gateway
// để chặn over-posting + giá trị vô lý vào model đang chạy (P0-6).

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
  @IsOptional() @IsInt() @Min(0) @Max(5) confluenceGroups?: number;
}

export class CreateModelConfigDto {
  @IsNotEmpty()
  @Matches(/^[A-Za-z0-9._-]{1,32}$/, {
    message: 'version chỉ gồm chữ/số/._- và tối đa 32 ký tự',
  })
  version!: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ModelWeightsDto)
  weights?: ModelWeightsDto;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ModelThresholdsDto)
  thresholds?: ModelThresholdsDto;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  cooldownDays?: number;
}
