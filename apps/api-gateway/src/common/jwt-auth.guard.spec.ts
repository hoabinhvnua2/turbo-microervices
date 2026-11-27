import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { JwtPayload } from '@repo/contracts';
import { JwtAuthGuard } from './jwt-auth.guard';

const SECRET = 'test-secret';

const ctxWith = (headers: Record<string, string>, req: Record<string, unknown> = {}) =>
  ({
    switchToHttp: () => ({ getRequest: () => ({ headers, ...req }) }),
  }) as unknown as ExecutionContext;

describe('JwtAuthGuard', () => {
  const jwt = new JwtService({ secret: SECRET });
  const guard = new JwtAuthGuard(jwt);

  it('allows a request with a valid Bearer token and attaches req.user', () => {
    const token = jwt.sign({ sub: 'user-1', email: 'a@b.com', role: 'user' } satisfies JwtPayload);
    const req: { headers: Record<string, string>; user?: JwtPayload } = {
      headers: { authorization: `Bearer ${token}` },
    };
    const ctx = {
      switchToHttp: () => ({ getRequest: () => req }),
    } as unknown as ExecutionContext;

    expect(guard.canActivate(ctx)).toBe(true);
    expect(req.user).toMatchObject({ sub: 'user-1', email: 'a@b.com', role: 'user' });
  });

  it('throws 401 when the Authorization header is missing', () => {
    expect(() => guard.canActivate(ctxWith({}))).toThrow(UnauthorizedException);
  });

  it('throws 401 when the scheme is not Bearer', () => {
    expect(() => guard.canActivate(ctxWith({ authorization: 'Basic abc' }))).toThrow(
      UnauthorizedException,
    );
  });

  it('throws 401 when the token is invalid/forged', () => {
    const forged = new JwtService({ secret: 'other-secret' }).sign({
      sub: 'x',
      email: 'x@x',
      role: 'user',
    });
    expect(() => guard.canActivate(ctxWith({ authorization: `Bearer ${forged}` }))).toThrow(
      UnauthorizedException,
    );
  });
});
