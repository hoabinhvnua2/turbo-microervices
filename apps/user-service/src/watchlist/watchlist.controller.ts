import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  WATCHLIST_PATTERNS,
  type AddWatchlistInput,
  type RemoveWatchlistInput,
  type UpsertAlertConfigInput,
} from '@repo/contracts';
import { WatchlistService } from './watchlist.service';

@Controller()
export class WatchlistController {
  constructor(private readonly watchlist: WatchlistService) {}

  @MessagePattern(WATCHLIST_PATTERNS.LIST)
  list(@Payload() { userId }: { userId: string }) {
    return this.watchlist.list(userId);
  }

  @MessagePattern(WATCHLIST_PATTERNS.ADD)
  add(@Payload() input: AddWatchlistInput) {
    return this.watchlist.add(input);
  }

  @MessagePattern(WATCHLIST_PATTERNS.REMOVE)
  remove(@Payload() input: RemoveWatchlistInput) {
    return this.watchlist.remove(input);
  }

  @MessagePattern(WATCHLIST_PATTERNS.GET_ALERT_CONFIG)
  getAlertConfig(@Payload() { userId, symbol }: { userId: string; symbol: string }) {
    return this.watchlist.getAlertConfig(userId, symbol);
  }

  @MessagePattern(WATCHLIST_PATTERNS.UPSERT_ALERT_CONFIG)
  upsertAlertConfig(@Payload() input: UpsertAlertConfigInput) {
    return this.watchlist.upsertAlertConfig(input);
  }
}
