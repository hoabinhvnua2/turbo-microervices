/**
 * P0-2: Bridge từ raw kline/funding data → scoring-core RawFeatures + histories.
 * Tất cả hàm đều point-in-time safe — chỉ dùng dữ liệu tại index ≤ i.
 */

import {
  rsVsBtcAt,
  volSurgeAt,
  volAccelAt,
  breakoutDistAt,
  bbSqueezeAt,
  type FeatureName,
  type RawFeatures,
} from '@repo/scoring-core';
import type { DailyCandle, FundingRecord } from '../../src/validate/types.js';

/** Time series của từng feature đã tính sẵn cho một coin (tất cả ngày). */
export interface CoinFeatureSeries {
  dates: string[];
  rsVsBtc: number[];
  volSurge: number[];
  volAccel: number[];
  breakoutDist: number[];
  bbSqueeze: number[];
  funding: number[]; // daily average funding rate (NaN nếu không có futures)
}

/**
 * Align coin candles theo BTC dates.
 * Đảm bảo arrays có cùng độ dài và index i là cùng calendar date.
 */
export function alignToBtc(
  coinCandles: DailyCandle[],
  btcCandles: DailyCandle[],
): {
  dates: string[];
  coinCloses: number[];
  coinHighs: number[];
  coinLows: number[];
  coinVolumes: number[];
  coinQuoteVols: number[];
  btcCloses: number[];
} {
  const btcByDate = new Map(btcCandles.map((c) => [c.date, c.close]));
  const aligned = coinCandles.filter((c) => btcByDate.has(c.date));
  return {
    dates: aligned.map((c) => c.date),
    coinCloses: aligned.map((c) => c.close),
    coinHighs: aligned.map((c) => c.high),
    coinLows: aligned.map((c) => c.low),
    coinVolumes: aligned.map((c) => c.volume),
    coinQuoteVols: aligned.map((c) => c.quoteVol), // M-4: USDT volume for liquidity gate
    btcCloses: aligned.map((c) => btcByDate.get(c.date)!),
  };
}

/** Tạo date → average funding rate map từ FundingRecord[]. */
export function buildFundingByDate(funding: FundingRecord[]): Map<string, number> {
  return new Map(funding.map((f) => [f.date, f.rate]));
}

/**
 * Tính feature time series cho một coin (tất cả ngày).
 * Point-in-time: indicator tại index i chỉ dùng data[0..i].
 */
export function buildFeatureSeries(
  coinCloses: number[],
  coinHighs: number[],
  coinVolumes: number[],
  btcCloses: number[],
  dates: string[],
  fundingByDate: Map<string, number>,
): CoinFeatureSeries {
  const n = coinCloses.length;
  return {
    dates,
    rsVsBtc: Array.from({ length: n }, (_, i) => rsVsBtcAt(coinCloses, btcCloses, i, 7)),
    volSurge: Array.from({ length: n }, (_, i) => volSurgeAt(coinVolumes, i)),
    volAccel: Array.from({ length: n }, (_, i) => volAccelAt(coinVolumes, i)),
    breakoutDist: Array.from({ length: n }, (_, i) => breakoutDistAt(coinCloses, coinHighs, i)),
    bbSqueeze: Array.from({ length: n }, (_, i) => bbSqueezeAt(coinCloses, i)),
    funding: dates.map((d) => fundingByDate.get(d) ?? NaN),
  };
}

/**
 * Lấy RawFeatures tại index i từ series đã tính sẵn.
 * Chỉ include features có giá trị finite (loại NaN).
 */
export function getRawFeaturesAt(series: CoinFeatureSeries, i: number): RawFeatures {
  const raw: RawFeatures = {};
  const add = (name: FeatureName, v: number) => {
    if (isFinite(v)) raw[name] = v;
  };
  add('rsVsBtc', series.rsVsBtc[i]);
  add('volSurge', series.volSurge[i]);
  add('volAccel', series.volAccel[i]);
  add('breakoutDist', series.breakoutDist[i]);
  add('bbSqueeze', series.bbSqueeze[i]);
  add('funding', series.funding[i]);
  return raw;
}

/**
 * Lấy feature histories (tối đa 90 obs) kết thúc tại index i.
 * Dùng cho zscore trong normalizeOne — đảm bảo không look-ahead.
 */
export function getHistoriesAt(
  series: CoinFeatureSeries,
  i: number,
  maxLookback = 90,
): Partial<Record<FeatureName, number[]>> {
  const slice = (arr: number[]) =>
    arr.slice(Math.max(0, i - maxLookback + 1), i + 1).filter((v) => isFinite(v));

  return {
    rsVsBtc: slice(series.rsVsBtc),
    volSurge: slice(series.volSurge),
    volAccel: slice(series.volAccel),
    breakoutDist: slice(series.breakoutDist),
    bbSqueeze: slice(series.bbSqueeze),
    funding: slice(series.funding),
  };
}

/**
 * Momentum 30d RS vs BTC tại index i.
 * Dùng cho baseline "mua coin mạnh nhất".
 */
export function getMomentum30d(coinCloses: number[], btcCloses: number[], i: number): number {
  if (i < 30) return NaN;
  const coinRet = coinCloses[i] / coinCloses[i - 30] - 1;
  const btcRet = btcCloses[i] / btcCloses[i - 30] - 1;
  return coinRet - btcRet;
}
