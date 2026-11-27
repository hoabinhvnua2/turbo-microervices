import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { JwtPayload } from '@repo/contracts';
import { AdminGuard } from './admin.guard';

const ctxWith = (req: Record<string, unknown>) =>
  ({
    switchToHttp: () => ({ getRequest: () => req }),
  }) as unknown as ExecutionContext;

describe('AdminGuard', () => {
  const guard = new AdminGuard();

  it('allows a request from an admin', () => {
    const ctx = ctxWith({
      user: { sub: 'u1', email: 'a@b.com', role: 'admin' } satisfies JwtPayload,
    });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('throws 403 for a non-admin (role: user)', () => {
    const ctx = ctxWith({
      user: { sub: 'u1', email: 'a@b.com', role: 'user' } satisfies JwtPayload,
    });
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('throws 401 when unauthenticated (fail closed)', () => {
    expect(() => guard.canActivate(ctxWith({}))).toThrow(UnauthorizedException);
  });
});
