import { Injectable, Logger } from '@nestjs/common';
import { httpGetJson } from './http';

export interface UniverseEntry {
  symbol: string; // e.g., 'NEAR'
  binancePair: string; // e.g., 'NEARUSDT'
  rank: number; // market_cap_rank
  sector: string; // primary sector (L1, L2, DeFi, AI, GameFi, …)
  marketCap: number; // USD market cap (0 if unknown)
}

const STABLECOINS = new Set([
  'usdt',
  'usdc',
  'busd',
  'dai',
  'tusd',
  'fdusd',
  'frax',
  'lusd',
  'mim',
  'usdd',
  'crvusd',
  'gho',
  'usde',
  'usds',
]);

const EXCLUDED = new Set([
  'btc',
  'eth',
  'wbtc',
  'weth',
  'steth',
  'cbeth',
  'reth',
  'wsteth',
  'lseth',
]);

/**
 * Static sector taxonomy for top altcoins.
 * Fallback = 'Other' for coins not in this map.
 */
export const COIN_SECTORS: Record<string, string> = {
  // L1 chains
  SOL: 'L1',
  ADA: 'L1',
  AVAX: 'L1',
  NEAR: 'L1',
  ATOM: 'L1',
  FTM: 'L1',
  SUI: 'L1',
  APT: 'L1',
  INJ: 'L1',
  SEI: 'L1',
  TIA: 'L1',
  ALGO: 'L1',
  ICP: 'L1',
  ROSE: 'L1',
  HBAR: 'L1',
  XTZ: 'L1',
  VET: 'L1',
  EGLD: 'L1',
  FLOW: 'L1',
  KSM: 'L1',
  ZIL: 'L1',
  ONE: 'L1',
  KAVA: 'L1',
  STX: 'L1',
  THETA: 'L1',
  WAVES: 'L1',
  TON: 'L1',
  XRP: 'L1',
  XLM: 'L1',
  BNB: 'L1',
  // L2 / Scaling
  OP: 'L2',
  ARB: 'L2',
  MATIC: 'L2',
  POL: 'L2',
  IMX: 'L2',
  // DeFi
  UNI: 'DeFi',
  AAVE: 'DeFi',
  CRV: 'DeFi',
  COMP: 'DeFi',
  MKR: 'DeFi',
  SNX: 'DeFi',
  ZRX: 'DeFi',
  CAKE: 'DeFi',
  SUSHI: 'DeFi',
  YFI: 'DeFi',
  '1INCH': 'DeFi',
  OSMO: 'DeFi',
  JUP: 'DeFi',
  // AI / Data
  RNDR: 'AI',
  FET: 'AI',
  AGIX: 'AI',
  WLD: 'AI',
  AKT: 'AI',
  // GameFi / Metaverse
  MANA: 'GameFi',
  SAND: 'GameFi',
  AXS: 'GameFi',
  GALA: 'GameFi',
  ENJ: 'GameFi',
  // Infrastructure / Oracle
  LINK: 'Infrastructure',
  GRT: 'Infrastructure',
  FIL: 'Infrastructure',
  AR: 'Infrastructure',
  PYTH: 'Infrastructure',
  // Staking / LSD
  LDO: 'Staking',
  RPL: 'Staking',
  SSV: 'Staking',
  ANKR: 'Staking',
  // Meme
  DOGE: 'Meme',
  SHIB: 'Meme',
  BONK: 'Meme',
  WIF: 'Meme',
  PEPE: 'Meme',
  FLOKI: 'Meme',
  // Fan / Browser
  CHZ: 'Fan',
  BAT: 'Browser',
};

@Injectable()
export class CoinGeckoCollectorService {
  private readonly logger = new Logger(CoinGeckoCollectorService.name);

  /**
   * Fetch top 100 altcoins from CoinGecko (excludes stablecoins + ETH/BTC family).
   * Each entry now includes a `sector` field from the static taxonomy.
   */
  async fetchTop100(): Promise<UniverseEntry[]> {
    const url =
      'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&sparkline=false';
    // Cached: the pipeline calls fetchTop100 3×/run (market/onchain/social).
    const coins = await httpGetJson<
      Array<{
        symbol: string;
        market_cap_rank?: number | null;
        market_cap?: number | null;
      }>
    >(url, { cacheKey: 'coingecko:top100', cacheTtlMs: 5 * 60_000 });

    const result: UniverseEntry[] = [];
    for (const coin of coins) {
      const sym = coin.symbol.toLowerCase();
      if (STABLECOINS.has(sym)) continue;
      if (EXCLUDED.has(sym)) continue;

      const symbol = coin.symbol.toUpperCase();
      result.push({
        symbol,
        binancePair: symbol + 'USDT',
        rank: coin.market_cap_rank ?? 999,
        sector: COIN_SECTORS[symbol] ?? 'Other',
        marketCap: coin.market_cap ?? 0,
      });

      if (result.length >= 100) break;
    }

    this.logger.log(`fetchTop100: got ${result.length} coins`);
    return result;
  }
}
