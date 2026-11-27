import type { SignalDto } from '@repo/contracts';
import Link from 'next/link';
import { api } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { fmtPct, fmtScore, severityColor, outcomeColor, signalStats } from './helpers';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Pump Radar — Signals' };

const teal = '#00F0FF';
const green = '#2EBD85';
const red = '#F6465D';
const bg = '#0d0f14';
const surface = '#161b27';
const border = '#1e2535';
const muted = '#6b7280';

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

export default async function SignalsPage() {
  let signals: SignalDto[] = [];
  let error: string | null = null;

  try {
    signals = await api.listSignals(50);
  } catch (e) {
    error = e instanceof Error ? e.message : 'Cannot reach API';
  }

  const { open, hits, evaluated, winRate } = signalStats(signals);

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
            maxWidth: 1000,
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
              Signal feed + outcome tracking
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
            <Link
              href="/radar"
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
              Universe
            </Link>
            <Link
              href="/radar/signals"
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
              Signals
            </Link>
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 1000, margin: '24px auto', padding: '0 16px' }}>
        {/* Stats */}
        <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
          {[
            { label: 'Open Signals', value: open, color: teal },
            { label: 'Evaluated', value: evaluated, color: muted },
            { label: 'Hits', value: hits, color: green },
            { label: 'Win Rate', value: fmtPct(winRate), color: green },
          ].map((stat) => (
            <div
              key={stat.label}
              style={{
                background: surface,
                border: `1px solid ${border}`,
                borderRadius: 8,
                padding: '12px 20px',
                minWidth: 100,
              }}
            >
              <div style={{ fontSize: 11, color: muted, marginBottom: 4 }}>{stat.label}</div>
              <div style={{ fontSize: 22, fontWeight: 700, color: stat.color }}>{stat.value}</div>
            </div>
          ))}
        </div>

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
            {error}
          </div>
        )}

        {/* Signal feed */}
        <div
          style={{
            background: surface,
            border: `1px solid ${border}`,
            borderRadius: 8,
            overflow: 'hidden',
          }}
        >
          <div style={{ padding: '14px 20px', borderBottom: `1px solid ${border}` }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>
              Signal Feed — last {signals.length}
            </span>
          </div>

          {signals.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', color: muted }}>
              No signals yet. They fire automatically when PumpScore ≥ 75 and confluence criteria
              met.
            </div>
          ) : (
            signals.map((sig) => (
              <div
                key={sig.id ?? sig.symbol + sig.firedAt}
                style={{
                  padding: '16px 20px',
                  borderBottom: `1px solid ${border}22`,
                  display: 'flex',
                  gap: 16,
                  alignItems: 'flex-start',
                  flexWrap: 'wrap',
                }}
              >
                {/* Left: symbol + badges */}
                <div style={{ minWidth: 120 }}>
                  <div style={{ fontWeight: 700, fontSize: 16, color: teal, marginBottom: 4 }}>
                    {sig.symbol}
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <Badge label={sig.severity.toUpperCase()} color={severityColor(sig.severity)} />
                    {sig.outcome && (
                      <Badge label={sig.outcome.toUpperCase()} color={outcomeColor(sig.outcome)} />
                    )}
                  </div>
                </div>

                {/* Center: score + reason */}
                <div style={{ flex: 1, minWidth: 200 }}>
                  <div style={{ fontSize: 13, color: '#a0aec0', marginBottom: 4 }}>
                    Score:{' '}
                    <span style={{ color: '#e2e8f0', fontWeight: 600 }}>
                      {fmtScore(sig.pumpScore)}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: muted }}>{sig.reason}</div>
                </div>

                {/* Right: dates + return */}
                <div style={{ textAlign: 'right', fontSize: 12, color: muted, minWidth: 140 }}>
                  <div>Fired: {formatDate(sig.firedAt)}</div>
                  {sig.evaluatedAt && <div>Eval: {formatDate(sig.evaluatedAt)}</div>}
                  {sig.forwardReturn != null && Number.isFinite(sig.forwardReturn) && (
                    <div
                      style={{
                        color: sig.forwardReturn >= 0 ? green : red,
                        fontWeight: 600,
                        marginTop: 4,
                      }}
                    >
                      {sig.forwardReturn >= 0 ? '+' : ''}
                      {fmtPct(sig.forwardReturn)} vs BTC
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
