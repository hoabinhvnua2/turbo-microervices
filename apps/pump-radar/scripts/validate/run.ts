/**
 * P0-4: Chạy validation loop → đo precision@10 / lift / gate review.
 * Chạy: pnpm validate:run  (sau khi pnpm validate:collect xong)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  normalizeUniverse,
  computePumpScore,
  computeRegimeFactor,
  DEFAULT_MODEL_CONFIG,
  type ModelConfig,
  type RawFeatures,
  type FeatureName,
} from '@repo/scoring-core';

/**
 * Config Phase 0: chỉ weight các nhóm có data thực.
 * DEFAULT có 5 nhóm — thiếu data → groupScore trả 50 → làm loãng signal.
 * Renormalize để technical+derivatives sum = 1.0.
 */
const P0_MODEL_CONFIG: ModelConfig = {
  ...DEFAULT_MODEL_CONFIG,
  weights: {
    technical: 0.6, // 5 features: rsVsBtc, volSurge, volAccel, breakoutDist, bbSqueeze
    derivatives: 0.4, // 1 feature: funding rate
    onchain: 0, // không có data → loại noise
    narrative: 0,
    fundamental: 0,
  },
};

import { computeLabel } from '../../src/validate/label.js';
import { buildReport, buildHalfReports } from '../../src/validate/metrics.js';
import { passesLiquidityFilter } from '../../src/validate/liquidity.js';
import type { DailyCandle, FundingRecord, DayResult } from '../../src/validate/types.js';

import {
  alignToBtc,
  buildFundingByDate,
  buildFeatureSeries,
  getRawFeaturesAt,
  getHistoriesAt,
  getMomentum30d,
} from './features.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../validation-data');

// ─── Config ───────────────────────────────────────────────────────────────────
const WARMUP_DAYS = 210; // bbSqueeze cần 200+, dùng 210 để an toàn
const LABEL_HORIZON = 14;
const PUMP_THRESHOLD = 0.3;
const TOP_K = 10;
const MIN_COIN_DAYS = WARMUP_DAYS + LABEL_HORIZON; // 224

function loadJson<T>(filePath: string): T {
  return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
}

function pct(n: number, decimals = 1): string {
  return `${(n * 100).toFixed(decimals)}%`;
}

function bar(n: number, width = 20): string {
  const filled = Math.round(n * width);
  return '█'.repeat(filled) + '░'.repeat(width - filled);
}

async function main() {
  console.log('\n' + '='.repeat(52));
  console.log(' Pump Radar — Phase 0: Validation Gate');
  console.log('='.repeat(52) + '\n');

  if (!fs.existsSync(path.join(DATA_DIR, 'universe.json'))) {
    console.error('Chưa có dữ liệu. Chạy: pnpm validate:collect\n');
    process.exit(1);
  }

  // ─── Load data ──────────────────────────────────────────────────────────────
  interface UniverseEntry {
    symbol: string;
    binancePair: string;
    rank: number;
  }
  const universe = loadJson<UniverseEntry[]>(path.join(DATA_DIR, 'universe.json'));
  const btcCandles = loadJson<DailyCandle[]>(path.join(DATA_DIR, 'btc.json'));
  const btcClosesFull = btcCandles.map((c) => c.close);
  const allDates = btcCandles.map((c) => c.date);

  console.log(`Loading ${universe.length} coins...`);

  interface CoinEntry {
    symbol: string;
    dates: string[];
    coinCloses: number[];
    btcCloses: number[];
    quoteVols: number[]; // M-4: USDT volume aligned by date, for liquidity gate
    series: ReturnType<typeof buildFeatureSeries>;
  }

  const coinDataList: CoinEntry[] = [];

  for (const coin of universe) {
    const klinesPath = path.join(DATA_DIR, 'klines', `${coin.symbol}.json`);
    const fundingPath = path.join(DATA_DIR, 'funding', `${coin.symbol}.json`);
    if (!fs.existsSync(klinesPath)) continue;

    const candles = loadJson<DailyCandle[]>(klinesPath);
    const fundingRecords = fs.existsSync(fundingPath) ? loadJson<FundingRecord[]>(fundingPath) : [];

    const aligned = alignToBtc(candles, btcCandles);
    // chỉ giữ coin có đủ lịch sử (ít nhất WARMUP+LABEL)
    if (aligned.dates.length < MIN_COIN_DAYS) continue;

    const fundingMap = buildFundingByDate(fundingRecords);
    const series = buildFeatureSeries(
      aligned.coinCloses,
      aligned.coinHighs,
      aligned.coinVolumes,
      aligned.btcCloses,
      aligned.dates,
      fundingMap,
    );

    coinDataList.push({
      symbol: coin.symbol,
      dates: aligned.dates,
      coinCloses: aligned.coinCloses,
      btcCloses: aligned.btcCloses,
      quoteVols: aligned.coinQuoteVols,
      series,
    });
  }

  const universeSize = coinDataList.length;
  console.log(`  → ${universeSize} coins với lịch sử đủ dài (≥ ${MIN_COIN_DAYS} ngày)`);

  if (universeSize < 10) {
    console.error('\nQuá ít coin. Chạy lại: pnpm validate:collect\n');
    process.exit(1);
  }

  // ─── Date → index maps cho mỗi coin ────────────────────────────────────────
  const coinDateIdx = new Map(
    coinDataList.map((cd) => [cd.symbol, new Map(cd.dates.map((d, i) => [d, i]))]),
  );

  // ─── Validation window ──────────────────────────────────────────────────────
  // Bắt đầu sau warmup, kết thúc trước LABEL_HORIZON ngày cuối (cần nhìn tương lai)
  const validationDates = allDates.slice(WARMUP_DAYS, allDates.length - LABEL_HORIZON);
  console.log(`\nValidation window:`);
  console.log(`  ${validationDates[0]} → ${validationDates[validationDates.length - 1]}`);
  console.log(`  ${validationDates.length} days\n`);

  // ─── Validation loop ────────────────────────────────────────────────────────
  console.log('Scoring universe...');
  const results: DayResult[] = [];

  for (let di = 0; di < validationDates.length; di++) {
    const date = validationDates[di];
    if (di % 30 === 0) process.stdout.write(`  ${date}...\n`);

    const btcGlobalIdx = allDates.indexOf(date);
    const regime = computeRegimeFactor(btcClosesFull, btcGlobalIdx);

    const rawMap = new Map<string, RawFeatures>();
    const histMap = new Map<string, Partial<Record<FeatureName, number[]>>>();
    const momentumMap = new Map<string, number>();

    for (const cd of coinDataList) {
      const coinIdx = coinDateIdx.get(cd.symbol)?.get(date);
      if (coinIdx === undefined || coinIdx < WARMUP_DAYS) continue; // cần đủ warmup

      // M-4: áp cùng liquidity gate như live (minQuoteVol) AS-OF ngày D —
      // nếu không, micro-cap thanh khoản thấp lọt vào universe → lift lạc quan giả.
      if (!passesLiquidityFilter(cd.quoteVols[coinIdx], P0_MODEL_CONFIG.thresholds.minQuoteVol)) {
        continue;
      }

      rawMap.set(cd.symbol, getRawFeaturesAt(cd.series, coinIdx));
      histMap.set(cd.symbol, getHistoriesAt(cd.series, coinIdx));
      momentumMap.set(cd.symbol, getMomentum30d(cd.coinCloses, cd.btcCloses, coinIdx));
    }

    if (rawMap.size < 5) continue; // không đủ coins → bỏ ngày này

    // Cross-sectional normalize (barrier: cần toàn universe)
    const normalizedMap = normalizeUniverse(rawMap, histMap);

    // Score mỗi coin
    const scores = Array.from(normalizedMap.entries()).map(([symbol, normalized]) => ({
      symbol,
      pumpScore: computePumpScore(normalized, regime, P0_MODEL_CONFIG).pumpScore,
      momentum: momentumMap.get(symbol) ?? 0,
    }));

    // Top-K model
    const modelTop10 = [...scores]
      .sort((a, b) => b.pumpScore - a.pumpScore)
      .slice(0, TOP_K)
      .map((s) => s.symbol);

    // Top-K momentum baseline
    const momentumTop10 = [...scores]
      .filter((s) => isFinite(s.momentum))
      .sort((a, b) => b.momentum - a.momentum)
      .slice(0, TOP_K)
      .map((s) => s.symbol);

    // Labels — nhìn tương lai (chỉ dùng cho evaluation, không phải scoring)
    const pumped: string[] = [];
    for (const cd of coinDataList) {
      const coinIdx = coinDateIdx.get(cd.symbol)?.get(date);
      if (coinIdx === undefined) continue;
      // M-4: label/base-rate chỉ tính trên universe đã qua liquidity gate,
      // để base rate backtest = base rate live (không trộn micro-cap).
      if (!passesLiquidityFilter(cd.quoteVols[coinIdx], P0_MODEL_CONFIG.thresholds.minQuoteVol)) {
        continue;
      }
      const label = computeLabel(
        cd.coinCloses,
        cd.btcCloses,
        coinIdx,
        PUMP_THRESHOLD,
        LABEL_HORIZON,
      );
      if (label === 1) pumped.push(cd.symbol);
    }

    results.push({ date, modelTop10, momentumTop10, pumped });
  }

  console.log(`\nScored ${results.length} days.\n`);

  // ─── Metrics ─────────────────────────────────────────────────────────────────
  const full = buildReport(results, universeSize, 'full');
  const { firstHalf, secondHalf } = buildHalfReports(results, universeSize);

  // Rank accuracy: trung bình % pumped coins nằm trong top-K (nếu pump mà nằm top-10 → hit)
  // Metric bổ sung khi base rate cao làm precision@10 bão hòa.
  const pumpedInTop10 =
    results.reduce((s, r) => {
      const top10Set = new Set(r.modelTop10);
      const caught = r.pumped.filter((c) => top10Set.has(c)).length;
      return s + (r.pumped.length > 0 ? caught / r.pumped.length : 0);
    }, 0) / (results.filter((r) => r.pumped.length > 0).length || 1);

  const momentumInTop10 =
    results.reduce((s, r) => {
      const top10Set = new Set(r.momentumTop10);
      const caught = r.pumped.filter((c) => top10Set.has(c)).length;
      return s + (r.pumped.length > 0 ? caught / r.pumped.length : 0);
    }, 0) / (results.filter((r) => r.pumped.length > 0).length || 1);

  const randomExpected = TOP_K / universeSize;

  // ─── Report ──────────────────────────────────────────────────────────────────
  const line = '─'.repeat(52);
  console.log('='.repeat(52));
  console.log(' VALIDATION REPORT');
  console.log('='.repeat(52));
  console.log(`Universe: ${universeSize} coins    Window: ${results.length} days`);
  console.log(
    `Label:    coin−BTC ≥ +${(PUMP_THRESHOLD * 100).toFixed(0)}% trong ${LABEL_HORIZON} ngày (max run-up)`,
  );
  console.log('');

  function printPeriod(label: string, r: typeof full) {
    console.log(line);
    console.log(` ${label} (${r.totalDays} days)`);
    console.log(line);
    console.log(`  Base rate:         ${pct(r.baseRate, 2).padEnd(8)} ${bar(r.baseRate)}`);
    console.log(
      `  Random top-${TOP_K}:    ${pct(r.randomPrecision10).padEnd(8)} ${bar(r.randomPrecision10)}`,
    );
    console.log(
      `  Momentum top-${TOP_K}:  ${pct(r.momentumPrecision10).padEnd(8)} ${bar(r.momentumPrecision10)}`,
    );
    console.log(
      `  Model top-${TOP_K}:     ${pct(r.modelPrecision10).padEnd(8)} ${bar(r.modelPrecision10)}`,
    );
    console.log(`  Lift vs random:    ${r.lift.toFixed(2)}×`);
    console.log(`  KPI (lift ≥ 2×):   ${r.kpiPass ? '✓ PASS' : '✗ FAIL'}`);
    console.log('');
  }

  printPeriod('FULL PERIOD', full);
  printPeriod('FIRST HALF  (anti-snooping)', firstHalf);
  printPeriod('SECOND HALF (out-of-sample)', secondHalf);

  // ─── Rank accuracy (bổ sung khi base rate cao) ─────────────────────────────
  console.log(line);
  console.log(' RANK ACCURACY (% pumped coins nằm trong top-10)');
  console.log(line);
  console.log(`  Random baseline:   ${pct(randomExpected)} (10/${universeSize} = random chance)`);
  console.log(`  Momentum top-10:   ${pct(momentumInTop10)}`);
  console.log(`  Model top-10:      ${pct(pumpedInTop10)}`);
  console.log(`  Rank lift:         ${(pumpedInTop10 / randomExpected).toFixed(2)}×`);
  console.log('');

  console.log('='.repeat(52));
  if (full.kpiPass && firstHalf.kpiPass && secondHalf.kpiPass) {
    console.log(' ✅ GATE REVIEW: PASS — Mở Phase 1 MVP');
    console.log('    Model có edge trên cả 2 nửa. Build tiếp!');
  } else if (full.kpiPass) {
    console.log(' ⚠️  GATE REVIEW: MARGINAL — Kiểm tra kỹ hơn');
    console.log('    Full period pass nhưng split không consistent.');
    console.log('    Xem xét tinh chỉnh features trước Phase 1.');
  } else {
    console.log(' ❌ GATE REVIEW: FAIL — Tinh chỉnh trước Phase 1');
    console.log('    Gợi ý:');
    console.log('    - Hạ PUMP_THRESHOLD (thử 0.20)');
    console.log('    - Thêm features OI, on-chain (Phase 3)');
    console.log('    - Điều chỉnh model weights trong DEFAULT_MODEL_CONFIG');
  }
  console.log('='.repeat(52) + '\n');
}

main().catch((err: Error) => {
  console.error('\nError:', err.message);
  process.exit(1);
});
