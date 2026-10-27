import 'server-only';
import type {
  CreateUserInput,
  UserDto,
  ScoreDto,
  SignalDto,
  WatchlistItemDto,
  AlertConfigDto,
} from '@repo/contracts';

const GATEWAY_URL = process.env.GATEWAY_URL ?? 'http://localhost:4000';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${GATEWAY_URL}/api${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    cache: 'no-store',
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string | string[] };
    const message = Array.isArray(body.message) ? body.message.join(', ') : body.message;
    throw new ApiError(res.status, message ?? res.statusText);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export const api = {
  listUsers: () => request<UserDto[]>('/users'),
  createUser: (input: CreateUserInput) =>
    request<UserDto>('/users', { method: 'POST', body: JSON.stringify(input) }),
  deleteUser: (id: string) => request<void>(`/users/${id}`, { method: 'DELETE' }),

  // ─── Pump Radar ───────────────────────────────────────────────────────────
  listScores: (limit = 50) => request<ScoreDto[]>(`/coins?limit=${limit}`),
  getScore: (symbol: string) => request<ScoreDto>(`/coins/${encodeURIComponent(symbol)}`),
  listSignals: (limit = 20, status?: string) =>
    request<SignalDto[]>(`/signals?limit=${limit}${status ? `&status=${encodeURIComponent(status)}` : ''}`),
  getPrecision: () =>
    request<{ precision10: number; totalSignals: number; hits: number }>('/metrics/precision'),

  // ─── Phase 5 Monitoring ───────────────────────────────────────────────────
  getMonitorMetrics: (driftDays = 14) =>
    request<{
      windows: Array<{ label: string; days: number | null; total: number; hits: number; precision: number; lift: number }>;
      featureDrift: Array<{ feature: string; currentMean: number; prevMean: number; meanShift: number; driftPct: number }>;
    }>(`/metrics/monitor?driftDays=${driftDays}`),
  getCollectorHealth: (days = 7, expected = 60) =>
    request<Array<{ date: string; expectedSymbols: number; foundSymbols: number; coveragePct: number; isHealthy: boolean }>>
      (`/metrics/health?days=${days}&expected=${expected}`),
  listModelConfigs: () =>
    request<Array<{ version: string; active: boolean; cooldownDays: number; createdAt: string }>>('/model-config'),
  createModelConfig: (body: { version: string; weights?: Record<string, number>; cooldownDays?: number }) =>
    request<{ version: string; active: boolean }>('/model-config', { method: 'POST', body: JSON.stringify(body) }),
  activateModelConfig: (version: string) =>
    request<{ version: string; active: boolean }>(`/model-config/${encodeURIComponent(version)}/activate`, { method: 'POST' }),
  compareModelVersions: (versionA: string, versionB: string) =>
    request<{ winner: string; liftDelta: number; a: { total: number; precision: number }; b: { total: number; precision: number } }>(
      `/model-config/compare?versionA=${encodeURIComponent(versionA)}&versionB=${encodeURIComponent(versionB)}`,
    ),
  getDataGaps: (from: string, to: string) =>
    request<Array<{ date: string; featureCount: number; isGap: boolean }>>(
      `/metrics/quality/gaps?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    ),
  getOutliers: (feature: string, window = 30) =>
    request<Array<{ id: string; symbol: string; feature: string; value: number; zScore: number; date: string }>>(
      `/metrics/quality/outliers?feature=${encodeURIComponent(feature)}&window=${window}`,
    ),

  // ─── Watchlist ────────────────────────────────────────────────────────────
  listWatchlist: (userId: string) =>
    request<WatchlistItemDto[]>(`/users/${encodeURIComponent(userId)}/watchlist`),
  addToWatchlist: (userId: string, symbol: string) =>
    request<WatchlistItemDto>(`/users/${encodeURIComponent(userId)}/watchlist`, {
      method: 'POST',
      body: JSON.stringify({ symbol }),
    }),
  removeFromWatchlist: (userId: string, symbol: string) =>
    request<void>(`/users/${encodeURIComponent(userId)}/watchlist/${encodeURIComponent(symbol)}`, {
      method: 'DELETE',
    }),
  getAlertConfig: (userId: string, symbol: string) =>
    request<AlertConfigDto | null>(
      `/users/${encodeURIComponent(userId)}/watchlist/${encodeURIComponent(symbol)}/alert-config`,
    ),
  upsertAlertConfig: (userId: string, symbol: string, config: { minPumpScore?: number; isActive?: boolean }) =>
    request<AlertConfigDto>(
      `/users/${encodeURIComponent(userId)}/watchlist/${encodeURIComponent(symbol)}/alert-config`,
      { method: 'PUT', body: JSON.stringify(config) },
    ),
};
