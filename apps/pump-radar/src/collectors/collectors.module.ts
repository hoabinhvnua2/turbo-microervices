import { Module } from '@nestjs/common';
import { BinanceCollectorService } from './binance-collector.service';
import { CoinGeckoCollectorService } from './coingecko-collector.service';
import { DefiLlamaCollectorService } from './defillama-collector.service';
import { GithubCollectorService } from './github-collector.service';
import { GoogleTrendsCollectorService } from './google-trends-collector.service';
import { CoinMarketCalCollectorService } from './coinmarketcal-collector.service';
import { CoinGlassCollectorService } from './coinglass-collector.service';
import { OnchainSupplyCollectorService } from './onchain-supply-collector.service';
import { StablecoinCollectorService } from './stablecoin-collector.service';
import { LunarCrushCollectorService } from './lunarcrush-collector.service';
import { SmartMoneyCollectorService } from './smartmoney-collector.service';

@Module({
  providers: [
    BinanceCollectorService,
    CoinGeckoCollectorService,
    DefiLlamaCollectorService,
    GithubCollectorService,
    GoogleTrendsCollectorService,
    CoinMarketCalCollectorService,
    CoinGlassCollectorService,
    OnchainSupplyCollectorService,
    StablecoinCollectorService,
    LunarCrushCollectorService,
    SmartMoneyCollectorService,
  ],
  exports: [
    BinanceCollectorService,
    CoinGeckoCollectorService,
    DefiLlamaCollectorService,
    GithubCollectorService,
    GoogleTrendsCollectorService,
    CoinMarketCalCollectorService,
    CoinGlassCollectorService,
    OnchainSupplyCollectorService,
    StablecoinCollectorService,
    LunarCrushCollectorService,
    SmartMoneyCollectorService,
  ],
})
export class CollectorsModule {}
