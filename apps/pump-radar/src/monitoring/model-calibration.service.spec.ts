import { Test, TestingModule } from '@nestjs/testing';
import { RpcException } from '@nestjs/microservices';
import { ModelCalibrationService } from './model-calibration.service';
import { PrismaService } from '../prisma/prisma.service';

const baseDate = new Date('2024-04-01T00:00:00.000Z');

const makeConfig = (overrides = {}) => ({
  version: 'v1',
  weights: { technical: 0.25, derivatives: 0.15, onchain: 0.25, narrative: 0.2, fundamental: 0.15 },
  thresholds: { fire: 75, minRegimeFactor: 0.5, minQuoteVol: 2_000_000, confluenceGroups: 2 },
  cooldownDays: 7,
  active: false,
  createdAt: baseDate,
  ...overrides,
});

const prismaMock = {
  modelConfig: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
  score: {
    findMany: jest.fn(),
  },
  signal: {
    findMany: jest.fn(),
  },
  // $transaction nhận mảng promise → Promise.all (khớp cách activateConfig dùng).
  $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
};

describe('ModelCalibrationService', () => {
  let service: ModelCalibrationService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [ModelCalibrationService, { provide: PrismaService, useValue: prismaMock }],
    }).compile();
    service = module.get(ModelCalibrationService);
  });

  // ─── listConfigs ────────────────────────────────────────────────────────────

  it('listConfigs — returns mapped DTOs', async () => {
    prismaMock.modelConfig.findMany.mockResolvedValue([makeConfig({ version: 'v1' })]);
    const result = await service.listConfigs();
    expect(result).toHaveLength(1);
    expect(result[0].version).toBe('v1');
    expect(typeof result[0].createdAt).toBe('string');
  });

  it('listConfigs — empty when no configs', async () => {
    prismaMock.modelConfig.findMany.mockResolvedValue([]);
    expect(await service.listConfigs()).toEqual([]);
  });

  // ─── createConfig ───────────────────────────────────────────────────────────

  it('createConfig — creates with merged defaults', async () => {
    prismaMock.modelConfig.findUnique.mockResolvedValue(null);
    prismaMock.modelConfig.create.mockResolvedValue(makeConfig({ version: 'v2', active: false }));

    // Override technical+onchain sao cho tổng vẫn = 1 (0.40+0.15+0.10+0.20+0.15)
    const result = await service.createConfig({
      version: 'v2',
      weights: { technical: 0.4, onchain: 0.1 },
    });
    expect(result.version).toBe('v2');
    expect(result.active).toBe(false);

    // Verify merged weights sent to Prisma
    const created = prismaMock.modelConfig.create.mock.calls[0][0].data;
    expect(created.weights.technical).toBe(0.4);
    expect(created.weights.derivatives).toBe(0.15); // default preserved
  });

  it('createConfig — throws CONFLICT when version exists', async () => {
    prismaMock.modelConfig.findUnique.mockResolvedValue(makeConfig());
    await expect(service.createConfig({ version: 'v1' })).rejects.toBeInstanceOf(RpcException);
  });

  it('createConfig — new config is always inactive', async () => {
    prismaMock.modelConfig.findUnique.mockResolvedValue(null);
    prismaMock.modelConfig.create.mockResolvedValue(makeConfig({ version: 'v3', active: false }));
    const result = await service.createConfig({ version: 'v3' });
    expect(result.active).toBe(false);
  });

  // ─── activateConfig ─────────────────────────────────────────────────────────

  it('activateConfig — deactivate all + activate target trong 1 $transaction', async () => {
    prismaMock.modelConfig.findUnique.mockResolvedValue(makeConfig());
    prismaMock.modelConfig.updateMany.mockResolvedValue({ count: 2 });
    prismaMock.modelConfig.update.mockResolvedValue(makeConfig({ active: true }));

    const result = await service.activateConfig('v1');
    expect(result.active).toBe(true);
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
    expect(Array.isArray(prismaMock.$transaction.mock.calls[0][0])).toBe(true);
    expect(prismaMock.modelConfig.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { active: false } }),
    );
    expect(prismaMock.modelConfig.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { version: 'v1' }, data: { active: true } }),
    );
  });

  it('activateConfig — throws NOT_FOUND when version missing', async () => {
    prismaMock.modelConfig.findUnique.mockResolvedValue(null);
    await expect(service.activateConfig('v99')).rejects.toBeInstanceOf(RpcException);
  });

  // ─── compareVersions ────────────────────────────────────────────────────────

  it('createConfig — throws BAD_REQUEST khi tổng weights ≠ 1', async () => {
    prismaMock.modelConfig.findUnique.mockResolvedValue(null);
    // technical 0.9 (+ default còn lại) → tổng > 1
    await expect(
      service.createConfig({ version: 'bad', weights: { technical: 0.9 } }),
    ).rejects.toBeInstanceOf(RpcException);
    expect(prismaMock.modelConfig.create).not.toHaveBeenCalled();
  });

  // M-5(a): helper to build N signals with a given hit ratio — nằm trong cửa sổ chấm điểm.
  const signals = (total: number, hits: number, symbol = 'BTC') =>
    Array.from({ length: total }, (_, i) => ({
      symbol,
      firedAt: baseDate,
      outcome: i < hits ? 'hit' : 'miss',
    }));

  it('compareVersions — returns "tie" when both have same precision (≥ sample)', async () => {
    prismaMock.score.findMany.mockResolvedValue([{ symbol: 'BTC', date: baseDate }]);
    // 12 signals, 6 hits each side → precision 0.5 both → tie.
    prismaMock.signal.findMany.mockResolvedValue(signals(12, 6, 'BTC'));

    const result = await service.compareVersions('v1', 'v2');
    expect(result.inconclusive).toBe(false);
    expect(result.winner).toBe('tie');
    expect(result.versionA).toBe('v1');
    expect(result.versionB).toBe('v2');
  });

  it('compareVersions — winner=B when B precision > A + 0.01 (≥ sample)', async () => {
    let callIdx = 0;
    prismaMock.score.findMany.mockImplementation(() =>
      Promise.resolve([{ symbol: 'ETH', date: baseDate }]),
    );
    prismaMock.signal.findMany.mockImplementation(() => {
      callIdx++;
      if (callIdx === 1) return Promise.resolve(signals(12, 6, 'ETH')); // A: 50%
      return Promise.resolve(signals(12, 12, 'ETH')); // B: 100%
    });

    const result = await service.compareVersions('v1', 'v2');
    expect(result.inconclusive).toBe(false);
    expect(result.winner).toBe('B');
    expect(result.liftDelta).toBeGreaterThan(0);
  });

  it('compareVersions — chỉ một query signal/side (không N+1)', async () => {
    prismaMock.score.findMany.mockResolvedValue([
      { symbol: 'BTC', date: baseDate },
      { symbol: 'ETH', date: baseDate },
      { symbol: 'SOL', date: baseDate },
    ]);
    prismaMock.signal.findMany.mockResolvedValue(signals(12, 6, 'BTC'));

    await service.compareVersions('v1', 'v2');
    // 2 version × 1 query = 2 (dù có 3 symbol-date mỗi side)
    expect(prismaMock.signal.findMany).toHaveBeenCalledTimes(2);
    expect(prismaMock.signal.findMany.mock.calls[0][0].where.symbol).toEqual({
      in: expect.arrayContaining(['BTC', 'ETH', 'SOL']),
    });
  });

  it('compareVersions — inconclusive when a side has < MIN_AB_SAMPLE signals', async () => {
    prismaMock.score.findMany.mockResolvedValue([{ symbol: 'BTC', date: baseDate }]);
    prismaMock.signal.findMany.mockResolvedValue(signals(2, 1, 'BTC')); // only 2 each side

    const result = await service.compareVersions('v1', 'v2');
    expect(result.inconclusive).toBe(true);
    expect(result.winner).toBe('inconclusive');
    expect(result.note).toMatch(/Insufficient/i);
  });

  it('compareVersions — inconclusive when B precision higher but sample tiny', async () => {
    prismaMock.score.findMany
      .mockResolvedValueOnce([]) // A: no scores → total 0
      .mockResolvedValueOnce([{ symbol: 'SOL', date: baseDate }]); // B
    prismaMock.signal.findMany.mockResolvedValue(signals(12, 12, 'SOL')); // B all hits

    const result = await service.compareVersions('v1', 'v2');
    expect(result.a.precision).toBe(0);
    expect(result.b.precision).toBe(1);
    // A.total = 0 < MIN_AB_SAMPLE → still inconclusive despite B looking great.
    expect(result.winner).toBe('inconclusive');
    expect(result.inconclusive).toBe(true);
  });
});
