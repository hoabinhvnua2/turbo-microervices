import { IsString, IsNotEmpty, Matches } from 'class-validator';
import type { AddWatchlistInput } from '@repo/contracts';

export class AddWatchlistDto implements Omit<AddWatchlistInput, 'userId'> {
  @IsString()
  @IsNotEmpty()
  @Matches(/^[A-Za-z0-9]+$/, { message: 'symbol must be alphanumeric' })
  symbol!: string;
}
