import { Module } from '@nestjs/common';
import { CoinModule } from 'src/coins/coin.module';
import { DollarModule } from 'src/dollar/dollar.module';
import { ExchangeModule } from 'src/exchange/exchange.module';
import { UserModule } from 'src/user/user.module';
import { OrderbookController } from './orderbook.controller';
import { OrderbookService } from './orderbook.service';
import { OrderbookGateway } from './orderbook.gateway';
import { DbModule } from 'src/db/db.module';
import { JwtModule } from '@nestjs/jwt';

@Module({
  imports: [
    ExchangeModule,
    CoinModule,
    DollarModule,
    UserModule,
    DbModule,
    JwtModule.register({
      secret: process.env.JWT_SECRET || 'your-secret-key',
      signOptions: { expiresIn: '24h' },
    }),
  ],
  providers: [OrderbookService, OrderbookGateway],
  exports: [OrderbookService, OrderbookGateway],
  controllers: [OrderbookController],
})
export class OrderbookModule {}
