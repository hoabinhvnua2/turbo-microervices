import { Test, TestingModule } from '@nestjs/testing';
import { IngestProcessor } from './ingest.processor';
import { BinanceCollectorService } from '../../collectors/binance-collector.service';
import { CoinGeckoCollectorService } from '../../collectors/coingecko-collector.service';
import { DefiLlamaCollectorService } from '../../collectors/defillama-collector.service';
import { GithubCollectorService } from '../../collectors/github-collector.service';
import { GoogleTrendsCollectorService } from '../../collectors/google-trends-collector.service';
import { CoinMarketCalCollectorService } from '../../collectors/coinmarketcal-collector.service';
import { CoinGlassCollectorService } from '../../collectors/coinglass-collector.service';
import { OnchainSupplyCollectorService } from '../../collectors/onchain-supply-collector.service';
import { StablecoinCollectorService } from '../../collectors/stablecoin-collector.service';
import { LunarCrushCollectorService } from '../../collectors/lunarcrush-collector.service';
import { SmartMoneyCollectorService } from '../../collectors/smartmoney-collector.service';
import { FeatureStoreService } from '../../feature-store/feature-store.service';
import { JOB_NAMES } from '@repo/contracts';
import type { DailyCandle } from '../../validate/types';

function makeCandles(count: number): DailyCandle[] {
  return Array.from({ length: count }, (_, i) => ({
    date: new Date(Date.UTC(2024, 0, i + 1)).toISOString().slice(0, 10),
    open: 1 + i * 0.01,
    high: 1.1 + i * 0.01,
    low: 0.9 + i * 0.01,
    close: 1.05 + i * 0.01,
    volume: 100000 + i * 1000,
    quoteVol: 105000 + i * 1000,
  }));
}

const universe = [
  { symbol: 'NEAR', binancePair: 'NEARUSDT', rank: 20, sector: 'L1', marketCap: 5_000_000_000 },
  { symbol: 'SOL', binancePair: 'SOLUSDT', rank: 7, sector: 'L1', marketCap: 60_000_000_000 },
];

const longCandles = makeCandles(100);
const btcCandles = makeCandles(365);

const binanceMock = {
  fetchKlines: jest.fn(),
  fetchFundingRates: jest.fn().mockResolvedValue([]),
};
const cgMock = { fetchTop100: jest.fn().mockResolvedValue(universe) };
const defiLlamaMock = {
  fetchTvlChanges: jest.fn().mockResolvedValue(
    new Map([
      ['NEAR', 0.05],
      ['SOL', -0.02],
    ]),
  ),
};
const githubMock = {
  fetchCommitCounts: jest.fn().mockResolvedValue(
    new Map([
      ['NEAR', 80],
      ['SOL', 200],
    ]),
  ),
};
const googleTrendsMock = {
  fetchTrends: jest.fn().mockResolvedValue(
    new Map([
      ['NEAR', 55],
      ['SOL', 72],
    ]),
  ),
};
const coinMarketCalMock = {
  fetchUpcomingEvents: jest.fn().mockResolvedValue(
    new Map([
      ['NEAR', 0.4],
      ['SOL', 0.2],
    ]),
  ),
};
const coinGlassMock = {
  fetchExchangeNetflows: jest.fn().mockResolvedValue(
    new Map([
      ['NEAR', -0.03],
      ['SOL', 0.01],
    ]),
  ),
};
const onchainSupplyMock = {
  fetchSupplyLocked: jest.fn().mockResolvedValue(new Map([['SOL', 0.15]])),
};
const stablecoinMock = { fetchMarketStablecoinInflow: jest.fn().mockResolvedValue(0.03) };
const lunarCrushMock = {
  fetchMindshare: jest.fn().mockResolvedValue(
    new Map([
      ['NEAR', 0.02],
      ['SOL', 0.05],
    ]),
  ),
};
const smartMoneyMock = { fetchSmartMoneyNetflows: jest.fn().mockResolvedValue(new Map()) };

const featureStoreMock = {
  storePriceCandles: jest.fn().mockResolvedValue(undefined),
  upsertFeature: jest.fn().mockResolvedValue(undefined),
  getLatestFeaturesAsOf: jest.fn().mockResolvedValue({}),
};

const makeJob = (name: string) =>
  ({
    name,
    data: { runId: 'test-run', date: new Date('2024-04-01').toISOString() },
  }) as any;

describe('IngestProcessor', () => {
  let processor: IngestProcessor;

  beforeEach(async () => {
    jest.clearAllMocks();
    cgMock.fetchTop100.mockResolvedValue(universe);
    binanceMock.fetchKlines.mockImplementation((sym: string) =>
      Promise.resolve(sym === 'BTCUSDT' ? btcCandles : longCandles),
    );
    binanceMock.fetchFundingRates.mockResolvedValue([]);
    defiLlamaMock.fetchTvlChanges.mockResolvedValue(
      new Map([
        ['NEAR', 0.05],
        ['SOL', -0.02],
      ]),
    );
    githubMock.fetchCommitCounts.mockResolvedValue(
      new Map([
        ['NEAR', 80],
        ['SOL', 200],
      ]),
    );
    googleTrendsMock.fetchTrends.mockResolvedValue(
      new Map([
        ['NEAR', 55],
        ['SOL', 72],
      ]),
    );
    coinMarketCalMock.fetchUpcomingEvents.mockResolvedValue(
      new Map([
        ['NEAR', 0.4],
        ['SOL', 0.2],
      ]),
    );
    coinGlassMock.fetchExchangeNetflows.mockResolvedValue(
      new Map([
        ['NEAR', -0.03],
        ['SOL', 0.01],
      ]),
    );
    onchainSupplyMock.fetchSupplyLocked.mockResolvedValue(new Map([['SOL', 0.15]]));
    stablecoinMock.fetchMarketStablecoinInflow.mockResolvedValue(0.03);
    lunarCrushMock.fetchMindshare.mockResolvedValue(
      new Map([
        ['NEAR', 0.02],
        ['SOL', 0.05],
      ]),
    );
    smartMoneyMock.fetchSmartMoneyNetflows.mockResolvedValue(new Map());

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IngestProcessor,
        { provide: BinanceCollectorService, useValue: binanceMock },
        { provide: CoinGeckoCollectorService, useValue: cgMock },
        { provide: DefiLlamaCollectorService, useValue: defiLlamaMock },
        { provide: GithubCollectorService, useValue: githubMock },
        { provide: GoogleTrendsCollectorService, useValue: googleTrendsMock },
        { provide: CoinMarketCalCollectorService, useValue: coinMarketCalMock },
        { provide: CoinGlassCollectorService, useValue: coinGlassMock },
        { provide: OnchainSupplyCollectorService, useValue: onchainSupplyMock },
        { provide: StablecoinCollectorService, useValue: stablecoinMock },
        { provide: LunarCrushCollectorService, useValue: lunarCrushMock },
        { provide: SmartMoneyCollectorService, useValue: smartMoneyMock },
        { provide: FeatureStoreService, useValue: featureStoreMock },
      ],
    }).compile();
    processor = module.get(IngestProcessor);
    jest.spyOn(global, 'setTimeout').mockImplementation((fn: any) => {
      fn();
      return {} as any;
    });
  });

  afterEach(() => jest.restoreAllMocks());

  // ─── ingestMarket ──────────────────────────────────────────────────────────

  it('ingestMarket — calls fetchTop100 for universe', async () => {
    await processor.process(makeJob(JOB_NAMES.INGEST_MARKET));
    expect(cgMock.fetchTop100).toHaveBeenCalledTimes(1);
  });

  it('ingestMarket — calls fetchKlines("BTCUSDT")', async () => {
    await processor.process(makeJob(JOB_NAMES.INGEST_MARKET));
    expect(binanceMock.fetchKlines).toHaveBeenCalledWith('BTCUSDT', 365);
  });

  it('ingestMarket — skips coins with < 55 candles', async () => {
    binanceMock.fetchKlines.mockImplementation((sym: string) => {
      if (sym === 'BTCUSDT') return Promise.resolve(btcCandles);
      if (sym === 'SOLUSDT') return Promise.resolve(makeCandles(10));
      return Promise.resolve(longCandles);
    });
    await processor.process(makeJob(JOB_NAMES.INGEST_MARKET));
    const calls = featureStoreMock.storePriceCandles.mock.calls.map((c: any[]) => c[0]);
    expect(calls).toContain('BTC');
    expect(calls).toContain('NEAR');
    expect(calls).not.toContain('SOL');
  });

  it('ingestMarket — all upserted features have finite value', async () => {
    await processor.process(makeJob(JOB_NAMES.INGEST_MARKET));
    expect(featureStoreMock.upsertFeature).toHaveBeenCalled();
    for (const call of featureStoreMock.upsertFeature.mock.calls) {
      expect(isFinite(call[0].value)).toBe(true);
    }
  });

  it('ingestMarket — error on one coin does not stop others', async () => {
    binanceMock.fetchKlines.mockImplementation((sym: string) => {
      if (sym === 'BTCUSDT') return Promise.resolve(btcCandles);
      if (sym === 'NEARUSDT') return Promise.reject(new Error('API error'));
      return Promise.resolve(longCandles);
    });
    await expect(processor.process(makeJob(JOB_NAMES.INGEST_MARKET))).resolves.not.toThrow();
    const storeCalls = featureStoreMock.storePriceCandles.mock.calls.map((c: any[]) => c[0]);
    expect(storeCalls).toContain('SOL');
  });

  it('ingestMarket — stores sectorRs cross-sectional feature', async () => {
    await processor.process(makeJob(JOB_NAMES.INGEST_MARKET));
    const sectorRsCalls = featureStoreMock.upsertFeature.mock.calls.filter(
      (c: any[]) => c[0].name === 'sectorRs',
    );
    expect(sectorRsCalls.length).toBeGreaterThan(0);
    for (const call of sectorRsCalls) expect(isFinite(call[0].value)).toBe(true);
  });

  // ─── ingestSocial ──────────────────────────────────────────────────────────

  it('ingestSocial — calls DefiLlama, GitHub, GoogleTrends, CoinMarketCal', async () => {
    await processor.process(makeJob(JOB_NAMES.INGEST_SOCIAL));
    expect(defiLlamaMock.fetchTvlChanges).toHaveBeenCalledTimes(1);
    expect(githubMock.fetchCommitCounts).toHaveBeenCalledTimes(1);
    expect(googleTrendsMock.fetchTrends).toHaveBeenCalledTimes(1);
    expect(coinMarketCalMock.fetchUpcomingEvents).toHaveBeenCalledTimes(1);
  });

  it('ingestSocial — stores tvlChange in fundamental group', async () => {
    await processor.process(makeJob(JOB_NAMES.INGEST_SOCIAL));
    const calls = featureStoreMock.upsertFeature.mock.calls.filter(
      (c: any[]) => c[0].name === 'tvlChange',
    );
    expect(calls.length).toBeGreaterThan(0);
    expect(calls[0][0].group).toBe('fundamental');
  });

  it('ingestSocial — stores githubCommits in fundamental group', async () => {
    await processor.process(makeJob(JOB_NAMES.INGEST_SOCIAL));
    const calls = featureStoreMock.upsertFeature.mock.calls.filter(
      (c: any[]) => c[0].name === 'githubCommits',
    );
    expect(calls.length).toBeGreaterThan(0);
    expect(calls[0][0].group).toBe('fundamental');
  });

  it('ingestSocial — normalises googleTrends to [0,1]', async () => {
    await processor.process(makeJob(JOB_NAMES.INGEST_SOCIAL));
    const calls = featureStoreMock.upsertFeature.mock.calls.filter(
      (c: any[]) => c[0].name === 'googleTrends',
    );
    for (const call of calls) {
      expect(call[0].value).toBeGreaterThanOrEqual(0);
      expect(call[0].value).toBeLessThanOrEqual(1);
    }
  });

  it('ingestSocial — stores catalystNearby in narrative group', async () => {
    await processor.process(makeJob(JOB_NAMES.INGEST_SOCIAL));
    const calls = featureStoreMock.upsertFeature.mock.calls.filter(
      (c: any[]) => c[0].name === 'catalystNearby',
    );
    expect(calls.length).toBeGreaterThan(0);
    expect(calls[0][0].group).toBe('narrative');
  });

  it('ingestSocial — degrades gracefully when all collectors empty', async () => {
    defiLlamaMock.fetchTvlChanges.mockResolvedValue(new Map());
    githubMock.fetchCommitCounts.mockResolvedValue(new Map());
    googleTrendsMock.fetchTrends.mockResolvedValue(new Map());
    coinMarketCalMock.fetchUpcomingEvents.mockResolvedValue(new Map());
    lunarCrushMock.fetchMindshare.mockResolvedValue(new Map());
    await expect(processor.process(makeJob(JOB_NAMES.INGEST_SOCIAL))).resolves.not.toThrow();
  });

  it('ingestSocial — P4-1: calls LunarCrush fetchMindshare', async () => {
    await processor.process(makeJob(JOB_NAMES.INGEST_SOCIAL));
    expect(lunarCrushMock.fetchMindshare).toHaveBeenCalledTimes(1);
  });

  it('ingestSocial — P4-1: stores mindshare in social group', async () => {
    await processor.process(makeJob(JOB_NAMES.INGEST_SOCIAL));
    const calls = featureStoreMock.upsertFeature.mock.calls.filter(
      (c: any[]) => c[0].name === 'mindshare',
    );
    expect(calls.length).toBeGreaterThan(0);
    expect(calls[0][0].group).toBe('social');
  });

  it('ingestSocial — P4-1: mindshare values are in [0, 1]', async () => {
    await processor.process(makeJob(JOB_NAMES.INGEST_SOCIAL));
    const calls = featureStoreMock.upsertFeature.mock.calls.filter(
      (c: any[]) => c[0].name === 'mindshare',
    );
    for (const call of calls) {
      expect(call[0].value).toBeGreaterThanOrEqual(0);
      expect(call[0].value).toBeLessThanOrEqual(1);
    }
  });

  it('ingestSocial — P4-1: no mindshare stored when LunarCrush returns empty', async () => {
    lunarCrushMock.fetchMindshare.mockResolvedValue(new Map());
    await processor.process(makeJob(JOB_NAMES.INGEST_SOCIAL));
    const mindshareCalls = featureStoreMock.upsertFeature.mock.calls.filter(
      (c: any[]) => c[0].name === 'mindshare',
    );
    expect(mindshareCalls.length).toBe(0);
  });

  // ─── ingestOnchain ─────────────────────────────────────────────────────────

  it('ingestOnchain — calls CoinGlass, OnchainSupply, Stablecoin collectors', async () => {
    await processor.process(makeJob(JOB_NAMES.INGEST_ONCHAIN));
    expect(coinGlassMock.fetchExchangeNetflows).toHaveBeenCalledTimes(1);
    expect(onchainSupplyMock.fetchSupplyLocked).toHaveBeenCalledTimes(1);
    expect(stablecoinMock.fetchMarketStablecoinInflow).toHaveBeenCalledTimes(1);
  });

  it('ingestOnchain — stores exchangeNetflow in onchain group', async () => {
    await processor.process(makeJob(JOB_NAMES.INGEST_ONCHAIN));
    const calls = featureStoreMock.upsertFeature.mock.calls.filter(
      (c: any[]) => c[0].name === 'exchangeNetflow',
    );
    expect(calls.length).toBeGreaterThan(0);
    expect(calls[0][0].group).toBe('onchain');
  });

  it('ingestOnchain — stores supplyLockedPct in onchain group', async () => {
    await processor.process(makeJob(JOB_NAMES.INGEST_ONCHAIN));
    const calls = featureStoreMock.upsertFeature.mock.calls.filter(
      (c: any[]) => c[0].name === 'supplyLockedPct',
    );
    expect(calls.length).toBeGreaterThan(0);
    expect(calls[0][0].group).toBe('onchain');
  });

  it('ingestOnchain — stores stablecoinInflow (market-wide) for all coins', async () => {
    await processor.process(makeJob(JOB_NAMES.INGEST_ONCHAIN));
    const calls = featureStoreMock.upsertFeature.mock.calls.filter(
      (c: any[]) => c[0].name === 'stablecoinInflow',
    );
    // All coins in universe should get the same value
    expect(calls.length).toBe(universe.length);
    const values = calls.map((c: any[]) => c[0].value);
    expect(new Set(values).size).toBe(1); // all same value
  });

  it('ingestOnchain — degrades gracefully when all collectors return nothing', async () => {
    coinGlassMock.fetchExchangeNetflows.mockResolvedValue(new Map());
    onchainSupplyMock.fetchSupplyLocked.mockResolvedValue(new Map());
    stablecoinMock.fetchMarketStablecoinInflow.mockResolvedValue(null);
    smartMoneyMock.fetchSmartMoneyNetflows.mockResolvedValue(new Map());
    await expect(processor.process(makeJob(JOB_NAMES.INGEST_ONCHAIN))).resolves.not.toThrow();
    const onchainCalls = featureStoreMock.upsertFeature.mock.calls.filter(
      (c: any[]) => c[0].group === 'onchain',
    );
    expect(onchainCalls.length).toBe(0);
  });

  it('ingestOnchain — P4-2: calls SmartMoney fetchSmartMoneyNetflows', async () => {
    await processor.process(makeJob(JOB_NAMES.INGEST_ONCHAIN));
    expect(smartMoneyMock.fetchSmartMoneyNetflows).toHaveBeenCalledTimes(1);
  });

  it('ingestOnchain — P4-2: stores smartMoneyNetflow in onchain group', async () => {
    smartMoneyMock.fetchSmartMoneyNetflows.mockResolvedValue(
      new Map([
        ['SOL', 0.6],
        ['NEAR', -0.3],
      ]),
    );
    await processor.process(makeJob(JOB_NAMES.INGEST_ONCHAIN));
    const calls = featureStoreMock.upsertFeature.mock.calls.filter(
      (c: any[]) => c[0].name === 'smartMoneyNetflow',
    );
    expect(calls.length).toBe(2);
    expect(calls[0][0].group).toBe('onchain');
  });

  it('ingestOnchain — P4-2: no smartMoneyNetflow stored when collector returns empty', async () => {
    smartMoneyMock.fetchSmartMoneyNetflows.mockResolvedValue(new Map());
    await processor.process(makeJob(JOB_NAMES.INGEST_ONCHAIN));
    const calls = featureStoreMock.upsertFeature.mock.calls.filter(
      (c: any[]) => c[0].name === 'smartMoneyNetflow',
    );
    expect(calls.length).toBe(0);
  });

  it('ingestOnchain — passes marketCap map from universe to onchainSupply', async () => {
    await processor.process(makeJob(JOB_NAMES.INGEST_ONCHAIN));
    const supplyArg = onchainSupplyMock.fetchSupplyLocked.mock.calls[0][0] as Map<string, number>;
    expect(supplyArg.get('SOL')).toBe(60_000_000_000);
    expect(supplyArg.get('NEAR')).toBe(5_000_000_000);
  });

  // ─── C3-1: fetchTop100 / BTC klines lỗi → degrade mềm (không ném, không sập job)
  it('C3-1: fetchTop100 lỗi ở market → không throw, không ghi feature', async () => {
    cgMock.fetchTop100.mockRejectedValue(new Error('CoinGecko 429'));
    await expect(processor.process(makeJob(JOB_NAMES.INGEST_MARKET))).resolves.toBeUndefined();
    expect(featureStoreMock.upsertFeature).not.toHaveBeenCalled();
  });

  it('C3-1: BTC klines lỗi → bỏ qua market ingest (không throw)', async () => {
    binanceMock.fetchKlines.mockImplementation((sym: string) =>
      sym === 'BTCUSDT' ? Promise.reject(new Error('Binance down')) : Promise.resolve(longCandles),
    );
    await expect(processor.process(makeJob(JOB_NAMES.INGEST_MARKET))).resolves.toBeUndefined();
    expect(featureStoreMock.upsertFeature).not.toHaveBeenCalled();
  });

  it('C3-1: fetchTop100 lỗi ở onchain → không throw, không ghi feature', async () => {
    cgMock.fetchTop100.mockRejectedValue(new Error('CoinGecko 429'));
    await expect(processor.process(makeJob(JOB_NAMES.INGEST_ONCHAIN))).resolves.toBeUndefined();
    expect(featureStoreMock.upsertFeature).not.toHaveBeenCalled();
  });
});
