import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { AUTH_PATTERNS, SERVICES, type AuthResponseDto, type AuthUserDto } from '@repo/contracts';
import { rpc } from '../common/rpc-to-http';
import { AuthService } from './auth.service';
import { RegisterDto } from './register.dto';
import { LoginDto } from './login.dto';

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(SERVICES.USER) private readonly users: ClientProxy,
    private readonly auth: AuthService,
  ) {}

  @Post('register')
  async register(@Body() dto: RegisterDto): Promise<AuthResponseDto> {
    const user = await rpc(this.users.send<AuthUserDto>(AUTH_PATTERNS.REGISTER, dto));
    return { accessToken: this.auth.sign(user), user };
  }

  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto): Promise<AuthResponseDto> {
    const user = await rpc(this.users.send<AuthUserDto>(AUTH_PATTERNS.LOGIN, dto));
    return { accessToken: this.auth.sign(user), user };
  }
}
