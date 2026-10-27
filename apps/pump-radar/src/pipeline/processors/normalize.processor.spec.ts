import { Test, TestingModule } from '@nestjs/testing';
import { NormalizeProcessor } from './normalize.processor';
import { FeatureStoreService } from '../../feature-store/feature-store.service';
import { JOB_NAMES } from '@repo/contracts';

const featureStoreMock = {
  getActiveSymbolsAsOf: jest.fn(),
  getLatestFeaturesAsOf: jest.fn(),
  getUniverseHistoriesBatch: jest.fn(),
  upsertSnapshot: jest.fn(),
};

describe('NormalizeProcessor', () => {
  let processor: NormalizeProcessor;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NormalizeProcessor,
        { provide: FeatureStoreService, useValue: featureStoreMock },
      ],
    }).compile();
    processor = module.get(NormalizeProcessor);
  });

  const makeJob = (name: string, date = '2024-04-01') => ({
    name,
    data: { runId: 'test-run', date: new Date(date).toISOString() },
  } as any);

  const twoSymbolFeatures = {
    NEAR: { rsVsBtc: 0.05, volSurge: 1.5 },
    SOL: { rsVsBtc: 0.02, volSurge: 1.2 },
  };

  const emptyHistories = new Map([
    ['NEAR', {}],
    ['SOL', {}],
  ]);

  it('calls getActiveSymbolsAsOf to get universe symbols', async () => {
    featureStoreMock.getActiveSymbolsAsOf.mockResolvedValue(['NEAR', 'SOL']);
    featureStoreMock.getLatestFeaturesAsOf.mockImplementation((sym: string) =>
      Promise.resolve(twoSymbolFeatures[sym as keyof typeof twoSymbolFeatures] ?? {}),
    );
    featureStoreMock.getUniverseHistoriesBatch.mockResolvedValue(emptyHistories);
    featureStoreMock.upsertSnapshot.mockResolvedValue(undefined);

    await processor.process(makeJob(JOB_NAMES.NORMALIZE));

    expect(featureStoreMock.getActiveSymbolsAsOf).toHaveBeenCalledWith(expect.any(Date));
  });

  it('calls getLatestFeaturesAsOf for each symbol', async () => {
    featureStoreMock.getActiveSymbolsAsOf.mockResolvedValue(['NEAR', 'SOL']);
    featureStoreMock.getLatestFeaturesAsOf.mockImplementation((sym: string) =>
      Promise.resolve(twoSymbolFeatures[sym as keyof typeof twoSymbolFeatures] ?? {}),
    );
    featureStoreMock.getUniverseHistoriesBatch.mockResolvedValue(emptyHistories);
    featureStoreMock.upsertSnapshot.mockResolvedValue(undefined);

    await processor.process(makeJob(JOB_NAMES.NORMALIZE));

    expect(featureStoreMock.getLatestFeaturesAsOf).toHaveBeenCalledTimes(2);
    expect(featureStoreMock.getLatestFeaturesAsOf).toHaveBeenCalledWith('NEAR', expect.any(Date));
    expect(featureStoreMock.getLatestFeaturesAsOf).toHaveBeenCalledWith('SOL', expect.any(Date));
  });

  it('calls getUniverseHistoriesBatch with all valid symbols', async () => {
    featureStoreMock.getActiveSymbolsAsOf.mockResolvedValue(['NEAR', 'SOL']);
    featureStoreMock.getLatestFeaturesAsOf.mockImplementation((sym: string) =>
      Promise.resolve(twoSymbolFeatures[sym as keyof typeof twoSymbolFeatures] ?? {}),
    );
    featureStoreMock.getUniverseHistoriesBatch.mockResolvedValue(emptyHistories);
    featureStoreMock.upsertSnapshot.mockResolvedValue(undefined);

    await processor.process(makeJob(JOB_NAMES.NORMALIZE));

    expect(featureStoreMock.getUniverseHistoriesBatch).toHaveBeenCalledWith(
      expect.arrayContaining(['NEAR', 'SOL']),
      expect.any(Date),
    );
  });

  it('calls upsertSnapshot for each coin in normalized universe', async () => {
    featureStoreMock.getActiveSymbolsAsOf.mockResolvedValue(['NEAR', 'SOL']);
    featureStoreMock.getLatestFeaturesAsOf.mockImplementation((sym: string) =>
      Promise.resolve(twoSymbolFeatures[sym as keyof typeof twoSymbolFeatures] ?? {}),
    );
    featureStoreMock.getUniverseHistoriesBatch.mockResolvedValue(emptyHistories);
    featureStoreMock.upsertSnapshot.mockResolvedValue(undefined);

    await processor.process(makeJob(JOB_NAMES.NORMALIZE));

    expect(featureStoreMock.upsertSnapshot).toHaveBeenCalledTimes(2);
    expect(featureStoreMock.upsertSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ symbol: 'NEAR', scoredAt: expect.any(Date) }),
    );
    expect(featureStoreMock.upsertSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ symbol: 'SOL', scoredAt: expect.any(Date) }),
    );
  });

  it('empty symbols → early return (upsertSnapshot not called)', async () => {
    featureStoreMock.getActiveSymbolsAsOf.mockResolvedValue([]);

    await processor.process(makeJob(JOB_NAMES.NORMALIZE));

    expect(featureStoreMock.upsertSnapshot).not.toHaveBeenCalled();
    expect(featureStoreMock.getUniverseHistoriesBatch).not.toHaveBeenCalled();
  });

  it('skips job if name is not NORMALIZE', async () => {
    await processor.process(makeJob('OTHER_JOB'));
    expect(featureStoreMock.getActiveSymbolsAsOf).not.toHaveBeenCalled();
  });
});
