import { Test, TestingModule } from '@nestjs/testing';
import { CoinGeckoCollectorService } from './coingecko-collector.service';

const makeCoin = (symbol: string, rank: number, market_cap = 1_000_000_000) => ({ symbol, market_cap_rank: rank, market_cap });

describe('CoinGeckoCollectorService', () => {
  let service: CoinGeckoCollectorService;
  let fetchSpy: jest.SpyInstance;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [CoinGeckoCollectorService],
    }).compile();
    service = module.get(CoinGeckoCollectorService);
    fetchSpy = jest.spyOn(globalThis, 'fetch');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('fetchTop100 — filters stablecoins (e.g., USDT, USDC)', async () => {
    const coins = [
      makeCoin('usdt', 3),
      makeCoin('usdc', 4),
      makeCoin('near', 20),
    ];
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue(coins),
    } as any);

    const result = await service.fetchTop100();
    const symbols = result.map((c) => c.symbol);
    expect(symbols).not.toContain('USDT');
    expect(symbols).not.toContain('USDC');
    expect(symbols).toContain('NEAR');
  });

  it('fetchTop100 — filters ETH and BTC', async () => {
    const coins = [
      makeCoin('btc', 1),
      makeCoin('eth', 2),
      makeCoin('wbtc', 5),
      makeCoin('steth', 6),
      makeCoin('sol', 7),
    ];
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue(coins),
    } as any);

    const result = await service.fetchTop100();
    const symbols = result.map((c) => c.symbol);
    expect(symbols).not.toContain('BTC');
    expect(symbols).not.toContain('ETH');
    expect(symbols).not.toContain('WBTC');
    expect(symbols).not.toContain('STETH');
    expect(symbols).toContain('SOL');
  });

  it('fetchTop100 — returns correct binancePair (symbol + USDT)', async () => {
    const coins = [makeCoin('near', 20), makeCoin('sol', 7)];
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue(coins),
    } as any);

    const result = await service.fetchTop100();
    const nearEntry = result.find((c) => c.symbol === 'NEAR');
    expect(nearEntry).toBeDefined();
    expect(nearEntry!.binancePair).toBe('NEARUSDT');
    const solEntry = result.find((c) => c.symbol === 'SOL');
    expect(solEntry!.binancePair).toBe('SOLUSDT');
  });

  it('fetchTop100 — throws when API fails', async () => {
    fetchSpy.mockResolvedValue({ ok: false, status: 429, json: jest.fn() } as any);
    await expect(service.fetchTop100()).rejects.toThrow('HTTP 429');
  });

  it('fetchTop100 — limits to 100 results', async () => {
    // Create 150 coins (all altcoins)
    const coins = Array.from({ length: 150 }, (_, i) => makeCoin(`alt${i}`, i + 10));
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue(coins),
    } as any);

    const result = await service.fetchTop100();
    expect(result.length).toBe(100);
  });

  it('fetchTop100 — uses market_cap_rank from API, falls back to 999', async () => {
    const coins = [
      { symbol: 'near', market_cap_rank: null },
      { symbol: 'sol', market_cap_rank: 7 },
    ];
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue(coins),
    } as any);

    const result = await service.fetchTop100();
    const near = result.find((c) => c.symbol === 'NEAR');
    expect(near!.rank).toBe(999);
    const sol = result.find((c) => c.symbol === 'SOL');
    expect(sol!.rank).toBe(7);
  });

  it('fetchTop100 — includes sector field from static taxonomy', async () => {
    const coins = [
      makeCoin('sol', 5),     // L1
      makeCoin('op', 20),     // L2
      makeCoin('uni', 30),    // DeFi
      makeCoin('unknown123', 40), // not in taxonomy → Other
    ];
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue(coins),
    } as any);

    const result = await service.fetchTop100();
    expect(result.find((c) => c.symbol === 'SOL')!.sector).toBe('L1');
    expect(result.find((c) => c.symbol === 'OP')!.sector).toBe('L2');
    expect(result.find((c) => c.symbol === 'UNI')!.sector).toBe('DeFi');
    expect(result.find((c) => c.symbol === 'UNKNOWN123')!.sector).toBe('Other');
  });

  it('fetchTop100 — includes marketCap field', async () => {
    const coins = [makeCoin('sol', 5, 60_000_000_000)];
    fetchSpy.mockResolvedValue({
      ok: true, status: 200,
      json: jest.fn().mockResolvedValue(coins),
    } as any);
    const result = await service.fetchTop100();
    expect(result[0].marketCap).toBe(60_000_000_000);
  });

  it('fetchTop100 — marketCap defaults to 0 when missing', async () => {
    const coins = [{ symbol: 'near', market_cap_rank: 20 }]; // no market_cap
    fetchSpy.mockResolvedValue({
      ok: true, status: 200,
      json: jest.fn().mockResolvedValue(coins),
    } as any);
    const result = await service.fetchTop100();
    expect(result[0].marketCap).toBe(0);
  });
});
