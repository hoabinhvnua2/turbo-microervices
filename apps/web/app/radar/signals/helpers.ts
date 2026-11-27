/** Pure formatting + aggregation helpers for the /radar/signals page. */

import type { SignalDto } from '@repo/contracts';

const teal = '#00F0FF';
const green = '#2EBD85';
const red = '#F6465D';
const yellow = '#f59e0b';
const muted = '#6b7280';

/** Format a 0..1 ratio as a percentage string. Non-finite → '—'. */
export function fmtPct(ratio: number | null | undefined): string {
  if (ratio == null || !Number.isFinite(ratio)) return '—';
  return `${(ratio * 100).toFixed(1)}%`;
}

/** Format a raw score. Non-finite → '—'. */
export function fmtScore(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return value.toFixed(1);
}

/** Color for a signal severity. */
export function severityColor(s: string): string {
  if (s === 'high') return red;
  if (s === 'medium') return yellow;
  return teal;
}

/** Color for a signal outcome. */
export function outcomeColor(o?: string | null): string {
  if (o === 'hit') return green;
  if (o === 'miss') return red;
  return muted;
}

export interface SignalStats {
  open: number;
  hits: number;
  evaluated: number;
  /** null when nothing has been evaluated yet (avoids NaN%). */
  winRate: number | null;
}

/** Aggregate signal list into dashboard stats. winRate is null when evaluated=0. */
export function signalStats(signals: SignalDto[]): SignalStats {
  const open = signals.filter((s) => s.status === 'open').length;
  const hits = signals.filter((s) => s.outcome === 'hit').length;
  const evaluated = signals.filter((s) => s.outcome != null).length;
  const winRate = evaluated > 0 ? hits / evaluated : null;
  return { open, hits, evaluated, winRate };
}
