import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { AUTH_PATTERNS, type LoginInput, type RegisterInput } from '@repo/contracts';
import { AuthService } from './auth.service';

@Controller()
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @MessagePattern(AUTH_PATTERNS.REGISTER)
  register(@Payload() input: RegisterInput) {
    return this.auth.register(input);
  }

  @MessagePattern(AUTH_PATTERNS.LOGIN)
  login(@Payload() input: LoginInput) {
    return this.auth.login(input);
  }
}
