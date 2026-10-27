import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { LunarCrushCollectorService } from './lunarcrush-collector.service';

const makeConfig = (key?: string) => ({
  get: jest.fn().mockReturnValue(key),
});

const makeApiResponse = (coins: { symbol: string; social_dominance: number }[]) => ({
  ok: true,
  status: 200,
  json: jest.fn().mockResolvedValue({ data: coins }),
} as any);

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
    fetchSpy = jest.spyOn(globalThis, 'fetch');
  });

  afterEach(() => jest.restoreAllMocks());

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
      fetchSpy.mockResolvedValue({
        ok: true,
        status: 200,
        json: jest.fn().mockResolvedValue({
          data: [
            { symbol: 'BTC', social_dominance: null },
            { symbol: 'ETH', social_dominance: 8.0 },
          ],
        }),
      } as any);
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
      fetchSpy.mockResolvedValue({ ok: false, status: 401 } as any);
      const result = await service.fetchMindshare(['BTC']);
      expect(result.size).toBe(0);
    });

    it('returns empty map on 403 (auth error)', async () => {
      fetchSpy.mockResolvedValue({ ok: false, status: 403 } as any);
      expect((await service.fetchMindshare(['ETH'])).size).toBe(0);
    });

    it('returns empty map on non-ok HTTP response', async () => {
      fetchSpy.mockResolvedValue({ ok: false, status: 429 } as any);
      expect((await service.fetchMindshare(['SOL'])).size).toBe(0);
    });

    it('returns empty map on network error (does not throw)', async () => {
      fetchSpy.mockRejectedValue(new Error('ECONNRESET'));
      await expect(service.fetchMindshare(['BTC'])).resolves.toEqual(new Map());
    });

    it('returns empty map when data array is empty', async () => {
      fetchSpy.mockResolvedValue({
        ok: true,
        status: 200,
        json: jest.fn().mockResolvedValue({ data: [] }),
      } as any);
      const result = await service.fetchMindshare(['BTC', 'ETH']);
      expect(result.size).toBe(0);
    });

    it('includes API key in request URL', async () => {
      fetchSpy.mockResolvedValue(makeApiResponse([]));
      await service.fetchMindshare(['BTC']);
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining('key=lc-key-test'),
      );
    });
  });
});
