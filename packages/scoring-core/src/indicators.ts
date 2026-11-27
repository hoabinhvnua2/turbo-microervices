/**
 * Thuần toán học — không import Nest/DB. Mọi hàm nhận data t<=D (caller slice đúng window).
 * Point-in-time: chỉ dùng index i và các phần tử TRƯỚC hoặc TẠI i — không nhìn tương lai.
 */

/** Trung bình số học. Trả NaN nếu mảng rỗng. */
export function mean(arr: number[]): number {
  if (arr.length === 0) return NaN;
  return arr.reduce((s, v) => s + v, 0) / arr.length;
}

/** Độ lệch chuẩn mẫu (sample std). Trả NaN nếu ít hơn 2 phần tử. */
export function std(arr: number[]): number {
  if (arr.length < 2) return NaN;
  const m = mean(arr);
  return Math.sqrt(arr.reduce((s, v) => s + (v - m) ** 2, 0) / (arr.length - 1));
}

/**
 * Z-score của `value` so với `history` (lịch sử chính coin đó, ~90 quan sát gần nhất).
 * Trả 0 nếu lịch sử không đủ hoặc std=0 (không bất thường).
 */
export function zscore(value: number, history: number[]): number {
  if (history.length < 5) return 0;
  const s = std(history);
  if (!isFinite(s) || s === 0) return 0;
  return (value - mean(history)) / s;
}

/**
 * Sigmoid chuẩn: map R → (0,1). Dùng để co z-score về [0..1].
 * sigmoid(3) ≈ 0.95, sigmoid(-3) ≈ 0.05.
 */
export function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

/**
 * Percentile rank (0..1): tỉ lệ phần tử trong `population` ≤ value.
 * Cross-sectional: so sánh coin với universe cùng ngày.
 * Trả 0.5 nếu population rỗng.
 */
export function percentileRank(value: number, population: number[]): number {
  if (population.length === 0) return 0.5;
  let n = 0;
  for (const x of population) if (x <= value) n++;
  return n / population.length;
}

/**
 * Normalize feature về [0..1] — kết hợp z-score vs lịch sử + cross-sectional rank.
 * Công thức: 0.5 * sigmoid(0.6 * zscore) + 0.5 * percentileRank.
 * Kết quả ≈ 0.5 khi bình thường; > 0.7 khi "sáng".
 */
export function normalizeFeature(value: number, history: number[], population: number[]): number {
  const z = zscore(value, history);
  const cs = percentileRank(value, population);
  return 0.5 * sigmoid(0.6 * z) + 0.5 * cs;
}

// ─── Price & time-series indicators ──────────────────────────────────────────

/** SMA của `period` phần tử kết thúc tại index `i` (chỉ dùng phần tử ≤ i). */
export function smaAt(series: number[], i: number, period: number): number {
  if (i + 1 < period || i >= series.length) return NaN;
  return mean(series.slice(i + 1 - period, i + 1));
}

/** Return `n` thanh kết thúc tại i: series[i]/series[i-n] - 1. */
export function returnAt(series: number[], i: number, n: number): number {
  if (i < n) return NaN;
  const prev = series[i - n];
  const cur = series[i];
  // Mẫu số phải hữu hạn và khác 0; tử số chỉ cần hữu hạn (cur=0 là return -1 hợp lệ,
  // không loại nhầm như falsy check `!series[i]` cũ).
  if (!isFinite(prev) || prev === 0 || !isFinite(cur)) return NaN;
  return cur / prev - 1;
}

/** Bollinger Band Width (upper-lower)/mid tại i, period=20, mult=2. */
export function bollingerWidthAt(closes: number[], i: number, period = 20, mult = 2): number {
  if (i + 1 < period) return NaN;
  const win = closes.slice(i + 1 - period, i + 1);
  const m = mean(win);
  const s = std(win);
  // m là mean giá (mẫu số) — phải > 0; s=0 hợp lệ (band phẳng → width 0), không loại.
  if (!isFinite(m) || m <= 0 || !isFinite(s)) return NaN;
  return (m + mult * s - (m - mult * s)) / m; // = 2 * mult * s / m
}

/**
 * Relative Strength của coin vs BTC tại i, lookback n ngày.
 * Dương = coin outperform BTC.
 */
export function rsVsBtcAt(coinCloses: number[], btcCloses: number[], i: number, n = 7): number {
  const coinRet = returnAt(coinCloses, i, n);
  const btcRet = returnAt(btcCloses, i, n);
  if (!isFinite(coinRet) || !isFinite(btcRet)) return NaN;
  return coinRet - btcRet;
}

/** ATR% (ATR/close) tại i, period=14. */
export function atrPctAt(
  highs: number[],
  lows: number[],
  closes: number[],
  i: number,
  period = 14,
): number {
  if (i < period) return NaN;
  let sum = 0;
  for (let j = i - period + 1; j <= i; j++) {
    const tr = Math.max(
      highs[j] - lows[j],
      Math.abs(highs[j] - closes[j - 1]),
      Math.abs(lows[j] - closes[j - 1]),
    );
    sum += tr;
  }
  return closes[i] ? sum / period / closes[i] : NaN;
}

/**
 * BTC Regime Factor: 1.0 khi BTC đang risk-on (close > SMA50), 0.3 khi risk-off.
 * Đây là bộ lọc timing quan trọng nhất — backtest chứng minh có edge.
 */
export function computeRegimeFactor(btcCloses: number[], i: number): number {
  const sma = smaAt(btcCloses, i, 50);
  if (!isFinite(sma)) return 1.0; // không đủ data → neutral
  return btcCloses[i] > sma ? 1.0 : 0.3;
}

/**
 * Volume Surge: volume hôm nay / SMA30 volume.
 * > 1 = volume cao hơn trung bình.
 */
export function volSurgeAt(volumes: number[], i: number): number {
  if (i < 30) return NaN;
  const sma30 = mean(volumes.slice(i - 29, i + 1));
  return sma30 > 0 ? volumes[i] / sma30 : NaN;
}

/**
 * Volume Acceleration: SMA3 gần nhất / SMA20 trước đó.
 * > 1 = volume đang tăng tốc.
 */
export function volAccelAt(volumes: number[], i: number): number {
  if (i < 22) return NaN;
  const recent = mean(volumes.slice(i - 2, i + 1)); // 3 ngày gần nhất
  const prior = mean(volumes.slice(i - 22, i - 2)); // 20 ngày trước
  return prior > 0 ? recent / prior : NaN;
}

/**
 * Breakout Distance: close[i] / max(high của `period` thanh TRƯỚC i) - 1.
 * Cố ý KHÔNG gồm high[i] (so với đỉnh cũ) → close vượt đỉnh cũ = DƯƠNG (breakout),
 * dưới đỉnh cũ = âm, chạm đỉnh = 0. Point-in-time: chỉ dùng high[i-period..i-1].
 */
export function breakoutDistAt(closes: number[], highs: number[], i: number, period = 55): number {
  if (i < period) return NaN;
  const maxH = Math.max(...highs.slice(i - period, i)); // [i-period, i-1] = `period` thanh trước i
  return maxH > 0 ? closes[i] / maxH - 1 : NaN;
}

/**
 * MA200 Reclaim: close[i] / SMA200[i] - 1. Dương = trên MA200 (xu hướng tăng).
 * Point-in-time: SMA200 chỉ dùng 200 thanh ≤ i.
 */
export function ma200ReclaimAt(closes: number[], i: number): number {
  const sma = smaAt(closes, i, 200);
  return isFinite(sma) && sma > 0 ? closes[i] / sma - 1 : NaN;
}

/**
 * Market-cap vs ATH: 1 - price / athPrice. Cao = rẻ so ATH (nhiều room để pump).
 * `athPrice` phải là ATH đã biết AS-OF D (point-in-time; caller không truyền ATH tương lai).
 * Kẹp [0, 1]: giá vượt ATH cũ → 0 (không âm).
 */
export function mcVsAthAt(price: number, athPrice: number): number {
  if (!isFinite(price) || !isFinite(athPrice) || athPrice <= 0) return NaN;
  return Math.max(0, Math.min(1, 1 - price / athPrice));
}

/**
 * BB Squeeze: 1 - percentile(bbWidth hiện tại, lịch sử 180d bbWidth).
 * Cao → band đang co → năng lượng tích tụ.
 */
export function bbSqueezeAt(closes: number[], i: number): number {
  if (i < 180 + 20) return 0.5;
  const current = bollingerWidthAt(closes, i, 20);
  const hist: number[] = [];
  for (let j = i - 180; j < i; j++) {
    const w = bollingerWidthAt(closes, j, 20);
    if (isFinite(w)) hist.push(w);
  }
  return hist.length > 0 ? 1 - percentileRank(current, hist) : 0.5;
}

/** OI Acceleration: % thay đổi OI trong n ngày. */
export function oiAccelAt(oiSeries: number[], i: number, n = 7): number {
  return returnAt(oiSeries, i, n);
}

/**
 * Sector Relative Strength: đo coin outperform sector của nó bao nhiêu.
 *   sectorRs = coinRsVsBtc - mean(rsVsBtc của tất cả coin cùng sector)
 * Dương = coin dẫn đầu sector; âm = coin tụt hậu so sector.
 * `sectorPeers` phải chứa rsVsBtc của CÁC COIN KHÁC (không tính coin này),
 * hoặc toàn sector kể cả coin này — caller tự quyết.
 */
export function sectorRsAt(coinRsVsBtc: number, sectorPeers: number[]): number {
  if (!isFinite(coinRsVsBtc)) return NaN;
  if (sectorPeers.length === 0) return 0; // không có peer → neutral
  const peers = sectorPeers.filter(isFinite);
  if (peers.length === 0) return 0;
  return coinRsVsBtc - mean(peers);
}

/**
 * Tính sector mean RS từ map symbol→rsVsBtc, lọc theo sector.
 * Trả Map<sector, meanRs>.
 */
export function computeSectorMeans(
  coinRsMap: Map<string, number>,
  coinSectorMap: Map<string, string>,
): Map<string, number> {
  const bySector = new Map<string, number[]>();
  for (const [sym, rs] of coinRsMap) {
    if (!isFinite(rs)) continue;
    const sector = coinSectorMap.get(sym) ?? 'Other';
    if (!bySector.has(sector)) bySector.set(sector, []);
    bySector.get(sector)!.push(rs);
  }
  const result = new Map<string, number>();
  for (const [sector, vals] of bySector) {
    result.set(sector, mean(vals));
  }
  return result;
}
