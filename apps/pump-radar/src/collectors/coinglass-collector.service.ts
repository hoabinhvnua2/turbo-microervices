import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * CoinGlass collector — exchange netflow data.
 * API key optional: set COINGLASS_API_KEY env var (free tier available at coinglass.com).
 * Without key, degrades gracefully to empty map.
 *
 * exchangeNetflow: net exchange balance change over 24h expressed as
 *   (inflow - outflow) / abs(outflow)  — negative = outflow (bullish).
 */
@Injectable()
export class CoinGlassCollectorService {
  private readonly logger = new Logger(CoinGlassCollectorService.name);
  private static readonly BASE = 'https://open-api.coinglass.com/public/v2/indicator';

  constructor(private readonly config: ConfigService) {}

  private buildHeaders(): Record<string, string> {
    const key = this.config.get<string>('COINGLASS_API_KEY');
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (key) headers['coinglassSecret'] = key;
    return headers;
  }

  /**
   * Fetch 24h exchange balance change for a single symbol.
   * Returns null when unavailable (no key, 404, API error).
   *
   * CoinGlass response structure:
   * { code: '0', data: { exchangeBalance: number, netflowChangePercent: number, ... } }
   */
  async fetchExchangeNetflow(symbol: string): Promise<number | null> {
    try {
      const res = await fetch(
        `${CoinGlassCollectorService.BASE}/exchange_balance?symbol=${encodeURIComponent(symbol)}`,
        { headers: this.buildHeaders() },
      );
      if (res.status === 401 || res.status === 403) {
        this.logger.debug(`CoinGlass ${symbol}: auth error — set COINGLASS_API_KEY`);
        return null;
      }
      if (!res.ok) {
        this.logger.debug(`CoinGlass ${symbol}: HTTP ${res.status}`);
        return null;
      }
      const body = (await res.json()) as {
        code?: string;
        data?: { netflowChangePercent?: number | null };
      };
      if (body.code !== '0' || !body.data) return null;
      const val = body.data.netflowChangePercent;
      if (val === null || val === undefined || !isFinite(val)) return null;
      return val / 100; // convert % → decimal
    } catch (err) {
      this.logger.debug(`CoinGlass ${symbol}: ${(err as Error).message}`);
      return null;
    }
  }

  /**
   * Fetch exchange netflows for a list of symbols.
   * Returns Map<symbol, netflow_decimal>. Missing = not in map.
   */
  async fetchExchangeNetflows(symbols: string[]): Promise<Map<string, number>> {
    const result = new Map<string, number>();
    for (const sym of symbols) {
      const val = await this.fetchExchangeNetflow(sym);
      if (val !== null) result.set(sym.toUpperCase(), val);
      await new Promise((r) => setTimeout(r, 200)); // rate-limit friendly
    }
    this.logger.log(`CoinGlass: ${result.size}/${symbols.length} exchange netflows fetched`);
    return result;
  }
}
