import { describe, it, expect } from 'vitest';
import {
  formatPrecision,
  formatLift,
  liftColor,
  formatDriftPct,
  driftColor,
  driftLabel,
  topDriftItems,
} from './helpers';

const makeDrift = (feature: string, driftPct: number) => ({
  feature,
  currentMean: 1,
  prevMean: 1,
  meanShift: 0,
  driftPct,
});

describe('formatPrecision', () => {
  it('formats 0.461 as "46.1%"', () => expect(formatPrecision(0.461)).toBe('46.1%'));
  it('formats 0 as "0.0%"',      () => expect(formatPrecision(0)).toBe('0.0%'));
  it('formats 1 as "100.0%"',    () => expect(formatPrecision(1)).toBe('100.0%'));
});

describe('formatLift', () => {
  it('formats 5.95 as "5.95×"',  () => expect(formatLift(5.95)).toBe('5.95×'));
  it('formats 0 as "0.00×"',     () => expect(formatLift(0)).toBe('0.00×'));
  it('formats 1.5 as "1.50×"',   () => expect(formatLift(1.5)).toBe('1.50×'));
});

describe('liftColor', () => {
  it('returns green for lift ≥ 2',              () => expect(liftColor(2)).toBe('#2EBD85'));
  it('returns green for lift > 2',              () => expect(liftColor(3)).toBe('#2EBD85'));
  it('returns yellow for 1 ≤ lift < 2',         () => expect(liftColor(1)).toBe('#f59e0b'));
  it('returns yellow for lift = 1.99',          () => expect(liftColor(1.99)).toBe('#f59e0b'));
  it('returns red for lift < 1',                () => expect(liftColor(0.5)).toBe('#F6465D'));
  it('returns red for lift = 0',                () => expect(liftColor(0)).toBe('#F6465D'));
});

describe('formatDriftPct', () => {
  it('formats 0.75 as "75.0%"',  () => expect(formatDriftPct(0.75)).toBe('75.0%'));
  it('formats 0 as "0.0%"',      () => expect(formatDriftPct(0)).toBe('0.0%'));
  it('formats 0.123 as "12.3%"', () => expect(formatDriftPct(0.123)).toBe('12.3%'));
});

describe('driftColor', () => {
  it('returns red for driftPct > 0.5',           () => expect(driftColor(0.51)).toBe('#F6465D'));
  it('returns yellow for 0.2 < driftPct ≤ 0.5', () => expect(driftColor(0.3)).toBe('#f59e0b'));
  it('returns muted for driftPct ≤ 0.2',         () => expect(driftColor(0.1)).toBe('#6b7280'));
  it('returns muted at exactly 0.2',             () => expect(driftColor(0.2)).toBe('#6b7280'));
});

describe('driftLabel', () => {
  it('returns "HIGH" for > 50%',  () => expect(driftLabel(0.6)).toBe('HIGH'));
  it('returns "MED" for > 20%',   () => expect(driftLabel(0.3)).toBe('MED'));
  it('returns "OK" for ≤ 20%',    () => expect(driftLabel(0.1)).toBe('OK'));
  it('returns "OK" at 0%',        () => expect(driftLabel(0)).toBe('OK'));
});

describe('topDriftItems', () => {
  it('returns top N by driftPct', () => {
    const items = [
      makeDrift('A', 0.1),
      makeDrift('B', 0.9),
      makeDrift('C', 0.5),
    ];
    const top2 = topDriftItems(items, 2);
    expect(top2).toHaveLength(2);
    expect(top2[0].feature).toBe('B');
    expect(top2[1].feature).toBe('C');
  });

  it('does not mutate original array', () => {
    const items = [makeDrift('A', 0.3), makeDrift('B', 0.7)];
    const orig = [...items];
    topDriftItems(items, 2);
    expect(items[0].feature).toBe(orig[0].feature);
  });

  it('returns all items when n > length', () => {
    const items = [makeDrift('A', 0.1), makeDrift('B', 0.9)];
    expect(topDriftItems(items, 100)).toHaveLength(2);
  });

  it('returns empty array for empty input', () => {
    expect(topDriftItems([], 5)).toEqual([]);
  });
});
