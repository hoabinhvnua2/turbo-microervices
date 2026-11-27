import Link from 'next/link';
import { api } from '@/lib/api';
import {
  formatPrecision,
  formatLift,
  liftColor,
  formatDriftPct,
  driftColor,
  driftLabel,
  topDriftItems,
  type PrecisionWindow,
  type FeatureDriftItem,
} from './helpers';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pump Radar — Monitor' };

const teal = '#00F0FF';
const green = '#2EBD85';
const red = '#F6465D';
const bg = '#0d0f14';
const surface = '#161b27';
const border = '#1e2535';
const muted = '#6b7280';

function PrecisionRow({ w }: { w: PrecisionWindow }) {
  const color = liftColor(w.lift);
  return (
    <tr style={{ borderBottom: `1px solid ${border}22` }}>
      <td style={{ padding: '10px 16px', fontWeight: 600, color: teal }}>{w.label}</td>
      <td style={{ padding: '10px 16px', color: muted }}>{w.total}</td>
      <td style={{ padding: '10px 16px', color: green }}>{w.hits}</td>
      <td style={{ padding: '10px 16px', fontWeight: 600, color }}>
        {formatPrecision(w.precision)}
      </td>
      <td style={{ padding: '10px 16px', color }}>{formatLift(w.lift)}</td>
    </tr>
  );
}

function DriftRow({ item }: { item: FeatureDriftItem }) {
  const color = driftColor(item.driftPct);
  const label = driftLabel(item.driftPct);
  return (
    <tr style={{ borderBottom: `1px solid ${border}22` }}>
      <td style={{ padding: '10px 16px', fontWeight: 500, color: '#e2e8f0' }}>{item.feature}</td>
      <td style={{ padding: '10px 16px', color: muted, fontSize: 13 }}>
        {item.prevMean.toFixed(4)}
      </td>
      <td style={{ padding: '10px 16px', color: muted, fontSize: 13 }}>
        {item.currentMean.toFixed(4)}
      </td>
      <td style={{ padding: '10px 16px', color, fontWeight: 600 }}>
        {formatDriftPct(item.driftPct)}
      </td>
      <td style={{ padding: '10px 16px' }}>
        <span
          style={{
            display: 'inline-block',
            padding: '2px 8px',
            borderRadius: 4,
            fontSize: 11,
            fontWeight: 700,
            background: color + '22',
            color,
            border: `1px solid ${color}44`,
          }}
        >
          {label}
        </span>
      </td>
    </tr>
  );
}

export default async function MonitorPage() {
  let metrics: Awaited<ReturnType<typeof api.getMonitorMetrics>> | null = null;
  let health: Awaited<ReturnType<typeof api.getCollectorHealth>> = [];
  let error: string | null = null;

  try {
    [metrics, health] = await Promise.all([
      api.getMonitorMetrics(14),
      api.getCollectorHealth(7, 60),
    ]);
  } catch (e) {
    error = e instanceof Error ? e.message : 'Cannot reach API';
  }

  const driftItems = metrics ? topDriftItems(metrics.featureDrift, 15) : [];

  return (
    <div
      style={{
        background: bg,
        minHeight: '100vh',
        color: '#e2e8f0',
        fontFamily: 'system-ui, sans-serif',
      }}
    >
      {/* Nav */}
      <div
        style={{ background: surface, borderBottom: `1px solid ${border}`, padding: '16px 24px' }}
      >
        <div
          style={{
            maxWidth: 1100,
            margin: '0 auto',
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: teal }}>⚡ Pump Radar</h1>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: muted }}>
              Monitoring — Precision / Drift / Health
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
            {[
              { href: '/radar', label: 'Universe' },
              { href: '/radar/signals', label: 'Signals' },
              { href: '/radar/watchlist', label: 'Watchlist' },
              { href: '/radar/monitor', label: 'Monitor', active: true },
            ].map(({ href, label, active }) => (
              <Link
                key={href}
                href={href}
                style={{
                  padding: '6px 14px',
                  borderRadius: 6,
                  fontSize: 13,
                  textDecoration: 'none',
                  background: active ? teal + '22' : surface,
                  color: active ? teal : muted,
                  border: `1px solid ${active ? teal + '44' : border}`,
                }}
              >
                {label}
              </Link>
            ))}
          </div>
        </div>
      </div>

      <div
        style={{
          maxWidth: 1100,
          margin: '24px auto',
          padding: '0 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
        }}
      >
        {error && (
          <div
            style={{
              background: red + '18',
              border: `1px solid ${red}44`,
              borderRadius: 8,
              padding: '12px 16px',
              color: red,
              fontSize: 13,
            }}
          >
            {error}
          </div>
        )}

        {/* Collector health strip */}
        {health.length > 0 && (
          <div
            style={{
              background: surface,
              border: `1px solid ${border}`,
              borderRadius: 8,
              padding: '14px 20px',
            }}
          >
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>
              Collector Health — last 7 days
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {health.map((h) => (
                <div
                  key={h.date}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 6,
                    fontSize: 12,
                    fontWeight: 600,
                    background: h.isHealthy ? green + '22' : red + '22',
                    color: h.isHealthy ? green : red,
                    border: `1px solid ${h.isHealthy ? green : red}44`,
                  }}
                >
                  {h.date.slice(5)} — {h.foundSymbols}/{h.expectedSymbols}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Precision windows */}
        <div
          style={{
            background: surface,
            border: `1px solid ${border}`,
            borderRadius: 8,
            overflow: 'hidden',
          }}
        >
          <div style={{ padding: '14px 20px', borderBottom: `1px solid ${border}` }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>Rolling Precision & Lift</span>
            <span style={{ marginLeft: 8, fontSize: 11, color: muted }}>(base rate 7.75%)</span>
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${border}` }}>
                {['Window', 'Signals', 'Hits', 'Precision', 'Lift'].map((h) => (
                  <th
                    key={h}
                    style={{
                      padding: '10px 16px',
                      textAlign: 'left',
                      color: muted,
                      fontWeight: 500,
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {metrics?.windows.map((w) => <PrecisionRow key={w.label} w={w} />) ?? (
                <tr>
                  <td
                    colSpan={5}
                    style={{ padding: '24px 16px', color: muted, textAlign: 'center' }}
                  >
                    No data
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Feature drift */}
        <div
          style={{
            background: surface,
            border: `1px solid ${border}`,
            borderRadius: 8,
            overflow: 'hidden',
          }}
        >
          <div style={{ padding: '14px 20px', borderBottom: `1px solid ${border}` }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>Feature Drift (14d vs prior 14d)</span>
          </div>
          {driftItems.length === 0 ? (
            <div style={{ padding: '24px 16px', color: muted, textAlign: 'center' }}>
              No drift data — pipeline needs at least 28 days of history.
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${border}` }}>
                  {['Feature', 'Prev Mean', 'Cur Mean', 'Drift', 'Severity'].map((h) => (
                    <th
                      key={h}
                      style={{
                        padding: '10px 16px',
                        textAlign: 'left',
                        color: muted,
                        fontWeight: 500,
                      }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {driftItems.map((item) => (
                  <DriftRow key={item.feature} item={item} />
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
