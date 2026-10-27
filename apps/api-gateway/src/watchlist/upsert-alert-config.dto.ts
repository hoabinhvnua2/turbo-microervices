import { IsBoolean, IsNumber, IsOptional, Max, Min } from 'class-validator';
import type { UpsertAlertConfigInput } from '@repo/contracts';

export class UpsertAlertConfigDto implements Omit<UpsertAlertConfigInput, 'userId' | 'symbol'> {
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  minPumpScore?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
