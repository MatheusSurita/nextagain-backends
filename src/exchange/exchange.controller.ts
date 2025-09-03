import { Controller, Get, Query } from '@nestjs/common';
import { ExchangeService } from './exchange.service';
import { ExchangeWebSocketService } from './exchange-websocket.service';
import { RealtimePriceCacheService } from './realtime-price-cache.service';

@Controller('exchanges')
export class ExchangeController {
  constructor(
    private exchangeService: ExchangeService,
    private webSocketService: ExchangeWebSocketService,
    private priceCache: RealtimePriceCacheService,
  ) {}

  @Get()
  getAllExchanges() {
    return this.exchangeService.getExchanges();
  }

  @Get('realtime-prices')
  getRealtimePrices(
    @Query('buyExchanges') buyExchanges?: string,
    @Query('sellExchanges') sellExchanges?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
    @Query('isFutures') isFutures?: string,
    @Query('isChecked') isChecked?: string,
  ) {
    const limitNum = limit ? parseInt(limit) : 10;
    const cursorNum = cursor ? parseInt(cursor) : 0;
    const isFuturesBool = isFutures === 'true';
    const isCheckedBool = isChecked === 'true';

    const buyExchangesArray = buyExchanges ? buyExchanges.split(',') : [];
    const sellExchangesArray = sellExchanges ? sellExchanges.split(',') : [];

    return this.exchangeService.getRealtimePrices({
      buyExchanges: buyExchangesArray,
      sellExchanges: sellExchangesArray,
      limit: limitNum,
      cursor: cursorNum,
      isFutures: isFuturesBool,
      isChecked: isCheckedBool,
    });
  }

  @Get('cache-status')
  getCacheStatus() {
    return {
      status: 'active',
      message: 'Ultra-fast arbitrage system ready',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('connection-status')
  getConnectionStatus() {
    const connections = this.webSocketService.getAllConnectionStatuses();
    const priceStats = this.webSocketService.getPriceDataStats();
    const cacheStats = this.priceCache.getCacheStats();

    return {
      websockets: connections,
      priceData: priceStats,
      cache: cacheStats,
      timestamp: new Date().toISOString(),
      summary: {
        connectedExchanges: Object.values(connections).filter(
          (status) => status === 'connected',
        ).length,
        totalExchanges: Object.keys(connections).length,
        freshPrices: priceStats.freshPairs,
        totalPrices: priceStats.totalPairs,
        arbitrageOpportunities: cacheStats.arbitrageOpportunities || 0,
      },
    };
  }

  @Get('force-reconnect')
  forceReconnect() {
    // Force subscribe to popular symbols
    const symbols = [
      'BTCUSDT',
      'ETHUSDT',
      'SOLUSDT',
      'ADAUSDT',
      'DOTUSDT',
      'MATICUSDT',
      'AVAXUSDT',
      'LINKUSDT',
      'UNIUSDT',
      'ATOMUSDT',
      'XRPUSDT',
      'BNBUSDT',
      'DOGEUSDT',
      'SHIBUSDT',
    ];

    this.webSocketService.forceSubscribeToSymbols(symbols);

    return {
      message: `Forced subscription to ${symbols.length} symbols across all exchanges`,
      symbols,
      timestamp: new Date().toISOString(),
    };
  }
}
