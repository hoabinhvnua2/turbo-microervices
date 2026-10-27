import type { ScoreDto } from '@repo/contracts';
import Link from 'next/link';
import { api } from '@/lib/api';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pump Radar — Universe' };

const teal = '#00F0FF';
const green = '#2EBD85';
const red = '#F6465D';
const bg = '#0d0f14';
const surface = '#161b27';
const border = '#1e2535';
const muted = '#6b7280';

function ScoreBar({ value }: { value: number }) {
  const color = value >= 75 ? red : value >= 60 ? '#f59e0b' : teal;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div
        style={{
          width: 120,
          height: 6,
          background: border,
          borderRadius: 3,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${Math.min(value, 100)}%`,
            height: '100%',
            background: color,
            borderRadius: 3,
            transition: 'width 0.3s',
          }}
        />
      </div>
      <span style={{ fontSize: 13, fontWeight: 600, color, minWidth: 32 }}>
        {value.toFixed(1)}
      </span>
    </div>
  );
}

function Badge({ label, color }: { label: string; color: string }) {
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '2px 8px',
        borderRadius: 4,
        fontSize: 11,
        fontWeight: 600,
        background: color + '22',
        color,
        border: `1px solid ${color}44`,
      }}
    >
      {label}
    </span>
  );
}

function confidenceBadge(c: string) {
  return c === 'high'
    ? <Badge label="HIGH" color={green} />
    : <Badge label="LOW" color={muted} />;
}

export default async function RadarPage() {
  let scores: ScoreDto[] = [];
  let error: string | null = null;
  let precision: { precision10: number; totalSignals: number; hits: number } | null = null;

  try {
    [scores, precision] = await Promise.all([api.listScores(100), api.getPrecision()]);
  } catch (e) {
    error = e instanceof Error ? e.message : 'Cannot reach API';
    try { scores = await api.listScores(100); } catch { /* ignore */ }
  }

  return (
    <div style={{ background: bg, minHeight: '100vh', color: '#e2e8f0', fontFamily: 'system-ui, sans-serif' }}>
      {/* Header */}
      <div style={{ background: surface, borderBottom: `1px solid ${border}`, padding: '16px 24px' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto', display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: teal }}>
              ⚡ Pump Radar
            </h1>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: muted }}>
              Top-100 altcoins scored by pump probability
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
            <Link href="/radar" style={{ padding: '6px 14px', borderRadius: 6, background: teal + '22', color: teal, fontSize: 13, textDecoration: 'none', border: `1px solid ${teal}44` }}>
              Universe
            </Link>
            <Link href="/radar/signals" style={{ padding: '6px 14px', borderRadius: 6, background: surface, color: muted, fontSize: 13, textDecoration: 'none', border: `1px solid ${border}` }}>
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
              { label: 'Precision@10', value: `${(precision.precision10 * 100).toFixed(1)}%`, color: precision.precision10 >= 0.5 ? green : muted },
              { label: 'Total Signals', value: precision.totalSignals, color: teal },
              { label: 'Hits', value: precision.hits, color: green },
            ].map((stat) => (
              <div key={stat.label} style={{ background: surface, border: `1px solid ${border}`, borderRadius: 8, padding: '12px 20px', minWidth: 120 }}>
                <div style={{ fontSize: 11, color: muted, marginBottom: 4 }}>{stat.label}</div>
                <div style={{ fontSize: 22, fontWeight: 700, color: stat.color }}>{stat.value}</div>
              </div>
            ))}
          </div>
        )}

        {error && (
          <div style={{ background: red + '18', border: `1px solid ${red}44`, borderRadius: 8, padding: '12px 16px', marginBottom: 16, color: red, fontSize: 13 }}>
            {error} — Is pump-radar running on http://localhost:4002?
          </div>
        )}

        {/* Universe table */}
        <div style={{ background: surface, border: `1px solid ${border}`, borderRadius: 8, overflow: 'hidden' }}>
          <div style={{ padding: '14px 20px', borderBottom: `1px solid ${border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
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
                    {['#', 'Symbol', 'PumpScore', 'Tech', 'Deriv', 'Regime', 'Confidence', 'Date'].map((h) => (
                      <th key={h} style={{ padding: '10px 16px', textAlign: 'left', color: muted, fontWeight: 500, whiteSpace: 'nowrap' }}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {scores.map((s) => (
                    <tr
                      key={s.symbol}
                      style={{ borderBottom: `1px solid ${border}22`, transition: 'background 0.15s' }}
                      onMouseEnter={(e) => ((e.currentTarget as HTMLTableRowElement).style.background = border)}
                      onMouseLeave={(e) => ((e.currentTarget as HTMLTableRowElement).style.background = '')}
                    >
                      <td style={{ padding: '10px 16px', color: muted, width: 40 }}>{s.rank}</td>
                      <td style={{ padding: '10px 16px', fontWeight: 600, color: teal }}>
                        <Link href={`/radar/${encodeURIComponent(s.symbol)}`} style={{ color: teal, textDecoration: 'none' }}>
                          {s.symbol}
                        </Link>
                      </td>
                      <td style={{ padding: '10px 16px' }}><ScoreBar value={s.pumpScore} /></td>
                      <td style={{ padding: '10px 16px', color: '#a0aec0' }}>{s.technicalScore?.toFixed(0) ?? '—'}</td>
                      <td style={{ padding: '10px 16px', color: '#a0aec0' }}>{s.derivativesScore?.toFixed(0) ?? '—'}</td>
                      <td style={{ padding: '10px 16px', color: s.regimeFactor >= 0.8 ? green : red }}>
                        {s.regimeFactor?.toFixed(2) ?? '—'}
                      </td>
                      <td style={{ padding: '10px 16px' }}>{confidenceBadge(s.confidence)}</td>
                      <td style={{ padding: '10px 16px', color: muted, whiteSpace: 'nowrap' }}>{s.date}</td>
                    </tr>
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
