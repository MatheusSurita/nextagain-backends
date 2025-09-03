import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaService } from './prisma/prisma.service';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { BalanceModule } from './balance/balance.module';
import { CoinModule } from './coins/coin.module';
import { DbModule } from './db/db.module';
import { DollarModule } from './dollar/dollar.module';
import { ExchangeModule } from './exchange/exchange.module';
import { MovementModule } from './movement/movement.module';
import { OrderbookModule } from './orderbook/orderbook.module';
import { UserModule } from './user/user.module';
import { ArbitrageModule } from './arbitrage/arbitrage.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    DbModule,
    ExchangeModule,
    CoinModule,
    OrderbookModule,
    DollarModule,
    UserModule,
    MovementModule,
    BalanceModule,
    AuthModule,
    ArbitrageModule,
  ],
  controllers: [AppController],
  providers: [PrismaService, AppService],
})
export class AppModule {}
