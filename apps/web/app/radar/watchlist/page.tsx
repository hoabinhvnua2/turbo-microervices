import Link from 'next/link';
import type { WatchlistItemDto } from '@repo/contracts';
import { api } from '@/lib/api';
import { formatWatchlistItem, formatAlertConfig, sortWatchlist } from './helpers';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pump Radar — Watchlist' };

const teal = '#00F0FF';
const green = '#2EBD85';
const red = '#F6465D';
const bg = '#0d0f14';
const surface = '#161b27';
const border = '#1e2535';
const muted = '#6b7280';

// Demo userId — in production, replace with session-based auth
const DEMO_USER_ID = process.env.DEMO_USER_ID ?? '00000000-0000-0000-0000-000000000001';

interface WatchlistRowProps {
  item: WatchlistItemDto;
  alertLabel: string;
}

function WatchlistRow({ item, alertLabel }: WatchlistRowProps) {
  const { symbol, addedDate } = formatWatchlistItem(item);
  return (
    <tr style={{ borderBottom: `1px solid ${border}22` }}>
      <td style={{ padding: '12px 16px', fontWeight: 600, color: teal }}>
        <Link href={`/radar/${encodeURIComponent(symbol)}`} style={{ color: teal, textDecoration: 'none' }}>
          {symbol}
        </Link>
      </td>
      <td style={{ padding: '12px 16px', color: muted, fontSize: 13 }}>{addedDate}</td>
      <td style={{ padding: '12px 16px', fontSize: 13, color: alertLabel.startsWith('Alert ≥') ? green : muted }}>
        {alertLabel}
      </td>
    </tr>
  );
}

export default async function WatchlistPage() {
  let items: WatchlistItemDto[] = [];
  let error: string | null = null;

  try {
    items = await api.listWatchlist(DEMO_USER_ID);
  } catch (e) {
    error = e instanceof Error ? e.message : 'Cannot reach API';
  }

  const sorted = sortWatchlist(items);

  return (
    <div style={{ background: bg, minHeight: '100vh', color: '#e2e8f0', fontFamily: 'system-ui, sans-serif' }}>
      {/* Header */}
      <div style={{ background: surface, borderBottom: `1px solid ${border}`, padding: '16px 24px' }}>
        <div style={{ maxWidth: 900, margin: '0 auto', display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: teal }}>⚡ Pump Radar</h1>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: muted }}>Watchlist & Alerts</p>
          </div>
          <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
            <Link href="/radar" style={{ padding: '6px 14px', borderRadius: 6, background: surface, color: muted, fontSize: 13, textDecoration: 'none', border: `1px solid ${border}` }}>
              Universe
            </Link>
            <Link href="/radar/signals" style={{ padding: '6px 14px', borderRadius: 6, background: surface, color: muted, fontSize: 13, textDecoration: 'none', border: `1px solid ${border}` }}>
              Signals
            </Link>
            <Link href="/radar/watchlist" style={{ padding: '6px 14px', borderRadius: 6, background: teal + '22', color: teal, fontSize: 13, textDecoration: 'none', border: `1px solid ${teal}44` }}>
              Watchlist
            </Link>
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 900, margin: '24px auto', padding: '0 16px' }}>
        {error && (
          <div style={{ background: red + '18', border: `1px solid ${red}44`, borderRadius: 8, padding: '12px 16px', marginBottom: 16, color: red, fontSize: 13 }}>
            {error} — Is the API running?
          </div>
        )}

        <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden' }}>
          <div style={{ padding: '14px 20px', borderBottom: `1px solid ${border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>Watchlist — {sorted.length} coins</span>
            <span style={{ fontSize: 11, color: muted }}>User: {DEMO_USER_ID.slice(0, 8)}…</span>
          </div>

          {sorted.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', color: muted }}>
              No coins in watchlist yet. Add via{' '}
              <code style={{ background: border, padding: '2px 6px', borderRadius: 4 }}>
                POST /api/users/{'{userId}'}/watchlist
              </code>
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${border}` }}>
                  {['Symbol', 'Added', 'Alert'].map((h) => (
                    <th key={h} style={{ padding: '10px 16px', textAlign: 'left', color: muted, fontWeight: 500 }}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sorted.map((item) => (
                  <WatchlistRow
                    key={item.id}
                    item={item}
                    alertLabel={formatAlertConfig(null)}
                  />
                ))}
              </tbody>
            </table>
          )}
        </div>

        <p style={{ marginTop: 16, fontSize: 12, color: muted }}>
          Manage via REST API: <code style={{ background: border, padding: '2px 6px', borderRadius: 4 }}>
            GET/POST/DELETE /api/users/{'{userId}'}/watchlist
          </code>
          {' · '}
          <code style={{ background: border, padding: '2px 6px', borderRadius: 4 }}>
            GET/PUT /api/users/{'{userId}'}/watchlist/{'{symbol}'}/alert-config
          </code>
        </p>
      </div>
    </div>
  );
}
