import { HttpException, HttpStatus } from '@nestjs/common';
import { isRpcErrorPayload } from '@repo/contracts';
import { Observable, catchError, firstValueFrom, throwError, timeout } from 'rxjs';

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
        return throwError(
          () => new HttpException('Upstream service error', HttpStatus.BAD_GATEWAY),
        );
      }),
    ),
  );
}
