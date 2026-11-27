import { HttpException, HttpStatus, Logger } from '@nestjs/common';
import { throwError, of, Observable } from 'rxjs';
import { rpc } from './rpc-to-http';

const asHttp = async (p: Promise<unknown>): Promise<HttpException> => {
  try {
    await p;
    throw new Error('expected rpc() to reject');
  } catch (e) {
    return e as HttpException;
  }
};

describe('rpc-to-http', () => {
  afterEach(() => jest.restoreAllMocks());

  it('passes through successful responses', async () => {
    await expect(rpc(of({ ok: true }))).resolves.toEqual({ ok: true });
  });

  it('maps a valid RpcErrorPayload to its statusCode + message', async () => {
    const err = await asHttp(rpc(throwError(() => ({ statusCode: 404, message: 'Not found' }))));
    expect(err).toBeInstanceOf(HttpException);
    expect(err.getStatus()).toBe(404);
    expect(err.getResponse()).toBe('Not found');
  });

  it('maps TimeoutError to 504 GATEWAY_TIMEOUT', async () => {
    // timeout(1) fires because the source never emits.
    const never$ = new Observable(() => {});
    const err = await asHttp(rpc(never$, 1));
    expect(err.getStatus()).toBe(HttpStatus.GATEWAY_TIMEOUT);
  });

  it('maps ECONNREFUSED to 503 SERVICE_UNAVAILABLE', async () => {
    const err = await asHttp(rpc(throwError(() => ({ code: 'ECONNREFUSED' }))));
    expect(err.getStatus()).toBe(HttpStatus.SERVICE_UNAVAILABLE);
  });

  it('maps an unknown error shape to 502 with a generic message (no leak)', async () => {
    const logSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const internal = new Error('secret internal DB connection string leaked');
    const err = await asHttp(rpc(throwError(() => internal)));
    expect(err.getStatus()).toBe(HttpStatus.BAD_GATEWAY);
    expect(err.getResponse()).toBe('Upstream service error');
    // original cause is logged server-side, not returned to the client
    expect(logSpy).toHaveBeenCalledTimes(1);
    expect(logSpy.mock.calls[0][1]).toBe(internal);
  });
});
