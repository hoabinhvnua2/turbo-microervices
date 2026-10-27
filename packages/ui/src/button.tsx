import type { ButtonHTMLAttributes, CSSProperties } from 'react';

type Variant = 'primary' | 'secondary' | 'danger';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
}

const styles: Record<Variant, CSSProperties> = {
  primary: { background: '#111827', color: '#fff' },
  secondary: { background: '#e5e7eb', color: '#111827' },
  danger: { background: '#dc2626', color: '#fff' },
};

export function Button({ variant = 'primary', style, ...props }: ButtonProps) {
  return (
    <button
      {...props}
      style={{
        border: 0,
        borderRadius: 8,
        padding: '8px 14px',
        fontWeight: 600,
        cursor: 'pointer',
        ...styles[variant],
        ...style,
      }}
    />
  );
}
