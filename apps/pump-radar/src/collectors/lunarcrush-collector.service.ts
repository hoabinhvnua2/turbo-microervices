import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpError, httpGetJson } from './http';

interface LunarCrushCoin {
  symbol?: string | null;
  social_dominance?: number | null;
}

interface LunarCrushResponse {
  data?: LunarCrushCoin[];
}

/**
 * LunarCrush collector — social mindshare (paid API, free tier 10 req/min).
 * Set LUNARCRUSH_API_KEY env var to enable. Without key, degrades to empty map.
 *
 * Feature: mindshare = social_dominance / 100 (0–1 share of social voice).
 * Endpoint: GET https://lunarcrush.com/api4/public/coins/list/v1?key=<KEY>
 */
@Injectable()
export class LunarCrushCollectorService {
  private readonly logger = new Logger(LunarCrushCollectorService.name);
  private static readonly BASE = 'https://lunarcrush.com/api4/public/coins/list/v1';

  constructor(private readonly config: ConfigService) {}

  /**
   * Fetch social mindshare for a list of symbols from LunarCrush.
   * Returns Map<symbol, mindshare_0_to_1>. Returns empty map when no API key.
   */
  async fetchMindshare(symbols: string[]): Promise<Map<string, number>> {
    const key = this.config.get<string>('LUNARCRUSH_API_KEY');
    if (!key) {
      this.logger.debug('LUNARCRUSH_API_KEY not set — skipping mindshare');
      return new Map();
    }

    try {
      // API key passed as header rather than query string (less leak-prone in logs).
      const body = await httpGetJson<LunarCrushResponse>(LunarCrushCollectorService.BASE, {
        headers: { Authorization: `Bearer ${key}` },
      });

      const targetSet = new Set(symbols.map((s) => s.toUpperCase()));
      const result = new Map<string, number>();

      for (const coin of body.data ?? []) {
        const sym = (coin.symbol ?? '').toUpperCase();
        if (!targetSet.has(sym)) continue;
        const dominance = coin.social_dominance;
        if (dominance === null || dominance === undefined || !isFinite(dominance)) continue;
        // normalize 0-100 → 0-1
        result.set(sym, Math.max(0, Math.min(1, dominance / 100)));
      }

      this.logger.log(`LunarCrush: ${result.size}/${symbols.length} mindshare values fetched`);
      return result;
    } catch (err) {
      if (err instanceof HttpError && (err.status === 401 || err.status === 403)) {
        this.logger.warn('LunarCrush: auth error — check LUNARCRUSH_API_KEY');
      } else {
        this.logger.warn(`LunarCrush error: ${(err as Error).message}`);
      }
      return new Map();
    }
  }
}
