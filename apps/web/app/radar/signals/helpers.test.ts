import { describe, it, expect } from 'vitest';
import type { SignalDto } from '@repo/contracts';
import { fmtPct, fmtScore, severityColor, outcomeColor, signalStats } from './helpers';

function sig(overrides: Partial<SignalDto>): SignalDto {
  return {
    id: 'id',
    symbol: 'BTC',
    firedAt: '2026-10-01T00:00:00Z',
    pumpScore: 80,
    severity: 'high',
    reason: 'r',
    status: 'open',
    ...overrides,
  };
}

describe('fmtPct', () => {
  it('formats a 0..1 ratio as percent', () => {
    expect(fmtPct(0.5)).toBe('50.0%');
    expect(fmtPct(0.1234)).toBe('12.3%');
    expect(fmtPct(-0.05)).toBe('-5.0%');
  });

  it('returns — for null/undefined/NaN/Infinity', () => {
    expect(fmtPct(null)).toBe('—');
    expect(fmtPct(undefined)).toBe('—');
    expect(fmtPct(NaN)).toBe('—');
    expect(fmtPct(Infinity)).toBe('—');
  });
});

describe('fmtScore', () => {
  it('formats finite scores to 1 decimal', () => {
    expect(fmtScore(80)).toBe('80.0');
    expect(fmtScore(75.456)).toBe('75.5');
  });

  it('returns — for null/undefined/NaN', () => {
    expect(fmtScore(null)).toBe('—');
    expect(fmtScore(undefined)).toBe('—');
    expect(fmtScore(NaN)).toBe('—');
  });
});

describe('severityColor', () => {
  it('maps severities to colors', () => {
    expect(severityColor('high')).toBe('#F6465D');
    expect(severityColor('medium')).toBe('#f59e0b');
    expect(severityColor('low')).toBe('#00F0FF');
  });
});

describe('outcomeColor', () => {
  it('maps outcomes to colors', () => {
    expect(outcomeColor('hit')).toBe('#2EBD85');
    expect(outcomeColor('miss')).toBe('#F6465D');
    expect(outcomeColor(null)).toBe('#6b7280');
    expect(outcomeColor(undefined)).toBe('#6b7280');
  });
});

describe('signalStats', () => {
  it('computes open/hits/evaluated/winRate (happy path)', () => {
    const signals = [
      sig({ id: '1', status: 'open' }),
      sig({ id: '2', status: 'played_out', outcome: 'hit' }),
      sig({ id: '3', status: 'played_out', outcome: 'miss' }),
      sig({ id: '4', status: 'played_out', outcome: 'hit' }),
    ];
    const stats = signalStats(signals);
    expect(stats.open).toBe(1);
    expect(stats.hits).toBe(2);
    expect(stats.evaluated).toBe(3);
    expect(stats.winRate).toBeCloseTo(2 / 3);
    expect(fmtPct(stats.winRate)).toBe('66.7%');
  });

  it('winRate is null when nothing evaluated (no NaN%)', () => {
    const signals = [sig({ id: '1', status: 'open' }), sig({ id: '2', status: 'open' })];
    const stats = signalStats(signals);
    expect(stats.evaluated).toBe(0);
    expect(stats.winRate).toBeNull();
    expect(fmtPct(stats.winRate)).toBe('—');
  });

  it('handles empty list', () => {
    const stats = signalStats([]);
    expect(stats).toEqual({ open: 0, hits: 0, evaluated: 0, winRate: null });
  });
});
