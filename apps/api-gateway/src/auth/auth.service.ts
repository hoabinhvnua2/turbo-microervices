import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { AuthUserDto, JwtPayload } from '@repo/contracts';

@Injectable()
export class AuthService {
  constructor(private readonly jwt: JwtService) {}

  /** Issue a signed access token for an authenticated user. */
  sign(user: AuthUserDto): string {
    return this.jwt.sign({ sub: user.id, email: user.email, role: user.role } satisfies JwtPayload);
  }
}
