import { Test, TestingModule } from '@nestjs/testing';
import { BinanceCollectorService } from './binance-collector.service';

const mockFetch = (ok: boolean, data: unknown) =>
  jest.fn().mockResolvedValue({
    ok,
    status: ok ? 200 : 404,
    json: jest.fn().mockResolvedValue(data),
  } as any);

describe('BinanceCollectorService', () => {
  let service: BinanceCollectorService;
  let fetchSpy: jest.SpyInstance;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [BinanceCollectorService],
    }).compile();
    service = module.get(BinanceCollectorService);
    fetchSpy = jest.spyOn(globalThis, 'fetch');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('fetchKlines — returns correct DailyCandle[] from raw kline array', async () => {
    // Binance format: [openTime, open, high, low, close, baseVol, closeTime, quoteVol, ...]
    const rawKline = [
      1700000000000, '0.5', '0.55', '0.48', '0.52', '100000', 1700086399999, '52000', 500, '99000', '51000', '0',
    ];
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue([rawKline]),
    } as any);

    const candles = await service.fetchKlines('NEARUSDT', 1);
    expect(candles).toHaveLength(1);
    const candle = candles[0];
    expect(candle.open).toBe(0.5);
    expect(candle.high).toBe(0.55);
    expect(candle.low).toBe(0.48);
    expect(candle.close).toBe(0.52);
    expect(candle.volume).toBe(100000); // base vol = index 5
    expect(candle.quoteVol).toBe(52000); // quote vol = index 7
    expect(candle.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // Date should be derived from openTime
    expect(candle.date).toBe(new Date(1700000000000).toISOString().slice(0, 10));
  });

  it('fetchKlines — throws when HTTP status not ok', async () => {
    fetchSpy.mockResolvedValue({ ok: false, status: 400, json: jest.fn() } as any);
    await expect(service.fetchKlines('INVALIDUSDT')).rejects.toThrow('HTTP 400');
  });

  it('fetchFundingRates — returns [] when response not ok (degrade gracefully)', async () => {
    fetchSpy.mockResolvedValue({ ok: false, status: 404, json: jest.fn() } as any);
    const result = await service.fetchFundingRates('SPOTONLYUSDT');
    expect(result).toEqual([]);
  });

  it('fetchFundingRates — groups same-date records and averages rates', async () => {
    // Two records on same date
    const date = '2024-01-15';
    const openTime1 = new Date(`${date}T00:00:00Z`).getTime();
    const openTime2 = new Date(`${date}T08:00:00Z`).getTime();
    const rawData = [
      { fundingTime: openTime1, fundingRate: '0.0001' },
      { fundingTime: openTime2, fundingRate: '0.0003' },
    ];
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue(rawData),
    } as any);

    const result = await service.fetchFundingRates('NEARUSDT', 100);
    expect(result).toHaveLength(1);
    expect(result[0].date).toBe(date);
    // Average of 0.0001 and 0.0003 = 0.0002
    expect(result[0].rate).toBeCloseTo(0.0002, 6);
  });

  it('fetchFundingRates — skips records with non-finite rates', async () => {
    const date = '2024-01-15';
    const openTime = new Date(`${date}T00:00:00Z`).getTime();
    const rawData = [
      { fundingTime: openTime, fundingRate: 'NaN' },
      { fundingTime: openTime, fundingRate: 'invalid' },
    ];
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue(rawData),
    } as any);

    const result = await service.fetchFundingRates('NEARUSDT', 100);
    // Both records have non-finite rates → empty result
    expect(result).toEqual([]);
  });

  it('fetchFundingRates — returns [] on network error', async () => {
    fetchSpy.mockRejectedValue(new Error('Network Error'));
    const result = await service.fetchFundingRates('NEARUSDT', 100);
    expect(result).toEqual([]);
  });
});
