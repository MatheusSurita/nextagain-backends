import { Injectable } from '@nestjs/common';
import { subHours } from 'date-fns';
import { PrismaService } from '../prisma/prisma.service';
import { CreateMovementDto } from './dto/create-movement.dto';

@Injectable()
export class MovementService {
  constructor(private prisma: PrismaService) {}

  async create(createMovementDto: CreateMovementDto) {
    const {
      selectedBuyBroker,
      selectedSellBroker,
      selectedCurrency,
      volume,
      buyPrice,
      sellPrice,
      brokerBuyIcon,
      brokerSellIcon,
      currencyIcon,
      userId,
    } = createMovementDto;

    const movement = await this.prisma.movement.create({
      data: {
        selectedBuyBroker,
        selectedSellBroker,
        selectedCurrency,
        volume,
        buyPrice,
        sellPrice,
        brokerBuyIcon,
        brokerSellIcon,
        currencyIcon,
        user: { connect: { id: userId } },
      },
    });

    return movement;
  }

  async findAllByUser(userId: string) {
    return this.prisma.movement.findMany({
      where: {
        userId: userId,
      },
    });
  }

  async findRecentByUser(userId: string) {
    const twentyFourHoursAgo = subHours(new Date(), 24);
    return this.prisma.movement.findMany({
      where: {
        userId: userId,
        createdAt: {
          gte: twentyFourHoursAgo,
        },
      },
    });
  }
}
