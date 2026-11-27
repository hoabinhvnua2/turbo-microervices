/** CoinGecko free API — no key needed, ~30 req/min limit. */

const BASE = 'https://api.coingecko.com/api/v3';

// Stablecoins và tokens cần loại khỏi universe
const STABLE_SYMBOLS = new Set([
  'usdt',
  'usdc',
  'busd',
  'dai',
  'tusd',
  'fdusd',
  'usdp',
  'gusd',
  'pyusd',
  'susd',
  'frax',
  'lusd',
  'mim',
  'usdd',
  'crvusd',
  'gho',
  'usdb',
  'eurc',
  'eurs',
  'steur',
  'eurt',
  'usde',
  'usds',
  'usd0',
  'usdx',
  'fxusd',
]);

// Tokens bị loại vì là wrapped/LST của BTC hay ETH
const EXCLUDED_SYMBOLS = new Set([
  'btc',
  'eth',
  'wbtc',
  'weth',
  'wbnb',
  'steth',
  'cbeth',
  'reth',
  'lseth',
  'wsteth',
  'bbtc',
  'ebtc',
  'hbtc',
  'tbtc',
  'sbtc',
]);

interface CoinGeckoMarket {
  id: string;
  symbol: string;
  name: string;
  market_cap_rank: number | null;
  market_cap: number | null;
  current_price: number | null;
}

export interface UniverseEntry {
  cgId: string; // CoinGecko ID (e.g., near-protocol)
  symbol: string; // uppercase (e.g., NEAR)
  name: string;
  rank: number;
  binancePair: string; // e.g., NEARUSDT
}

/** Lấy top ~100 altcoins đủ điều kiện từ CoinGecko markets. */
export async function fetchTop100(): Promise<UniverseEntry[]> {
  const url =
    `${BASE}/coins/markets?vs_currency=usd&order=market_cap_desc` +
    `&per_page=250&page=1&sparkline=false`;

  const res = await fetch(url);
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`CoinGecko markets → ${res.status}: ${body.slice(0, 120)}`);
  }
  const data = (await res.json()) as CoinGeckoMarket[];

  const results: UniverseEntry[] = [];
  for (const coin of data) {
    if (results.length >= 100) break;

    const sym = coin.symbol.toLowerCase();

    // loại stablecoins
    if (STABLE_SYMBOLS.has(sym)) continue;
    // loại BTC, ETH và wrapped versions
    if (EXCLUDED_SYMBOLS.has(sym)) continue;
    // loại wrapped tokens theo heuristic (starts with "w" + contains known asset)
    if (
      sym.startsWith('w') &&
      sym.length > 2 &&
      ['btc', 'eth', 'bnb', 'sol', 'avax'].some((b) => sym.includes(b))
    )
      continue;

    results.push({
      cgId: coin.id,
      symbol: coin.symbol.toUpperCase(),
      name: coin.name,
      rank: coin.market_cap_rank ?? 999,
      binancePair: `${coin.symbol.toUpperCase()}USDT`,
    });
  }

  return results;
}
