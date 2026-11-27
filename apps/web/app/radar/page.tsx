import Link from 'next/link';
import { api } from '@/lib/api';
import { ScoreRow } from './score-row';
import { resolveRadarData } from './page-data';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pump Radar — Universe' };

const teal = '#00F0FF';
const green = '#2EBD85';
const red = '#F6465D';
const bg = '#0d0f14';
const surface = '#161b27';
const border = '#1e2535';
const muted = '#6b7280';

export default async function RadarPage() {
  // Fetch independently: a precision failure must not blank the universe table,
  // and a scores failure must not be masked by precision. Only scores failing
  // surfaces the error banner; precision failing just hides the stats strip.
  const [scoresResult, precisionResult] = await Promise.allSettled([
    api.listScores(100),
    api.getPrecision(),
  ]);
  const { scores, precision, error } = resolveRadarData(scoresResult, precisionResult);

  return (
    <div
      style={{
        background: bg,
        minHeight: '100vh',
        color: '#e2e8f0',
        fontFamily: 'system-ui, sans-serif',
      }}
    >
      {/* Header */}
      <div
        style={{ background: surface, borderBottom: `1px solid ${border}`, padding: '16px 24px' }}
      >
        <div
          style={{
            maxWidth: 1200,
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
              Top-100 altcoins scored by pump probability
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
            <Link
              href="/radar"
              style={{
                padding: '6px 14px',
                borderRadius: 6,
                background: teal + '22',
                color: teal,
                fontSize: 13,
                textDecoration: 'none',
                border: `1px solid ${teal}44`,
              }}
            >
              Universe
            </Link>
            <Link
              href="/radar/signals"
              style={{
                padding: '6px 14px',
                borderRadius: 6,
                background: surface,
                color: muted,
                fontSize: 13,
                textDecoration: 'none',
                border: `1px solid ${border}`,
              }}
            >
              Signals
            </Link>
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 1200, margin: '24px auto', padding: '0 16px' }}>
        {/* Precision stats */}
        {precision && (
          <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
            {[
              {
                label: 'Precision@10',
                value: `${(precision.precision10 * 100).toFixed(1)}%`,
                color: precision.precision10 >= 0.5 ? green : muted,
              },
              { label: 'Total Signals', value: precision.totalSignals, color: teal },
              { label: 'Hits', value: precision.hits, color: green },
            ].map((stat) => (
              <div
                key={stat.label}
                style={{
                  background: surface,
                  border: `1px solid ${border}`,
                  borderRadius: 8,
                  padding: '12px 20px',
                  minWidth: 120,
                }}
              >
                <div style={{ fontSize: 11, color: muted, marginBottom: 4 }}>{stat.label}</div>
                <div style={{ fontSize: 22, fontWeight: 700, color: stat.color }}>{stat.value}</div>
              </div>
            ))}
          </div>
        )}

        {error && (
          <div
            style={{
              background: red + '18',
              border: `1px solid ${red}44`,
              borderRadius: 8,
              padding: '12px 16px',
              marginBottom: 16,
              color: red,
              fontSize: 13,
            }}
          >
            {error} — Is pump-radar running on http://localhost:4002?
          </div>
        )}

        {/* Universe table */}
        <div
          style={{
            background: surface,
            border: `1px solid ${border}`,
            borderRadius: 8,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              padding: '14px 20px',
              borderBottom: `1px solid ${border}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span style={{ fontWeight: 600, fontSize: 14 }}>Universe — {scores.length} coins</span>
            <span style={{ fontSize: 11, color: muted }}>Updated: {new Date().toUTCString()}</span>
          </div>

          {scores.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', color: muted }}>
              No scores yet — run the daily pipeline first.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ borderBottom: `1px solid ${border}` }}>
                    {[
                      '#',
                      'Symbol',
                      'PumpScore',
                      'Tech',
                      'Deriv',
                      'Regime',
                      'Confidence',
                      'Date',
                    ].map((h) => (
                      <th
                        key={h}
                        style={{
                          padding: '10px 16px',
                          textAlign: 'left',
                          color: muted,
                          fontWeight: 500,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {scores.map((s) => (
                    <ScoreRow key={s.symbol} score={s} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
