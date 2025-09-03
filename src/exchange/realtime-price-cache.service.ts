import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { EventEmitter } from 'events';
import { AuthenticatedExchangeService } from './authenticated-exchange.service';

interface PriceData {
  exchange: string;
  symbol: string;
  bidPrice: number;
  askPrice: number;
  bidQty: number;
  askQty: number;
  timestamp: number;
  lastUpdated: Date;
}

export interface ArbitrageOpportunity {
  id: string;
  coin: string;
  ticker: string;
  coinIcon: string;
  buyExchange: string;
  buyPrice: number;
  buyIcon: string;
  sellExchange: string;
  sellPrice: number;
  sellIcon: string;
  profitPercentage: number;
  volume: number;
  updatedAt: string;
}

@Injectable()
export class RealtimePriceCacheService implements OnModuleInit {
  private readonly logger = new Logger(RealtimePriceCacheService.name);
  private readonly priceCache = new Map<string, PriceData>();
  private readonly arbitrageCache = new Map<string, ArbitrageOpportunity[]>();
  private readonly eventEmitter = new EventEmitter();
  private lastCacheUpdate = 0;
  private readonly CACHE_TTL = 600000; // 10 minutos TTL conforme requisito
  private readonly UPDATE_INTERVAL = 2000; // Update every 2 seconds - mais rápido

  // Cache inteligente - estatísticas
  private cacheStats = {
    hits: 0,
    misses: 0,
    updates: 0,
    lastCleanup: Date.now(),
  };

  private readonly CLEANUP_INTERVAL = 60000; // Limpar cache a cada 1 minuto

  constructor(
    private readonly authenticatedService: AuthenticatedExchangeService,
  ) {}

  async onModuleInit() {
    this.logger.log(
      '🚀 Initializing Smart Cache Service (Spot/Futures Arbitrage)...',
    );

    // Start background price updates (menos frequente pois WebSocket fornece real-time)
    setInterval(() => {
      this.updateAllPrices();
    }, this.UPDATE_INTERVAL * 2); // Otimizado

    // Start arbitrage calculation
    setInterval(() => {
      this.calculateArbitrageOpportunities();
    }, this.UPDATE_INTERVAL);

    // Cache inteligente - limpeza automática
    setInterval(() => {
      this.cleanupStaleCache();
    }, this.CLEANUP_INTERVAL);

    // Cache inteligente - log de estatísticas
    setInterval(() => {
      this.logCacheStats();
    }, 60000); // A cada minuto

    // Get available symbols for arbitrage
    setTimeout(async () => {
      try {
        const symbols =
          await this.authenticatedService.getAvailableArbitrageSymbols();
        this.logger.log(
          `💰 Smart Cache monitoring ${symbols.length} symbols for spot/futures arbitrage`,
        );
        this.logger.debug(
          `Symbols: ${symbols.slice(0, 10).join(', ')}${symbols.length > 10 ? '...' : ''}`,
        );
      } catch (error) {
        this.logger.error('Failed to load available symbols:', error.message);
      }
    }, 3000);
  }

  /**
   * Get cached price for specific exchange and symbol - SMART CACHE
   */
  getPrice(exchange: string, symbol: string): PriceData | null {
    const key = `${exchange.toLowerCase()}_${symbol.toUpperCase()}`;
    const cached = this.priceCache.get(key);

    if (!cached) {
      this.cacheStats.misses++;
      return null;
    }

    // Check if data is stale
    const age = Date.now() - cached.timestamp;
    if (age > this.CACHE_TTL) {
      this.priceCache.delete(key);
      this.cacheStats.misses++;
      return null;
    }

    this.cacheStats.hits++;
    return cached;
  }

  /**
   * Update price in cache
   */
  updatePrice(exchange: string, symbol: string, priceData: Partial<PriceData>) {
    const key = `${exchange.toLowerCase()}_${symbol.toUpperCase()}`;
    const existing = this.priceCache.get(key);

    // Validate price data
    const bidPrice = priceData.bidPrice || existing?.bidPrice || 0;
    const askPrice = priceData.askPrice || existing?.askPrice || 0;

    // Skip invalid prices
    if (bidPrice <= 0 || askPrice <= 0 || askPrice <= bidPrice) {
      this.logger.debug(
        `Skipping invalid price for ${exchange}:${symbol} - bid:${bidPrice}, ask:${askPrice}`,
      );
      return;
    }

    const updated: PriceData = {
      exchange: exchange.toLowerCase(),
      symbol: symbol.toUpperCase(),
      bidPrice,
      askPrice,
      bidQty: priceData.bidQty || existing?.bidQty || 1000,
      askQty: priceData.askQty || existing?.askQty || 1000,
      timestamp: Date.now(),
      lastUpdated: new Date(),
    };

    this.priceCache.set(key, updated);
    this.cacheStats.updates++;
    this.eventEmitter.emit('priceUpdate', { exchange, symbol, data: updated });

    // Log first price update for each symbol
    if (!existing) {
      this.logger.debug(
        `✨ First price cached for ${exchange}:${symbol} - $${askPrice.toFixed(4)}`,
      );
    }
  }

  /**
   * Get all cached prices for a symbol across exchanges
   */
  getAllPricesForSymbol(symbol: string): PriceData[] {
    const prices: PriceData[] = [];
    const upperSymbol = symbol.toUpperCase();

    for (const [key, priceData] of this.priceCache.entries()) {
      if (key.endsWith(`_${upperSymbol}`)) {
        const age = Date.now() - priceData.timestamp;
        if (age <= this.CACHE_TTL) {
          prices.push(priceData);
        } else {
          this.priceCache.delete(key);
        }
      }
    }

    return prices;
  }

  /**
   * Get fresh arbitrage opportunities
   */
  getArbitrageOpportunities(params: {
    buyExchanges?: string[];
    sellExchanges?: string[];
    limit?: number;
    cursor?: number;
  }): ArbitrageOpportunity[] {
    const {
      buyExchanges = [],
      sellExchanges = [],
      limit = 10,
      cursor = 0,
    } = params;

    let opportunities: ArbitrageOpportunity[] = [];

    // Get all cached arbitrage opportunities
    for (const opList of this.arbitrageCache.values()) {
      opportunities.push(...opList);
    }

    // Filter by exchanges if specified
    if (buyExchanges.length > 0 || sellExchanges.length > 0) {
      opportunities = opportunities.filter((op) => {
        const buyMatch =
          buyExchanges.length === 0 ||
          buyExchanges.some((ex) =>
            op.buyExchange.toLowerCase().includes(ex.toLowerCase()),
          );
        const sellMatch =
          sellExchanges.length === 0 ||
          sellExchanges.some((ex) =>
            op.sellExchange.toLowerCase().includes(ex.toLowerCase()),
          );
        return buyMatch && sellMatch;
      });
    }

    // Sort by profit percentage descending
    opportunities.sort((a, b) => b.profitPercentage - a.profitPercentage);

    // Apply pagination
    const start = cursor;
    const end = start + limit;

    return opportunities.slice(start, end);
  }

  /**
   * Force update all prices from spot/futures exchanges
   */
  private async updateAllPrices() {
    try {
      // Get dynamic list of available symbols for arbitrage
      const symbols =
        await this.authenticatedService.getAvailableArbitrageSymbols();
      const updatePromises: Promise<void>[] = [];

      // Use authenticated service to get real spot/futures prices
      for (const symbol of symbols.slice(0, 20)) {
        // Limit to first 20 for performance
        updatePromises.push(this.fetchRealPriceForSymbol(symbol));
      }

      await Promise.allSettled(
        updatePromises.map((p) =>
          Promise.race([
            p,
            new Promise<void>((_, reject) =>
              setTimeout(() => reject(new Error('Price update timeout')), 4000),
            ),
          ]),
        ),
      );

      this.lastCacheUpdate = Date.now();
      this.logger.debug(
        `✅ Spot/Futures update completed - Cache: ${this.priceCache.size} prices`,
      );
    } catch (error) {
      this.logger.warn('Some price updates failed:', error.message);
    }
  }

  /**
   * Fetch real prices for a symbol from both exchanges
   */
  private async fetchRealPriceForSymbol(symbol: string): Promise<void> {
    try {
      // Get authenticated prices from both exchanges simultaneously
      const prices = await this.authenticatedService.getPricesForSymbol(symbol);

      for (const price of prices) {
        this.updatePrice(price.exchange, symbol, {
          askPrice: price.askPrice,
          bidPrice: price.bidPrice,
          askQty: price.askQty,
          bidQty: price.bidQty,
        });
      }

      if (prices.length > 0) {
        this.logger.debug(`📊 Updated ${prices.length} prices for ${symbol}`);
      }
    } catch (error) {
      this.logger.debug(
        `Failed to fetch prices for ${symbol}: ${error.message}`,
      );
    }
  }

  /**
   * Calculate arbitrage opportunities from cached prices
   */
  private async calculateArbitrageOpportunities() {
    const symbols = [
      'BTCUSDT',
      'ETHUSDT',
      'SOLUSDT',
      'ADAUSDT',
      'DOTUSDT',
      'MATICUSDT',
      'AVAXUSDT',
      'LINKUSDT',
    ];

    for (const symbol of symbols) {
      // Get fresh prices from authenticated service
      const prices = await this.authenticatedService.getPricesForSymbol(symbol);

      if (prices.length >= 2) {
        // Calculate arbitrage using the new method
        const arbitrageResults =
          this.authenticatedService.calculateArbitrage(prices);

        // Convert to UI format
        const opportunities = arbitrageResults.map((arb, index) => ({
          id: `${symbol}_${arb.buyExchange}_${arb.sellExchange}_${index}`,
          coin: this.symbolToCoinName(symbol),
          ticker: symbol.replace('USDT', ''),
          coinIcon: `/images/Cryptos/${symbol.replace('USDT', '').toLowerCase()}.png`,
          buyExchange: arb.buyExchange,
          buyPrice: arb.buyPrice,
          buyIcon: `https://example.com/${arb.buyExchange.toLowerCase().replace(' ', '_')}.png`,
          sellExchange: arb.sellExchange,
          sellPrice: arb.sellPrice,
          sellIcon: `https://example.com/${arb.sellExchange.toLowerCase().replace(' ', '_')}.png`,
          profitPercentage: arb.profitPercentage,
          volume: arb.volume,
          updatedAt: new Date().toISOString(),
          type: arb.type,
        }));

        this.arbitrageCache.set(symbol, opportunities);

        // Update prices in cache too
        for (const price of prices) {
          this.updatePrice(price.exchange, symbol, {
            askPrice: price.askPrice,
            bidPrice: price.bidPrice,
            askQty: price.askQty,
            bidQty: price.bidQty,
          });
        }
      }
    }
  }

  /**
   * Find arbitrage opportunities for a symbol
   */
  private findArbitrageOpportunities(
    symbol: string,
    prices: PriceData[],
  ): ArbitrageOpportunity[] {
    const opportunities: ArbitrageOpportunity[] = [];
    const id = 1;

    for (let i = 0; i < prices.length; i++) {
      for (let j = 0; j < prices.length; j++) {
        if (i === j) continue;

        const buyPrice = prices[i]; // Buy at ask price
        const sellPrice = prices[j]; // Sell at bid price

        const profit = sellPrice.bidPrice - buyPrice.askPrice;
        const profitPercentage = (profit / buyPrice.askPrice) * 100;

        // Only profitable opportunities above 0.05%
        if (profitPercentage > 0.05) {
          const coinName = this.symbolToCoinName(symbol);

          opportunities.push({
            id: `${symbol}_${buyPrice.exchange}_${sellPrice.exchange}`,
            coin: coinName,
            ticker: symbol.replace('USDT', ''),
            coinIcon: `/images/Cryptos/${symbol.replace('USDT', '').toLowerCase()}.png`,
            buyExchange: this.formatExchangeName(buyPrice.exchange),
            buyPrice: buyPrice.askPrice,
            buyIcon: `https://example.com/${buyPrice.exchange}.png`,
            sellExchange: this.formatExchangeName(sellPrice.exchange),
            sellPrice: sellPrice.bidPrice,
            sellIcon: `https://example.com/${sellPrice.exchange}.png`,
            profitPercentage: parseFloat(profitPercentage.toFixed(4)),
            volume:
              Math.min(buyPrice.askQty, sellPrice.bidQty) * buyPrice.askPrice,
            updatedAt: new Date().toISOString(),
          });
        }
      }
    }

    return opportunities.sort(
      (a, b) => b.profitPercentage - a.profitPercentage,
    );
  }

  private symbolToCoinName(symbol: string): string {
    const mapping: { [key: string]: string } = {
      BTCUSDT: 'Bitcoin',
      ETHUSDT: 'Ethereum',
      SOLUSDT: 'Solana',
      ADAUSDT: 'Cardano',
      DOTUSDT: 'Polkadot',
      MATICUSDT: 'Polygon',
      AVAXUSDT: 'Avalanche',
      LINKUSDT: 'Chainlink',
      BNBUSDT: 'BNB',
      XRPUSDT: 'Ripple',
      DOGEUSDT: 'Dogecoin',
      SHIBUSDT: 'Shiba Inu',
    };
    return mapping[symbol] || symbol.replace('USDT', '');
  }

  private formatExchangeName(exchange: string): string {
    const mapping: { [key: string]: string } = {
      binance: 'Binance',
      binance_spot: 'Binance SPOT',
      mexc: 'MEXC',
      mexc_spot: 'MEXC SPOT',
      mexc_futures: 'MEXC FUTURES',
    };
    return mapping[exchange.toLowerCase()] || exchange;
  }

  /**
   * Get cache statistics
   */
  getCacheStats() {
    const now = Date.now();
    let freshPrices = 0;
    let stalePrices = 0;

    for (const [key, price] of this.priceCache.entries()) {
      const age = now - price.timestamp;
      if (age <= this.CACHE_TTL) {
        freshPrices++;
      } else {
        stalePrices++;
      }
    }

    const totalOpportunities = Array.from(this.arbitrageCache.values()).reduce(
      (sum, ops) => sum + ops.length,
      0,
    );

    return {
      totalPrices: this.priceCache.size,
      freshPrices,
      stalePrices,
      lastUpdate: this.lastCacheUpdate,
      cacheAge: now - this.lastCacheUpdate,
      arbitrageOpportunities: totalOpportunities,
      cacheHitRate:
        this.priceCache.size > 0
          ? ((freshPrices / this.priceCache.size) * 100).toFixed(1) + '%'
          : '0%',
    };
  }

  /**
   * Cache inteligente - limpeza automática de dados obsoletos
   */
  private cleanupStaleCache() {
    const now = Date.now();
    let cleanedCount = 0;

    for (const [key, priceData] of this.priceCache.entries()) {
      const age = now - priceData.timestamp;
      if (age > this.CACHE_TTL) {
        this.priceCache.delete(key);
        cleanedCount++;
      }
    }

    if (cleanedCount > 0) {
      this.logger.debug(
        `🧹 Smart Cache cleanup: removed ${cleanedCount} stale entries`,
      );
    }

    this.cacheStats.lastCleanup = now;
  }

  /**
   * Cache inteligente - log de estatísticas
   */
  private logCacheStats() {
    const hitRate =
      this.cacheStats.hits + this.cacheStats.misses > 0
        ? (
            (this.cacheStats.hits /
              (this.cacheStats.hits + this.cacheStats.misses)) *
            100
          ).toFixed(1)
        : '0';

    this.logger.log(
      `📊 Smart Cache Stats: ${this.priceCache.size} entries, ` +
        `Hit rate: ${hitRate}% (${this.cacheStats.hits}/${this.cacheStats.hits + this.cacheStats.misses}), ` +
        `Updates: ${this.cacheStats.updates}, ` +
        `Last cleanup: ${((Date.now() - this.cacheStats.lastCleanup) / 1000).toFixed(0)}s ago`,
    );
  }

  /**
   * Get event emitter for external listeners
   */
  public getEventEmitter() {
    return this.eventEmitter;
  }
}
