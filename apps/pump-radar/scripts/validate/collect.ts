/**
 * P0-1: Thu thập dữ liệu free từ Binance + CoinGecko.
 * Chạy: pnpm validate:collect
 *
 * Idempotent: nếu file đã tồn tại → bỏ qua (không fetch lại).
 * Backfill: xóa file để force refetch.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchSpotKlines, fetchFundingRates, delay } from './binance.js';
import { fetchTop100 } from './coingecko.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../validation-data');

const KLINES_DIR = path.join(DATA_DIR, 'klines');
const FUNDING_DIR = path.join(DATA_DIR, 'funding');
const UNIVERSE_PATH = path.join(DATA_DIR, 'universe.json');
const BTC_PATH = path.join(DATA_DIR, 'btc.json');

const COLLECT_DAYS = 365;
const MIN_CANDLES = 200; // tối thiểu để warmup indicator (bbSqueeze cần 200)

function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function save(filePath: string, data: unknown) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

function exists(filePath: string): boolean {
  return fs.existsSync(filePath);
}

async function main() {
  console.log('='.repeat(52));
  console.log(' Pump Radar — Phase 0: Data Collection');
  console.log('='.repeat(52));
  console.log(`Output: ${DATA_DIR}\n`);

  ensureDir(DATA_DIR);
  ensureDir(KLINES_DIR);
  ensureDir(FUNDING_DIR);

  // ─── Step 1: Universe từ CoinGecko ────────────────────────────────────────
  console.log('[1/4] Fetching universe from CoinGecko...');
  let universe = await fetchTop100();
  console.log(`  → ${universe.length} altcoins (sau khi lọc stable/wrapped/BTC/ETH)\n`);

  // ─── Step 2: BTC klines ────────────────────────────────────────────────────
  if (exists(BTC_PATH)) {
    console.log('[2/4] BTC klines cached — skipping');
  } else {
    console.log('[2/4] Fetching BTC/USDT klines...');
    const btcKlines = await fetchSpotKlines('BTCUSDT', COLLECT_DAYS);
    save(BTC_PATH, btcKlines);
    console.log(`  → ${btcKlines.length} daily candles`);
    await delay(300);
  }
  console.log('');

  // ─── Step 3: Altcoin klines + funding ─────────────────────────────────────
  console.log(`[3/4] Fetching altcoin klines (${COLLECT_DAYS}d) + funding rates...\n`);
  const validCoins: typeof universe = [];

  for (let i = 0; i < universe.length; i++) {
    const coin = universe[i];
    const klinesPath = path.join(KLINES_DIR, `${coin.symbol}.json`);
    const fundingPath = path.join(FUNDING_DIR, `${coin.symbol}.json`);

    process.stdout.write(
      `  [${String(i + 1).padStart(3)}/${universe.length}] ${coin.symbol.padEnd(12)}`,
    );

    // Klines
    let hasKlines = exists(klinesPath);
    if (!hasKlines) {
      try {
        const klines = await fetchSpotKlines(coin.binancePair, COLLECT_DAYS);
        if (klines.length < MIN_CANDLES) {
          process.stdout.write(`SKIP (only ${klines.length} candles)\n`);
          await delay(250);
          continue;
        }
        save(klinesPath, klines);
        hasKlines = true;
        await delay(150);
      } catch (err) {
        process.stdout.write(`SKIP (${(err as Error).message.slice(0, 60)})\n`);
        await delay(250);
        continue;
      }
    }

    // Funding (optional — không fail nếu thiếu)
    if (!exists(fundingPath)) {
      try {
        const funding = await fetchFundingRates(coin.binancePair, 100);
        save(fundingPath, funding);
        await delay(150);
      } catch {
        save(fundingPath, []);
      }
    }

    process.stdout.write('OK\n');
    validCoins.push(coin);
  }

  // ─── Step 4: Lưu universe ─────────────────────────────────────────────────
  save(UNIVERSE_PATH, validCoins);

  console.log('');
  console.log(`[4/4] Universe saved: ${validCoins.length} coins with valid Binance data`);
  console.log('');
  console.log('Done! Tiếp theo:');
  console.log('  pnpm validate:run\n');
}

main().catch((err: Error) => {
  console.error('\nError:', err.message);
  process.exit(1);
});
