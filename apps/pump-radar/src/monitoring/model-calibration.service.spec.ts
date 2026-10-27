import { Test, TestingModule } from '@nestjs/testing';
import { RpcException } from '@nestjs/microservices';
import { ModelCalibrationService } from './model-calibration.service';
import { PrismaService } from '../prisma/prisma.service';

const baseDate = new Date('2024-04-01T00:00:00.000Z');

const makeConfig = (overrides = {}) => ({
  version: 'v1',
  weights: { technical: 0.25, derivatives: 0.15, onchain: 0.25, narrative: 0.20, fundamental: 0.15 },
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
};

describe('ModelCalibrationService', () => {
  let service: ModelCalibrationService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ModelCalibrationService,
        { provide: PrismaService, useValue: prismaMock },
      ],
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
    prismaMock.modelConfig.create.mockResolvedValue(
      makeConfig({ version: 'v2', active: false }),
    );

    const result = await service.createConfig({ version: 'v2', weights: { technical: 0.40 } });
    expect(result.version).toBe('v2');
    expect(result.active).toBe(false);

    // Verify merged weights sent to Prisma
    const created = prismaMock.modelConfig.create.mock.calls[0][0].data;
    expect(created.weights.technical).toBe(0.40);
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

  it('activateConfig — deactivates all then sets target active', async () => {
    prismaMock.modelConfig.findUnique.mockResolvedValue(makeConfig());
    prismaMock.modelConfig.updateMany.mockResolvedValue({ count: 2 });
    prismaMock.modelConfig.update.mockResolvedValue(makeConfig({ active: true }));

    const result = await service.activateConfig('v1');
    expect(result.active).toBe(true);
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

  it('compareVersions — returns "tie" when both have same precision', async () => {
    prismaMock.score.findMany.mockResolvedValue([{ symbol: 'BTC', date: baseDate }]);
    prismaMock.signal.findMany.mockResolvedValue([
      { outcome: 'hit' }, { outcome: 'miss' },
    ]);

    const result = await service.compareVersions('v1', 'v2');
    expect(result.winner).toBe('tie');
    expect(result.versionA).toBe('v1');
    expect(result.versionB).toBe('v2');
  });

  it('compareVersions — winner=B when B precision > A + 0.01', async () => {
    // A: 1 hit / 2 = 50%. B: 2 hits / 2 = 100%
    let callIdx = 0;
    prismaMock.score.findMany.mockImplementation(() =>
      Promise.resolve([{ symbol: 'ETH', date: baseDate }]),
    );
    prismaMock.signal.findMany.mockImplementation(() => {
      callIdx++;
      if (callIdx === 1) return Promise.resolve([{ outcome: 'hit' }, { outcome: 'miss' }]); // A
      return Promise.resolve([{ outcome: 'hit' }, { outcome: 'hit' }]); // B
    });

    const result = await service.compareVersions('v1', 'v2');
    expect(result.winner).toBe('B');
    expect(result.liftDelta).toBeGreaterThan(0);
  });

  it('compareVersions — A has precision=0 when no scores for that version', async () => {
    prismaMock.score.findMany.mockResolvedValueOnce([])  // A: no scores
      .mockResolvedValueOnce([{ symbol: 'SOL', date: baseDate }]); // B: 1 score
    prismaMock.signal.findMany.mockResolvedValue([{ outcome: 'hit' }]);

    const result = await service.compareVersions('v1', 'v2');
    expect(result.a.precision).toBe(0);
    expect(result.b.precision).toBe(1);
    expect(result.winner).toBe('B');
  });
});
