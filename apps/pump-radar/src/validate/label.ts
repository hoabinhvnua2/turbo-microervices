/**
 * Pump label computation — pure functions, không I/O.
 * Label D = 1 nếu coin outperform BTC ≥ threshold trong horizon ngày.
 *
 * POINT-IN-TIME: chỉ đọc index > i (dữ liệu tương lai) — không bao giờ dùng
 * dữ liệu này khi SCORING; chỉ dùng khi EVALUATE (nhìn ngược lại).
 */

/**
 * Max excess return của coin vs BTC trong window [D+1, D+horizon].
 * Trả -Infinity nếu không có dữ liệu tương lai.
 */
export function maxRunupVsBtc(
  coinCloses: readonly number[],
  btcCloses: readonly number[],
  i: number,
  horizon = 14,
): number {
  const coinD = coinCloses[i];
  const btcD = btcCloses[i];
  if (!coinD || !btcD || !isFinite(coinD) || !isFinite(btcD)) return -Infinity;

  let best = -Infinity;
  for (let k = 1; k <= horizon; k++) {
    const ci = i + k;
    if (ci >= coinCloses.length || ci >= btcCloses.length) break;
    const coinRet = coinCloses[ci] / coinD - 1;
    const btcRet = btcCloses[ci] / btcD - 1;
    const excess = coinRet - btcRet;
    if (isFinite(excess)) best = Math.max(best, excess);
  }
  return best;
}

/**
 * Pump label cho một coin tại index i.
 * = 1 nếu max run-up vs BTC ≥ threshold trong horizon ngày, ngược lại = 0.
 */
export function computeLabel(
  coinCloses: readonly number[],
  btcCloses: readonly number[],
  i: number,
  threshold = 0.30,
  horizon = 14,
): 0 | 1 {
  return maxRunupVsBtc(coinCloses, btcCloses, i, horizon) >= threshold ? 1 : 0;
}

/**
 * Tính label cho toàn bộ universe tại một ngày.
 * Trả map symbol → 0|1.
 */
export function computeUniverseLabels(
  coins: { symbol: string; coinCloses: readonly number[]; btcCloses: readonly number[] }[],
  i: number,
  threshold = 0.30,
  horizon = 14,
): Record<string, 0 | 1> {
  const result: Record<string, 0 | 1> = {};
  for (const { symbol, coinCloses, btcCloses } of coins) {
    result[symbol] = computeLabel(coinCloses, btcCloses, i, threshold, horizon);
  }
  return result;
}
