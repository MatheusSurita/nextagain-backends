// src/balance/balance.module.ts
import { Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { BalanceController } from './balance.controller';
import { BalanceService } from './balance.service';
import { BalanceGateway } from './balance.gateway';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [BalanceController],
  providers: [BalanceService, PrismaService, BalanceGateway],
  exports: [BalanceService, BalanceGateway],
})
export class BalanceModule {}
