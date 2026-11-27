import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { SmartMoneyCollectorService } from './smartmoney-collector.service';
import { resetHttpState } from './http';

const makeConfig = (key?: string) => ({ get: jest.fn().mockReturnValue(key) });

const res = (ok: boolean, status: number, data: unknown) =>
  ({
    ok,
    status,
    headers: { get: () => null },
    text: jest.fn().mockResolvedValue(typeof data === 'string' ? data : JSON.stringify(data)),
  }) as any;

const okBody = (buy: number, sell: number) =>
  res(true, 200, { data: { smartBuyVolumeUsd: buy, smartSellVolumeUsd: sell } });

describe('SmartMoneyCollectorService', () => {
  let fetchSpy: jest.SpyInstance;

  const build = async (key?: string) => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SmartMoneyCollectorService,
        { provide: ConfigService, useValue: makeConfig(key) },
      ],
    }).compile();
    return module.get(SmartMoneyCollectorService);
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

  // ─── isTraceable ───────────────────────────────────────────────────────────

  describe('isTraceable', () => {
    it('returns true for known EVM symbols (case-insensitive)', async () => {
      const svc = await build();
      expect(svc.isTraceable('ETH')).toBe(true);
      expect(svc.isTraceable('eth')).toBe(true);
      expect(svc.isTraceable('LINK')).toBe(true);
      expect(svc.isTraceable('PEPE')).toBe(true);
    });

    it('returns false for non-EVM symbols', async () => {
      const svc = await build();
      expect(svc.isTraceable('BTC')).toBe(false);
      expect(svc.isTraceable('SOL')).toBe(false);
      expect(svc.isTraceable('XMR')).toBe(false);
      expect(svc.isTraceable('ATOM')).toBe(false);
    });
  });

  // ─── fetchSmartMoneyNetflow ────────────────────────────────────────────────

  describe('fetchSmartMoneyNetflow — no API key', () => {
    it('returns null without calling fetch', async () => {
      const svc = await build(undefined);
      const result = await svc.fetchSmartMoneyNetflow('ETH');
      expect(result).toBeNull();
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe('fetchSmartMoneyNetflow — non-traceable symbol', () => {
    it('returns null for BTC (non-EVM)', async () => {
      const svc = await build('nansen-key');
      const result = await svc.fetchSmartMoneyNetflow('BTC');
      expect(result).toBeNull();
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe('fetchSmartMoneyNetflow — with key + traceable', () => {
    let svc: SmartMoneyCollectorService;
    beforeEach(async () => {
      svc = await build('nansen-key');
    });

    it('returns positive netflow when smart money net buys', async () => {
      fetchSpy.mockResolvedValue(okBody(800_000, 200_000));
      const result = await svc.fetchSmartMoneyNetflow('ETH');
      // (800k - 200k) / 1000k = 0.6
      expect(result).toBeCloseTo(0.6, 5);
    });

    it('returns negative netflow when smart money net sells', async () => {
      fetchSpy.mockResolvedValue(okBody(100_000, 400_000));
      const result = await svc.fetchSmartMoneyNetflow('LINK');
      // (100k - 400k) / 500k = -0.6
      expect(result).toBeCloseTo(-0.6, 5);
    });

    it('returns 0 when buy = sell', async () => {
      fetchSpy.mockResolvedValue(okBody(500_000, 500_000));
      expect(await svc.fetchSmartMoneyNetflow('UNI')).toBeCloseTo(0, 5);
    });

    it('clamps result to [-1, +1]', async () => {
      // Edge: all buy, no sell
      fetchSpy.mockResolvedValue(okBody(1_000_000, 0));
      const r = await svc.fetchSmartMoneyNetflow('ETH');
      expect(r).toBeLessThanOrEqual(1);

      fetchSpy.mockResolvedValue(okBody(0, 1_000_000));
      const r2 = await svc.fetchSmartMoneyNetflow('ETH');
      expect(r2).toBeGreaterThanOrEqual(-1);
    });

    it('returns null when total volume is 0', async () => {
      fetchSpy.mockResolvedValue(okBody(0, 0));
      expect(await svc.fetchSmartMoneyNetflow('ETH')).toBeNull();
    });

    it('returns null when data is missing in response', async () => {
      fetchSpy.mockResolvedValue(res(true, 200, { data: null }));
      expect(await svc.fetchSmartMoneyNetflow('ETH')).toBeNull();
    });

    it('returns null on 401 auth error', async () => {
      fetchSpy.mockResolvedValue(res(false, 401, ''));
      expect(await svc.fetchSmartMoneyNetflow('ETH')).toBeNull();
    });

    it('returns null on 403 auth error', async () => {
      fetchSpy.mockResolvedValue(res(false, 403, ''));
      expect(await svc.fetchSmartMoneyNetflow('ETH')).toBeNull();
    });

    it('returns null on other HTTP error', async () => {
      fetchSpy.mockResolvedValue(res(false, 503, ''));
      expect(await svc.fetchSmartMoneyNetflow('ETH')).toBeNull();
    });

    it('returns null on network error (does not throw)', async () => {
      fetchSpy.mockRejectedValue(new Error('ECONNRESET'));
      await expect(svc.fetchSmartMoneyNetflow('ETH')).resolves.toBeNull();
    });

    it('sends n-api-key header', async () => {
      fetchSpy.mockResolvedValue(okBody(500_000, 300_000));
      await svc.fetchSmartMoneyNetflow('ETH');
      const headers = fetchSpy.mock.calls[0][1]?.headers as Record<string, string>;
      expect(headers['n-api-key']).toBe('nansen-key');
    });
  });

  // ─── fetchSmartMoneyNetflows ───────────────────────────────────────────────

  describe('fetchSmartMoneyNetflows', () => {
    it('returns empty map when no API key', async () => {
      const svc = await build(undefined);
      const result = await svc.fetchSmartMoneyNetflows(['ETH', 'LINK']);
      expect(result.size).toBe(0);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('skips non-traceable symbols (BTC, SOL)', async () => {
      const svc = await build('key');
      fetchSpy.mockResolvedValue(okBody(500_000, 200_000));
      const result = await svc.fetchSmartMoneyNetflows(['ETH', 'BTC', 'SOL', 'LINK']);
      // Only ETH and LINK should be queried
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      expect(result.has('BTC')).toBe(false);
      expect(result.has('SOL')).toBe(false);
    });

    it('returns uppercase symbol keys', async () => {
      const svc = await build('key');
      fetchSpy.mockResolvedValue(okBody(600_000, 400_000));
      const result = await svc.fetchSmartMoneyNetflows(['eth']);
      expect(result.has('ETH')).toBe(true);
    });

    it('omits symbols where fetch returns null', async () => {
      const svc = await build('key');
      fetchSpy
        .mockResolvedValueOnce(okBody(800_000, 200_000)) // ETH → 0.6
        .mockResolvedValueOnce(res(false, 404, '')); // LINK → null
      const result = await svc.fetchSmartMoneyNetflows(['ETH', 'LINK']);
      expect(result.has('ETH')).toBe(true);
      expect(result.has('LINK')).toBe(false);
    });

    it('returns empty map when all fetches fail', async () => {
      const svc = await build('key');
      fetchSpy.mockRejectedValue(new Error('network'));
      const result = await svc.fetchSmartMoneyNetflows(['ETH', 'LINK']);
      expect(result.size).toBe(0);
    });
  });
});
