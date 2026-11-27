import { Test, TestingModule } from '@nestjs/testing';
import { SignalProcessor } from './signal.processor';
import { PrismaService } from '../../prisma/prisma.service';
import { JOB_NAMES, SERVICES } from '@repo/contracts';
import { DEFAULT_MODEL_CONFIG } from '@repo/scoring-core';

const prismaMock = {
  score: { findMany: jest.fn() },
  signal: { findFirst: jest.fn(), create: jest.fn(), findMany: jest.fn() },
};

const eventsMock = { emit: jest.fn() };

/** Build a DB Score row with given pumpScore and sub-scores. */
function makeScore(
  symbol: string,
  pumpScore: number,
  options: Partial<{
    technicalScore: number;
    derivativesScore: number;
    onchainScore: number;
    narrativeScore: number;
    fundamentalScore: number;
    regimeFactor: number;
  }> = {},
) {
  return {
    id: symbol,
    symbol,
    pumpScore,
    technicalScore: options.technicalScore ?? 70,
    derivativesScore: options.derivativesScore ?? 65,
    onchainScore: options.onchainScore ?? 60,
    narrativeScore: options.narrativeScore ?? 55,
    fundamentalScore: options.fundamentalScore ?? 45,
    regimeFactor: options.regimeFactor ?? 1.0,
    confidence: 'high',
    modelVersion: DEFAULT_MODEL_CONFIG.version,
    reasons: [{ feature: 'rsVsBtc', normalizedValue: 0.9, contribution: 15 }],
    date: new Date('2024-04-01'),
  };
}

describe('SignalProcessor', () => {
  let processor: SignalProcessor;

  beforeEach(async () => {
    jest.clearAllMocks();
    prismaMock.signal.create.mockResolvedValue({ id: 'sig-1' });
    prismaMock.signal.findFirst.mockResolvedValue(null); // no cooldown by default
    prismaMock.signal.findMany.mockResolvedValue([]); // H-4: chưa có signal nào cho ngày D

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SignalProcessor,
        { provide: PrismaService, useValue: prismaMock },
        { provide: SERVICES.NOTIFICATION, useValue: eventsMock },
      ],
    }).compile();
    processor = module.get(SignalProcessor);
  });

  const makeJob = (name: string, date = '2024-04-01') =>
    ({
      name,
      data: { runId: 'test-run', date: new Date(date).toISOString() },
    }) as any;

  it('creates Signal when conditions met (score >= 75, regime >= 0.5, activeGroups >= 2)', async () => {
    // Score 80, regime 1.0, sub-scores all > 55 → 5 active groups
    prismaMock.score.findMany.mockResolvedValue([
      makeScore('NEAR', 80, {
        technicalScore: 70,
        derivativesScore: 65,
        onchainScore: 60,
        narrativeScore: 58,
        fundamentalScore: 56,
      }),
    ]);

    await processor.process(makeJob(JOB_NAMES.FIRE_SIGNAL));

    expect(prismaMock.signal.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ symbol: 'NEAR', status: 'open' }),
      }),
    );
  });

  it('countActiveGroups — only counts sub-scores with |score - 50| > 5', async () => {
    // Only technicalScore and derivativesScore are active (> 55 or < 45)
    // Others are 50 (neutral — within 5 of 50 → not active)
    prismaMock.score.findMany.mockResolvedValue([
      makeScore('NEAR', 80, {
        technicalScore: 70, // active (70-50=20>5)
        derivativesScore: 65, // active (65-50=15>5)
        onchainScore: 50, // neutral
        narrativeScore: 52, // within 5 → not active
        fundamentalScore: 50, // neutral
        regimeFactor: 1.0,
      }),
    ]);

    await processor.process(makeJob(JOB_NAMES.FIRE_SIGNAL));

    // activeGroups = 2, confluenceGroups threshold = 2, pumpScore=80 >= 75, regime 1.0 >= 0.5
    // shouldFireSignal should return true → signal created
    expect(prismaMock.signal.create).toHaveBeenCalled();
  });

  it('skips coins with active cooldown', async () => {
    prismaMock.score.findMany.mockResolvedValue([makeScore('NEAR', 80)]);
    // Signal with active cooldown
    prismaMock.signal.findFirst.mockResolvedValue({ id: 'existing', symbol: 'NEAR' });

    await processor.process(makeJob(JOB_NAMES.FIRE_SIGNAL));

    expect(prismaMock.signal.create).not.toHaveBeenCalled();
  });

  it('skips coins where shouldFireSignal returns false (pumpScore < 75)', async () => {
    prismaMock.score.findMany.mockResolvedValue([makeScore('NEAR', 50)]);

    await processor.process(makeJob(JOB_NAMES.FIRE_SIGNAL));

    expect(prismaMock.signal.create).not.toHaveBeenCalled();
  });

  it('skips when regime < 0.5', async () => {
    // pumpScore = regimeFactor × rawScore; if regime is 0.3 → pumpScore = rawScore×0.3 < 75
    prismaMock.score.findMany.mockResolvedValue([
      makeScore('NEAR', 40, { regimeFactor: 0.3 }), // regime 0.3 → below minRegimeFactor
    ]);

    await processor.process(makeJob(JOB_NAMES.FIRE_SIGNAL));

    expect(prismaMock.signal.create).not.toHaveBeenCalled();
  });

  it('severity = "high" when score >= 85', async () => {
    prismaMock.score.findMany.mockResolvedValue([makeScore('NEAR', 90)]);

    await processor.process(makeJob(JOB_NAMES.FIRE_SIGNAL));

    expect(prismaMock.signal.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ severity: 'high' }),
      }),
    );
  });

  it('severity = "medium" when score >= 75 but < 85', async () => {
    prismaMock.score.findMany.mockResolvedValue([makeScore('NEAR', 79)]);

    await processor.process(makeJob(JOB_NAMES.FIRE_SIGNAL));

    expect(prismaMock.signal.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ severity: 'medium' }),
      }),
    );
  });

  it('skips job if name is not FIRE_SIGNAL', async () => {
    await processor.process(makeJob('OTHER_JOB'));
    expect(prismaMock.score.findMany).not.toHaveBeenCalled();
  });

  it('emits COIN_SIGNAL_FIRED event after creating signal', async () => {
    prismaMock.score.findMany.mockResolvedValue([makeScore('NEAR', 80)]);

    await processor.process(makeJob(JOB_NAMES.FIRE_SIGNAL));

    expect(eventsMock.emit).toHaveBeenCalledWith(
      'coin.signal.fired',
      expect.objectContaining({ symbol: 'NEAR', signalId: 'sig-1' }),
    );
  });

  it('does NOT emit event when no signal fired (score too low)', async () => {
    prismaMock.score.findMany.mockResolvedValue([makeScore('NEAR', 50)]);

    await processor.process(makeJob(JOB_NAMES.FIRE_SIGNAL));

    expect(eventsMock.emit).not.toHaveBeenCalled();
  });

  it('H-4: create Signal gắn dateD = ngày D canonical (UTC-midnight)', async () => {
    prismaMock.score.findMany.mockResolvedValue([makeScore('NEAR', 80)]);

    await processor.process(makeJob(JOB_NAMES.FIRE_SIGNAL, '2024-04-01'));

    const data = prismaMock.signal.create.mock.calls[0][0].data;
    expect(data.dateD).toEqual(new Date('2024-04-01T00:00:00.000Z'));
  });

  it('H-4 idempotency: bỏ qua coin đã có signal cho ngày D (retry-safe)', async () => {
    prismaMock.score.findMany.mockResolvedValue([makeScore('NEAR', 80)]);
    // đã có signal cho NEAR trong ngày D
    prismaMock.signal.findMany.mockResolvedValue([{ symbol: 'NEAR' }]);

    await processor.process(makeJob(JOB_NAMES.FIRE_SIGNAL));

    expect(prismaMock.signal.create).not.toHaveBeenCalled();
    expect(eventsMock.emit).not.toHaveBeenCalled();
  });
});
