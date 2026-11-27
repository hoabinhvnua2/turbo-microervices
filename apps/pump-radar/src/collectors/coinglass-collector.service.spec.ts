import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { CoinGlassCollectorService } from './coinglass-collector.service';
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

const okBody = (netflowChangePercent: number) =>
  res(true, 200, { code: '0', data: { netflowChangePercent } });

describe('CoinGlassCollectorService', () => {
  let service: CoinGlassCollectorService;
  let fetchSpy: jest.SpyInstance;

  beforeEach(async () => {
    resetHttpState();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CoinGlassCollectorService,
        { provide: ConfigService, useValue: makeConfig('cg-key') },
      ],
    }).compile();
    service = module.get(CoinGlassCollectorService);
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

  describe('fetchExchangeNetflow', () => {
    it('converts netflowChangePercent to decimal (÷100)', async () => {
      fetchSpy.mockResolvedValue(okBody(-5.3));
      const result = await service.fetchExchangeNetflow('BTC');
      expect(result).toBeCloseTo(-0.053);
    });

    it('returns null when API code is not "0"', async () => {
      fetchSpy.mockResolvedValue(res(true, 200, { code: '1', message: 'error' }));
      expect(await service.fetchExchangeNetflow('ETH')).toBeNull();
    });

    it('returns null on 401 (auth error)', async () => {
      fetchSpy.mockResolvedValue(res(false, 401, ''));
      expect(await service.fetchExchangeNetflow('SOL')).toBeNull();
    });

    it('returns null on 403 (auth error)', async () => {
      fetchSpy.mockResolvedValue(res(false, 403, ''));
      expect(await service.fetchExchangeNetflow('SOL')).toBeNull();
    });

    it('returns null on other HTTP errors', async () => {
      fetchSpy.mockResolvedValue(res(false, 404, ''));
      expect(await service.fetchExchangeNetflow('SOL')).toBeNull();
    });

    it('returns null on network error (does not throw)', async () => {
      fetchSpy.mockRejectedValue(new Error('ECONNRESET'));
      expect(await service.fetchExchangeNetflow('SOL')).toBeNull();
    });

    it('returns null when netflowChangePercent is null', async () => {
      fetchSpy.mockResolvedValue(
        res(true, 200, { code: '0', data: { netflowChangePercent: null } }),
      );
      expect(await service.fetchExchangeNetflow('SOL')).toBeNull();
    });

    it('includes coinglassSecret header when key configured', async () => {
      fetchSpy.mockResolvedValue(okBody(1.0));
      await service.fetchExchangeNetflow('BTC');
      const headers = fetchSpy.mock.calls[0][1]?.headers as Record<string, string>;
      expect(headers['coinglassSecret']).toBe('cg-key');
    });
  });

  describe('fetchExchangeNetflows', () => {
    it('returns map with uppercase symbols', async () => {
      fetchSpy.mockResolvedValue(okBody(-3.0));
      const result = await service.fetchExchangeNetflows(['sol', 'avax']);
      expect(result.has('SOL')).toBe(true);
      expect(result.has('AVAX')).toBe(true);
    });

    it('omits symbols where fetch returns null', async () => {
      fetchSpy.mockResolvedValueOnce(okBody(-2.0)).mockResolvedValueOnce(res(false, 404, ''));

      const result = await service.fetchExchangeNetflows(['SOL', 'NEAR']);
      expect(result.has('SOL')).toBe(true);
      expect(result.has('NEAR')).toBe(false);
    });

    it('returns empty map when all fetches fail', async () => {
      fetchSpy.mockRejectedValue(new Error('network'));
      const result = await service.fetchExchangeNetflows(['SOL', 'AVAX']);
      expect(result.size).toBe(0);
    });
  });
});
