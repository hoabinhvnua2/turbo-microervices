/** Types dùng bởi validation gate (Phase 0) — không import Nest/Prisma. */

export interface DailyCandle {
  date: string;     // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;   // base asset volume (e.g., NEAR)
  quoteVol: number; // quote volume (USDT)
}

export interface FundingRecord {
  date: string; // YYYY-MM-DD
  rate: number; // e.g., 0.0001 (funding rate)
}

export interface DayResult {
  date: string;
  modelTop10: string[];    // top-10 symbols by PumpScore
  momentumTop10: string[]; // top-10 by 30d RS vs BTC (momentum baseline)
  pumped: string[];        // symbols with label=1 (coin−BTC ≥ +30%/14d)
}

export interface PrecisionReport {
  period: 'full' | 'first_half' | 'second_half';
  totalDays: number;
  universeSize: number;
  baseRate: number;            // mean fraction of coins pumping per day
  randomPrecision10: number;   // expected precision@10 if random selection
  modelPrecision10: number;    // model's actual precision@10
  momentumPrecision10: number; // momentum baseline precision@10
  lift: number;                // modelPrecision10 / randomPrecision10
  kpiPass: boolean;            // lift ≥ 2.0 → gate passed
}
