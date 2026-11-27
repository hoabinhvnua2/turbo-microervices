import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { LunarCrushCollectorService } from './lunarcrush-collector.service';
import { resetHttpState } from './http';

const makeConfig = (key?: string) => ({
  get: jest.fn().mockReturnValue(key),
});

const res = (ok: boolean, status: number, data: unknown) =>
  ({
    ok,
    status,
    headers: { get: () => null },
    text: jest.fn().mockResolvedValue(typeof data === 'string' ? data : JSON.stringify(data)),
  }) as any;

const makeApiResponse = (coins: { symbol: string; social_dominance: number }[]) =>
  res(true, 200, { data: coins });

describe('LunarCrushCollectorService', () => {
  let service: LunarCrushCollectorService;
  let fetchSpy: jest.SpyInstance;

  const buildModule = async (key?: string) => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LunarCrushCollectorService,
        { provide: ConfigService, useValue: makeConfig(key) },
      ],
    }).compile();
    return module.get(LunarCrushCollectorService);
  };

  beforeEach(() => {
    resetHttpState();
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

  describe('fetchMindshare — no API key', () => {
    it('returns empty map without calling fetch', async () => {
      service = await buildModule(undefined);
      const result = await service.fetchMindshare(['BTC', 'ETH']);
      expect(result.size).toBe(0);
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe('fetchMindshare — with API key', () => {
    beforeEach(async () => {
      service = await buildModule('lc-key-test');
    });

    it('normalizes social_dominance from 0-100 to 0-1', async () => {
      fetchSpy.mockResolvedValue(
        makeApiResponse([
          { symbol: 'BTC', social_dominance: 25.0 },
          { symbol: 'ETH', social_dominance: 10.5 },
        ]),
      );
      const result = await service.fetchMindshare(['BTC', 'ETH']);
      expect(result.get('BTC')).toBeCloseTo(0.25, 5);
      expect(result.get('ETH')).toBeCloseTo(0.105, 5);
    });

    it('filters to only requested symbols', async () => {
      fetchSpy.mockResolvedValue(
        makeApiResponse([
          { symbol: 'BTC', social_dominance: 25.0 },
          { symbol: 'XMR', social_dominance: 1.0 }, // not in requested list
          { symbol: 'SOL', social_dominance: 5.0 },
        ]),
      );
      const result = await service.fetchMindshare(['BTC', 'SOL']);
      expect(result.has('BTC')).toBe(true);
      expect(result.has('SOL')).toBe(true);
      expect(result.has('XMR')).toBe(false);
    });

    it('returns uppercase symbol keys', async () => {
      fetchSpy.mockResolvedValue(makeApiResponse([{ symbol: 'sol', social_dominance: 5.0 }]));
      const result = await service.fetchMindshare(['sol']);
      expect(result.has('SOL')).toBe(true);
    });

    it('skips coins with null social_dominance', async () => {
      fetchSpy.mockResolvedValue(
        res(true, 200, {
          data: [
            { symbol: 'BTC', social_dominance: null },
            { symbol: 'ETH', social_dominance: 8.0 },
          ],
        }),
      );
      const result = await service.fetchMindshare(['BTC', 'ETH']);
      expect(result.has('BTC')).toBe(false);
      expect(result.get('ETH')).toBeCloseTo(0.08, 5);
    });

    it('clamps value to [0, 1] even if API returns > 100', async () => {
      fetchSpy.mockResolvedValue(makeApiResponse([{ symbol: 'BTC', social_dominance: 150 }]));
      const result = await service.fetchMindshare(['BTC']);
      expect(result.get('BTC')).toBeLessThanOrEqual(1);
    });

    it('returns empty map on 401 (auth error)', async () => {
      fetchSpy.mockResolvedValue(res(false, 401, ''));
      const result = await service.fetchMindshare(['BTC']);
      expect(result.size).toBe(0);
    });

    it('returns empty map on 403 (auth error)', async () => {
      fetchSpy.mockResolvedValue(res(false, 403, ''));
      expect((await service.fetchMindshare(['ETH'])).size).toBe(0);
    });

    it('returns empty map on non-ok HTTP response', async () => {
      fetchSpy.mockResolvedValue(res(false, 429, ''));
      expect((await service.fetchMindshare(['SOL'])).size).toBe(0);
    });

    it('returns empty map on network error (does not throw)', async () => {
      fetchSpy.mockRejectedValue(new Error('ECONNRESET'));
      await expect(service.fetchMindshare(['BTC'])).resolves.toEqual(new Map());
    });

    it('returns empty map when data array is empty', async () => {
      fetchSpy.mockResolvedValue(res(true, 200, { data: [] }));
      const result = await service.fetchMindshare(['BTC', 'ETH']);
      expect(result.size).toBe(0);
    });

    it('passes the API key via the Authorization header (not the query string)', async () => {
      fetchSpy.mockResolvedValue(makeApiResponse([]));
      await service.fetchMindshare(['BTC']);
      const [url, init] = fetchSpy.mock.calls[0];
      expect(url).not.toContain('key=lc-key-test');
      const headers = init?.headers as Record<string, string>;
      expect(headers['Authorization']).toBe('Bearer lc-key-test');
    });
  });
});
