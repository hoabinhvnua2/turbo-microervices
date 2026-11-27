import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, type JwtModuleOptions } from '@nestjs/jwt';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { SERVICES } from '@repo/contracts';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  imports: [
    // Registered globally so JwtAuthGuard resolves JwtService in any module
    // (e.g. WatchlistModule) without re-importing JwtModule there.
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService): JwtModuleOptions => ({
        secret: config.get<string>('JWT_SECRET', 'dev-insecure-secret-change-me'),
        // `expiresIn` accepts a `ms`-style string (e.g. '7d'); cast the config
        // value since TS can't narrow an arbitrary string to that template type.
        signOptions: {
          expiresIn: config.get<string>('JWT_EXPIRES_IN', '7d'),
        } as JwtModuleOptions['signOptions'],
      }),
    }),
    ClientsModule.registerAsync([
      {
        name: SERVICES.USER,
        inject: [ConfigService],
        useFactory: (config: ConfigService) => ({
          transport: Transport.TCP,
          options: {
            host: config.get<string>('USER_SERVICE_HOST', '127.0.0.1'),
            port: Number(config.get('USER_SERVICE_PORT', 4001)),
          },
        }),
      },
    ]),
  ],
  controllers: [AuthController],
  providers: [AuthService],
})
export class AuthModule {}
