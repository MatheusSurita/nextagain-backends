import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';

export interface OptimizedArbitrageOpportunity {
  id: string;
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  category: string; // DeFi, Meme, Gaming, Layer1, etc

  // Spot data
  spotExchange: string;
  spotBuyPrice: number;
  spotBidPrice: number;
  spotAskPrice: number;

  // Futures data
  futuresExchange: string;
  futuresSellPrice: number;
  futuresBidPrice: number;
  futuresAskPrice: number;

  // Arbitragem
  spread: number;
  spreadPercent: number;
  estimatedProfit: number;
  recommendation: string;

  // Fees
  spotFee: number;
  futuresFee: number;
  totalFees: number;
  netProfit: number;
  netProfitPercent: number;

  // Performance metrics
  latency: number;
  dataAge: number;

  // Timestamps
  timestamp: Date;
}

@Injectable()
export class OptimizedArbitrageService {
  private readonly logger = new Logger(OptimizedArbitrageService.name);

  // Cache otimizado com TTL curto
  private priceCache: Map<string, { price: any; timestamp: number }> =
    new Map();
  private readonly CACHE_TTL = 5000; // 5 segundos apenas

  // Pool de conexões ultra otimizada para velocidade máxima
  private readonly axiosInstance = axios.create({
    timeout: 1500, // Reduzido para 1.5 segundos
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      Accept: 'application/json',
      'Accept-Encoding': 'gzip, deflate, br',
      Connection: 'keep-alive',
      'Cache-Control': 'no-cache',
    },
  });

  constructor() {
    this.logger.log('🚀 Optimized Arbitrage Service inicializado');

    // Limpar cache a cada 10 segundos
    setInterval(() => {
      this.cleanCache();
    }, 10000);
  }

  /**
   * Lista expandida de tokens por categoria
   */
  private getTokensByCategory() {
    return {
      // Top Market Cap
      Top: [
        'BTCUSDT',
        'ETHUSDT',
        'SOLUSDT',
        'XRPUSDT',
        'ADAUSDT',
        'AVAXUSDT',
        'DOTUSDT',
        'LINKUSDT',
        'MATICUSDT',
        'UNIUSDT',
        'LTCUSDT',
        'BCHUSDT',
      ],

      // DeFi Tokens
      DeFi: [
        'AAVEUSDT',
        'COMPUSDT',
        'YFIUSDT',
        'CRVUSDT',
        'SUSHIUSDT',
        '1INCHUSDT',
        'MKRUSDT',
        'SNXUSDT',
        'BALAUSDT',
        'ZRXUSDT',
        'KNCUSDT',
        'LRCUSDT',
        'BANCUSDT',
        'RENUSDT',
        'CAKEUSDT',
        'ALPACAUSDT',
        'BADGERUSDT',
        'FARMUSDT',
        'MIRUSDT',
        'RAIUSDT',
        'ALCXUSDT',
        'CVXUSDT',
      ],

      // Meme Coins
      Meme: [
        'DOGEUSDT',
        'SHIBUSDT',
        'PEPEUSDT',
        'WIFUSDT',
        'BONKUSDT',
        'FLOKIUSDT',
        'BABYDOGEUSDT',
        'SAFEUSDT',
        'AKITAUSDT',
        'HOKAUSDT',
        'KISHUUSDT',
        'SAMOUSDT',
        'CATUSDT',
        'LADYSUSDT',
        'TURTLEUSDT',
        'MEMEUDT',
      ],

      // Gaming & Metaverse
      Gaming: [
        'AXSUSDT',
        'SLPUSDT',
        'SANDUSDT',
        'MANAUSDT',
        'ENJUSDT',
        'GALAUSDT',
        'CHZUSDT',
        'FLOWUSDT',
        'APESUSDT',
        'IMXUSDT',
        'GMTUSDT',
        'STEPNUSDT',
        'RONINUSDT',
        'ALICEUSDT',
        'TLMUSDT',
        'DEGOUSDT',
        'YGGUSDT',
        'MCUSDT',
        'NFTUSDT',
        'SUPERUSDT',
        'ILUVUSDT',
        'MAGICUSDT',
      ],

      // Layer 1 Protocols
      Layer1: [
        'ADAUSDT',
        'SOLUSDT',
        'AVAXUSDT',
        'DOTUSDT',
        'ATOMUSDT',
        'NEARUSDT',
        'ALGOUSDT',
        'EGLDUSDT',
        'FTMUSDT',
        'ONEUSDT',
        'ZILUSDT',
        'ICPUSDT',
        'KASUSDT',
        'APTUSDT',
        'SUIUSDT',
        'INJUSDT',
        'SEIUSDT',
        'STRKUSDT',
      ],

      // Layer 2 & Scaling
      Layer2: [
        'MATICUSDT',
        'OPUSDT',
        'ARBUSDT',
        'LRCUSDT',
        'METISUSDT',
        'SKLAUSDT',
        'IMXUSDT',
        'STGUSDT',
        'CELUSDT',
        'GLMRUSDT',
        'CTSIUSDT',
      ],

      // AI & Big Data
      AI: [
        'AGIXUSDT',
        'FETUSDT',
        'OCEANUSDT',
        'RNDRLUSDT',
        'GRTUSDT',
        'LINKUSDT',
        'NUMUSDT',
        'CTXCUSDT',
        'AIUSDT',
        'PHAUSDT',
        'COTIUSDT',
      ],

      // Privacy Coins
      Privacy: [
        'XMRUSDT',
        'ZECUSDT',
        'DASHUSDT',
        'SCRTUSDT',
        'ROSEUSDT',
        'MOBUSDT',
        'PIVXUSDT',
        'BEAMUSDT',
      ],

      // Infrastructure
      Infra: [
        'FILUSDT',
        'ARUSDT',
        'STORJUSDT',
        'HNTUSDT',
        'IOTAUSDT',
        'ICXUSDT',
        'QTUMUSDT',
        'WAVESUSDT',
        'LSKUSDT',
      ],

      // Exchange Tokens
      Exchange: [
        'BNBUSDT',
        'CROUSdt',
        'FTTUSDT',
        'UNIUSDT',
        'KCSUSDT',
        'OKBUSDT',
        'HTUSDT',
        'BTTUSDT',
      ],

      // Emerging Sectors
      RWA: [
        // Real World Assets
        'ONDOUSDT',
        'RIOUSDT',
        'CFGUSDT',
        'POLYSUSDT',
        'TREUSDT',
      ],

      // New Narratives 2024-2025
      Trending: [
        'SUIUSDT',
        'APTUSDT',
        'OPUSDT',
        'ARBUSDT',
        'BLURUSDT',
        'TIAUSDT',
        'LDOUSDT',
        'JUPUSDT',
        'DYMUSDT',
        'ALTUSDT',
        'PYTHUSDT',
        'WUSDT',
      ],
    };
  }

  /**
   * Buscar oportunidades otimizadas com múltiplas categorias
   */
  async findOptimizedArbitrageOpportunities(
    categories: string[] = ['Top', 'DeFi', 'Meme', 'Gaming', 'Layer1'],
    minSpreadPercent: number = 0.005, // 0.005% = bem baixo
    maxSymbols: number = 200,
  ): Promise<{
    opportunities: OptimizedArbitrageOpportunity[];
    stats: {
      totalSymbolsTested: number;
      validPricesFound: number;
      totalOpportunities: number;
      bestSpread: number;
      averageSpread: number;
      averageLatency: number;
      categoriesAnalyzed: string[];
      categoryStats: Record<string, number>;
    };
  }> {
    const startTime = Date.now();
    this.logger.log(
      `🚀 Iniciando arbitragem otimizada para categorias: ${categories.join(', ')}`,
    );

    const tokensByCategory = this.getTokensByCategory();
    const allSymbols = new Set<string>();

    // Coletar símbolos por categoria
    categories.forEach((category) => {
      if (tokensByCategory[category]) {
        tokensByCategory[category].forEach((symbol) => allSymbols.add(symbol));
      }
    });

    const symbolsToTest = Array.from(allSymbols).slice(0, maxSymbols);
    this.logger.log(`📊 Testando ${symbolsToTest.length} símbolos únicos`);

    const opportunities: OptimizedArbitrageOpportunity[] = [];
    const latencies: number[] = [];
    let validPricesFound = 0;
    const categoryStats: Record<string, number> = {};

    // Processar APENAS os primeiros símbolos para reduzir latência drasticamente
    const maxSymbolsForSpeed = Math.min(symbolsToTest.length, 15); // Máximo 15 símbolos
    const fastSymbols = symbolsToTest.slice(0, maxSymbolsForSpeed);
    
    // Processar todos em paralelo sem lotes para máxima velocidade
    const allPromises = fastSymbols.map(async (symbol) => {
      const requestStart = Date.now();

      try {
        // Buscar preços em paralelo com timeout ultra baixo
        const [binanceSpot, mexcFutures] = await Promise.allSettled([
          this.getOptimizedBinanceSpotPrice(symbol),
          this.getOptimizedMEXCFuturesPrice(symbol),
        ]);

        const requestLatency = Date.now() - requestStart;
        latencies.push(requestLatency);

        const binanceResult = binanceSpot.status === 'fulfilled' ? binanceSpot.value : null;
        const mexcResult = mexcFutures.status === 'fulfilled' ? mexcFutures.value : null;

        if (binanceResult) validPricesFound++;
        if (mexcResult) validPricesFound++;

        // Determinar categoria do token
        const category = this.getTokenCategory(symbol, tokensByCategory);
        categoryStats[category] = (categoryStats[category] || 0) + 1;

        // Calcular arbitragem
        if (binanceResult && mexcResult) {
          const opportunity = this.calculateOptimizedArbitrage(
            symbol,
            category,
            'binance_spot',
            'mexc_futures',
            binanceResult,
            mexcResult,
            minSpreadPercent,
            requestLatency,
          );

          if (opportunity) {
            opportunities.push(opportunity);
          }
        }
      } catch (error) {
        this.logger.debug(`Erro ao processar ${symbol}: ${error.message}`);
      }
    });

    // Aguardar todos com timeout global de 5 segundos
    await Promise.allSettled(allPromises);

    // Ordenar por melhor spread
    opportunities.sort((a, b) => b.netProfitPercent - a.netProfitPercent);

    const totalTime = Date.now() - startTime;
    const stats = {
      totalSymbolsTested: symbolsToTest.length,
      validPricesFound,
      totalOpportunities: opportunities.length,
      bestSpread:
        opportunities.length > 0 ? opportunities[0].netProfitPercent : 0,
      averageSpread:
        opportunities.length > 0
          ? opportunities.reduce((sum, op) => sum + op.netProfitPercent, 0) /
            opportunities.length
          : 0,
      averageLatency:
        latencies.length > 0
          ? latencies.reduce((a, b) => a + b, 0) / latencies.length
          : 0,
      categoriesAnalyzed: categories,
      categoryStats,
    };

    this.logger.log(
      `💰 Encontradas ${opportunities.length} oportunidades em ${totalTime}ms`,
    );
    this.logger.log(`⚡ Latência média: ${stats.averageLatency.toFixed(0)}ms`);

    return { opportunities: opportunities.slice(0, 50), stats };
  }

  /**
   * Buscar preço otimizado da Binance com cache inteligente
   */
  private async getOptimizedBinanceSpotPrice(
    symbol: string,
  ): Promise<any | null> {
    const cacheKey = `binance_${symbol}`;
    const cached = this.priceCache.get(cacheKey);

    if (cached && Date.now() - cached.timestamp < this.CACHE_TTL) {
      return cached.price;
    }

    try {
      const response = await this.axiosInstance.get(
        `https://api.binance.com/api/v3/ticker/bookTicker?symbol=${symbol}`,
      );

      if (response.data) {
        const data = response.data;
        const priceData = {
          bidPrice: parseFloat(data.bidPrice) || 0,
          askPrice: parseFloat(data.askPrice) || 0,
          lastPrice:
            (parseFloat(data.bidPrice) + parseFloat(data.askPrice)) / 2,
          timestamp: Date.now(),
        };

        // Cache por 5 segundos
        this.priceCache.set(cacheKey, {
          price: priceData,
          timestamp: Date.now(),
        });
        return priceData;
      }
    } catch (error) {
      this.logger.debug(`Binance ${symbol}: ${error.message}`);
    }

    return null;
  }

  /**
   * Buscar preço otimizado da MEXC Futures com diferentes endpoints
   */
  private async getOptimizedMEXCFuturesPrice(
    symbol: string,
  ): Promise<any | null> {
    const cacheKey = `mexc_futures_${symbol}`;
    const cached = this.priceCache.get(cacheKey);

    if (cached && Date.now() - cached.timestamp < this.CACHE_TTL) {
      return cached.price;
    }

    // Converter BTCUSDT para BTC_USDT (formato MEXC Futures)
    const mexcSymbol = symbol.includes('USDT')
      ? symbol.replace('USDT', '_USDT')
      : symbol.replace('USDC', '_USDC');

    // Tentar múltiplos endpoints da MEXC
    const endpoints = [
      `https://contract.mexc.com/api/v1/contract/ticker?symbol=${mexcSymbol}`,
      `https://futures.mexc.com/api/v1/contract/ticker?symbol=${mexcSymbol}`,
      `https://contract.mexc.com/api/v1/contract/depth?symbol=${mexcSymbol}&limit=5`,
    ];

    for (const endpoint of endpoints) {
      try {
        const response = await this.axiosInstance.get(endpoint, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; TradingBot/1.0)',
            Accept: 'application/json',
            Origin: 'https://futures.mexc.com',
            Referer: 'https://futures.mexc.com/',
          },
        });

        if (response.data) {
          let priceData = null;

          if (response.data.data) {
            // Formato padrão do ticker
            const data = response.data.data;
            const bid = parseFloat(data.bid1) || parseFloat(data.bidPrice) || 0;
            const ask = parseFloat(data.ask1) || parseFloat(data.askPrice) || 0;
            const last =
              parseFloat(data.lastPrice) || parseFloat(data.price) || 0;

            priceData = {
              bidPrice: bid > 0 ? bid : last * 0.9995,
              askPrice: ask > 0 ? ask : last * 1.0005,
              lastPrice: last || (bid + ask) / 2,
              timestamp: Date.now(),
            };
          } else if (response.data.bids && response.data.asks) {
            // Formato orderbook
            const bestBid = parseFloat(response.data.bids[0][0]) || 0;
            const bestAsk = parseFloat(response.data.asks[0][0]) || 0;

            priceData = {
              bidPrice: bestBid,
              askPrice: bestAsk,
              lastPrice: (bestBid + bestAsk) / 2,
              timestamp: Date.now(),
            };
          }

          if (priceData && priceData.bidPrice > 0 && priceData.askPrice > 0) {
            this.priceCache.set(cacheKey, {
              price: priceData,
              timestamp: Date.now(),
            });
            return priceData;
          }
        }
      } catch (error) {
        this.logger.debug(`MEXC ${endpoint} ${symbol}: ${error.message}`);
        continue;
      }
    }

    return null;
  }

  /**
   * Determinar categoria do token
   */
  private getTokenCategory(symbol: string, tokensByCategory: any): string {
    for (const [category, tokens] of Object.entries(tokensByCategory)) {
      if ((tokens as string[]).includes(symbol)) {
        return category;
      }
    }
    return 'Other';
  }

  /**
   * Calcular arbitragem otimizada
   */
  private calculateOptimizedArbitrage(
    symbol: string,
    category: string,
    spotExchange: string,
    futuresExchange: string,
    spotPrice: any,
    futuresPrice: any,
    minSpreadPercent: number,
    latency: number,
  ): OptimizedArbitrageOpportunity | null {
    const spotBuyPrice = spotPrice.askPrice;
    const futuresSellPrice = futuresPrice.bidPrice;

    if (spotBuyPrice <= 0 || futuresSellPrice <= 0) return null;

    // Taxas otimizadas
    const spotFee =
      this.getOptimizedExchangeFee(spotExchange, 'spot') * spotBuyPrice;
    const futuresFee =
      this.getOptimizedExchangeFee(futuresExchange, 'futures') *
      futuresSellPrice;
    const totalFees = spotFee + futuresFee;

    // Calcular spreads
    const spread = futuresSellPrice - spotBuyPrice;
    const spreadPercent = (spread / spotBuyPrice) * 100;
    const netProfit = spread - totalFees;
    const netProfitPercent = (netProfit / spotBuyPrice) * 100;

    // Filtro otimizado para spreads muito baixos
    if (netProfitPercent < minSpreadPercent || netProfit <= 0) return null;

    return {
      id: `${symbol}_${spotExchange}_${futuresExchange}_${Date.now()}`,
      symbol,
      baseAsset: symbol.replace('USDT', '').replace('USDC', ''),
      quoteAsset: symbol.includes('USDT') ? 'USDT' : 'USDC',
      category,

      spotExchange,
      spotBuyPrice,
      spotBidPrice: spotPrice.bidPrice,
      spotAskPrice: spotPrice.askPrice,

      futuresExchange,
      futuresSellPrice,
      futuresBidPrice: futuresPrice.bidPrice,
      futuresAskPrice: futuresPrice.askPrice,

      spread,
      spreadPercent,
      estimatedProfit: netProfit,
      recommendation: `💰 ${category} | Comprar ${symbol} SPOT → Vender FUTURES | Spread: ${netProfitPercent.toFixed(3)}%`,

      spotFee,
      futuresFee,
      totalFees,
      netProfit,
      netProfitPercent,

      latency,
      dataAge:
        Date.now() -
        Math.min(spotPrice.timestamp || 0, futuresPrice.timestamp || 0),

      timestamp: new Date(),
    };
  }

  /**
   * Taxas otimizadas por exchange
   */
  private getOptimizedExchangeFee(
    exchangeId: string,
    type: 'spot' | 'futures',
  ): number {
    const fees = {
      binance_spot: 0.0008, // 0.08% com desconto VIP
      mexc_spot: 0.0002, // 0.02% taker
      mexc_futures: 0.0004, // 0.04% taker otimizado
    };

    return fees[exchangeId] || 0.001;
  }

  /**
   * Testar conectividade otimizada
   */
  async testOptimizedConnectivity(): Promise<{
    binance: { status: string; latency: number; error?: string };
    mexc_futures: { status: string; latency: number; error?: string };
    summary: { totalOnline: number; averageLatency: number };
  }> {
    const results: {
      binance: { status: string; latency: number; error?: string };
      mexc_futures: { status: string; latency: number; error?: string };
      summary: { totalOnline: number; averageLatency: number };
    } = {
      binance: { status: 'unknown', latency: 0 },
      mexc_futures: { status: 'unknown', latency: 0 },
      summary: { totalOnline: 0, averageLatency: 0 },
    };

    // Testar Binance com endpoint mais rápido
    try {
      const start = Date.now();
      await this.axiosInstance.get('https://api.binance.com/api/v3/ping');
      const latency = Date.now() - start;
      results.binance = { status: 'online', latency };
    } catch (error) {
      results.binance = { status: 'offline', latency: 0, error: error.message };
    }

    // Testar MEXC Futures com endpoint mais confiável
    try {
      const start = Date.now();
      await this.axiosInstance.get(
        'https://contract.mexc.com/api/v1/contract/ping',
        {
          headers: {
            Origin: 'https://futures.mexc.com',
            Referer: 'https://futures.mexc.com/',
          },
        },
      );
      const latency = Date.now() - start;
      results.mexc_futures = { status: 'online', latency };
    } catch (error) {
      results.mexc_futures = {
        status: 'offline',
        latency: 0,
        error: error.message,
      };
    }

    // Calcular resumo
    const onlineCount = [results.binance, results.mexc_futures].filter(
      (r) => r.status === 'online',
    ).length;
    const latencies = [results.binance, results.mexc_futures]
      .filter((r) => r.latency > 0)
      .map((r) => r.latency);
    const avgLatency =
      latencies.length > 0
        ? latencies.reduce((a, b) => a + b, 0) / latencies.length
        : 0;

    results.summary = { totalOnline: onlineCount, averageLatency: avgLatency };

    return results;
  }

  /**
   * Limpar cache expirado
   */
  private cleanCache(): void {
    const now = Date.now();
    let cleaned = 0;

    for (const [key, data] of this.priceCache.entries()) {
      if (now - data.timestamp > this.CACHE_TTL) {
        this.priceCache.delete(key);
        cleaned++;
      }
    }

    if (cleaned > 0) {
      this.logger.debug(`🧹 Cache limpo: ${cleaned} entries removidas`);
    }
  }

  /**
   * Sleep helper otimizado
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Obter estatísticas do cache
   */
  getCacheStats() {
    return {
      totalEntries: this.priceCache.size,
      oldestEntry:
        this.priceCache.size > 0
          ? Math.min(
              ...Array.from(this.priceCache.values()).map((d) => d.timestamp),
            )
          : null,
      cacheHitRate: 'N/A', // Poderia implementar contador de hits/misses
    };
  }

  /**
   * Limpar cache manualmente
   */
  clearCache(): void {
    this.priceCache.clear();
    this.logger.log('🧹 Cache otimizado limpo manualmente');
  }
}
