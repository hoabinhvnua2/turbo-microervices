import { describe, it, expect } from 'vitest';
import {
  scoreColor,
  regimeLabel,
  formatFeatureName,
  contributionColor,
  reasonBarPct,
} from './helpers';

describe('scoreColor', () => {
  it('returns red for high scores (≥75)', () => {
    expect(scoreColor(75)).toBe('#F6465D');
    expect(scoreColor(100)).toBe('#F6465D');
  });

  it('returns amber for medium-high scores (60–74)', () => {
    expect(scoreColor(60)).toBe('#f59e0b');
    expect(scoreColor(74)).toBe('#f59e0b');
  });

  it('returns teal for mid scores (40–59)', () => {
    expect(scoreColor(40)).toBe('#00F0FF');
    expect(scoreColor(59)).toBe('#00F0FF');
  });

  it('returns muted for low scores (<40)', () => {
    expect(scoreColor(0)).toBe('#6b7280');
    expect(scoreColor(39)).toBe('#6b7280');
  });
});

describe('regimeLabel', () => {
  it('returns Risk-On when factor ≥ 0.8', () => {
    expect(regimeLabel(1.0)).toBe('Risk-On');
    expect(regimeLabel(0.8)).toBe('Risk-On');
  });

  it('returns Risk-Off when factor < 0.8', () => {
    expect(regimeLabel(0.3)).toBe('Risk-Off');
    expect(regimeLabel(0.79)).toBe('Risk-Off');
  });
});

describe('formatFeatureName', () => {
  it('splits camelCase into words', () => {
    expect(formatFeatureName('rsVsBtc')).toBe('Rs Vs Btc');
    expect(formatFeatureName('volSurge')).toBe('Vol Surge');
    expect(formatFeatureName('breakoutDist')).toBe('Breakout Dist');
  });

  it('handles single-word names', () => {
    expect(formatFeatureName('funding')).toBe('Funding');
  });
});

describe('contributionColor', () => {
  it('returns green for high contributions (≥0.15)', () => {
    expect(contributionColor(0.15)).toBe('#2EBD85');
    expect(contributionColor(0.5)).toBe('#2EBD85');
  });

  it('returns teal for medium contributions (0.05–0.14)', () => {
    expect(contributionColor(0.05)).toBe('#00F0FF');
    expect(contributionColor(0.14)).toBe('#00F0FF');
  });

  it('returns muted for low contributions (<0.05)', () => {
    expect(contributionColor(0)).toBe('#6b7280');
    expect(contributionColor(0.04)).toBe('#6b7280');
  });
});

describe('reasonBarPct', () => {
  it('maps normalizedValue 0..1 to 0..100', () => {
    expect(reasonBarPct(0)).toBe(0);
    expect(reasonBarPct(0.5)).toBe(50);
    expect(reasonBarPct(1)).toBe(100);
    expect(reasonBarPct(0.823)).toBeCloseTo(82.3);
  });

  it('clamps out-of-range values to [0, 100]', () => {
    expect(reasonBarPct(1.5)).toBe(100);
    expect(reasonBarPct(-0.3)).toBe(0);
  });

  it('returns 0 for null/undefined/NaN/Infinity (no NaN% width)', () => {
    expect(reasonBarPct(null)).toBe(0);
    expect(reasonBarPct(undefined)).toBe(0);
    expect(reasonBarPct(NaN)).toBe(0);
    expect(reasonBarPct(Infinity)).toBe(0);
  });
});
