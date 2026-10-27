import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { HealthController } from './health/health.controller';
import { UsersModule } from './users/users.module';
import { PumpRadarModule } from './pump-radar/pump-radar.module';
import { WatchlistModule } from './watchlist/watchlist.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: ['.env'] }),
    UsersModule,
    PumpRadarModule,
    WatchlistModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
