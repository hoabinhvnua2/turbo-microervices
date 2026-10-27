import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface CmcEvent {
  coins: Array<{ symbol: string }>;
  can_occur_before?: string; // ISO date — latest possible date
  date_event?: string;       // ISO date — scheduled date
  percentage?: number;       // community certainty 0-100
}

/**
 * CoinMarketCal collector — upcoming catalyst events per coin.
 * Free tier: ~100 req/hr with API key (register at developers.coinmarketcal.com).
 * Degrades gracefully (empty map) when COINMARKETCAL_API_KEY is not set.
 */
@Injectable()
export class CoinMarketCalCollectorService {
  private readonly logger = new Logger(CoinMarketCalCollectorService.name);
  private static readonly BASE = 'https://developers.coinmarketcal.com/v1/events';
  private static readonly MIN_CERTAINTY = 60; // % threshold for "high-certainty" event

  constructor(private readonly config: ConfigService) {}

  /**
   * Fetch upcoming high-certainty events in the next 14 days for each symbol.
   * Returns Map<symbol, catalystNearby> where catalystNearby ∈ [0,1]:
   *   0 = no events, 0.2 = 1 event, 0.4 = 2, 0.6 = 3, 0.8 = 4, 1.0 = 5+
   */
  async fetchUpcomingEvents(
    symbols: string[],
    asOf: Date = new Date(),
  ): Promise<Map<string, number>> {
    const apiKey = this.config.get<string>('COINMARKETCAL_API_KEY');
    if (!apiKey) {
      this.logger.debug('COINMARKETCAL_API_KEY not set — skipping catalyst data');
      return new Map();
    }

    const dateStart = asOf.toISOString().slice(0, 10);
    const endDate = new Date(asOf);
    endDate.setDate(endDate.getDate() + 14);
    const dateEnd = endDate.toISOString().slice(0, 10);

    let events: CmcEvent[] = [];
    try {
      const params = new URLSearchParams({
        dateRangeStart: dateStart,
        dateRangeEnd: dateEnd,
        max: '150',
        page: '1',
      });
      const res = await fetch(`${CoinMarketCalCollectorService.BASE}?${params}`, {
        headers: {
          'x-api-key': apiKey,
          'Accept-Encoding': 'deflate, gzip',
          Accept: 'application/json',
        },
      });
      if (!res.ok) {
        this.logger.warn(`CoinMarketCal API: HTTP ${res.status}`);
        return new Map();
      }
      const body = (await res.json()) as { body?: CmcEvent[] };
      events = body.body ?? [];
    } catch (err) {
      this.logger.warn(`CoinMarketCal fetch error: ${(err as Error).message}`);
      return new Map();
    }

    // Count high-certainty events per symbol
    const symbolSet = new Set(symbols.map((s) => s.toUpperCase()));
    const counts = new Map<string, number>();

    for (const event of events) {
      if ((event.percentage ?? 0) < CoinMarketCalCollectorService.MIN_CERTAINTY) continue;
      for (const coin of event.coins ?? []) {
        const sym = coin.symbol?.toUpperCase();
        if (!sym || !symbolSet.has(sym)) continue;
        counts.set(sym, (counts.get(sym) ?? 0) + 1);
      }
    }

    // Normalize count → [0,1]: 0 events=0, 1=0.2, …, 5+=1.0
    const result = new Map<string, number>();
    for (const sym of symbolSet) {
      const count = counts.get(sym) ?? 0;
      result.set(sym, Math.min(count, 5) / 5);
    }

    const withEvents = [...result.values()].filter((v) => v > 0).length;
    this.logger.log(`CoinMarketCal: ${withEvents}/${symbols.length} coins have upcoming events`);
    return result;
  }
}
