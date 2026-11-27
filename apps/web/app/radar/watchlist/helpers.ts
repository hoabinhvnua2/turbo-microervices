import type { WatchlistItemDto, AlertConfigDto } from '@repo/contracts';
import { formatDate } from '@/lib/format';

/** Format watchlist item for display — symbol uppercased, date formatted (UTC). */
export function formatWatchlistItem(item: WatchlistItemDto): { symbol: string; addedDate: string } {
  return {
    symbol: item.symbol.toUpperCase(),
    addedDate: formatDate(item.createdAt),
  };
}

/** Returns alert config summary string for display. */
export function formatAlertConfig(config: AlertConfigDto | null): string {
  if (!config) return 'No alert';
  if (!config.isActive) return 'Alert off';
  return `Alert ≥ ${config.minPumpScore}`;
}

/** Sort watchlist alphabetically by symbol. */
export function sortWatchlist(items: WatchlistItemDto[]): WatchlistItemDto[] {
  return [...items].sort((a, b) => a.symbol.localeCompare(b.symbol));
}

/**
 * Build symbol → AlertConfig map from per-item settled alert-config fetches.
 * A rejected fetch (or a resolved null) maps to null so the UI shows "No alert"
 * instead of crashing the whole table. `symbols` and `results` must be aligned.
 */
export function buildAlertConfigMap(
  symbols: string[],
  results: PromiseSettledResult<AlertConfigDto | null>[],
): Map<string, AlertConfigDto | null> {
  const map = new Map<string, AlertConfigDto | null>();
  symbols.forEach((symbol, i) => {
    const result = results[i];
    map.set(symbol, result?.status === 'fulfilled' ? result.value : null);
  });
  return map;
}
