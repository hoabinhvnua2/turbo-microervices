import { Test, TestingModule } from '@nestjs/testing';
import { ScoreProcessor } from './score.processor';
import { FeatureStoreService } from '../../feature-store/feature-store.service';
import { PrismaService } from '../../prisma/prisma.service';
import { JOB_NAMES } from '@repo/contracts';
import { DEFAULT_MODEL_CONFIG } from '@repo/scoring-core';

const featureStoreMock = {
  getBtcClosesAsOf: jest.fn(),
  getLatestSnapshots: jest.fn(),
};

const prismaMock = {
  modelConfig: {
    findFirst: jest.fn(),
  },
  score: {
    upsert: jest.fn(),
  },
  // H-3: upsert bọc trong $transaction — mock chạy tuần tự các op.
  $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
};

describe('ScoreProcessor', () => {
  let processor: ScoreProcessor;

  beforeEach(async () => {
    jest.clearAllMocks();
    prismaMock.score.upsert.mockResolvedValue({});

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ScoreProcessor,
        { provide: FeatureStoreService, useValue: featureStoreMock },
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();
    processor = module.get(ScoreProcessor);
  });

  const makeJob = (name: string, date = '2024-04-01') =>
    ({
      name,
      data: { runId: 'test-run', date: new Date(date).toISOString() },
    }) as any;

  // Two coins with distinct technical features that cause different scores.
  // getLatestSnapshots trả { features, confidences } mỗi coin.
  const snapshots = new Map([
    [
      'NEAR',
      {
        features: { rsVsBtc: 0.9, volSurge: 0.9 },
        confidences: { rsVsBtc: 'high', volSurge: 'high' },
      },
    ],
    [
      'SOL',
      {
        features: { rsVsBtc: 0.1, volSurge: 0.1 },
        confidences: { rsVsBtc: 'high', volSurge: 'high' },
      },
    ],
  ]);

  // 60 BTC closes ascending (risk-on: last > SMA50)
  const btcCloses = Array.from({ length: 60 }, (_, i) => 40000 + i * 100);

  it('reads ModelConfig from DB (prisma.modelConfig.findFirst)', async () => {
    prismaMock.modelConfig.findFirst.mockResolvedValue({
      version: 'v2',
      weights: DEFAULT_MODEL_CONFIG.weights,
      thresholds: DEFAULT_MODEL_CONFIG.thresholds,
      cooldownDays: 7,
      active: true,
    });
    featureStoreMock.getBtcClosesAsOf.mockResolvedValue(btcCloses);
    featureStoreMock.getLatestSnapshots.mockResolvedValue(snapshots);

    await processor.process(makeJob(JOB_NAMES.SCORE));

    expect(prismaMock.modelConfig.findFirst).toHaveBeenCalledWith({ where: { active: true } });
    // Should use v2 version from DB
    const upsertCall = prismaMock.score.upsert.mock.calls[0][0];
    expect(upsertCall.create.modelVersion).toBe('v2');
  });

  it('falls back to DEFAULT_MODEL_CONFIG when no active config in DB', async () => {
    prismaMock.modelConfig.findFirst.mockResolvedValue(null);
    featureStoreMock.getBtcClosesAsOf.mockResolvedValue(btcCloses);
    featureStoreMock.getLatestSnapshots.mockResolvedValue(snapshots);

    await processor.process(makeJob(JOB_NAMES.SCORE));

    // Should use default version 'v1'
    const upsertCall = prismaMock.score.upsert.mock.calls[0][0];
    expect(upsertCall.create.modelVersion).toBe(DEFAULT_MODEL_CONFIG.version);
  });

  it('computes regime from BTC closes (btcCloses.length >= 50)', async () => {
    prismaMock.modelConfig.findFirst.mockResolvedValue(null);
    // 60 ascending closes: last (45900) > SMA50 → regimeFactor = 1.0
    featureStoreMock.getBtcClosesAsOf.mockResolvedValue(btcCloses);
    featureStoreMock.getLatestSnapshots.mockResolvedValue(snapshots);

    await processor.process(makeJob(JOB_NAMES.SCORE));

    // Regime = 1.0 (risk-on), score should not be multiplied by 0.3
    const calls = prismaMock.score.upsert.mock.calls;
    for (const call of calls) {
      expect(call[0].create.regimeFactor).toBe(1.0);
    }
  });

  it('defaults regime to 1.0 when insufficient BTC data (< 50 closes)', async () => {
    prismaMock.modelConfig.findFirst.mockResolvedValue(null);
    // Only 30 BTC closes — insufficient for SMA50
    featureStoreMock.getBtcClosesAsOf.mockResolvedValue(btcCloses.slice(0, 30));
    featureStoreMock.getLatestSnapshots.mockResolvedValue(snapshots);

    await processor.process(makeJob(JOB_NAMES.SCORE));

    // Should default to 1.0
    const calls = prismaMock.score.upsert.mock.calls;
    for (const call of calls) {
      expect(call[0].create.regimeFactor).toBe(1.0);
    }
  });

  it('assigns rank 1 to highest pumpScore coin', async () => {
    prismaMock.modelConfig.findFirst.mockResolvedValue(null);
    featureStoreMock.getBtcClosesAsOf.mockResolvedValue(btcCloses);
    featureStoreMock.getLatestSnapshots.mockResolvedValue(snapshots);

    await processor.process(makeJob(JOB_NAMES.SCORE));

    // NEAR has higher features → higher score → rank 1
    const calls = prismaMock.score.upsert.mock.calls;
    const nearCall = calls.find((c: any[]) => c[0].create.symbol === 'NEAR');
    const solCall = calls.find((c: any[]) => c[0].create.symbol === 'SOL');
    expect(nearCall).toBeDefined();
    expect(solCall).toBeDefined();
    expect(nearCall![0].create.rank).toBe(1);
    expect(solCall![0].create.rank).toBe(2);
  });

  it('upserts Score records via prisma for each snapshot', async () => {
    prismaMock.modelConfig.findFirst.mockResolvedValue(null);
    featureStoreMock.getBtcClosesAsOf.mockResolvedValue(btcCloses);
    featureStoreMock.getLatestSnapshots.mockResolvedValue(snapshots);

    await processor.process(makeJob(JOB_NAMES.SCORE));

    expect(prismaMock.score.upsert).toHaveBeenCalledTimes(2);
    // H-3: ghi atomic — tất cả upsert gom vào 1 $transaction
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
  });

  it('early returns when snapshots is empty', async () => {
    prismaMock.modelConfig.findFirst.mockResolvedValue(null);
    featureStoreMock.getBtcClosesAsOf.mockResolvedValue(btcCloses);
    featureStoreMock.getLatestSnapshots.mockResolvedValue(new Map());

    await processor.process(makeJob(JOB_NAMES.SCORE));

    expect(prismaMock.score.upsert).not.toHaveBeenCalled();
  });
});
