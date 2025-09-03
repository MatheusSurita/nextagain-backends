import { Inject, Injectable } from '@nestjs/common';
import { Coin } from '@prisma/client';
import { DbService } from 'src/db/db.service';

@Injectable()
export class CoinService {
  private coins: (Coin & {
    ExchangeCoinTax: {
      exchange: {
        name: string;
        fee: number;
        convert: boolean;
        image_url: string | null;
      };
      tax: number;
    }[];
  })[] = [];

  constructor(
    @Inject(DbService)
    private readonly prisma: DbService,
  ) {
    this.updateCoins();
  }

  public async updateCoins(): Promise<void> {
    this.coins = await this.prisma.coin.findMany({
      where: {
        active: true,
      },
      include: {
        ExchangeCoinTax: {
          where: {
            active: true,
          },
          select: {
            tax: true,
            exchange: {
              select: {
                name: true,
                fee: true,
                convert: true,
                image_url: true,
                active: true,
              },
            },
          },
        },
      },
    });
  }

  public getCoins() {
    return this.coins;
  }
}
