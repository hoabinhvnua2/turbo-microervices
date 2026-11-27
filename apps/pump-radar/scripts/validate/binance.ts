/** Binance public REST — no API key required. */

import type { DailyCandle, FundingRecord } from '../../src/validate/types.js';

const SPOT_BASE = 'https://api.binance.com';
const FUTURES_BASE = 'https://fapi.binance.com';

export const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

type BinanceKlineRow = [
  number,
  string,
  string,
  string,
  string,
  string, // openTime, o, h, l, c, vol
  number,
  string,
  number,
  string,
  string,
  string, // closeTime, quoteVol, trades, ...
];

/**
 * Fetch daily spot klines cho một symbol.
 * @param limit tối đa 1000; 365 là đủ cho validation.
 */
export async function fetchSpotKlines(symbol: string, limit = 365): Promise<DailyCandle[]> {
  const url = `${SPOT_BASE}/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=1d&limit=${limit}`;
  const res = await fetch(url);
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Binance klines ${symbol} → ${res.status}: ${body.slice(0, 120)}`);
  }
  const data = (await res.json()) as BinanceKlineRow[];
  return data.map((k) => ({
    date: new Date(k[0]).toISOString().slice(0, 10),
    open: parseFloat(k[1]),
    high: parseFloat(k[2]),
    low: parseFloat(k[3]),
    close: parseFloat(k[4]),
    volume: parseFloat(k[5]),
    quoteVol: parseFloat(k[7]),
  }));
}

interface BinanceFundingRow {
  symbol: string;
  fundingTime: number;
  fundingRate: string;
}

/**
 * Fetch funding rates cho futures symbol.
 * Trả funding rates trung bình theo ngày (funding xảy ra 3 lần/ngày).
 * Trả [] nếu coin không có futures.
 */
export async function fetchFundingRates(symbol: string, limit = 100): Promise<FundingRecord[]> {
  const url = `${FUTURES_BASE}/fapi/v1/fundingRate?symbol=${encodeURIComponent(symbol)}&limit=${limit}`;
  const res = await fetch(url);
  if (!res.ok) return []; // không phải mọi coin đều có futures

  const data = (await res.json()) as BinanceFundingRow[];
  if (!Array.isArray(data)) return [];

  // group by date và lấy trung bình
  const byDate = new Map<string, number[]>();
  for (const r of data) {
    const date = new Date(r.fundingTime).toISOString().slice(0, 10);
    const rate = parseFloat(r.fundingRate);
    if (!isFinite(rate)) continue;
    (byDate.get(date) ?? byDate.set(date, []).get(date)!).push(rate);
  }

  return Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, rates]) => ({
      date,
      rate: rates.reduce((s, r) => s + r, 0) / rates.length,
    }));
}
