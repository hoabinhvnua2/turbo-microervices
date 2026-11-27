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
 * Restricts a route to admins. Must run AFTER {@link JwtAuthGuard} (which
 * populates `req.user`). Non-admins get 403; unauthenticated requests get 401.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request & { user?: JwtPayload }>();
    const user = req.user;
    if (!user) {
      throw new UnauthorizedException('Not authenticated');
    }
    if (user.role !== 'admin') {
      throw new ForbiddenException('Admin role required');
    }
    return true;
  }
}
