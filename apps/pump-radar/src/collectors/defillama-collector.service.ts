import { Injectable, Logger } from '@nestjs/common';
import { httpGetJson } from './http';

interface DefiLlamaProtocol {
  symbol: string;
  change_7d?: number | null;
  tvl?: number | null;
}

/** Fetch TVL data từ DefiLlama (free, no API key). */
@Injectable()
export class DefiLlamaCollectorService {
  private readonly logger = new Logger(DefiLlamaCollectorService.name);
  private static readonly URL = 'https://api.llama.fi/protocols';

  /**
   * Fetch 7-day TVL change (decimal) cho tất cả protocol có trên DefiLlama.
   * Trả Map<SYMBOL, tvlChange7d_decimal>.
   * Coins không phải DeFi protocol sẽ vắng trong map → degrade gracefully.
   */
  async fetchTvlChanges(): Promise<Map<string, number>> {
    let data: DefiLlamaProtocol[];
    try {
      // Cached: /protocols is also fetched by the on-chain supply collector in the same run.
      data = await httpGetJson<DefiLlamaProtocol[]>(DefiLlamaCollectorService.URL, {
        cacheKey: 'defillama:protocols',
        cacheTtlMs: 5 * 60_000,
      });
    } catch (err) {
      this.logger.warn(`DefiLlama fetch error: ${(err as Error).message} — skipping TVL`);
      return new Map();
    }

    const result = new Map<string, number>();
    for (const p of data) {
      if (!p.symbol) continue;
      const change = p.change_7d;
      if (change === null || change === undefined || !isFinite(change)) continue;
      // DefiLlama returns % value (e.g., 5.3 = +5.3%) → convert to decimal
      result.set(p.symbol.toUpperCase(), change / 100);
    }

    this.logger.log(`DefiLlama: ${result.size} protocols with TVL change`);
    return result;
  }
}
