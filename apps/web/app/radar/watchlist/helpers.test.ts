import { describe, it, expect } from 'vitest';
import type { AlertConfigDto } from '@repo/contracts';
import {
  formatWatchlistItem,
  formatAlertConfig,
  sortWatchlist,
  buildAlertConfigMap,
} from './helpers';

const makeItem = (overrides = {}) => ({
  id: 'wl-1',
  userId: 'user-1',
  symbol: 'btc',
  createdAt: '2024-06-15T12:00:00.000Z',
  ...overrides,
});

const makeAlertConfig = (overrides = {}) => ({
  id: 'ac-1',
  userId: 'user-1',
  symbol: 'BTC',
  minPumpScore: 75,
  isActive: true,
  createdAt: '2024-06-15T12:00:00.000Z',
  updatedAt: '2024-06-15T12:00:00.000Z',
  ...overrides,
});

describe('formatWatchlistItem', () => {
  it('uppercases symbol', () => {
    const result = formatWatchlistItem(makeItem({ symbol: 'btc' }));
    expect(result.symbol).toBe('BTC');
  });

  it('formats createdAt as readable date string', () => {
    const result = formatWatchlistItem(makeItem({ createdAt: '2024-06-15T12:00:00.000Z' }));
    expect(result.addedDate).toMatch(/Jun/);
    expect(result.addedDate).toMatch(/2024/);
  });

  it('returns addedDate as non-empty string', () => {
    const result = formatWatchlistItem(makeItem());
    expect(typeof result.addedDate).toBe('string');
    expect(result.addedDate.length).toBeGreaterThan(0);
  });
});

describe('formatAlertConfig', () => {
  it('returns "No alert" when config is null', () => {
    expect(formatAlertConfig(null)).toBe('No alert');
  });

  it('returns "Alert off" when isActive is false', () => {
    expect(formatAlertConfig(makeAlertConfig({ isActive: false }))).toBe('Alert off');
  });

  it('returns threshold string when active', () => {
    expect(formatAlertConfig(makeAlertConfig({ minPumpScore: 80, isActive: true }))).toBe(
      'Alert ≥ 80',
    );
  });

  it('uses minPumpScore in the label', () => {
    const label = formatAlertConfig(makeAlertConfig({ minPumpScore: 65, isActive: true }));
    expect(label).toContain('65');
  });
});

describe('sortWatchlist', () => {
  it('sorts items alphabetically by symbol', () => {
    const items = [
      makeItem({ symbol: 'SOL' }),
      makeItem({ symbol: 'BTC' }),
      makeItem({ symbol: 'AVAX' }),
    ];
    const sorted = sortWatchlist(items);
    expect(sorted.map((i) => i.symbol)).toEqual(['AVAX', 'BTC', 'SOL']);
  });

  it('does not mutate the original array', () => {
    const items = [makeItem({ symbol: 'SOL' }), makeItem({ symbol: 'BTC' })];
    const original = [...items];
    sortWatchlist(items);
    expect(items.map((i) => i.symbol)).toEqual(original.map((i) => i.symbol));
  });

  it('returns same array when empty', () => {
    expect(sortWatchlist([])).toEqual([]);
  });

  it('handles single item', () => {
    const items = [makeItem({ symbol: 'ETH' })];
    expect(sortWatchlist(items)).toHaveLength(1);
  });
});

describe('buildAlertConfigMap', () => {
  const fulfilled = (
    value: AlertConfigDto | null,
  ): PromiseSettledResult<AlertConfigDto | null> => ({
    status: 'fulfilled',
    value,
  });
  const rejected = (reason: unknown): PromiseSettledResult<AlertConfigDto | null> => ({
    status: 'rejected',
    reason,
  });

  it('maps symbols to their fulfilled configs (happy path)', () => {
    const btc = makeAlertConfig({ symbol: 'BTC', minPumpScore: 80 });
    const map = buildAlertConfigMap(['BTC', 'ETH'], [fulfilled(btc), fulfilled(null)]);
    expect(map.get('BTC')).toEqual(btc);
    expect(map.get('ETH')).toBeNull();
    expect(formatAlertConfig(map.get('BTC') ?? null)).toBe('Alert ≥ 80');
    expect(formatAlertConfig(map.get('ETH') ?? null)).toBe('No alert');
  });

  it('maps a rejected fetch to null (table does not crash)', () => {
    const map = buildAlertConfigMap(['BTC'], [rejected(new Error('boom'))]);
    expect(map.get('BTC')).toBeNull();
    expect(formatAlertConfig(map.get('BTC') ?? null)).toBe('No alert');
  });

  it('handles empty input', () => {
    const map = buildAlertConfigMap([], []);
    expect(map.size).toBe(0);
  });

  it('missing result for a symbol maps to null', () => {
    const map = buildAlertConfigMap(
      ['BTC', 'ETH'],
      [fulfilled(makeAlertConfig({ symbol: 'BTC' }))],
    );
    expect(map.get('ETH')).toBeNull();
  });
});
