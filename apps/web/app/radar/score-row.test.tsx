import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { ScoreDto } from '@repo/contracts';
import { ScoreRow } from './score-row';

function makeScore(overrides: Partial<ScoreDto> = {}): ScoreDto {
  return {
    symbol: 'SOL',
    date: '2026-10-28',
    pumpScore: 82.3,
    onchainScore: 50,
    technicalScore: 70,
    narrativeScore: 50,
    derivativesScore: 61,
    fundamentalScore: 50,
    regimeFactor: 0.9,
    rank: 3,
    confidence: 'high',
    modelVersion: '1',
    reasons: [],
    ...overrides,
  };
}

function renderRow(score: ScoreDto) {
  return render(
    <table>
      <tbody>
        <ScoreRow score={score} />
      </tbody>
    </table>,
  );
}

describe('ScoreRow', () => {
  it('renders symbol, rank, scores and confidence badge', () => {
    renderRow(makeScore());
    expect(screen.getByText('SOL')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('82.3')).toBeInTheDocument(); // pumpScore in ScoreBar
    expect(screen.getByText('70')).toBeInTheDocument(); // technical
    expect(screen.getByText('61')).toBeInTheDocument(); // derivatives
    expect(screen.getByText('0.90')).toBeInTheDocument(); // regime
    expect(screen.getByText('HIGH')).toBeInTheDocument();
  });

  it('links to the coin detail page', () => {
    renderRow(makeScore({ symbol: 'ETH' }));
    const link = screen.getByRole('link', { name: 'ETH' });
    expect(link).toHaveAttribute('href', '/radar/ETH');
  });

  it('shows LOW badge when confidence is low', () => {
    renderRow(makeScore({ confidence: 'low' }));
    expect(screen.getByText('LOW')).toBeInTheDocument();
  });

  it('renders — for missing sub-scores', () => {
    renderRow(makeScore({ technicalScore: undefined as unknown as number }));
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('toggles background on mouse enter/leave (JS hover)', () => {
    renderRow(makeScore());
    const row = screen.getByText('SOL').closest('tr')!;
    expect(row.style.background).toBe('');
    fireEvent.mouseEnter(row);
    expect(row.style.background).not.toBe('');
    fireEvent.mouseLeave(row);
    expect(row.style.background).toBe('');
  });
});
