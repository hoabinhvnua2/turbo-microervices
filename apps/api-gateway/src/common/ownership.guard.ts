import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { JwtPayload } from '@repo/contracts';

/**
 * Prevents IDOR: a user may only act on their own `:userId` resources. Must run
 * AFTER {@link JwtAuthGuard} (which populates `req.user`). Asserts the token
 * subject equals the `:userId` path param, otherwise 403.
 */
@Injectable()
export class OwnershipGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request & { user?: JwtPayload }>();
    const user = req.user;
    if (!user) {
      // JwtAuthGuard did not run / populate the user — fail closed.
      throw new UnauthorizedException('Not authenticated');
    }
    if (user.sub !== req.params.userId) {
      throw new ForbiddenException('You cannot access another user resource');
    }
    return true;
  }
}
