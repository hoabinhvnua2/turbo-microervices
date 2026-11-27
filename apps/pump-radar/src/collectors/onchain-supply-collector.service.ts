import { Injectable, Logger } from '@nestjs/common';
import { httpGetJson } from './http';

interface LlamaProtocol {
  symbol: string;
  category?: string;
  tvl?: number | null;
}

/**
 * On-chain supply collector — estimates % supply staked/locked using DefiLlama (free).
 * `supplyLockedPct` = staking/liquid-staking TVL for the coin's ecosystem / market cap.
 *
 * Covers coins where liquid-staking protocols exist (ETH, SOL, AVAX, ATOM, …).
 * Coins without known staking protocols return null → degrade gracefully.
 */
@Injectable()
export class OnchainSupplyCollectorService {
  private readonly logger = new Logger(OnchainSupplyCollectorService.name);
  private static readonly PROTOCOLS_URL = 'https://api.llama.fi/protocols';
  private static readonly STAKING_CATEGORIES = new Set([
    'Liquid Staking',
    'Staking',
    'Yield',
    'RWA Staking',
  ]);

  /**
   * Fetch staking TVL per coin symbol from DefiLlama.
   * Returns Map<symbol, stakingTvlUsd>.
   */
  async fetchStakingTvl(): Promise<Map<string, number>> {
    let protocols: LlamaProtocol[];
    try {
      // Shares the cache entry with DefiLlamaCollectorService — same /protocols URL.
      protocols = await httpGetJson<LlamaProtocol[]>(OnchainSupplyCollectorService.PROTOCOLS_URL, {
        cacheKey: 'defillama:protocols',
        cacheTtlMs: 5 * 60_000,
      });
    } catch (err) {
      this.logger.warn(`DefiLlama protocols error: ${(err as Error).message}`);
      return new Map();
    }

    const result = new Map<string, number>();
    for (const p of protocols) {
      if (!p.symbol || p.tvl === null || p.tvl === undefined || !isFinite(p.tvl)) continue;
      const cat = p.category ?? '';
      if (!OnchainSupplyCollectorService.STAKING_CATEGORIES.has(cat)) continue;
      const sym = p.symbol.toUpperCase();
      result.set(sym, (result.get(sym) ?? 0) + p.tvl);
    }

    this.logger.log(`Staking TVL: ${result.size} coins with staking protocols`);
    return result;
  }

  /**
   * Compute `supplyLockedPct` for each coin:
   *   supplyLockedPct = stakingTvl / marketCap   (clamped [0,1])
   * Returns Map<symbol, supplyLockedPct>.
   */
  computeSupplyLocked(
    stakingTvlMap: Map<string, number>,
    marketCapMap: Map<string, number>,
  ): Map<string, number> {
    const result = new Map<string, number>();
    for (const [sym, tvl] of stakingTvlMap) {
      const mcap = marketCapMap.get(sym);
      if (!mcap || mcap <= 0) continue;
      const pct = Math.max(0, Math.min(1, tvl / mcap));
      if (isFinite(pct)) result.set(sym, pct);
    }
    return result;
  }

  /**
   * Convenience: fetch staking TVL, compute % locked using provided market caps.
   * marketCapMap: Map<symbol, usdMarketCap> (from CoinGecko).
   */
  async fetchSupplyLocked(marketCapMap: Map<string, number>): Promise<Map<string, number>> {
    const stakingTvl = await this.fetchStakingTvl();
    const result = this.computeSupplyLocked(stakingTvl, marketCapMap);
    this.logger.log(`supplyLockedPct: ${result.size} coins computed`);
    return result;
  }
}
