import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { CoinMarketCalCollectorService } from './coinmarketcal-collector.service';

const makeConfig = (key?: string) => ({
  get: jest.fn().mockReturnValue(key),
});

const makeEvent = (symbols: string[], percentage: number, date = '2024-04-10') => ({
  coins: symbols.map((s) => ({ symbol: s })),
  percentage,
  date_event: date,
});

describe('CoinMarketCalCollectorService', () => {
  let service: CoinMarketCalCollectorService;
  let fetchSpy: jest.SpyInstance;

  const buildService = async (apiKey?: string) => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CoinMarketCalCollectorService,
        { provide: ConfigService, useValue: makeConfig(apiKey) },
      ],
    }).compile();
    return module.get(CoinMarketCalCollectorService);
  };

  beforeEach(async () => {
    service = await buildService('test-key');
    fetchSpy = jest.spyOn(globalThis, 'fetch');
  });

  afterEach(() => jest.restoreAllMocks());

  it('returns empty map when API key is not set', async () => {
    const svc = await buildService(undefined);
    const result = await svc.fetchUpcomingEvents(['SOL', 'AVAX']);
    expect(result.size).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('normalises event count: 1 event → 0.2, 5+ → 1.0', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({
        body: [
          makeEvent(['SOL'], 80),  // 1 high-certainty event
          makeEvent(['SOL'], 90),  // another → total 2 → 0.4
          makeEvent(['AVAX'], 75),
          makeEvent(['AVAX'], 80),
          makeEvent(['AVAX'], 85),
          makeEvent(['AVAX'], 90),
          makeEvent(['AVAX'], 95), // 5 events → 1.0
        ],
      }),
    } as any);

    const result = await service.fetchUpcomingEvents(['SOL', 'AVAX'], new Date('2024-04-01'));
    expect(result.get('SOL')).toBeCloseTo(0.4);
    expect(result.get('AVAX')).toBeCloseTo(1.0);
  });

  it('skips events below MIN_CERTAINTY threshold (60%)', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({
        body: [
          makeEvent(['SOL'], 59), // below threshold — ignored
          makeEvent(['SOL'], 60), // exactly at threshold — included
        ],
      }),
    } as any);

    const result = await service.fetchUpcomingEvents(['SOL'], new Date('2024-04-01'));
    expect(result.get('SOL')).toBeCloseTo(0.2); // only 1 valid event
  });

  it('skips events for coins not in requested symbols', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({
        body: [makeEvent(['BTC', 'SOL'], 90)],
      }),
    } as any);

    const result = await service.fetchUpcomingEvents(['SOL'], new Date('2024-04-01'));
    expect(result.has('BTC')).toBe(false);
    expect(result.has('SOL')).toBe(true);
  });

  it('returns 0 for symbols with no upcoming events', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({ body: [] }),
    } as any);

    const result = await service.fetchUpcomingEvents(['SOL', 'NEAR'], new Date('2024-04-01'));
    expect(result.get('SOL')).toBe(0);
    expect(result.get('NEAR')).toBe(0);
  });

  it('returns empty map on HTTP error', async () => {
    fetchSpy.mockResolvedValue({ ok: false, status: 429 } as any);
    const result = await service.fetchUpcomingEvents(['SOL'], new Date('2024-04-01'));
    expect(result.size).toBe(0);
  });

  it('returns empty map on network error (does not throw)', async () => {
    fetchSpy.mockRejectedValue(new Error('network timeout'));
    const result = await service.fetchUpcomingEvents(['SOL'], new Date('2024-04-01'));
    expect(result.size).toBe(0);
  });

  it('is case-insensitive for symbol matching', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue({
        body: [makeEvent(['sol'], 90)], // lowercase from API
      }),
    } as any);

    const result = await service.fetchUpcomingEvents(['SOL'], new Date('2024-04-01'));
    expect(result.get('SOL')).toBeGreaterThan(0);
  });
});
