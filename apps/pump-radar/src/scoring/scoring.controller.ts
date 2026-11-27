import {
  Controller,
  Get,
  Param,
  Query,
  NotFoundException,
  DefaultValuePipe,
  ParseIntPipe,
} from '@nestjs/common';
import { ScoringService } from './scoring.service';

@Controller()
export class ScoringController {
  constructor(private readonly scoring: ScoringService) {}

  @Get('scores')
  getScores(@Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number) {
    return this.scoring.getLatestScores(limit);
  }

  @Get('scores/:symbol')
  async getScore(@Param('symbol') symbol: string) {
    const score = await this.scoring.getScoreForSymbol(symbol.toUpperCase());
    if (!score) throw new NotFoundException(`No score for ${symbol}`);
    return score;
  }

  @Get('signals')
  getSignals(
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
    @Query('status') status?: string,
  ) {
    return this.scoring.getSignals(limit, status);
  }

  @Get('metrics/precision')
  getPrecision() {
    return this.scoring.getRollingPrecision();
  }

  // NOTE: GET 'metrics/monitor' sống ở MonitoringController (P5-1) để tránh
  // route collision — cả hai controller đều @Controller() root. Xem P0-4.
}
