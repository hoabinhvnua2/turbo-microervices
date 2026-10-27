import { Test, TestingModule } from '@nestjs/testing';
import { ScoringService } from './scoring.service';
import { PrismaService } from '../prisma/prisma.service';

const baseDate = new Date('2024-04-01');

function makeScore(symbol: string, pumpScore: number, rank: number) {
  return {
    id: symbol,
    symbol,
    date: baseDate,
    pumpScore,
    rank,
    confidence: 'high',
    technicalScore: 70,
    derivativesScore: 65,
    onchainScore: 60,
    narrativeScore: 55,
    fundamentalScore: 50,
    regimeFactor: 1.0,
    modelVersion: 'v1',
    reasons: [],
  };
}

function makeSignal(id: string, symbol: string, status: string, outcome?: string) {
  return {
    id,
    symbol,
    firedAt: new Date('2024-04-01T10:00:00Z'),
    pumpScore: 80,
    severity: 'high',
    reason: 'Test signal',
    cooldownUntil: new Date('2024-04-08T10:00:00Z'),
    status,
    evaluatedAt: outcome ? new Date('2024-04-15') : null,
    forwardReturn: outcome ? 0.35 : null,
    outcome: outcome ?? null,
  };
}

const prismaMock = {
  score: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
  },
  signal: {
    findMany: jest.fn(),
    count: jest.fn(),
  },
  feature: {
    findMany: jest.fn(),
  },
};

describe('ScoringService', () => {
  let service: ScoringService;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ScoringService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();
    service = module.get(ScoringService);
  });

  it('getLatestScores — returns mapped ScoreDto[] ordered by pumpScore', async () => {
    prismaMock.score.findFirst.mockResolvedValue({ date: baseDate });
    prismaMock.score.findMany.mockResolvedValue([
      makeScore('NEAR', 85, 1),
      makeScore('SOL', 72, 2),
    ]);

    const result = await service.getLatestScores();

    expect(result).toHaveLength(2);
    expect(result[0].symbol).toBe('NEAR');
    expect(result[0].pumpScore).toBe(85);
    expect(result[0].date).toBe('2024-04-01');
    expect(result[1].symbol).toBe('SOL');
  });

  it('getLatestScores — returns [] when no scores exist', async () => {
    prismaMock.score.findFirst.mockResolvedValue(null);

    const result = await service.getLatestScores();
    expect(result).toEqual([]);
  });

  it('getScoreForSymbol — returns null when not found', async () => {
    prismaMock.score.findFirst.mockResolvedValue(null);

    const result = await service.getScoreForSymbol('UNKNOWN');
    expect(result).toBeNull();
  });

  it('getScoreForSymbol — returns ScoreDto when found', async () => {
    prismaMock.score.findFirst.mockResolvedValue(makeScore('NEAR', 85, 1));

    const result = await service.getScoreForSymbol('NEAR');
    expect(result).not.toBeNull();
    expect(result!.symbol).toBe('NEAR');
    expect(result!.pumpScore).toBe(85);
  });

  it('getSignals — filters by status when provided', async () => {
    prismaMock.signal.findMany.mockResolvedValue([makeSignal('s1', 'NEAR', 'open')]);

    await service.getSignals(20, 'open');

    expect(prismaMock.signal.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: 'open' } }),
    );
  });

  it('getSignals — no filter when status not provided', async () => {
    prismaMock.signal.findMany.mockResolvedValue([
      makeSignal('s1', 'NEAR', 'open'),
      makeSignal('s2', 'SOL', 'played_out', 'hit'),
    ]);

    const result = await service.getSignals(20);
    expect(result).toHaveLength(2);
    expect(prismaMock.signal.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: undefined }),
    );
  });

  it('getRollingPrecision — calculates hit/total correctly', async () => {
    prismaMock.signal.count.mockImplementation(({ where }: any) => {
      if (where.outcome === 'hit') return Promise.resolve(7);
      return Promise.resolve(10); // total with outcome not null
    });

    const result = await service.getRollingPrecision();
    expect(result.total).toBe(10);
    expect(result.hits).toBe(7);
    expect(result.precision10).toBeCloseTo(0.7, 5);
  });

  it('getRollingPrecision — returns 0 precision when no evaluated signals', async () => {
    prismaMock.signal.count.mockResolvedValue(0);

    const result = await service.getRollingPrecision();
    expect(result.total).toBe(0);
    expect(result.hits).toBe(0);
    expect(result.precision10).toBe(0);
  });

  // ─── getMonitorMetrics ───────────────────────────────────────────────────

  it('getMonitorMetrics — returns 5 precision windows', async () => {
    prismaMock.signal.count.mockImplementation(({ where }: any) => {
      if (where?.outcome === 'hit') return Promise.resolve(4);
      return Promise.resolve(10);
    });
    prismaMock.feature.findMany.mockResolvedValue([]);

    const result = await service.getMonitorMetrics(14);
    expect(result.windows).toHaveLength(5);
    expect(result.windows.map((w) => w.label)).toEqual(['7d', '14d', '30d', '60d', 'all']);
  });

  it('getMonitorMetrics — lift = precision / 0.0775', async () => {
    prismaMock.signal.count.mockImplementation(({ where }: any) => {
      if (where?.outcome === 'hit') return Promise.resolve(5);
      return Promise.resolve(10);
    });
    prismaMock.feature.findMany.mockResolvedValue([]);

    const result = await service.getMonitorMetrics(14);
    const allWindow = result.windows.find((w) => w.label === 'all')!;
    expect(allWindow.precision).toBeCloseTo(0.5, 3);
    expect(allWindow.lift).toBeCloseTo(0.5 / 0.0775, 1);
  });

  it('getMonitorMetrics — windows with 0 signals have precision=0, lift=0', async () => {
    prismaMock.signal.count.mockResolvedValue(0);
    prismaMock.feature.findMany.mockResolvedValue([]);

    const result = await service.getMonitorMetrics(14);
    for (const w of result.windows) {
      expect(w.precision).toBe(0);
      expect(w.lift).toBe(0);
    }
  });

  // ─── getFeatureDrift ─────────────────────────────────────────────────────

  it('getFeatureDrift — returns empty array when no features', async () => {
    prismaMock.feature.findMany.mockResolvedValue([]);
    const result = await service.getFeatureDrift(14);
    expect(result).toEqual([]);
  });

  it('getFeatureDrift — computes meanShift correctly', async () => {
    prismaMock.feature.findMany
      .mockResolvedValueOnce([
        { name: 'rsVsBtc', value: 0.8 },
        { name: 'rsVsBtc', value: 0.6 },
      ])  // current window: mean = 0.7
      .mockResolvedValueOnce([
        { name: 'rsVsBtc', value: 0.3 },
        { name: 'rsVsBtc', value: 0.5 },
      ]); // prior window: mean = 0.4

    const result = await service.getFeatureDrift(14);
    const item = result.find((r) => r.feature === 'rsVsBtc')!;
    expect(item.currentMean).toBeCloseTo(0.7, 5);
    expect(item.prevMean).toBeCloseTo(0.4, 5);
    expect(item.meanShift).toBeCloseTo(0.3, 5);
  });

  it('getFeatureDrift — driftPct = |meanShift| / |prevMean|', async () => {
    prismaMock.feature.findMany
      .mockResolvedValueOnce([{ name: 'volSurge', value: 1.5 }])
      .mockResolvedValueOnce([{ name: 'volSurge', value: 1.0 }]);

    const result = await service.getFeatureDrift(14);
    const item = result.find((r) => r.feature === 'volSurge')!;
    expect(item.driftPct).toBeCloseTo(0.5, 5); // |0.5| / |1.0|
  });

  it('getFeatureDrift — driftPct=0 when prevMean is 0 (avoids /0)', async () => {
    prismaMock.feature.findMany
      .mockResolvedValueOnce([{ name: 'funding', value: 0.5 }])
      .mockResolvedValueOnce([{ name: 'funding', value: 0.0 }]);

    const result = await service.getFeatureDrift(14);
    const item = result.find((r) => r.feature === 'funding')!;
    expect(item.driftPct).toBe(0);
  });

  it('getFeatureDrift — sorted by driftPct descending', async () => {
    prismaMock.feature.findMany
      .mockResolvedValueOnce([
        { name: 'A', value: 2.0 },
        { name: 'B', value: 1.1 },
      ])
      .mockResolvedValueOnce([
        { name: 'A', value: 1.0 }, // drift 100%
        { name: 'B', value: 1.0 }, // drift 10%
      ]);

    const result = await service.getFeatureDrift(14);
    expect(result[0].feature).toBe('A');
    expect(result[1].feature).toBe('B');
  });
});
