import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { JwtPayload } from '@repo/contracts';
import { OwnershipGuard } from './ownership.guard';

const ctxWith = (req: Record<string, unknown>) =>
  ({
    switchToHttp: () => ({ getRequest: () => req }),
  }) as unknown as ExecutionContext;

describe('OwnershipGuard', () => {
  const guard = new OwnershipGuard();

  it('allows when token subject matches the :userId param', () => {
    const ctx = ctxWith({
      user: { sub: 'user-1', email: 'a@b.com', role: 'user' } satisfies JwtPayload,
      params: { userId: 'user-1' },
    });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('throws 403 when acting on another user id', () => {
    const ctx = ctxWith({
      user: { sub: 'user-1', email: 'a@b.com', role: 'user' } satisfies JwtPayload,
      params: { userId: 'user-2' },
    });
    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('throws 401 when no authenticated user is present (fail closed)', () => {
    const ctx = ctxWith({ params: { userId: 'user-1' } });
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });
});
