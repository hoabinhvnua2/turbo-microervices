import { Module } from '@nestjs/common';
import { PumpRadarController } from './pump-radar.controller';

@Module({
  controllers: [PumpRadarController],
})
export class PumpRadarModule {}
