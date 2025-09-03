import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';
import { ExchangeWebSocketService } from '../exchange/exchange-websocket.service';

export interface ExchangePairInfo {
  exchange: string;
  type: 'spot' | 'futures';
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  isActive: boolean;
}

export interface ArbitragePair {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  spotExchanges: string[];
  futuresExchanges: string[];
  totalCoverage: number;
}

@Injectable()
export class PairDiscoveryService {
  private readonly logger = new Logger(PairDiscoveryService.name);
  private pairCache = new Map<
    string,
    { pairs: ExchangePairInfo[]; timestamp: number }
  >();
  private readonly CACHE_TTL = 3600000; // 1 hour

  constructor(
    private readonly exchangeWebSocketService: ExchangeWebSocketService,
  ) {}

  // Exchange API endpoints - APENAS as 3 exchanges selecionadas - OTIMIZADO
  private readonly exchangeApis = {
    // Spot exchanges
    binance_spot: {
      url: 'https://api.binance.com/api/v3/exchangeInfo',
      parser: this.parseBinanceSpot.bind(this),
    },
    mexc_spot: {
      url: 'https://api.mexc.com/api/v3/exchangeInfo',
      parser: this.parseMexcSpot.bind(this),
    },

    // Futures exchanges
    mexc_futures: {
      url: 'https://contract.mexc.com/api/v1/contract/detail',
      parser: this.parseMexcFutures.bind(this),
    },
  };

  async discoverArbitragePairs(): Promise<{
    arbitragePairs: ArbitragePair[];
    summary: {
      totalPairs: number;
      bestCoverage: string[];
      exchangeStats: Record<string, number>;
    };
  }> {
    this.logger.log(
      '🔍 Starting pair discovery for arbitrage opportunities...',
    );

    // Usar TODAS as exchanges configuradas, não apenas as autenticadas
    const configuredExchanges = Object.keys(this.exchangeApis);
    this.logger.log(
      `🔧 Usando exchanges configuradas: ${configuredExchanges.join(', ')}`,
    );

    if (configuredExchanges.length === 0) {
      this.logger.warn('⚠️ Nenhuma exchange configurada disponível');
      return {
        arbitragePairs: [],
        summary: {
          totalPairs: 0,
          bestCoverage: [],
          exchangeStats: {},
        },
      };
    }

    // Fetch pairs de TODAS as exchanges configuradas
    const allPairs: ExchangePairInfo[] = [];
    const fetchPromises = configuredExchanges.map(async (exchange) => {
      const config = this.exchangeApis[exchange];
      if (!config) {
        this.logger.warn(`⚠️ Configuração não encontrada para ${exchange}`);
        return;
      }

      try {
        const pairs = await this.fetchExchangePairs(exchange, config);
        allPairs.push(...pairs);
        this.logger.log(`✅ ${exchange}: ${pairs.length} pairs discovered`);
      } catch (error) {
        this.logger.error(`❌ ${exchange}: ${error.message}`);
      }
    });

    await Promise.allSettled(fetchPromises);

    // Find compatible pairs for arbitrage
    const arbitragePairs = this.findArbitragePairs(allPairs);

    // Generate summary
    const summary = this.generateSummary(arbitragePairs, allPairs);

    this.logger.log(
      `🎯 Discovery complete: ${arbitragePairs.length} arbitrage opportunities found`,
    );

    return { arbitragePairs, summary };
  }

  private async fetchExchangePairs(
    exchange: string,
    config: { url: string; parser: (data: any) => ExchangePairInfo[] },
  ): Promise<ExchangePairInfo[]> {
    // Check cache
    const cached = this.pairCache.get(exchange);
    if (cached && Date.now() - cached.timestamp < this.CACHE_TTL) {
      return cached.pairs;
    }

    try {
      const response = await axios.get(config.url, {
        timeout: 15000,
        headers: {
          'User-Agent': 'NextGain-ArbitrageBot/1.0',
          Accept: 'application/json',
        },
      });

      const pairs = config.parser(response.data);

      // Cache results
      this.pairCache.set(exchange, {
        pairs,
        timestamp: Date.now(),
      });

      return pairs;
    } catch (error) {
      this.logger.error(
        `Failed to fetch pairs from ${exchange}: ${error.message}`,
      );
      return [];
    }
  }

  private parseBinanceSpot(data: any): ExchangePairInfo[] {
    const pairs: ExchangePairInfo[] = [];

    if (data.symbols && Array.isArray(data.symbols)) {
      data.symbols.forEach((symbol: any) => {
        // Aceitar mais pares de quote assets para maximizar oportunidades
        const acceptedQuotes = ['USDT', 'USDC', 'BTC', 'ETH', 'BNB'];
        if (
          symbol.status === 'TRADING' &&
          acceptedQuotes.includes(symbol.quoteAsset) &&
          symbol.isSpotTradingAllowed !== false &&
          (!symbol.filters || symbol.filters.length > 0)
        ) {
          pairs.push({
            exchange: 'binance_spot',
            type: 'spot',
            symbol: symbol.symbol,
            baseAsset: symbol.baseAsset,
            quoteAsset: symbol.quoteAsset,
            isActive: true,
          });
        }
      });
    }

    return pairs;
  }

  private parseBybitSpot(data: any): ExchangePairInfo[] {
    const pairs: ExchangePairInfo[] = [];

    if (data.result?.list && Array.isArray(data.result.list)) {
      data.result.list.forEach((item: any) => {
        if (item.status === 'Trading' && item.quoteCoin === 'USDT') {
          pairs.push({
            exchange: 'bybit_spot',
            type: 'spot',
            symbol: item.symbol,
            baseAsset: item.baseCoin,
            quoteAsset: item.quoteCoin,
            isActive: true,
          });
        }
      });
    }

    return pairs;
  }

  private parseGateioSpot(data: any): ExchangePairInfo[] {
    const pairs: ExchangePairInfo[] = [];

    if (Array.isArray(data)) {
      data.forEach((pair: any) => {
        if (pair.trade_status === 'tradable' && pair.quote === 'USDT') {
          pairs.push({
            exchange: 'gateio_spot',
            type: 'spot',
            symbol: pair.id.replace('_', ''), // BTC_USDT -> BTCUSDT
            baseAsset: pair.base.toUpperCase(),
            quoteAsset: pair.quote.toUpperCase(),
            isActive: true,
          });
        }
      });
    }

    return pairs;
  }

  private parseMexcSpot(data: any): ExchangePairInfo[] {
    const pairs: ExchangePairInfo[] = [];

    if (data.symbols && Array.isArray(data.symbols)) {
      data.symbols.forEach((symbol: any) => {
        // Aceitar mais pares de quote assets para maximizar oportunidades
        const acceptedQuotes = ['USDT', 'USDC', 'BTC', 'ETH'];
        if (
          (symbol.status === 'ENABLED' || symbol.status === '1') &&
          acceptedQuotes.includes(symbol.quoteAsset) &&
          symbol.isSpotTradingAllowed !== false
        ) {
          pairs.push({
            exchange: 'mexc_spot',
            type: 'spot',
            symbol: symbol.symbol,
            baseAsset: symbol.baseAsset,
            quoteAsset: symbol.quoteAsset,
            isActive: true,
          });
        }
      });
    }

    return pairs;
  }

  private parseMexcFutures(data: any): ExchangePairInfo[] {
    const pairs: ExchangePairInfo[] = [];

    if (data.data && Array.isArray(data.data)) {
      data.data.forEach((contract: any) => {
        // Aceitar mais pares de quote assets para maximizar oportunidades
        const acceptedQuotes = ['USDT', 'USDC'];
        if (
          contract.state === 0 &&
          !contract.isHidden &&
          acceptedQuotes.includes(contract.quoteCoin)
        ) {
          pairs.push({
            exchange: 'mexc_futures',
            type: 'futures',
            symbol: contract.symbol.replace('_', ''), // BTC_USDT -> BTCUSDT
            baseAsset: contract.baseCoin,
            quoteAsset: contract.quoteCoin,
            isActive: true,
          });
        }
      });
    }

    return pairs;
  }

  private parseBitgetFutures(data: any): ExchangePairInfo[] {
    const pairs: ExchangePairInfo[] = [];

    if (data.data && Array.isArray(data.data)) {
      data.data.forEach((contract: any) => {
        if (
          contract.symbolStatus === 'normal' &&
          contract.quoteCoin === 'USDT'
        ) {
          pairs.push({
            exchange: 'bitget_futures',
            type: 'futures',
            symbol: contract.symbolName.replace('USDT_UMCBL', 'USDT'), // BTCUSDT_UMCBL -> BTCUSDT
            baseAsset: contract.baseCoin,
            quoteAsset: contract.quoteCoin,
            isActive: true,
          });
        }
      });
    }

    return pairs;
  }

  private findArbitragePairs(allPairs: ExchangePairInfo[]): ArbitragePair[] {
    // Group pairs by normalized symbol
    const symbolGroups = new Map<
      string,
      {
        spot: Set<string>;
        futures: Set<string>;
        baseAsset: string;
        quoteAsset: string;
      }
    >();

    allPairs.forEach((pair) => {
      const normalizedSymbol = this.normalizeSymbol(pair.symbol);

      if (!symbolGroups.has(normalizedSymbol)) {
        symbolGroups.set(normalizedSymbol, {
          spot: new Set(),
          futures: new Set(),
          baseAsset: pair.baseAsset,
          quoteAsset: pair.quoteAsset,
        });
      }

      const group = symbolGroups.get(normalizedSymbol)!;
      if (pair.type === 'spot') {
        group.spot.add(pair.exchange);
      } else {
        group.futures.add(pair.exchange);
      }
    });

    // Find symbols that have both spot and futures coverage
    const arbitragePairs: ArbitragePair[] = [];

    symbolGroups.forEach((group, symbol) => {
      if (group.spot.size > 0 && group.futures.size > 0) {
        arbitragePairs.push({
          symbol,
          baseAsset: group.baseAsset,
          quoteAsset: group.quoteAsset,
          spotExchanges: Array.from(group.spot),
          futuresExchanges: Array.from(group.futures),
          totalCoverage: group.spot.size + group.futures.size,
        });
      }
    });

    // Sort by total coverage (more exchanges = better liquidity/opportunities)
    return arbitragePairs.sort((a, b) => b.totalCoverage - a.totalCoverage);
  }

  private normalizeSymbol(symbol: string): string {
    return symbol
      .toUpperCase()
      .replace(/[-_/]/g, '')
      .replace('PERP', '')
      .replace('SWAP', '')
      .replace('UMCBL', '');
  }

  private generateSummary(
    arbitragePairs: ArbitragePair[],
    allPairs: ExchangePairInfo[],
  ) {
    const exchangeStats: Record<string, number> = {};

    // Count pairs per exchange
    allPairs.forEach((pair) => {
      exchangeStats[pair.exchange] = (exchangeStats[pair.exchange] || 0) + 1;
    });

    // Get top pairs by coverage
    const bestCoverage = arbitragePairs
      .slice(0, 20)
      .map((pair) => `${pair.symbol} (${pair.totalCoverage} exchanges)`);

    return {
      totalPairs: arbitragePairs.length,
      bestCoverage,
      exchangeStats,
    };
  }

  // Get specific arbitrage pairs for monitoring
  async getTopArbitragePairs(limit: number = 50): Promise<string[]> {
    const { arbitragePairs } = await this.discoverArbitragePairs();
    return arbitragePairs.slice(0, limit).map((pair) => pair.symbol);
  }

  // Get pairs that are available on specific exchange combinations
  async getPairsForExchanges(
    spotExchanges: string[],
    futuresExchanges: string[],
  ): Promise<string[]> {
    const { arbitragePairs } = await this.discoverArbitragePairs();

    return arbitragePairs
      .filter(
        (pair) =>
          spotExchanges.some((ex) => pair.spotExchanges.includes(ex)) &&
          futuresExchanges.some((ex) => pair.futuresExchanges.includes(ex)),
      )
      .map((pair) => pair.symbol);
  }
}
