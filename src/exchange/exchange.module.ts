import { Module } from '@nestjs/common';
import { DbModule } from 'src/db/db.module';
import { DollarModule } from 'src/dollar/dollar.module';
import { ExchangeService } from './exchange.service';
import { ExchangeController } from './exchange.controller';
import { ExchangeGateway } from './exchange.gateway';
import { ExchangeWebSocketService } from './exchange-websocket.service';
import { RealtimePriceGateway } from './realtime-price.gateway';
import { RealtimePriceCacheService } from './realtime-price-cache.service';
import { AuthenticatedExchangeService } from './authenticated-exchange.service';

@Module({
  imports: [DbModule, DollarModule],
  providers: [
    ExchangeService,
    ExchangeGateway,
    ExchangeWebSocketService,
    RealtimePriceGateway,
    RealtimePriceCacheService,
    AuthenticatedExchangeService,
  ],
  exports: [
    ExchangeService,
    ExchangeGateway,
    ExchangeWebSocketService,
    RealtimePriceCacheService,
    AuthenticatedExchangeService,
  ],
  controllers: [ExchangeController],
})
export class ExchangeModule {}
