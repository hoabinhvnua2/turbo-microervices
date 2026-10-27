import Link from 'next/link';
import { Button, Card } from '@repo/ui';
import type { UserDto } from '@repo/contracts';
import { api } from '@/lib/api';
import { deleteUser } from './users/actions';
import { CreateUserForm } from './users/create-user-form';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  let users: UserDto[] = [];
  let error: string | null = null;
  try {
    users = await api.listUsers();
  } catch (e) {
    error = e instanceof Error ? e.message : 'Cannot reach API gateway';
  }

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      <header>
        <h1 style={{ marginBottom: 4 }}>Turbo Microservices</h1>
        <p style={{ marginTop: 0, color: '#6b7280' }}>
          web → api-gateway (HTTP) → user-service (TCP) → notification-service (Redis events)
        </p>
        <Link
          href="/radar"
          style={{
            display: 'inline-block',
            marginTop: 8,
            padding: '8px 18px',
            borderRadius: 6,
            background: '#00F0FF22',
            color: '#00F0FF',
            fontWeight: 600,
            fontSize: 14,
            textDecoration: 'none',
            border: '1px solid #00F0FF44',
          }}
        >
          ⚡ Pump Radar Dashboard →
        </Link>
      </header>

      <Card title="Create user">
        <CreateUserForm />
      </Card>

      <Card title={`Users (${users.length})`}>
        {error ? (
          <p style={{ color: '#dc2626' }}>
            {error}. Is the gateway running on {process.env.GATEWAY_URL ?? 'http://localhost:4000'}?
          </p>
        ) : users.length === 0 ? (
          <p style={{ color: '#6b7280' }}>No users yet.</p>
        ) : (
          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {users.map((u) => (
              <li
                key={u.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                  padding: '10px 0',
                  borderTop: '1px solid #f3f4f6',
                }}
              >
                <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                  <strong>{u.name}</strong>{' '}
                  <span style={{ color: '#6b7280' }}>{u.email}</span>
                </span>
                <form action={deleteUser.bind(null, u.id)}>
                  <Button variant="danger" type="submit">
                    Delete
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
