import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Button } from './button';

describe('Button', () => {
  it('renders children', () => {
    render(<Button>Click me</Button>);
    expect(screen.getByRole('button', { name: 'Click me' })).toBeInTheDocument();
  });

  // jsdom getComputedStyle không trả shorthand `background` → assert trên inline style.
  it('mỗi variant đặt một background khác nhau', () => {
    const { rerender } = render(<Button>P</Button>);
    const primaryBg = screen.getByRole('button').style.background;
    rerender(<Button variant="danger">P</Button>);
    const dangerBg = screen.getByRole('button').style.background;
    rerender(<Button variant="secondary">P</Button>);
    const secondaryBg = screen.getByRole('button').style.background;

    expect(primaryBg).toBeTruthy();
    expect(dangerBg).toBeTruthy();
    expect(new Set([primaryBg, dangerBg, secondaryBg]).size).toBe(3); // cả 3 khác nhau
  });

  it('style prop override background (thắng variant)', () => {
    render(<Button style={{ background: 'rebeccapurple' }}>X</Button>);
    expect(screen.getByRole('button').style.background).toBe('rebeccapurple');
  });

  it('forward onClick + thuộc tính HTML (disabled)', () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Go</Button>);
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));
    expect(onClick).toHaveBeenCalledTimes(1);

    render(<Button disabled>Nope</Button>);
    expect(screen.getByRole('button', { name: 'Nope' })).toBeDisabled();
  });
});
