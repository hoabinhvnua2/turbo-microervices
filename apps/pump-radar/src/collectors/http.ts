/**
 * Shared HTTP GET helper for all collectors (Đợt 2 — Resilience C3).
 *
 * Provides the four pillars that every collector was missing:
 *   1. Timeout      — AbortSignal.timeout so a hung upstream can't freeze the pipeline.
 *   2. Retry/backoff — exponential backoff + jitter on 429/5xx/network, respects Retry-After.
 *   3. Circuit breaker — after K consecutive failed calls to a host, short-circuit the
 *                        rest of a per-symbol batch instead of timing out 60× in a row.
 *   4. Cache        — optional TTL cache so fan-out callers (fetchTop100 3×/run,
 *                     DefiLlama /protocols 2×/run) hit the network once.
 *
 * Callers keep their own try/catch to degrade softly: on an unrecoverable failure this
 * throws {@link HttpError} / {@link CircuitOpenError}, preserving existing throw semantics.
 */

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export class CircuitOpenError extends Error {
  constructor(key: string) {
    super(`Circuit open for "${key}" — short-circuiting`);
    this.name = 'CircuitOpenError';
  }
}

export interface HttpGetOptions {
  headers?: Record<string, string>;
  /** Abort a single attempt after this many ms (default 8000). */
  timeoutMs?: number;
  /** Additional attempts after the first on retryable failures (default 3). */
  retries?: number;
  /** Base backoff in ms; grows exponentially with jitter (default 300). */
  baseBackoffMs?: number;
  /** Cap on a single backoff wait, including Retry-After (default 30000). */
  maxBackoffMs?: number;
  /** When set, response body is cached under this key. */
  cacheKey?: string;
  /** TTL for the cache entry in ms (default 60000). */
  cacheTtlMs?: number;
  /** Circuit-breaker bucket; defaults to the URL host. */
  breakerKey?: string;
  /** Consecutive failed calls before the breaker opens (default 5). */
  breakerThreshold?: number;
  /** How long the breaker stays open, in ms (default 30000). */
  breakerCooldownMs?: number;
  /** External abort signal — when aborted, no retry is attempted. */
  signal?: AbortSignal;
  /** Injectable sleep (tests). */
  sleepFn?: (ms: number) => Promise<void>;
  /** Injectable clock (tests). */
  now?: () => number;
}

interface CacheEntry {
  body: string;
  expiresAt: number;
}

interface BreakerState {
  consecutiveFailures: number;
  openUntil: number;
}

const cache = new Map<string, CacheEntry>();
const breakers = new Map<string, BreakerState>();

/** Clears cache + circuit-breaker state. Intended for tests. */
export function resetHttpState(): void {
  cache.clear();
  breakers.clear();
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** Parse Retry-After (delta-seconds or HTTP-date) into ms, or null. */
function parseRetryAfter(header: string | null, nowMs: number): number | null {
  if (!header) return null;
  const secs = Number(header);
  if (Number.isFinite(secs)) return Math.max(0, secs * 1000);
  const date = Date.parse(header);
  if (Number.isFinite(date)) return Math.max(0, date - nowMs);
  return null;
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

/**
 * GET a URL and return the raw response body as text, with timeout/retry/breaker/cache.
 * Throws {@link HttpError} on a non-retryable HTTP status or after exhausting retries,
 * and {@link CircuitOpenError} while the host's breaker is open.
 */
export async function httpGet(url: string, opts: HttpGetOptions = {}): Promise<string> {
  const {
    headers,
    timeoutMs = 8000,
    retries = 3,
    baseBackoffMs = 300,
    maxBackoffMs = 30_000,
    cacheKey,
    cacheTtlMs = 60_000,
    breakerKey = hostOf(url),
    breakerThreshold = 5,
    breakerCooldownMs = 30_000,
    signal,
    sleepFn = defaultSleep,
    now = Date.now,
  } = opts;

  if (cacheKey) {
    const hit = cache.get(cacheKey);
    if (hit && hit.expiresAt > now()) return hit.body;
  }

  const breaker = breakers.get(breakerKey) ?? { consecutiveFailures: 0, openUntil: 0 };
  if (breaker.openUntil > now()) {
    throw new CircuitOpenError(breakerKey);
  }

  const recordFailure = (): void => {
    breaker.consecutiveFailures += 1;
    if (breaker.consecutiveFailures >= breakerThreshold) {
      breaker.openUntil = now() + breakerCooldownMs;
      breaker.consecutiveFailures = 0;
    }
    breakers.set(breakerKey, breaker);
  };
  const recordSuccess = (): void => {
    breaker.consecutiveFailures = 0;
    breaker.openUntil = 0;
    breakers.set(breakerKey, breaker);
  };

  let lastError: Error = new Error(`httpGet ${url}: no attempt made`);

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) throw new Error(`httpGet ${url}: aborted`);

    let retryAfterMs: number | null = null;
    try {
      const res = await fetch(url, {
        headers,
        signal: signal ?? AbortSignal.timeout(timeoutMs),
      });

      if (res.ok) {
        const body = await res.text();
        recordSuccess();
        if (cacheKey) cache.set(cacheKey, { body, expiresAt: now() + cacheTtlMs });
        return body;
      }

      if (!isRetryableStatus(res.status)) {
        // 4xx (except 429) — the host answered fine, so this is a client-side
        // condition (e.g. 404 for a spot-only coin), not a breaker signal. Throw
        // without counting it; callers degrade on their own.
        throw new HttpError(`httpGet ${url}: HTTP ${res.status}`, res.status);
      }

      lastError = new HttpError(`httpGet ${url}: HTTP ${res.status}`, res.status);
      retryAfterMs = parseRetryAfter(res.headers.get('retry-after'), now());
    } catch (err) {
      // Non-retryable HttpError bubbles straight up (breaker already counted).
      if (err instanceof HttpError && !isRetryableStatus(err.status)) throw err;
      lastError = err as Error;
      if (signal?.aborted) throw lastError;
    }

    const isLastAttempt = attempt === retries;
    if (isLastAttempt) break;

    const expBackoff = baseBackoffMs * 2 ** attempt;
    const jitter = Math.random() * baseBackoffMs;
    const wait = Math.min(maxBackoffMs, retryAfterMs ?? expBackoff + jitter);
    await sleepFn(wait);
  }

  recordFailure();
  throw lastError;
}

/** Like {@link httpGet} but parses the body as JSON. */
export async function httpGetJson<T>(url: string, opts: HttpGetOptions = {}): Promise<T> {
  const body = await httpGet(url, opts);
  return JSON.parse(body) as T;
}
