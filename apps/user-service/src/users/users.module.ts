import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { SERVICES } from '@repo/contracts';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [
    // Event bus: publishes domain events to Redis for other services to consume.
    ClientsModule.registerAsync([
      {
        name: SERVICES.EVENT_BUS,
        inject: [ConfigService],
        useFactory: (config: ConfigService) => {
          const url = new URL(config.get<string>('REDIS_URL', 'redis://localhost:6379'));
          return {
            transport: Transport.REDIS,
            options: {
              host: url.hostname,
              port: Number(url.port || 6379),
              password: url.password || undefined,
            },
          };
        },
      },
    ]),
  ],
  controllers: [UsersController],
  providers: [UsersService],
})
export class UsersModule {}
