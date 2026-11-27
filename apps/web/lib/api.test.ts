import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// request() reads the auth token via next/headers cookies(), which is unavailable
// outside a Next request scope — stub it so the fetch-level tests stay focused.
vi.mock('./session', () => ({ getAuthToken: async () => undefined }));

import { api, ApiError } from './api';

describe('api request()', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    // AbortSignal.timeout exists in jsdom/node; stub to a plain signal so fetch mock is happy.
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(new AbortController().signal);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns parsed JSON on 200 OK', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => [{ symbol: 'BTC' }],
      }),
    );
    const scores = await api.listScores(1);
    expect(scores).toEqual([{ symbol: 'BTC' }]);
  });

  it('throws ApiError with status/message on non-ok response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        statusText: 'Not Found',
        json: async () => ({ message: 'nope' }),
      }),
    );
    await expect(api.getScore('BTC')).rejects.toMatchObject({
      status: 404,
      message: 'nope',
    });
  });

  it('maps fetch TimeoutError → ApiError(504, "Gateway timeout")', async () => {
    const timeoutErr = new DOMException('The operation timed out.', 'TimeoutError');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(timeoutErr));

    const err = await api.listScores(1).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(504);
    expect(err.message).toBe('Gateway timeout');
  });

  it('maps AbortError → ApiError(504, "Gateway timeout")', async () => {
    const abortErr = new DOMException('Aborted', 'AbortError');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abortErr));

    const err = await api.getPrecision().catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(504);
  });

  it('rethrows non-abort network errors unchanged', async () => {
    const netErr = new TypeError('Failed to fetch');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(netErr));

    const err = await api.listScores(1).catch((e) => e);
    expect(err).toBe(netErr);
  });
});
