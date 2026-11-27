'use client';

import type { ScoreDto } from '@repo/contracts';
import Link from 'next/link';

const teal = '#00F0FF';
const green = '#2EBD85';
const red = '#F6465D';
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
      <span style={{ fontSize: 13, fontWeight: 600, color, minWidth: 32 }}>{value.toFixed(1)}</span>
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
  return c === 'high' ? <Badge label="HIGH" color={green} /> : <Badge label="LOW" color={muted} />;
}

/** Client-side table row with JS hover highlight. Must be a Client Component
 * because it attaches onMouseEnter/onMouseLeave handlers. */
export function ScoreRow({ score }: { score: ScoreDto }) {
  const s = score;
  return (
    <tr
      style={{ borderBottom: `1px solid ${border}22`, transition: 'background 0.15s' }}
      onMouseEnter={(e) => ((e.currentTarget as HTMLTableRowElement).style.background = border)}
      onMouseLeave={(e) => ((e.currentTarget as HTMLTableRowElement).style.background = '')}
    >
      <td style={{ padding: '10px 16px', color: muted, width: 40 }}>{s.rank}</td>
      <td style={{ padding: '10px 16px', fontWeight: 600, color: teal }}>
        <Link
          href={`/radar/${encodeURIComponent(s.symbol)}`}
          style={{ color: teal, textDecoration: 'none' }}
        >
          {s.symbol}
        </Link>
      </td>
      <td style={{ padding: '10px 16px' }}>
        <ScoreBar value={s.pumpScore} />
      </td>
      <td style={{ padding: '10px 16px', color: '#a0aec0' }}>
        {s.technicalScore?.toFixed(0) ?? '—'}
      </td>
      <td style={{ padding: '10px 16px', color: '#a0aec0' }}>
        {s.derivativesScore?.toFixed(0) ?? '—'}
      </td>
      <td style={{ padding: '10px 16px', color: s.regimeFactor >= 0.8 ? green : red }}>
        {s.regimeFactor?.toFixed(2) ?? '—'}
      </td>
      <td style={{ padding: '10px 16px' }}>{confidenceBadge(s.confidence)}</td>
      <td style={{ padding: '10px 16px', color: muted, whiteSpace: 'nowrap' }}>{s.date}</td>
    </tr>
  );
}
