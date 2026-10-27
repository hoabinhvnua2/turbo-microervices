import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import {
  SERVICES,
  WATCHLIST_PATTERNS,
  type WatchlistItemDto,
  type AlertConfigDto,
} from '@repo/contracts';
import { rpc } from '../common/rpc-to-http';
import { AddWatchlistDto } from './add-watchlist.dto';
import { UpsertAlertConfigDto } from './upsert-alert-config.dto';

@Controller('users/:userId/watchlist')
export class WatchlistController {
  constructor(@Inject(SERVICES.USER) private readonly users: ClientProxy) {}

  @Get()
  list(@Param('userId', ParseUUIDPipe) userId: string) {
    return rpc(this.users.send<WatchlistItemDto[]>(WATCHLIST_PATTERNS.LIST, { userId }));
  }

  @Post()
  add(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() body: AddWatchlistDto,
  ) {
    return rpc(this.users.send<WatchlistItemDto>(WATCHLIST_PATTERNS.ADD, { userId, symbol: body.symbol }));
  }

  @Delete(':symbol')
  @HttpCode(204)
  async remove(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Param('symbol') symbol: string,
  ) {
    await rpc(this.users.send(WATCHLIST_PATTERNS.REMOVE, { userId, symbol }));
  }

  @Get(':symbol/alert-config')
  getAlertConfig(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Param('symbol') symbol: string,
  ) {
    return rpc(this.users.send<AlertConfigDto | null>(WATCHLIST_PATTERNS.GET_ALERT_CONFIG, { userId, symbol }));
  }

  @Put(':symbol/alert-config')
  upsertAlertConfig(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Param('symbol') symbol: string,
    @Body() body: UpsertAlertConfigDto,
  ) {
    return rpc(
      this.users.send<AlertConfigDto>(WATCHLIST_PATTERNS.UPSERT_ALERT_CONFIG, {
        userId,
        symbol,
        minPumpScore: body.minPumpScore,
        isActive: body.isActive,
      }),
    );
  }
}
