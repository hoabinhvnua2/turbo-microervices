import { CircuitOpenError, HttpError, httpGet, httpGetJson, resetHttpState } from './http';

type HeaderMap = Record<string, string>;

const res = (ok: boolean, status: number, body: string, headers: HeaderMap = {}) =>
  ({
    ok,
    status,
    headers: { get: (k: string) => headers[k.toLowerCase()] ?? null },
    text: jest.fn().mockResolvedValue(body),
  }) as any;

const noSleep = async () => {};

describe('http (httpGet / httpGetJson)', () => {
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    resetHttpState();
    fetchSpy = jest.spyOn(globalThis, 'fetch');
  });

  afterEach(() => {
    jest.restoreAllMocks();
    resetHttpState();
  });

  it('returns body text on 200 and sets a timeout signal', async () => {
    fetchSpy.mockResolvedValue(res(true, 200, 'hello'));
    const body = await httpGet('https://api.example.com/x', { sleepFn: noSleep });
    expect(body).toBe('hello');
    // a timeout AbortSignal is passed through to fetch
    const call = fetchSpy.mock.calls[0][1];
    expect(call.signal).toBeInstanceOf(AbortSignal);
  });

  it('httpGetJson parses the body', async () => {
    fetchSpy.mockResolvedValue(res(true, 200, JSON.stringify({ a: 1 })));
    const data = await httpGetJson<{ a: number }>('https://api.example.com/j', {
      sleepFn: noSleep,
    });
    expect(data).toEqual({ a: 1 });
  });

  it('retries on 500 then succeeds', async () => {
    fetchSpy
      .mockResolvedValueOnce(res(false, 500, 'err'))
      .mockResolvedValueOnce(res(true, 200, 'ok'));
    const body = await httpGet('https://api.example.com/retry', { sleepFn: noSleep });
    expect(body).toBe('ok');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('retries on network error then succeeds', async () => {
    fetchSpy
      .mockRejectedValueOnce(new Error('ECONNRESET'))
      .mockResolvedValueOnce(res(true, 200, 'ok'));
    const body = await httpGet('https://api.example.com/net', { sleepFn: noSleep });
    expect(body).toBe('ok');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('does NOT retry a 404 — throws HttpError immediately', async () => {
    fetchSpy.mockResolvedValue(res(false, 404, 'nope'));
    await expect(httpGet('https://api.example.com/404', { sleepFn: noSleep })).rejects.toThrow(
      HttpError,
    );
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('respects Retry-After on 429 for the backoff wait', async () => {
    fetchSpy
      .mockResolvedValueOnce(res(false, 429, 'slow', { 'retry-after': '2' }))
      .mockResolvedValueOnce(res(true, 200, 'ok'));
    const sleepFn = jest.fn().mockResolvedValue(undefined);
    const body = await httpGet('https://api.example.com/429', { sleepFn, now: () => 0 });
    expect(body).toBe('ok');
    expect(sleepFn).toHaveBeenCalledWith(2000); // 2s from Retry-After, not exp backoff
  });

  it('throws after exhausting retries', async () => {
    fetchSpy.mockResolvedValue(res(false, 503, 'down'));
    await expect(
      httpGet('https://api.example.com/down', { retries: 2, sleepFn: noSleep }),
    ).rejects.toThrow(HttpError);
    expect(fetchSpy).toHaveBeenCalledTimes(3); // 1 + 2 retries
  });

  it('caches the body under cacheKey for the TTL', async () => {
    fetchSpy.mockResolvedValue(res(true, 200, 'cached'));
    let clock = 1000;
    const now = () => clock;
    const opts = { cacheKey: 'k', cacheTtlMs: 5000, sleepFn: noSleep, now };

    const a = await httpGet('https://api.example.com/c', opts);
    const b = await httpGet('https://api.example.com/c', opts);
    expect(a).toBe('cached');
    expect(b).toBe('cached');
    expect(fetchSpy).toHaveBeenCalledTimes(1); // second served from cache

    clock += 6000; // past TTL
    await httpGet('https://api.example.com/c', opts);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('opens the circuit after threshold consecutive failures', async () => {
    fetchSpy.mockResolvedValue(res(false, 500, 'err'));
    const opts = {
      retries: 0,
      breakerThreshold: 3,
      breakerCooldownMs: 10_000,
      breakerKey: 'host-a',
      sleepFn: noSleep,
      now: () => 0,
    };
    // 3 failing calls trip the breaker
    for (let i = 0; i < 3; i++) {
      await expect(httpGet('https://host-a/x', opts)).rejects.toThrow(HttpError);
    }
    expect(fetchSpy).toHaveBeenCalledTimes(3);

    // 4th call short-circuits without touching the network
    await expect(httpGet('https://host-a/x', opts)).rejects.toThrow(CircuitOpenError);
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it('closes the circuit again after the cooldown elapses', async () => {
    fetchSpy.mockResolvedValue(res(false, 500, 'err'));
    let clock = 0;
    const opts = {
      retries: 0,
      breakerThreshold: 2,
      breakerCooldownMs: 10_000,
      breakerKey: 'host-b',
      sleepFn: noSleep,
      now: () => clock,
    };
    await expect(httpGet('https://host-b/x', opts)).rejects.toThrow(HttpError);
    await expect(httpGet('https://host-b/x', opts)).rejects.toThrow(HttpError); // opens
    await expect(httpGet('https://host-b/x', opts)).rejects.toThrow(CircuitOpenError);

    clock = 11_000; // cooldown passed
    fetchSpy.mockResolvedValue(res(true, 200, 'back'));
    const body = await httpGet('https://host-b/x', opts);
    expect(body).toBe('back');
  });

  it('a success resets the consecutive-failure counter', async () => {
    const opts = {
      retries: 0,
      breakerThreshold: 2,
      breakerKey: 'host-c',
      sleepFn: noSleep,
      now: () => 0,
    };
    fetchSpy.mockResolvedValueOnce(res(false, 500, 'err'));
    await expect(httpGet('https://host-c/x', opts)).rejects.toThrow(HttpError);
    fetchSpy.mockResolvedValueOnce(res(true, 200, 'ok'));
    await httpGet('https://host-c/x', opts); // resets counter
    // one more failure should NOT open the breaker yet (counter was reset)
    fetchSpy.mockResolvedValueOnce(res(false, 500, 'err'));
    await expect(httpGet('https://host-c/x', opts)).rejects.toThrow(HttpError);
    fetchSpy.mockResolvedValueOnce(res(true, 200, 'ok2'));
    await expect(httpGet('https://host-c/x', opts)).resolves.toBe('ok2');
  });
});
