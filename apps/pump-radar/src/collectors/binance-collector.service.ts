import { Injectable, Logger } from '@nestjs/common';
import type { DailyCandle, FundingRecord } from '../validate/types';

@Injectable()
export class BinanceCollectorService {
  private readonly logger = new Logger(BinanceCollectorService.name);

  /** Fetch daily OHLCV klines from Binance spot. */
  async fetchKlines(symbol: string, limit = 365): Promise<DailyCandle[]> {
    const url = `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=1d&limit=${limit}`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Binance klines ${symbol}: HTTP ${res.status}`);
    }
    const raw = (await res.json()) as unknown[][];
    // Binance kline tuple:
    // [0] openTime, [1] open, [2] high, [3] low, [4] close, [5] baseVol,
    // [6] closeTime, [7] quoteVol, [8..] rest
    return raw.map((row) => {
      const openTime = Number(row[0]);
      const date = new Date(openTime).toISOString().slice(0, 10);
      return {
        date,
        open: Number(row[1]),
        high: Number(row[2]),
        low: Number(row[3]),
        close: Number(row[4]),
        volume: Number(row[5]),   // base asset volume
        quoteVol: Number(row[7]), // quote volume (USDT)
      } satisfies DailyCandle;
    });
  }

  /**
   * Fetch funding rates from Binance futures.
   * Groups by date and averages rates per day.
   * Returns [] when futures not available for this symbol.
   */
  async fetchFundingRates(symbol: string, limit = 100): Promise<FundingRecord[]> {
    const url = `https://fapi.binance.com/fapi/v1/fundingRate?symbol=${symbol}&limit=${limit}`;
    let res: Response;
    try {
      res = await fetch(url);
    } catch {
      this.logger.debug(`fetchFundingRates ${symbol}: network error — returning []`);
      return [];
    }
    if (!res.ok) {
      // Futures not available for all coins — degrade gracefully
      this.logger.debug(`fetchFundingRates ${symbol}: HTTP ${res.status} — returning []`);
      return [];
    }
    const raw = (await res.json()) as { fundingTime: number | string; fundingRate: string }[];

    // Group by date, compute average rate
    const byDate = new Map<string, number[]>();
    for (const item of raw) {
      const rate = Number(item.fundingRate);
      if (!isFinite(rate)) continue;
      const date = new Date(Number(item.fundingTime)).toISOString().slice(0, 10);
      const bucket = byDate.get(date) ?? [];
      bucket.push(rate);
      byDate.set(date, bucket);
    }

    const result: FundingRecord[] = [];
    for (const [date, rates] of byDate.entries()) {
      const avg = rates.reduce((s, v) => s + v, 0) / rates.length;
      result.push({ date, rate: avg });
    }
    // Sort chronologically
    result.sort((a, b) => a.date.localeCompare(b.date));
    return result;
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
