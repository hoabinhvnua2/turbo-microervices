import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { JOB_NAMES, QUEUES } from '@repo/contracts';
import {
  rsVsBtcAt,
  volSurgeAt,
  volAccelAt,
  breakoutDistAt,
  bbSqueezeAt,
  sectorRsAt,
  FEATURE_GROUP,
  type FeatureName,
} from '@repo/scoring-core';
import { BinanceCollectorService } from '../../collectors/binance-collector.service';
import {
  CoinGeckoCollectorService,
  type UniverseEntry,
} from '../../collectors/coingecko-collector.service';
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

export interface IngestJobData {
  runId: string;
  date: string; // ISO string
}

/** Ingest market data (giá/OI/funding từ Binance, market cap từ CoinGecko). */
@Processor(QUEUES.PIPELINE, { concurrency: 3 })
export class IngestProcessor extends WorkerHost {
  private readonly logger = new Logger(IngestProcessor.name);

  constructor(
    private readonly binance: BinanceCollectorService,
    private readonly cgCollector: CoinGeckoCollectorService,
    private readonly defiLlama: DefiLlamaCollectorService,
    private readonly github: GithubCollectorService,
    private readonly googleTrends: GoogleTrendsCollectorService,
    private readonly coinMarketCal: CoinMarketCalCollectorService,
    private readonly coinGlass: CoinGlassCollectorService,
    private readonly onchainSupply: OnchainSupplyCollectorService,
    private readonly stablecoin: StablecoinCollectorService,
    private readonly lunarCrush: LunarCrushCollectorService,
    private readonly smartMoney: SmartMoneyCollectorService,
    private readonly featureStore: FeatureStoreService,
  ) {
    super();
  }

  async process(job: Job<IngestJobData>): Promise<void> {
    const { runId, date } = job.data;

    if (job.name === JOB_NAMES.INGEST_MARKET) {
      return this.ingestMarket(runId, new Date(date));
    }
    if (job.name === JOB_NAMES.INGEST_ONCHAIN) {
      return this.ingestOnchain(runId, new Date(date));
    }
    if (job.name === JOB_NAMES.INGEST_SOCIAL) {
      return this.ingestSocial(runId, new Date(date));
    }
  }

  /**
   * C3-1: fetchTop100 là nguồn ngoài (CoinGecko free, hay 429). Bọc degrade mềm —
   * lỗi KHÔNG ném lên làm sập cả job (và stall barrier normalize); log error, trả null.
   */
  private async safeFetchUniverse(runId: string): Promise<UniverseEntry[] | null> {
    try {
      return await this.cgCollector.fetchTop100();
    } catch (err) {
      this.logger.error(
        `[${runId}] fetchTop100 lỗi — ${(err as Error).message}. Bỏ qua leg (degrade).`,
      );
      return null;
    }
  }

  private async ingestMarket(runId: string, date: Date) {
    this.logger.log(`[${runId}] ingest:market ${date.toISOString().slice(0, 10)}`);

    // 1. Universe with sector info (degrade mềm nếu nguồn lỗi)
    const universe = await this.safeFetchUniverse(runId);
    if (!universe) return;

    // 2. BTC klines — nguồn ngoài; lỗi → bỏ qua market ingest (không sập job)
    let btcCandles: Awaited<ReturnType<BinanceCollectorService['fetchKlines']>>;
    try {
      btcCandles = await this.binance.fetchKlines('BTCUSDT', 365);
    } catch (err) {
      this.logger.error(
        `[${runId}] BTC klines lỗi — ${(err as Error).message}. Bỏ qua market ingest.`,
      );
      return;
    }
    const btcByDate = new Map(btcCandles.map((c) => [c.date, c]));
    await this.featureStore.storePriceCandles('BTC', btcCandles);

    // Track rsVsBtc per coin for sector RS computation (cross-sectional after loop)
    const coinRsMap = new Map<string, number>();
    const coinSectorMap = new Map<string, string>(universe.map((c) => [c.symbol, c.sector]));

    // 3. Process each coin
    let processed = 0;
    for (const coin of universe.slice(0, 60)) {
      try {
        const candles = await this.binance.fetchKlines(coin.binancePair, 365);
        if (candles.length < 55) continue;

        const funding = await this.binance.fetchFundingRates(coin.binancePair, 100);

        const aligned = candles.filter((c) => btcByDate.has(c.date));
        if (aligned.length < 55) continue;

        const coinCloses = aligned.map((c) => c.close);
        const coinHighs = aligned.map((c) => c.high);
        const coinVolumes = aligned.map((c) => c.volume);
        const btcCloses = aligned.map((c) => btcByDate.get(c.date)!.close);
        const i = aligned.length - 1;
        const eventDate = new Date(aligned[i].date);

        const fundingMap = new Map(funding.map((f) => [f.date, f.rate]));

        const features: Partial<Record<FeatureName, number>> = {};
        const trySet = (name: FeatureName, v: number) => {
          if (isFinite(v)) features[name] = v;
        };
        trySet('rsVsBtc', rsVsBtcAt(coinCloses, btcCloses, i, 7));
        trySet('volSurge', volSurgeAt(coinVolumes, i));
        trySet('volAccel', volAccelAt(coinVolumes, i));
        trySet('breakoutDist', breakoutDistAt(coinCloses, coinHighs, i));
        trySet('bbSqueeze', bbSqueezeAt(coinCloses, i));
        const fundingRate = fundingMap.get(aligned[i].date);
        if (fundingRate !== undefined && isFinite(fundingRate)) features['funding'] = fundingRate;

        // Track for sector RS
        if (isFinite(features['rsVsBtc'] ?? NaN)) {
          coinRsMap.set(coin.symbol, features['rsVsBtc']!);
        }

        for (const [name, value] of Object.entries(features) as [FeatureName, number][]) {
          await this.featureStore.upsertFeature({
            symbol: coin.symbol,
            group: FEATURE_GROUP[name],
            name,
            value,
            eventDate,
            asOf: date,
          });
        }

        await this.featureStore.storePriceCandles(coin.symbol, candles);
        processed++;
      } catch (err) {
        this.logger.warn(`[${runId}] ${coin.symbol}: ${(err as Error).message} — skipped`);
      }
      await new Promise((r) => setTimeout(r, 150));
    }

    // 4. Compute and store sectorRs for each coin (cross-sectional, end of market ingest)
    for (const [symbol, rs] of coinRsMap) {
      const sector = coinSectorMap.get(symbol) ?? 'Other';
      // Peers = all other coins in the same sector
      const peerRs = [...coinRsMap.entries()]
        .filter(([s]) => s !== symbol && (coinSectorMap.get(s) ?? 'Other') === sector)
        .map(([, r]) => r);
      const secRs = sectorRsAt(rs, peerRs);
      if (isFinite(secRs)) {
        await this.featureStore.upsertFeature({
          symbol,
          group: FEATURE_GROUP['sectorRs'],
          name: 'sectorRs',
          value: secRs,
          eventDate: date,
          asOf: date,
        });
      }
    }

    this.logger.log(
      `[${runId}] ingest:market done — ${processed}/${Math.min(universe.length, 60)} coins, ${coinRsMap.size} sector RS computed`,
    );
  }

  private async ingestOnchain(runId: string, date: Date) {
    this.logger.log(`[${runId}] ingest:onchain ${date.toISOString().slice(0, 10)}`);

    // Universe + market caps (needed for supplyLockedPct) — degrade mềm (C3-1)
    const universe = await this.safeFetchUniverse(runId);
    if (!universe) return;
    const coins60 = universe.slice(0, 60);
    const symbols = coins60.map((c) => c.symbol);
    const marketCapMap = new Map(coins60.map((c) => [c.symbol, c.marketCap]));

    // P3-1: Exchange netflow per coin (CoinGlass, requires COINGLASS_API_KEY)
    const netflowMap = await this.coinGlass.fetchExchangeNetflows(symbols);

    // P3-2: Supply staked/locked (DefiLlama free staking protocols)
    const supplyLockedMap = await this.onchainSupply.fetchSupplyLocked(marketCapMap);

    // P3-3: Stablecoin inflow — market-wide signal, same for all coins
    const stablecoinInflow = await this.stablecoin.fetchMarketStablecoinInflow();

    // P4-2: Smart money netflow (Nansen, EVM-traceable coins only)
    const smartMoneyMap = await this.smartMoney.fetchSmartMoneyNetflows(symbols);

    let storedCount = 0;
    for (const coin of coins60) {
      const sym = coin.symbol;

      const netflow = netflowMap.get(sym);
      if (netflow !== undefined && isFinite(netflow)) {
        await this.featureStore.upsertFeature({
          symbol: sym,
          group: FEATURE_GROUP['exchangeNetflow'],
          name: 'exchangeNetflow',
          value: netflow,
          eventDate: date,
          asOf: date,
        });
        storedCount++;
      }

      const supplyLocked = supplyLockedMap.get(sym);
      if (supplyLocked !== undefined && isFinite(supplyLocked)) {
        await this.featureStore.upsertFeature({
          symbol: sym,
          group: FEATURE_GROUP['supplyLockedPct'],
          name: 'supplyLockedPct',
          value: supplyLocked,
          eventDate: date,
          asOf: date,
        });
        storedCount++;
      }

      if (stablecoinInflow !== null && isFinite(stablecoinInflow)) {
        await this.featureStore.upsertFeature({
          symbol: sym,
          group: FEATURE_GROUP['stablecoinInflow'],
          name: 'stablecoinInflow',
          value: stablecoinInflow,
          eventDate: date,
          asOf: date,
        });
        storedCount++;
      }

      const smartMoney = smartMoneyMap.get(sym);
      if (smartMoney !== undefined && isFinite(smartMoney)) {
        await this.featureStore.upsertFeature({
          symbol: sym,
          group: FEATURE_GROUP['smartMoneyNetflow'],
          name: 'smartMoneyNetflow',
          value: smartMoney,
          eventDate: date,
          asOf: date,
        });
        storedCount++;
      }
    }

    this.logger.log(
      `[${runId}] ingest:onchain done — netflow:${netflowMap.size} supplyLocked:${supplyLockedMap.size} stablecoin:${stablecoinInflow !== null ? '✓' : '✗'} smartMoney:${smartMoneyMap.size} → ${storedCount} features stored`,
    );
  }

  private async ingestSocial(runId: string, date: Date) {
    this.logger.log(`[${runId}] ingest:social ${date.toISOString().slice(0, 10)}`);

    // 1. DefiLlama TVL changes (fundamental group)
    const tvlMap = await this.defiLlama.fetchTvlChanges();

    // 2. GitHub commit counts (fundamental group) — universe degrade mềm (C3-1)
    const universe = await this.safeFetchUniverse(runId);
    if (!universe) return;
    const symbols = universe.slice(0, 60).map((c) => c.symbol);
    const githubMap = await this.github.fetchCommitCounts(symbols);

    // 3. Google Trends (social group) — low confidence due to API instability
    const trendsSymbols = symbols.slice(0, 20); // cap at 20 to avoid long runtimes
    const trendsMap = await this.googleTrends.fetchTrends(trendsSymbols);

    // 4. CoinMarketCal catalyst events (narrative group)
    const catalystMap = await this.coinMarketCal.fetchUpcomingEvents(symbols, date);

    // 5. P4-1: LunarCrush mindshare (social group — paid, degrades gracefully)
    const mindshareMap = await this.lunarCrush.fetchMindshare(symbols);

    // Store all features
    let storedCount = 0;
    for (const coin of universe.slice(0, 60)) {
      const sym = coin.symbol;

      const tvlChange = tvlMap.get(sym);
      if (tvlChange !== undefined && isFinite(tvlChange)) {
        await this.featureStore.upsertFeature({
          symbol: sym,
          group: FEATURE_GROUP['tvlChange'],
          name: 'tvlChange',
          value: tvlChange,
          eventDate: date,
          asOf: date,
        });
        storedCount++;
      }

      const commits = githubMap.get(sym);
      if (commits !== undefined && isFinite(commits)) {
        await this.featureStore.upsertFeature({
          symbol: sym,
          group: FEATURE_GROUP['githubCommits'],
          name: 'githubCommits',
          value: commits,
          eventDate: date,
          asOf: date,
        });
        storedCount++;
      }

      const trends = trendsMap.get(sym);
      if (trends !== undefined && isFinite(trends)) {
        await this.featureStore.upsertFeature({
          symbol: sym,
          group: FEATURE_GROUP['googleTrends'],
          name: 'googleTrends',
          value: trends / 100, // normalize 0-100 → 0-1
          eventDate: date,
          asOf: date,
        });
        storedCount++;
      }

      const catalyst = catalystMap.get(sym);
      if (catalyst !== undefined && isFinite(catalyst)) {
        await this.featureStore.upsertFeature({
          symbol: sym,
          group: FEATURE_GROUP['catalystNearby'],
          name: 'catalystNearby',
          value: catalyst,
          eventDate: date,
          asOf: date,
        });
        storedCount++;
      }

      const mindshare = mindshareMap.get(sym);
      if (mindshare !== undefined && isFinite(mindshare)) {
        await this.featureStore.upsertFeature({
          symbol: sym,
          group: FEATURE_GROUP['mindshare'],
          name: 'mindshare',
          value: mindshare,
          eventDate: date,
          asOf: date,
        });
        storedCount++;
      }
    }

    this.logger.log(
      `[${runId}] ingest:social done — TVL:${tvlMap.size} GitHub:${githubMap.size} Trends:${trendsMap.size} Catalysts:${catalystMap.size} Mindshare:${mindshareMap.size} → ${storedCount} features stored`,
    );
  }
}
