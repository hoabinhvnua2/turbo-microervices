import { Test, TestingModule } from '@nestjs/testing';
import { OnchainSupplyCollectorService } from './onchain-supply-collector.service';
import { resetHttpState } from './http';

const makeProtocol = (symbol: string, category: string, tvl: number) => ({
  symbol,
  category,
  tvl,
});

const res = (ok: boolean, status: number, data: unknown) =>
  ({
    ok,
    status,
    headers: { get: () => null },
    text: jest.fn().mockResolvedValue(typeof data === 'string' ? data : JSON.stringify(data)),
  }) as any;

describe('OnchainSupplyCollectorService', () => {
  let service: OnchainSupplyCollectorService;
  let fetchSpy: jest.SpyInstance;

  beforeEach(async () => {
    resetHttpState();
    const module: TestingModule = await Test.createTestingModule({
      providers: [OnchainSupplyCollectorService],
    }).compile();
    service = module.get(OnchainSupplyCollectorService);
    fetchSpy = jest.spyOn(globalThis, 'fetch');
    jest.spyOn(global, 'setTimeout').mockImplementation(((fn: () => void) => {
      fn();
      return 0 as unknown as NodeJS.Timeout;
    }) as typeof setTimeout);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    resetHttpState();
  });

  describe('fetchStakingTvl', () => {
    it('sums TVL across multiple staking protocols for same symbol', async () => {
      fetchSpy.mockResolvedValue(
        res(true, 200, [
          makeProtocol('ETH', 'Liquid Staking', 10_000_000_000),
          makeProtocol('ETH', 'Staking', 5_000_000_000),
          makeProtocol('SOL', 'Liquid Staking', 3_000_000_000),
        ]),
      );

      const result = await service.fetchStakingTvl();
      expect(result.get('ETH')).toBe(15_000_000_000);
      expect(result.get('SOL')).toBe(3_000_000_000);
    });

    it('filters out non-staking categories (e.g. DEX, Lending)', async () => {
      fetchSpy.mockResolvedValue(
        res(true, 200, [
          makeProtocol('UNI', 'Dexes', 2_000_000_000),
          makeProtocol('AAVE', 'Lending', 5_000_000_000),
          makeProtocol('LDO', 'Liquid Staking', 1_000_000_000),
        ]),
      );

      const result = await service.fetchStakingTvl();
      expect(result.has('UNI')).toBe(false);
      expect(result.has('AAVE')).toBe(false);
      expect(result.has('LDO')).toBe(true);
    });

    it('converts symbol to uppercase', async () => {
      fetchSpy.mockResolvedValue(res(true, 200, [makeProtocol('sol', 'Liquid Staking', 1e9)]));
      const result = await service.fetchStakingTvl();
      expect(result.has('SOL')).toBe(true);
    });

    it('skips protocols with null or non-finite TVL', async () => {
      fetchSpy.mockResolvedValue(
        res(true, 200, [
          { symbol: 'ETH', category: 'Liquid Staking', tvl: null },
          { symbol: 'SOL', category: 'Liquid Staking', tvl: null }, // NaN → null via JSON
          makeProtocol('AVAX', 'Liquid Staking', 500_000_000),
        ]),
      );

      const result = await service.fetchStakingTvl();
      expect(result.has('ETH')).toBe(false);
      expect(result.has('SOL')).toBe(false);
      expect(result.has('AVAX')).toBe(true);
    });

    it('returns empty map on HTTP error', async () => {
      fetchSpy.mockResolvedValue(res(false, 503, ''));
      expect((await service.fetchStakingTvl()).size).toBe(0);
    });

    it('returns empty map on network error (does not throw)', async () => {
      fetchSpy.mockRejectedValue(new Error('timeout'));
      expect((await service.fetchStakingTvl()).size).toBe(0);
    });
  });

  describe('computeSupplyLocked', () => {
    it('divides staking TVL by market cap', () => {
      const staking = new Map([['SOL', 3_000_000_000]]);
      const mcap = new Map([['SOL', 30_000_000_000]]);
      const result = service.computeSupplyLocked(staking, mcap);
      expect(result.get('SOL')).toBeCloseTo(0.1); // 10% supply locked
    });

    it('clamps result to [0, 1]', () => {
      // TVL > market cap edge case
      const staking = new Map([['SOL', 50_000_000_000]]);
      const mcap = new Map([['SOL', 10_000_000_000]]);
      const result = service.computeSupplyLocked(staking, mcap);
      expect(result.get('SOL')).toBe(1);
    });

    it('skips coins with zero or missing market cap', () => {
      const staking = new Map([
        ['SOL', 1e9],
        ['NEAR', 5e8],
      ]);
      const mcap = new Map([
        ['SOL', 0],
        ['NEAR', 0],
      ]); // zero mcap
      const result = service.computeSupplyLocked(staking, mcap);
      expect(result.size).toBe(0);
    });

    it('skips coins not in market cap map', () => {
      const staking = new Map([['SOL', 1e9]]);
      const mcap = new Map<string, number>(); // empty
      const result = service.computeSupplyLocked(staking, mcap);
      expect(result.size).toBe(0);
    });
  });
});
