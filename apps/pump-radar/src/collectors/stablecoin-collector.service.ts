import { Injectable, Logger } from '@nestjs/common';

interface LlamaStablecoinPoint {
  date: number; // Unix timestamp
  totalCirculatingUSD?: { peggedUSD?: number };
}

/**
 * Stablecoin inflow collector — uses DeFiLlama stablecoins API (free, no key).
 *
 * `stablecoinInflow`: 7-day % change in total stablecoin market supply.
 * This is a **market-wide** regime signal (same value for all coins).
 * Positive = fresh USD entering crypto → bullish tailwind.
 * Negative = capital leaving → headwind.
 */
@Injectable()
export class StablecoinCollectorService {
  private readonly logger = new Logger(StablecoinCollectorService.name);
  private static readonly CHARTS_URL = 'https://stablecoins.llama.fi/stablecoincharts/all';

  /**
   * Fetch 7-day stablecoin supply change as a decimal.
   * Returns null on error (graceful degrade).
   * e.g. +0.05 = +5% supply growth in 7 days.
   */
  async fetchMarketStablecoinInflow(): Promise<number | null> {
    let points: LlamaStablecoinPoint[];
    try {
      const res = await fetch(StablecoinCollectorService.CHARTS_URL);
      if (!res.ok) {
        this.logger.warn(`DefiLlama stablecoins: HTTP ${res.status}`);
        return null;
      }
      points = (await res.json()) as LlamaStablecoinPoint[];
    } catch (err) {
      this.logger.warn(`DefiLlama stablecoins error: ${(err as Error).message}`);
      return null;
    }

    if (!Array.isArray(points) || points.length < 8) return null;

    // Extract total circulating supply at each point
    const supplies = points
      .map((p) => p.totalCirculatingUSD?.peggedUSD ?? null)
      .filter((v): v is number => v !== null && isFinite(v));

    if (supplies.length < 8) return null;

    const latest = supplies[supplies.length - 1];
    const sevenDaysAgo = supplies[supplies.length - 8];
    if (!sevenDaysAgo || sevenDaysAgo <= 0) return null;

    return (latest - sevenDaysAgo) / sevenDaysAgo;
  }
}
