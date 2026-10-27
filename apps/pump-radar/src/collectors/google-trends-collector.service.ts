import { Injectable, Logger } from '@nestjs/common';

/**
 * Google Trends collector dùng unofficial widget API.
 * Degrade gracefully (empty map) khi bị block hoặc rate-limited — Google
 * không có official API và thường trả 429.
 *
 * Endpoint: GET https://trends.google.com/trends/api/dailytrends?hl=en-US&geo=WORLD&hl=en-US
 * Vì unreliable, service này batch query từng keyword qua widget endpoint:
 *   POST /trends/api/explore → token → GET /trends/api/widgetdata/multilineisfiltered
 * Để đơn giản hoá và testable, logic được tách thành 2 public methods.
 */
@Injectable()
export class GoogleTrendsCollectorService {
  private readonly logger = new Logger(GoogleTrendsCollectorService.name);

  private static readonly EXPLORE_URL = 'https://trends.google.com/trends/api/explore';
  private static readonly WIDGET_URL = 'https://trends.google.com/trends/api/widgetdata/multiline';

  /**
   * Fetch Google Trends interest score (0–100) for a single keyword
   * over the last 7 days (geo: worldwide).
   * Returns null on any error — callers must degrade gracefully.
   */
  async fetchTrendScore(keyword: string): Promise<number | null> {
    try {
      const params = new URLSearchParams({
        hl: 'en-US',
        tz: '-480',
        req: JSON.stringify({
          comparisonItem: [{ keyword, geo: '', time: 'now 7-d' }],
          category: 0,
          property: '',
        }),
        uts: String(Math.floor(Date.now() / 1000)),
      });

      const exploreRes = await fetch(`${GoogleTrendsCollectorService.EXPLORE_URL}?${params}`, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
      });

      if (!exploreRes.ok) {
        this.logger.debug(`Google Trends explore ${keyword}: HTTP ${exploreRes.status}`);
        return null;
      }

      // Response starts with ")]}'\n" — strip that prefix
      const text = await exploreRes.text();
      const json = JSON.parse(text.replace(/^\)\]\}',?\n/, '')) as {
        widgets?: Array<{ token?: string; request?: unknown }>;
      };

      const widget = json.widgets?.find((w) => w.token);
      if (!widget?.token) return null;

      // Fetch time series data
      const widgetParams = new URLSearchParams({
        hl: 'en-US',
        tz: '-480',
        req: JSON.stringify(widget.request ?? {}),
        token: widget.token,
        uts: String(Math.floor(Date.now() / 1000)),
      });

      const dataRes = await fetch(`${GoogleTrendsCollectorService.WIDGET_URL}?${widgetParams}`, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
      });

      if (!dataRes.ok) return null;

      const dataText = await dataRes.text();
      const data = JSON.parse(dataText.replace(/^\)\]\}',?\n/, '')) as {
        default?: { timelineData?: Array<{ value: number[] }> };
      };

      const points = data.default?.timelineData?.map((d) => d.value?.[0] ?? 0) ?? [];
      if (points.length === 0) return null;

      return Math.max(...points); // peak interest in the window
    } catch (err) {
      this.logger.debug(`Google Trends ${keyword}: ${(err as Error).message}`);
      return null;
    }
  }

  /**
   * Fetch trends scores for multiple coin keywords.
   * Throttles requests (1 req/s) to avoid immediate 429.
   * Returns Map<symbol, trendsScore_0_100>.
   */
  async fetchTrends(symbols: string[]): Promise<Map<string, number>> {
    const result = new Map<string, number>();
    let fetched = 0;

    for (const symbol of symbols) {
      const score = await this.fetchTrendScore(symbol);
      if (score !== null) {
        result.set(symbol.toUpperCase(), score);
        fetched++;
      }
      await new Promise((r) => setTimeout(r, 1000)); // 1 req/s
    }

    this.logger.log(`Google Trends: ${fetched}/${symbols.length} keywords fetched`);
    return result;
  }
}
