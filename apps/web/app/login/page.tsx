import { redirect } from 'next/navigation';
import { getSession } from '@/lib/session';
import { LoginForm } from './login-form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pump Radar — Sign in' };

const teal = '#00F0FF';
const bg = '#0d0f14';
const muted = '#6b7280';

export default async function LoginPage() {
  // Already signed in → straight to the app.
  if (await getSession()) redirect('/radar/watchlist');

  return (
    <div
      style={{
        background: bg,
        minHeight: '100vh',
        color: '#e2e8f0',
        fontFamily: 'system-ui, sans-serif',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px 16px',
      }}
    >
      <div style={{ textAlign: 'center', marginBottom: 24 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: teal }}>⚡ Pump Radar</h1>
        <p style={{ margin: '4px 0 0', fontSize: 13, color: muted }}>
          Sign in to manage your watchlist
        </p>
      </div>
      <LoginForm />
    </div>
  );
}
