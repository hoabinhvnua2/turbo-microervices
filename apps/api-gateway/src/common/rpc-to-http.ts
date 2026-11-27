import { HttpException, HttpStatus, Logger } from '@nestjs/common';
import { isRpcErrorPayload } from '@repo/contracts';
import { Observable, catchError, firstValueFrom, throwError, timeout } from 'rxjs';

const logger = new Logger('RpcToHttp');

/**
 * Await a ClientProxy response and translate RPC errors into HTTP errors.
 * Also guards against a downstream service that never answers.
 */
export function rpc<T>(source$: Observable<T>, ms = 5000): Promise<T> {
  return firstValueFrom(
    source$.pipe(
      timeout(ms),
      catchError((err: unknown) => {
        if (isRpcErrorPayload(err)) {
          return throwError(() => new HttpException(err.message, err.statusCode));
        }
        const name = (err as { name?: string })?.name;
        if (name === 'TimeoutError') {
          return throwError(
            () => new HttpException('Upstream service timed out', HttpStatus.GATEWAY_TIMEOUT),
          );
        }
        const code = (err as { code?: string })?.code;
        if (code === 'ECONNREFUSED') {
          return throwError(
            () => new HttpException('Upstream service unavailable', HttpStatus.SERVICE_UNAVAILABLE),
          );
        }
        // Unknown/unexpected error shape: log the real cause server-side so it is
        // not swallowed, but return a generic message to the client (never leak
        // internal error details through the 502).
        logger.error('Unexpected RPC error mapped to 502 BAD_GATEWAY', err as Error);
        return throwError(
          () => new HttpException('Upstream service error', HttpStatus.BAD_GATEWAY),
        );
      }),
    ),
  );
}
