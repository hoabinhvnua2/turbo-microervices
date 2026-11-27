import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { RadarChart } from './radar-chart';
import { SCORE_GROUPS } from './helpers';

const defaultScores = {
  technical: 70,
  derivatives: 55,
  onchain: 40,
  narrative: 60,
  fundamental: 30,
};

describe('RadarChart', () => {
  it('renders an svg with the correct aria label', () => {
    render(<RadarChart scores={defaultScores} />);
    expect(screen.getByRole('img', { name: /radar chart/i })).toBeInTheDocument();
  });

  it('renders a label for each of the 5 score groups', () => {
    render(<RadarChart scores={defaultScores} />);
    const labels = ['Technical', 'Derivatives', 'On-chain', 'Narrative', 'Fundamental'];
    for (const label of labels) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it('renders the numeric value for each group', () => {
    render(<RadarChart scores={defaultScores} />);
    expect(screen.getByText('70')).toBeInTheDocument();
    expect(screen.getByText('55')).toBeInTheDocument();
    expect(screen.getByText('40')).toBeInTheDocument();
    expect(screen.getByText('60')).toBeInTheDocument();
    expect(screen.getByText('30')).toBeInTheDocument();
  });

  it('clamps values over 100 to 100', () => {
    const overScores = {
      technical: 120,
      derivatives: 200,
      onchain: 50,
      narrative: 50,
      fundamental: 50,
    };
    const { container } = render(<RadarChart scores={overScores} />);
    // Both technical and derivatives should show 100 (clamped)
    const texts = container.querySelectorAll('text');
    const values = Array.from(texts).map((t) => t.textContent);
    expect(values.filter((v) => v === '100').length).toBe(2);
  });

  it('handles all-zero scores without crashing', () => {
    const zeros = { technical: 0, derivatives: 0, onchain: 0, narrative: 0, fundamental: 0 };
    const { container } = render(<RadarChart scores={zeros} />);
    expect(container.querySelector('svg')).toBeInTheDocument();
    // Data polygon should still be present
    expect(container.querySelector('polygon')).toBeInTheDocument();
  });

  it('renders the correct number of axes (5)', () => {
    const { container } = render(<RadarChart scores={defaultScores} />);
    // 5 axis lines from center to each vertex
    const lines = container.querySelectorAll('line');
    expect(lines.length).toBe(SCORE_GROUPS.length);
  });

  it('renders the correct number of data dots (5)', () => {
    const { container } = render(<RadarChart scores={defaultScores} />);
    const circles = container.querySelectorAll('circle');
    expect(circles.length).toBe(SCORE_GROUPS.length);
  });
});
