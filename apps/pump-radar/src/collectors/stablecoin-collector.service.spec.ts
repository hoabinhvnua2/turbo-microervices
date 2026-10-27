import { Test, TestingModule } from '@nestjs/testing';
import { StablecoinCollectorService } from './stablecoin-collector.service';

const makePoint = (supply: number) => ({
  date: 1700000000,
  totalCirculatingUSD: { peggedUSD: supply },
});

describe('StablecoinCollectorService', () => {
  let service: StablecoinCollectorService;
  let fetchSpy: jest.SpyInstance;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [StablecoinCollectorService],
    }).compile();
    service = module.get(StablecoinCollectorService);
    fetchSpy = jest.spyOn(globalThis, 'fetch');
  });

  afterEach(() => jest.restoreAllMocks());

  it('computes 7-day stablecoin supply change as decimal', async () => {
    // 10 points: index -8 = 100B, latest = 105B → +5%
    const points = [
      ...Array(2).fill(makePoint(90_000_000_000)),
      makePoint(100_000_000_000), // index -8
      ...Array(6).fill(makePoint(102_000_000_000)),
      makePoint(105_000_000_000), // latest
    ];
    fetchSpy.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue(points),
    } as any);

    const result = await service.fetchMarketStablecoinInflow();
    expect(result).toBeCloseTo(0.05, 3);
  });

  it('returns negative value when supply contracts', async () => {
    const points = [
      makePoint(120_000_000_000), // 8th from end
      ...Array(6).fill(makePoint(118_000_000_000)),
      makePoint(114_000_000_000), // latest: -5%
    ];
    fetchSpy.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue(points),
    } as any);

    const result = await service.fetchMarketStablecoinInflow();
    expect(result).toBeLessThan(0);
  });

  it('returns null when fewer than 8 data points', async () => {
    const points = Array(5).fill(makePoint(100_000_000_000));
    fetchSpy.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue(points),
    } as any);

    expect(await service.fetchMarketStablecoinInflow()).toBeNull();
  });

  it('returns null on HTTP error', async () => {
    fetchSpy.mockResolvedValue({ ok: false, status: 503 } as any);
    expect(await service.fetchMarketStablecoinInflow()).toBeNull();
  });

  it('returns null on network error (does not throw)', async () => {
    fetchSpy.mockRejectedValue(new Error('timeout'));
    expect(await service.fetchMarketStablecoinInflow()).toBeNull();
  });

  it('skips points with missing peggedUSD and still computes if enough valid points', async () => {
    const points = [
      { date: 1, totalCirculatingUSD: {} }, // missing peggedUSD
      { date: 2, totalCirculatingUSD: {} },
      makePoint(100_000_000_000), // becomes index -8 after filtering
      ...Array(6).fill(makePoint(100_000_000_000)),
      makePoint(103_000_000_000), // latest
    ];
    fetchSpy.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue(points),
    } as any);

    const result = await service.fetchMarketStablecoinInflow();
    expect(result).toBeCloseTo(0.03, 2);
  });
});
