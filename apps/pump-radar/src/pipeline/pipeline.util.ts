/**
 * Hằng số & helper thuần cho pipeline — tách ra để test độc lập (no I/O).
 */

/** Horizon label pump: coin−BTC ≥ +30% trong 14 ngày (D1 đã chốt). */
export const OUTCOME_HORIZON_DAYS = 14;
export const OUTCOME_HORIZON_MS = OUTCOME_HORIZON_DAYS * 24 * 60 * 60 * 1000;

/**
 * Chuẩn hóa một Date về đúng 00:00:00.000 UTC của ngày đó.
 * Đây là "ngày D canonical" dùng xuyên suốt pipeline để mọi join theo ngày
 * (scoredAt, Score.date, Signal eventDate) khớp nhau và idempotent khi re-run.
 */
export function startOfUtcDay(d: Date): Date {
  const out = new Date(d.getTime());
  out.setUTCHours(0, 0, 0, 0);
  return out;
}

/** Cộng n ngày (theo UTC) vào một mốc đã chuẩn hóa. */
export function addUtcDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * 24 * 60 * 60 * 1000);
}
