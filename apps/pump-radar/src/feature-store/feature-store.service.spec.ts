import { Test, TestingModule } from '@nestjs/testing';
import { FeatureStoreService } from './feature-store.service';
import { PrismaService } from '../prisma/prisma.service';

const prismaMock = {
  feature: {
    upsert: jest.fn(),
    findMany: jest.fn(),
  },
  featureSnapshot: {
    upsert: jest.fn(),
    findMany: jest.fn(),
  },
  priceCandle: {
    createMany: jest.fn(),
    findMany: jest.fn(),
  },
  $queryRaw: jest.fn(),
  $transaction: jest.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
};

describe('FeatureStoreService', () => {
  let service: FeatureStoreService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [FeatureStoreService, { provide: PrismaService, useValue: prismaMock }],
    }).compile();
    service = module.get(FeatureStoreService);
  });

  it('upsertFeature — gọi prisma.feature.upsert với đúng params', async () => {
    prismaMock.feature.upsert.mockResolvedValue({ id: '1' });
    const params = {
      symbol: 'NEAR',
      group: 'technical',
      name: 'rsVsBtc' as const,
      value: 0.05,
      confidence: 'high' as const,
      eventDate: new Date('2024-01-01'),
      asOf: new Date('2024-01-01'),
    };
    await service.upsertFeature(params);
    expect(prismaMock.feature.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: expect.objectContaining({ symbol: 'NEAR', value: 0.05 }) }),
    );
  });

  it('upsertFeature — confidence mặc định theo nguồn khi không truyền (googleTrends→low, rsVsBtc→high)', async () => {
    prismaMock.feature.upsert.mockResolvedValue({ id: '1' });
    const base = {
      symbol: 'SOL',
      group: 'social',
      value: 0.5,
      eventDate: new Date(),
      asOf: new Date(),
    };

    await service.upsertFeature({ ...base, name: 'googleTrends' });
    await service.upsertFeature({ ...base, group: 'technical', name: 'rsVsBtc' });

    const first = prismaMock.feature.upsert.mock.calls[0][0];
    const second = prismaMock.feature.upsert.mock.calls[1][0];
    expect(first.create.confidence).toBe('low');
    expect(first.update.confidence).toBe('low');
    expect(second.create.confidence).toBe('high');
  });

  it('getLatestFeaturesAsOf — map đúng name → value + confidence từ query raw', async () => {
    prismaMock.$queryRaw.mockResolvedValue([
      { name: 'rsVsBtc', value: 0.08, confidence: 'high' },
      { name: 'googleTrends', value: 0.5, confidence: 'low' },
    ]);
    const result = await service.getLatestFeaturesAsOf('NEAR', new Date());
    expect(result.features).toEqual({ rsVsBtc: 0.08, googleTrends: 0.5 });
    expect(result.confidences).toEqual({ rsVsBtc: 'high', googleTrends: 'low' });
  });

  it('getLatestFeaturesAsOf — query rỗng → features/confidences rỗng', async () => {
    prismaMock.$queryRaw.mockResolvedValue([]);
    const result = await service.getLatestFeaturesAsOf('ZEC', new Date());
    expect(result).toEqual({ features: {}, confidences: {} });
  });

  it('getFeatureHistory — SQL trả DESC rồi reverse → chronological', async () => {
    // SQL ORDER BY eventDate DESC → mock trả newest-first [0.08, 0.05, 0.03]
    // .reverse() → chronological [0.03, 0.05, 0.08]
    prismaMock.$queryRaw.mockResolvedValue([{ value: 0.08 }, { value: 0.05 }, { value: 0.03 }]);
    const history = await service.getFeatureHistory('NEAR', 'rsVsBtc', new Date());
    expect(history).toEqual([0.03, 0.05, 0.08]);
  });

  it('getFeatureHistory — H-1: dedupe mỗi eventDate (DISTINCT ON eventDate, latest asOf)', async () => {
    prismaMock.$queryRaw.mockResolvedValue([{ value: 1 }]);
    await service.getFeatureHistory('NEAR', 'rsVsBtc', new Date());
    const sql = (prismaMock.$queryRaw.mock.calls[0][0] as string[]).join(' ');
    expect(sql).toMatch(/DISTINCT ON \("eventDate"\)/);
    expect(sql).toMatch(/ORDER BY "eventDate" DESC, "asOf" DESC/);
  });

  it('upsertSnapshot — gọi prisma với features JSON ({value, confidence})', async () => {
    prismaMock.featureSnapshot.upsert.mockResolvedValue({ id: '1' });
    await service.upsertSnapshot({
      symbol: 'NEAR',
      scoredAt: new Date(),
      features: {
        rsVsBtc: { value: 0.85, confidence: 'high' },
        googleTrends: { value: 0.72, confidence: 'low' },
      },
      confidence: 'high',
    });
    expect(prismaMock.featureSnapshot.upsert).toHaveBeenCalled();
  });

  it('getLatestSnapshots — tách {value, confidence} thành features + confidences', async () => {
    prismaMock.featureSnapshot.findMany.mockResolvedValue([
      {
        symbol: 'NEAR',
        features: {
          rsVsBtc: { value: 0.85, confidence: 'high' },
          googleTrends: { value: 0.4, confidence: 'low' },
        },
      },
    ]);
    const result = await service.getLatestSnapshots(new Date());
    expect(result.size).toBe(1);
    expect(result.get('NEAR')!.features).toEqual({ rsVsBtc: 0.85, googleTrends: 0.4 });
    expect(result.get('NEAR')!.confidences).toEqual({ rsVsBtc: 'high', googleTrends: 'low' });
  });

  it('getLatestSnapshots — chấp nhận shape cũ (name → number) coi như high', async () => {
    prismaMock.featureSnapshot.findMany.mockResolvedValue([
      { symbol: 'ZEC', features: { rsVsBtc: 0.6 } },
    ]);
    const result = await service.getLatestSnapshots(new Date());
    expect(result.get('ZEC')!.features).toEqual({ rsVsBtc: 0.6 });
    expect(result.get('ZEC')!.confidences).toEqual({ rsVsBtc: 'high' });
  });

  it('getActiveSymbolsAsOf — calls queryRaw with correct date range, returns distinct symbols', async () => {
    prismaMock.$queryRaw.mockResolvedValue([{ symbol: 'NEAR' }, { symbol: 'SOL' }]);
    const date = new Date('2024-01-10');
    const result = await service.getActiveSymbolsAsOf(date, 2);
    expect(result).toEqual(['NEAR', 'SOL']);
    expect(prismaMock.$queryRaw).toHaveBeenCalled();
  });

  it('getUniverseHistoriesBatch — returns Map<symbol, histories>', async () => {
    // Query returns rows for two symbols
    prismaMock.$queryRaw.mockResolvedValue([
      { symbol: 'NEAR', name: 'rsVsBtc', value: 0.08 },
      { symbol: 'NEAR', name: 'rsVsBtc', value: 0.05 },
      { symbol: 'SOL', name: 'volSurge', value: 1.5 },
    ]);
    const result = await service.getUniverseHistoriesBatch(['NEAR', 'SOL'], new Date());
    expect(result.size).toBe(2);
    // NEAR.rsVsBtc: DESC [0.08, 0.05] → reversed to [0.05, 0.08]
    expect(result.get('NEAR')!['rsVsBtc']).toEqual([0.05, 0.08]);
    expect(result.get('SOL')!['volSurge']).toEqual([1.5]);
    // H-1: dedupe mỗi (symbol, name, eventDate)
    const sql = (prismaMock.$queryRaw.mock.calls[0][0] as string[]).join(' ');
    expect(sql).toMatch(/DISTINCT ON \(symbol, name, "eventDate"\)/);
  });

  it('upsertSnapshotsAtomic — H-3: ghi tất cả snapshot trong 1 $transaction', async () => {
    prismaMock.featureSnapshot.upsert.mockReturnValue(Promise.resolve({ id: 'x' }));
    await service.upsertSnapshotsAtomic([
      {
        symbol: 'NEAR',
        scoredAt: new Date(),
        features: { rsVsBtc: { value: 0.8, confidence: 'high' } },
        confidence: 'high',
      },
      {
        symbol: 'SOL',
        scoredAt: new Date(),
        features: { rsVsBtc: { value: 0.6, confidence: 'low' } },
        confidence: 'low',
      },
    ]);
    expect(prismaMock.featureSnapshot.upsert).toHaveBeenCalledTimes(2);
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
    expect(Array.isArray(prismaMock.$transaction.mock.calls[0][0])).toBe(true);
  });

  it('upsertSnapshotsAtomic — rỗng → không gọi $transaction', async () => {
    await service.upsertSnapshotsAtomic([]);
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('storePriceCandles — calls prisma.priceCandle.createMany with correct data', async () => {
    prismaMock.priceCandle.createMany.mockResolvedValue({ count: 2 });
    const candles = [
      {
        date: '2024-01-01',
        open: 1.0,
        high: 1.1,
        low: 0.9,
        close: 1.05,
        volume: 100000,
        quoteVol: 105000,
      },
      {
        date: '2024-01-02',
        open: 1.05,
        high: 1.2,
        low: 1.0,
        close: 1.15,
        volume: 120000,
        quoteVol: 138000,
      },
    ];
    await service.storePriceCandles('NEAR', candles);
    expect(prismaMock.priceCandle.createMany).toHaveBeenCalledWith({
      skipDuplicates: true,
      data: expect.arrayContaining([
        expect.objectContaining({ symbol: 'NEAR', open: 1.0, close: 1.05 }),
        expect.objectContaining({ symbol: 'NEAR', open: 1.05, close: 1.15 }),
      ]),
    });
  });

  it('getBtcClosesAsOf — returns closes in chronological order (reversed from desc query)', async () => {
    // DB returns DESC order (newest first)
    prismaMock.priceCandle.findMany.mockResolvedValue([
      { close: 45000 },
      { close: 44000 },
      { close: 43000 },
    ]);
    const result = await service.getBtcClosesAsOf(new Date(), 3);
    // Should be reversed to chronological: [43000, 44000, 45000]
    expect(result).toEqual([43000, 44000, 45000]);
    expect(prismaMock.priceCandle.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ symbol: 'BTC' }),
        orderBy: { openTime: 'desc' },
        take: 3,
      }),
    );
  });
});
