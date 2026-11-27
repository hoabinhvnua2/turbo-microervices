import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { CoinMarketCalCollectorService } from './coinmarketcal-collector.service';
import { resetHttpState } from './http';

const makeConfig = (key?: string) => ({
  get: jest.fn().mockReturnValue(key),
});

const makeEvent = (symbols: string[], percentage: number, date = '2024-04-10') => ({
  coins: symbols.map((s) => ({ symbol: s })),
  percentage,
  date_event: date,
});

const res = (ok: boolean, status: number, data: unknown) =>
  ({
    ok,
    status,
    headers: { get: () => null },
    text: jest.fn().mockResolvedValue(typeof data === 'string' ? data : JSON.stringify(data)),
  }) as any;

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
    resetHttpState();
    service = await buildService('test-key');
    fetchSpy = jest.spyOn(globalThis, 'fetch');
    jest.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void) => {
      fn();
      return 0 as unknown as NodeJS.Timeout;
    }) as typeof setTimeout);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    resetHttpState();
  });

  it('returns empty map when API key is not set', async () => {
    const svc = await buildService(undefined);
    const result = await svc.fetchUpcomingEvents(['SOL', 'AVAX']);
    expect(result.size).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('normalises event count: 1 event → 0.2, 5+ → 1.0', async () => {
    fetchSpy.mockResolvedValue(
      res(true, 200, {
        body: [
          makeEvent(['SOL'], 80), // 1 high-certainty event
          makeEvent(['SOL'], 90), // another → total 2 → 0.4
          makeEvent(['AVAX'], 75),
          makeEvent(['AVAX'], 80),
          makeEvent(['AVAX'], 85),
          makeEvent(['AVAX'], 90),
          makeEvent(['AVAX'], 95), // 5 events → 1.0
        ],
      }),
    );

    const result = await service.fetchUpcomingEvents(['SOL', 'AVAX'], new Date('2024-04-01'));
    expect(result.get('SOL')).toBeCloseTo(0.4);
    expect(result.get('AVAX')).toBeCloseTo(1.0);
  });

  it('skips events below MIN_CERTAINTY threshold (60%)', async () => {
    fetchSpy.mockResolvedValue(
      res(true, 200, {
        body: [
          makeEvent(['SOL'], 59), // below threshold — ignored
          makeEvent(['SOL'], 60), // exactly at threshold — included
        ],
      }),
    );

    const result = await service.fetchUpcomingEvents(['SOL'], new Date('2024-04-01'));
    expect(result.get('SOL')).toBeCloseTo(0.2); // only 1 valid event
  });

  it('skips events for coins not in requested symbols', async () => {
    fetchSpy.mockResolvedValue(res(true, 200, { body: [makeEvent(['BTC', 'SOL'], 90)] }));

    const result = await service.fetchUpcomingEvents(['SOL'], new Date('2024-04-01'));
    expect(result.has('BTC')).toBe(false);
    expect(result.has('SOL')).toBe(true);
  });

  it('returns 0 for symbols with no upcoming events', async () => {
    fetchSpy.mockResolvedValue(res(true, 200, { body: [] }));

    const result = await service.fetchUpcomingEvents(['SOL', 'NEAR'], new Date('2024-04-01'));
    expect(result.get('SOL')).toBe(0);
    expect(result.get('NEAR')).toBe(0);
  });

  it('returns empty map on HTTP error', async () => {
    fetchSpy.mockResolvedValue(res(false, 429, ''));
    const result = await service.fetchUpcomingEvents(['SOL'], new Date('2024-04-01'));
    expect(result.size).toBe(0);
  });

  it('returns empty map on network error (does not throw)', async () => {
    fetchSpy.mockRejectedValue(new Error('network timeout'));
    const result = await service.fetchUpcomingEvents(['SOL'], new Date('2024-04-01'));
    expect(result.size).toBe(0);
  });

  it('is case-insensitive for symbol matching', async () => {
    fetchSpy.mockResolvedValue(res(true, 200, { body: [makeEvent(['sol'], 90)] }));

    const result = await service.fetchUpcomingEvents(['SOL'], new Date('2024-04-01'));
    expect(result.get('SOL')).toBeGreaterThan(0);
  });
});
