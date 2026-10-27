import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { SERVICES } from '@repo/contracts';
import { WatchlistController } from './watchlist.controller';

@Module({
  imports: [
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
  controllers: [WatchlistController],
})
export class WatchlistModule {}
