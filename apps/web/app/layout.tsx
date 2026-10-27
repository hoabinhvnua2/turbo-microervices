import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Turbo Microservices',
  description: 'Next.js + NestJS microservices monorepo',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
          background: '#f9fafb',
          color: '#111827',
        }}
      >
        <main style={{ maxWidth: 760, margin: '0 auto', padding: '40px 16px' }}>{children}</main>
      </body>
    </html>
  );
}
