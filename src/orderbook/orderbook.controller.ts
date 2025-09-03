import {
  Controller,
  Get,
  ParseArrayPipe,
  ParseBoolPipe,
  ParseFloatPipe,
  ParseIntPipe,
  Query,
} from '@nestjs/common';
import { OrderbookService } from './orderbook.service';

@Controller('orderbook')
export class OrderbookController {
  constructor(private readonly orderbookService: OrderbookService) {}

  @Get('/dollar')
  async getDollar(): Promise<{
    dollar: number;
    dollarKrw: number;
    dollarJpy: number;
    dollarThb: number;
    dollarEur: number;
  }> {
    return await this.orderbookService.getDollar();
  }

  @Get('/getPaginated')
  async getPaginated(
    @Query('buyExchanges') buyExchanges?: string,
    @Query('sellExchanges') sellExchanges?: string,
    @Query('email') email?: string,
    @Query('isChecked') isChecked?: string,
    @Query('dollarValue') dollarValue?: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
    @Query('isFutures') isFutures?: string,
  ) {
    // Parse parâmetros com valores padrão
    const buyExchangesArray = buyExchanges ? buyExchanges.split(',') : [];
    const sellExchangesArray = sellExchanges ? sellExchanges.split(',') : [];
    const isCheckedBool = isChecked === 'true';
    const dollarValueNum = dollarValue ? parseFloat(dollarValue) : 1.0;
    const cursorNum = cursor ? parseInt(cursor) : 0;
    const limitNum = limit ? parseInt(limit) : 10;
    const isFuturesBool = isFutures === 'true';
    const responseGetPaginated = this.orderbookService.getPaginatedOptimized({
      buyExchanges: buyExchangesArray,
      sellExchanges: sellExchangesArray,
      email,
      isChecked: isCheckedBool,
      dollarValue: dollarValueNum,
      cursor: cursorNum,
      limit: limitNum,
      isFutures: isFuturesBool,
    });

    return responseGetPaginated;
  }
}
