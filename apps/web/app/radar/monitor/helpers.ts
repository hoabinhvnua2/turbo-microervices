/** Pure formatting helpers for the /monitor dashboard. */

export interface PrecisionWindow {
  label: string;
  days: number | null;
  total: number;
  hits: number;
  precision: number;
  lift: number;
}

export interface FeatureDriftItem {
  feature: string;
  currentMean: number;
  prevMean: number;
  meanShift: number;
  driftPct: number;
}

/** Format precision as percentage string: 0.46 → "46.1%" */
export function formatPrecision(p: number): string {
  return `${(p * 100).toFixed(1)}%`;
}

/** Format lift with 2 decimal places: 5.95 → "5.95×" */
export function formatLift(lift: number): string {
  return `${lift.toFixed(2)}×`;
}

/** Color for a lift value: ≥2 = green, ≥1 = yellow, <1 = red */
export function liftColor(lift: number): string {
  if (lift >= 2) return '#2EBD85';
  if (lift >= 1) return '#f59e0b';
  return '#F6465D';
}

/** Format drift percentage: 0.75 → "75.0%" */
export function formatDriftPct(driftPct: number): string {
  return `${(driftPct * 100).toFixed(1)}%`;
}

/** Color for drift severity: >50% = red, >20% = yellow, else muted */
export function driftColor(driftPct: number): string {
  if (driftPct > 0.5) return '#F6465D';
  if (driftPct > 0.2) return '#f59e0b';
  return '#6b7280';
}

/** Classify drift severity label */
export function driftLabel(driftPct: number): string {
  if (driftPct > 0.5) return 'HIGH';
  if (driftPct > 0.2) return 'MED';
  return 'OK';
}

/** Sort drift items — highest drift first. Already sorted by service, but useful for FE filtering. */
export function topDriftItems(items: FeatureDriftItem[], n = 10): FeatureDriftItem[] {
  return [...items].sort((a, b) => b.driftPct - a.driftPct).slice(0, n);
}
