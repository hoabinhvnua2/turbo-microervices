import { Test, TestingModule } from '@nestjs/testing';
import { RpcException } from '@nestjs/microservices';
import { WatchlistService } from './watchlist.service';
import { PrismaService } from '../prisma/prisma.service';

const makeWatchlist = (overrides = {}) => ({
  id: 'wl-id-1',
  userId: 'user-id-1',
  symbol: 'BTC',
  createdAt: new Date('2024-01-01T00:00:00.000Z'),
  ...overrides,
});

const makeAlertConfig = (overrides = {}) => ({
  id: 'ac-id-1',
  userId: 'user-id-1',
  symbol: 'BTC',
  minPumpScore: 75,
  isActive: true,
  createdAt: new Date('2024-01-01T00:00:00.000Z'),
  updatedAt: new Date('2024-01-01T00:00:00.000Z'),
  ...overrides,
});

const prismaMock = {
  watchlist: {
    findMany: jest.fn(),
    create: jest.fn(),
    deleteMany: jest.fn(),
  },
  alertConfig: {
    findUnique: jest.fn(),
    upsert: jest.fn(),
  },
};

describe('WatchlistService', () => {
  let service: WatchlistService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [WatchlistService, { provide: PrismaService, useValue: prismaMock }],
    }).compile();
    service = module.get(WatchlistService);
  });

  // ─── list ─────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('returns watchlist items as DTOs', async () => {
      prismaMock.watchlist.findMany.mockResolvedValue([makeWatchlist()]);
      const result = await service.list('user-id-1');
      expect(result).toHaveLength(1);
      expect(result[0].symbol).toBe('BTC');
      expect(result[0].userId).toBe('user-id-1');
      expect(typeof result[0].createdAt).toBe('string');
    });

    it('returns empty array when no items', async () => {
      prismaMock.watchlist.findMany.mockResolvedValue([]);
      const result = await service.list('user-id-1');
      expect(result).toEqual([]);
    });

    it('queries only for the given userId', async () => {
      prismaMock.watchlist.findMany.mockResolvedValue([]);
      await service.list('user-id-abc');
      expect(prismaMock.watchlist.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 'user-id-abc' } }),
      );
    });
  });

  // ─── add ──────────────────────────────────────────────────────────────────

  describe('add', () => {
    it('creates watchlist item and returns DTO', async () => {
      prismaMock.watchlist.create.mockResolvedValue(makeWatchlist({ symbol: 'ETH' }));
      const result = await service.add({ userId: 'user-id-1', symbol: 'eth' });
      expect(result.symbol).toBe('ETH');
    });

    it('uppercases the symbol before storing', async () => {
      prismaMock.watchlist.create.mockResolvedValue(makeWatchlist({ symbol: 'SOL' }));
      await service.add({ userId: 'user-id-1', symbol: 'sol' });
      expect(prismaMock.watchlist.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ symbol: 'SOL' }) }),
      );
    });

    it('throws RpcException CONFLICT on duplicate (P2002)', async () => {
      prismaMock.watchlist.create.mockRejectedValue({ code: 'P2002' });
      await expect(service.add({ userId: 'u1', symbol: 'BTC' })).rejects.toBeInstanceOf(
        RpcException,
      );
    });

    it('throws RpcException NOT_FOUND when user does not exist (P2003)', async () => {
      prismaMock.watchlist.create.mockRejectedValue({ code: 'P2003' });
      await expect(service.add({ userId: 'unknown', symbol: 'BTC' })).rejects.toBeInstanceOf(
        RpcException,
      );
    });

    it('rethrows unknown errors', async () => {
      prismaMock.watchlist.create.mockRejectedValue(new Error('DB down'));
      await expect(service.add({ userId: 'u1', symbol: 'BTC' })).rejects.toThrow('DB down');
    });
  });

  // ─── remove ───────────────────────────────────────────────────────────────

  describe('remove', () => {
    it('removes item and returns userId + symbol', async () => {
      prismaMock.watchlist.deleteMany.mockResolvedValue({ count: 1 });
      const result = await service.remove({ userId: 'user-id-1', symbol: 'btc' });
      expect(result).toEqual({ userId: 'user-id-1', symbol: 'BTC' });
    });

    it('uppercases symbol when deleting', async () => {
      prismaMock.watchlist.deleteMany.mockResolvedValue({ count: 1 });
      await service.remove({ userId: 'u1', symbol: 'sol' });
      expect(prismaMock.watchlist.deleteMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ symbol: 'SOL' }) }),
      );
    });

    it('throws RpcException NOT_FOUND when item does not exist', async () => {
      prismaMock.watchlist.deleteMany.mockResolvedValue({ count: 0 });
      await expect(service.remove({ userId: 'u1', symbol: 'XRP' })).rejects.toBeInstanceOf(
        RpcException,
      );
    });
  });

  // ─── getAlertConfig ────────────────────────────────────────────────────────

  describe('getAlertConfig', () => {
    it('returns AlertConfigDto when found', async () => {
      prismaMock.alertConfig.findUnique.mockResolvedValue(makeAlertConfig());
      const result = await service.getAlertConfig('user-id-1', 'BTC');
      expect(result).not.toBeNull();
      expect(result!.symbol).toBe('BTC');
      expect(result!.minPumpScore).toBe(75);
    });

    it('returns null when not found', async () => {
      prismaMock.alertConfig.findUnique.mockResolvedValue(null);
      const result = await service.getAlertConfig('u1', 'UNKNOWN');
      expect(result).toBeNull();
    });

    it('uppercases symbol in query', async () => {
      prismaMock.alertConfig.findUnique.mockResolvedValue(null);
      await service.getAlertConfig('u1', 'eth');
      expect(prismaMock.alertConfig.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ userId_symbol: { userId: 'u1', symbol: 'ETH' } }),
        }),
      );
    });
  });

  // ─── upsertAlertConfig ─────────────────────────────────────────────────────

  describe('upsertAlertConfig', () => {
    it('creates new alert config with defaults', async () => {
      const created = makeAlertConfig({ minPumpScore: 75, isActive: true });
      prismaMock.alertConfig.upsert.mockResolvedValue(created);
      const result = await service.upsertAlertConfig({ userId: 'u1', symbol: 'BTC' });
      expect(result.minPumpScore).toBe(75);
      expect(result.isActive).toBe(true);
    });

    it('updates existing config with provided values', async () => {
      const updated = makeAlertConfig({ minPumpScore: 80, isActive: false });
      prismaMock.alertConfig.upsert.mockResolvedValue(updated);
      const result = await service.upsertAlertConfig({
        userId: 'u1',
        symbol: 'ETH',
        minPumpScore: 80,
        isActive: false,
      });
      expect(result.minPumpScore).toBe(80);
      expect(result.isActive).toBe(false);
    });

    it('uppercases symbol', async () => {
      prismaMock.alertConfig.upsert.mockResolvedValue(makeAlertConfig({ symbol: 'SOL' }));
      await service.upsertAlertConfig({ userId: 'u1', symbol: 'sol' });
      const call = prismaMock.alertConfig.upsert.mock.calls[0][0];
      expect(call.where.userId_symbol.symbol).toBe('SOL');
      expect(call.create.symbol).toBe('SOL');
    });

    it('returns DTO with ISO string dates', async () => {
      prismaMock.alertConfig.upsert.mockResolvedValue(makeAlertConfig());
      const result = await service.upsertAlertConfig({ userId: 'u1', symbol: 'BTC' });
      expect(typeof result.createdAt).toBe('string');
      expect(typeof result.updatedAt).toBe('string');
    });

    it('throws RpcException NOT_FOUND when user does not exist (P2003)', async () => {
      prismaMock.alertConfig.upsert.mockRejectedValue({ code: 'P2003' });
      await expect(
        service.upsertAlertConfig({ userId: 'unknown', symbol: 'BTC' }),
      ).rejects.toBeInstanceOf(RpcException);
      await expect(
        service.upsertAlertConfig({ userId: 'unknown', symbol: 'BTC' }),
      ).rejects.toMatchObject({ error: { statusCode: 404 } });
    });

    it('rethrows unknown errors', async () => {
      prismaMock.alertConfig.upsert.mockRejectedValue(new Error('DB down'));
      await expect(service.upsertAlertConfig({ userId: 'u1', symbol: 'BTC' })).rejects.toThrow(
        'DB down',
      );
    });
  });
});
