import { HttpStatus, Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import type { Watchlist, AlertConfig } from '../generated/prisma';
import {
  type RpcErrorPayload,
  type WatchlistItemDto,
  type AlertConfigDto,
  type AddWatchlistInput,
  type RemoveWatchlistInput,
  type UpsertAlertConfigInput,
} from '@repo/contracts';
import { PrismaService } from '../prisma/prisma.service';

const toWatchlistDto = (w: Watchlist): WatchlistItemDto => ({
  id: w.id,
  userId: w.userId,
  symbol: w.symbol,
  createdAt: w.createdAt.toISOString(),
});

const toAlertConfigDto = (a: AlertConfig): AlertConfigDto => ({
  id: a.id,
  userId: a.userId,
  symbol: a.symbol,
  minPumpScore: a.minPumpScore,
  isActive: a.isActive,
  createdAt: a.createdAt.toISOString(),
  updatedAt: a.updatedAt.toISOString(),
});

const rpcError = (statusCode: number, message: string) =>
  new RpcException({ statusCode, message } satisfies RpcErrorPayload);

@Injectable()
export class WatchlistService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string): Promise<WatchlistItemDto[]> {
    const items = await this.prisma.watchlist.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    return items.map(toWatchlistDto);
  }

  async add(input: AddWatchlistInput): Promise<WatchlistItemDto> {
    try {
      const item = await this.prisma.watchlist.create({
        data: { userId: input.userId, symbol: input.symbol.toUpperCase() },
      });
      return toWatchlistDto(item);
    } catch (e: any) {
      if (e?.code === 'P2002') {
        throw rpcError(HttpStatus.CONFLICT, `${input.symbol} already in watchlist`);
      }
      if (e?.code === 'P2003') {
        throw rpcError(HttpStatus.NOT_FOUND, `User ${input.userId} not found`);
      }
      throw e;
    }
  }

  async remove(input: RemoveWatchlistInput): Promise<{ userId: string; symbol: string }> {
    const { count } = await this.prisma.watchlist.deleteMany({
      where: { userId: input.userId, symbol: input.symbol.toUpperCase() },
    });
    if (count === 0) {
      throw rpcError(HttpStatus.NOT_FOUND, `${input.symbol} not in watchlist`);
    }
    return { userId: input.userId, symbol: input.symbol.toUpperCase() };
  }

  async getAlertConfig(userId: string, symbol: string): Promise<AlertConfigDto | null> {
    const config = await this.prisma.alertConfig.findUnique({
      where: { userId_symbol: { userId, symbol: symbol.toUpperCase() } },
    });
    return config ? toAlertConfigDto(config) : null;
  }

  async upsertAlertConfig(input: UpsertAlertConfigInput): Promise<AlertConfigDto> {
    const symbol = input.symbol.toUpperCase();
    try {
      const config = await this.prisma.alertConfig.upsert({
        where: { userId_symbol: { userId: input.userId, symbol } },
        create: {
          userId: input.userId,
          symbol,
          minPumpScore: input.minPumpScore ?? 75,
          isActive: input.isActive ?? true,
        },
        update: {
          ...(input.minPumpScore !== undefined ? { minPumpScore: input.minPumpScore } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      });
      return toAlertConfigDto(config);
    } catch (e: any) {
      // FK violation: userId references a non-existent user. Map to 404 like add(),
      // otherwise the raw error surfaces as a 502 at the gateway.
      if (e?.code === 'P2003') {
        throw rpcError(HttpStatus.NOT_FOUND, `User ${input.userId} not found`);
      }
      throw e;
    }
  }
}
