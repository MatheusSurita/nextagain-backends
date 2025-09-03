import { Controller, Get } from '@nestjs/common';
import { CoinService } from './coin.service';

@Controller('coins')
export class CoinController {
  constructor(private readonly coinService: CoinService) {}

  @Get('markets')
  async getCoins() {
    const coins = await this.coinService.getCoins();
    return coins.map((coin) => ({
      label: coin.name,
      ticker: coin.ticker || null,
      value: coin.id,
      icon: coin.image_url,
    }));
  }
}
