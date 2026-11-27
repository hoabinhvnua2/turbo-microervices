import { Test, TestingModule } from '@nestjs/testing';
import { HttpException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ClientProxy } from '@nestjs/microservices';
import { of, throwError } from 'rxjs';
import { SERVICES, WATCHLIST_PATTERNS } from '@repo/contracts';
import { WatchlistController } from './watchlist.controller';

const mockItem = {
  id: 'wl-1',
  userId: '00000000-0000-0000-0000-000000000001',
  symbol: 'BTC',
  createdAt: '2024-01-01T00:00:00.000Z',
};
const mockAlertConfig = {
  id: 'ac-1',
  userId: '00000000-0000-0000-0000-000000000001',
  symbol: 'BTC',
  minPumpScore: 75,
  isActive: true,
  createdAt: '2024-01-01T00:00:00.000Z',
  updatedAt: '2024-01-01T00:00:00.000Z',
};
const USER_ID = '00000000-0000-0000-0000-000000000001';

describe('WatchlistController', () => {
  let controller: WatchlistController;
  let userClient: jest.Mocked<ClientProxy>;

  beforeEach(async () => {
    userClient = { send: jest.fn() } as any;

    const module: TestingModule = await Test.createTestingModule({
      controllers: [WatchlistController],
      providers: [
        { provide: SERVICES.USER, useValue: userClient },
        // JwtAuthGuard (class-level @UseGuards) needs JwtService to instantiate.
        // These unit tests call handlers directly, so the guards never execute;
        // a stub is enough to satisfy DI. Guard behaviour is covered by
        // jwt-auth.guard.spec.ts / ownership.guard.spec.ts.
        { provide: JwtService, useValue: { verify: jest.fn() } },
      ],
    }).compile();

    controller = module.get(WatchlistController);
  });

  describe('list', () => {
    it('sends WATCHLIST_PATTERNS.LIST with userId', async () => {
      userClient.send.mockReturnValue(of([mockItem]));
      const result = await controller.list(USER_ID);
      expect(userClient.send).toHaveBeenCalledWith(WATCHLIST_PATTERNS.LIST, { userId: USER_ID });
      expect(result).toEqual([mockItem]);
    });

    it('propagates RPC error as HttpException', async () => {
      userClient.send.mockReturnValue(
        throwError(() => ({ statusCode: 404, message: 'Not found' })),
      );
      await expect(controller.list(USER_ID)).rejects.toBeInstanceOf(HttpException);
    });
  });

  describe('add', () => {
    it('sends WATCHLIST_PATTERNS.ADD with userId and symbol', async () => {
      userClient.send.mockReturnValue(of(mockItem));
      const result = await controller.add(USER_ID, { symbol: 'BTC' });
      expect(userClient.send).toHaveBeenCalledWith(WATCHLIST_PATTERNS.ADD, {
        userId: USER_ID,
        symbol: 'BTC',
      });
      expect(result).toEqual(mockItem);
    });

    it('throws HttpException on CONFLICT (duplicate)', async () => {
      userClient.send.mockReturnValue(
        throwError(() => ({ statusCode: 409, message: 'BTC already in watchlist' })),
      );
      await expect(controller.add(USER_ID, { symbol: 'BTC' })).rejects.toBeInstanceOf(
        HttpException,
      );
    });
  });

  describe('remove', () => {
    it('sends WATCHLIST_PATTERNS.REMOVE', async () => {
      userClient.send.mockReturnValue(of({ userId: USER_ID, symbol: 'BTC' }));
      await controller.remove(USER_ID, 'BTC');
      expect(userClient.send).toHaveBeenCalledWith(WATCHLIST_PATTERNS.REMOVE, {
        userId: USER_ID,
        symbol: 'BTC',
      });
    });

    it('throws HttpException on NOT_FOUND', async () => {
      userClient.send.mockReturnValue(
        throwError(() => ({ statusCode: 404, message: 'BTC not in watchlist' })),
      );
      await expect(controller.remove(USER_ID, 'BTC')).rejects.toBeInstanceOf(HttpException);
    });
  });

  describe('getAlertConfig', () => {
    it('sends WATCHLIST_PATTERNS.GET_ALERT_CONFIG', async () => {
      userClient.send.mockReturnValue(of(mockAlertConfig));
      const result = await controller.getAlertConfig(USER_ID, 'BTC');
      expect(userClient.send).toHaveBeenCalledWith(WATCHLIST_PATTERNS.GET_ALERT_CONFIG, {
        userId: USER_ID,
        symbol: 'BTC',
      });
      expect(result).toEqual(mockAlertConfig);
    });

    it('returns null when no config exists', async () => {
      userClient.send.mockReturnValue(of(null));
      const result = await controller.getAlertConfig(USER_ID, 'XRP');
      expect(result).toBeNull();
    });
  });

  describe('upsertAlertConfig', () => {
    it('sends WATCHLIST_PATTERNS.UPSERT_ALERT_CONFIG with body', async () => {
      userClient.send.mockReturnValue(of(mockAlertConfig));
      const result = await controller.upsertAlertConfig(USER_ID, 'BTC', {
        minPumpScore: 80,
        isActive: true,
      });
      expect(userClient.send).toHaveBeenCalledWith(WATCHLIST_PATTERNS.UPSERT_ALERT_CONFIG, {
        userId: USER_ID,
        symbol: 'BTC',
        minPumpScore: 80,
        isActive: true,
      });
      expect(result).toEqual(mockAlertConfig);
    });

    it('sends with undefined fields omitted', async () => {
      userClient.send.mockReturnValue(of(mockAlertConfig));
      await controller.upsertAlertConfig(USER_ID, 'ETH', {});
      const payload = (userClient.send as jest.Mock).mock.calls[0][1];
      expect(payload.minPumpScore).toBeUndefined();
      expect(payload.isActive).toBeUndefined();
    });
  });
});
