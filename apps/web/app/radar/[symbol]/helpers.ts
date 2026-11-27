export const SCORE_GROUPS = [
  'technical',
  'derivatives',
  'onchain',
  'narrative',
  'fundamental',
] as const;
export type ScoreGroup = (typeof SCORE_GROUPS)[number];

export const GROUP_LABELS: Record<ScoreGroup, string> = {
  technical: 'Technical',
  derivatives: 'Derivatives',
  onchain: 'On-chain',
  narrative: 'Narrative',
  fundamental: 'Fundamental',
};

export function scoreColor(value: number): string {
  if (value >= 75) return '#F6465D';
  if (value >= 60) return '#f59e0b';
  if (value >= 40) return '#00F0FF';
  return '#6b7280';
}

export function regimeLabel(factor: number): string {
  return factor >= 0.8 ? 'Risk-On' : 'Risk-Off';
}

export function formatFeatureName(name: string): string {
  return name
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (c) => c.toUpperCase())
    .trim();
}

export function contributionColor(v: number): string {
  if (v >= 0.15) return '#2EBD85';
  if (v >= 0.05) return '#00F0FF';
  return '#6b7280';
}

/**
 * Width (%) of a reason's bar from its normalizedValue (0..1 → 0..100), clamped.
 * Non-finite / null input → 0 so we never emit `NaN%` as a CSS width.
 */
export function reasonBarPct(normalizedValue: number | null | undefined): number {
  if (normalizedValue == null || !Number.isFinite(normalizedValue)) return 0;
  return Math.max(0, Math.min(normalizedValue * 100, 100));
}
