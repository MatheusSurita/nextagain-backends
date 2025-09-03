import { Module } from '@nestjs/common';
import { ArbitrageController } from './arbitrage.controller';
import { ArbitrageService } from './arbitrage.service';
import { PairDiscoveryService } from './pair-discovery.service';
import { TradingPairsService } from './trading-pairs.service';
import { CoinSyncService } from './coin-sync.service';
import { ArbitrageGateway } from './arbitrage.gateway';
import { DirectArbitrageService } from './direct-arbitrage.service';
import { OptimizedArbitrageService } from './optimized-arbitrage.service';
import { ArbitrageProxyService } from './arbitrage-proxy.service';
import { ExchangeModule } from '../exchange/exchange.module';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [ExchangeModule, PrismaModule],
  controllers: [ArbitrageController],
  providers: [
    ArbitrageService,
    PairDiscoveryService,
    TradingPairsService,
    CoinSyncService,
    ArbitrageGateway,
    DirectArbitrageService,
    OptimizedArbitrageService,
    ArbitrageProxyService,
  ],
  exports: [
    ArbitrageService,
    PairDiscoveryService,
    TradingPairsService,
    CoinSyncService,
    DirectArbitrageService,
    OptimizedArbitrageService,
  ],
})
export class ArbitrageModule {}
