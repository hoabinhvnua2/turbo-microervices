import type { ReactNode } from 'react';

export interface CardProps {
  title?: ReactNode;
  children: ReactNode;
}

export function Card({ title, children }: CardProps) {
  return (
    <section
      style={{
        border: '1px solid #e5e7eb',
        borderRadius: 12,
        padding: 20,
        background: '#fff',
      }}
    >
      {title ? <h2 style={{ marginTop: 0, fontSize: 18 }}>{title}</h2> : null}
      {children}
    </section>
  );
}
