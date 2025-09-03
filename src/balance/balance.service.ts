import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBalanceDto } from './dto/create-balance.dto';

@Injectable()
export class BalanceService {
  constructor(private prisma: PrismaService) {}

  async createOrUpdate(createBalanceDto: CreateBalanceDto) {
    const { userId, exchangeId: exchangeName, balance } = createBalanceDto;

    console.log('createBalanceDto:', createBalanceDto);

    try {
      const exchange = await this.prisma.exchange.findFirst({
        where: { name: exchangeName },
      });

      if (!exchange) {
        console.error('Exchange not found with name:', exchangeName);
        throw new Error('Exchange not found');
      }

      const result = await this.prisma.balance.upsert({
        where: {
          userId_exchangeId: {
            userId,
            exchangeId: exchange.id,
          },
        },
        update: {
          balance,
          updatedAt: new Date(),
        },
        create: {
          userId,
          exchangeId: exchange.id,
          balance,
        },
      });

      console.log('Upsert result:', result);
      return result;
    } catch (error) {
      console.error('Error in createOrUpdate:', error);
      throw error;
    }
  }

  async getBalancesByUser(userId: string) {
    console.log('Fetching balances for userId:', userId);
    try {
      const balances = await this.prisma.balance.findMany({
        where: { userId },
        include: { exchange: true },
      });
      return balances;
    } catch (error) {
      console.error('Error in getBalancesByUser:', error);
      throw error;
    }
  }

  async getBalanceHistory(userId: string) {
    try {
      return await this.prisma.balance.findMany({
        where: { userId },
        orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
      });
    } catch (error) {
      throw error;
    }
  }
}
