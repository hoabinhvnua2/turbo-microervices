import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Card } from './card';

describe('Card', () => {
  it('renders children', () => {
    render(<Card>Nội dung</Card>);
    expect(screen.getByText('Nội dung')).toBeInTheDocument();
  });

  it('render title như heading khi có', () => {
    render(<Card title="Tiêu đề">body</Card>);
    expect(screen.getByRole('heading', { name: 'Tiêu đề' })).toBeInTheDocument();
  });

  it('không render heading khi thiếu title', () => {
    render(<Card>chỉ body</Card>);
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });
});
