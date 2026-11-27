import type { ScoreDto } from '@repo/contracts';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import { RadarChart } from './radar-chart';
import {
  scoreColor,
  regimeLabel,
  formatFeatureName,
  contributionColor,
  reasonBarPct,
  GROUP_LABELS,
  type ScoreGroup,
} from './helpers';

export const dynamic = 'force-dynamic';

const teal = '#00F0FF';
const green = '#2EBD85';
const red = '#F6465D';
const bg = '#0d0f14';
const surface = '#161b27';
const border = '#1e2535';
const muted = '#6b7280';

export async function generateMetadata({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  return { title: `Pump Radar — ${decodeURIComponent(symbol)}` };
}

function ScoreBar({ value }: { value: number }) {
  const color = scoreColor(value);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div
        style={{ width: 80, height: 5, background: border, borderRadius: 3, overflow: 'hidden' }}
      >
        <div
          style={{
            width: `${Math.min(value, 100)}%`,
            height: '100%',
            background: color,
            borderRadius: 3,
          }}
        />
      </div>
      <span style={{ fontSize: 12, fontWeight: 600, color, minWidth: 28 }}>{value.toFixed(0)}</span>
    </div>
  );
}

function SubScoreCard({ label, value }: { label: string; value: number }) {
  const color = scoreColor(value);
  return (
    <div
      style={{
        background: bg,
        border: `1px solid ${border}`,
        borderRadius: 8,
        padding: '12px 16px',
        textAlign: 'center',
        minWidth: 100,
      }}
    >
      <div
        style={{
          fontSize: 10,
          color: muted,
          marginBottom: 4,
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
        }}
      >
        {label}
      </div>
      <div style={{ fontSize: 24, fontWeight: 700, color }}>{value.toFixed(0)}</div>
      <ScoreBar value={value} />
    </div>
  );
}

export default async function CoinDetailPage({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  const decodedSymbol = decodeURIComponent(symbol);

  let score: ScoreDto | null = null;
  let error: string | null = null;

  try {
    score = await api.getScore(decodedSymbol);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound();
    error = e instanceof Error ? e.message : 'Cannot reach API';
  }

  const subScores = score
    ? {
        technical: score.technicalScore ?? 50,
        derivatives: score.derivativesScore ?? 50,
        onchain: score.onchainScore ?? 50,
        narrative: score.narrativeScore ?? 50,
        fundamental: score.fundamentalScore ?? 50,
      }
    : { technical: 50, derivatives: 50, onchain: 50, narrative: 50, fundamental: 50 };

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
            <p style={{ margin: '2px 0 0', fontSize: 12, color: muted }}>Coin detail</p>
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
              ← Universe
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

      <div style={{ maxWidth: 1000, margin: '24px auto', padding: '0 16px' }}>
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

        {/* Main score card */}
        {score && (
          <div
            style={{
              background: surface,
              border: `1px solid ${border}`,
              borderRadius: 8,
              padding: '20px 24px',
              marginBottom: 20,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 20, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontSize: 28, fontWeight: 700, color: teal, marginBottom: 4 }}>
                  {score.symbol}
                </div>
                <div style={{ fontSize: 12, color: muted }}>
                  Rank #{score.rank} · {score.date}
                </div>
              </div>
              <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
                <div
                  style={{
                    fontSize: 42,
                    fontWeight: 800,
                    color: scoreColor(score.pumpScore),
                    lineHeight: 1,
                  }}
                >
                  {score.pumpScore.toFixed(1)}
                </div>
                <div style={{ fontSize: 11, color: muted, marginTop: 2 }}>Pump Score</div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '3px 10px',
                  borderRadius: 4,
                  fontSize: 12,
                  fontWeight: 600,
                  background: (score.confidence === 'high' ? green : muted) + '22',
                  color: score.confidence === 'high' ? green : muted,
                  border: `1px solid ${score.confidence === 'high' ? green : muted}44`,
                }}
              >
                {score.confidence === 'high' ? 'HIGH CONFIDENCE' : 'LOW CONFIDENCE'}
              </span>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '3px 10px',
                  borderRadius: 4,
                  fontSize: 12,
                  fontWeight: 600,
                  background: (score.regimeFactor >= 0.8 ? green : red) + '22',
                  color: score.regimeFactor >= 0.8 ? green : red,
                  border: `1px solid ${score.regimeFactor >= 0.8 ? green : red}44`,
                }}
              >
                {regimeLabel(score.regimeFactor)} · {score.regimeFactor.toFixed(2)}×
              </span>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '3px 10px',
                  borderRadius: 4,
                  fontSize: 12,
                  color: muted,
                  background: border + '88',
                  border: `1px solid ${border}`,
                }}
              >
                v{score.modelVersion}
              </span>
            </div>
          </div>
        )}

        {/* Sub-scores grid + radar chart */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr auto',
            gap: 20,
            marginBottom: 20,
            alignItems: 'start',
          }}
        >
          <div>
            <div
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: muted,
                marginBottom: 12,
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
              }}
            >
              Sub-scores
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              {(Object.keys(GROUP_LABELS) as ScoreGroup[]).map((key) => (
                <SubScoreCard key={key} label={GROUP_LABELS[key]} value={subScores[key]} />
              ))}
            </div>
          </div>

          <div
            style={{
              background: surface,
              border: `1px solid ${border}`,
              borderRadius: 8,
              padding: 12,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <RadarChart scores={subScores} />
          </div>
        </div>

        {/* Reasons / feature table */}
        {score && score.reasons && score.reasons.length > 0 && (
          <div
            style={{
              background: surface,
              border: `1px solid ${border}`,
              borderRadius: 8,
              overflow: 'hidden',
            }}
          >
            <div style={{ padding: '14px 20px', borderBottom: `1px solid ${border}` }}>
              <span style={{ fontWeight: 600, fontSize: 14 }}>Top Contributing Features</span>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ borderBottom: `1px solid ${border}` }}>
                    {['Feature', 'Contribution'].map((h) => (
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
                  {[...score.reasons]
                    .sort((a, b) => b.contribution - a.contribution)
                    .map((r) => {
                      const barPct = reasonBarPct(r.normalizedValue);
                      return (
                        <tr key={r.feature} style={{ borderBottom: `1px solid ${border}22` }}>
                          <td style={{ padding: '10px 16px', fontWeight: 500, color: '#e2e8f0' }}>
                            {formatFeatureName(r.feature)}
                          </td>
                          <td style={{ padding: '10px 16px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <div
                                style={{
                                  width: 80,
                                  height: 5,
                                  background: border,
                                  borderRadius: 3,
                                  overflow: 'hidden',
                                }}
                              >
                                <div
                                  style={{
                                    width: `${barPct}%`,
                                    height: '100%',
                                    background: contributionColor(r.contribution),
                                    borderRadius: 3,
                                  }}
                                />
                              </div>
                              <span
                                style={{ fontSize: 12, color: contributionColor(r.contribution) }}
                              >
                                {r.contribution.toFixed(1)}
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {score && (!score.reasons || score.reasons.length === 0) && (
          <div
            style={{
              background: surface,
              border: `1px solid ${border}`,
              borderRadius: 8,
              padding: 32,
              textAlign: 'center',
              color: muted,
            }}
          >
            No feature data available yet — run the pipeline to compute features.
          </div>
        )}

        {!score && !error && (
          <div
            style={{
              background: surface,
              border: `1px solid ${border}`,
              borderRadius: 8,
              padding: 32,
              textAlign: 'center',
              color: muted,
            }}
          >
            No score found for {decodedSymbol}.
          </div>
        )}
      </div>
    </div>
  );
}
