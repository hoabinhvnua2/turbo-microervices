import type { WatchlistItemDto, AlertConfigDto } from '@repo/contracts';

/** Format watchlist item for display — symbol uppercased, date formatted. */
export function formatWatchlistItem(item: WatchlistItemDto): { symbol: string; addedDate: string } {
  return {
    symbol: item.symbol.toUpperCase(),
    addedDate: new Date(item.createdAt).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }),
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
