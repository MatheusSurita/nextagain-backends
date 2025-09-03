import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';
import fetch from 'node-fetch';

interface RetryOptions {
  maxRetries: number;
  baseDelay: number;
  timeout: number;
}

interface AuthenticatedPrice {
  exchange: string;
  symbol: string;
  bidPrice: number;
  askPrice: number;
  bidQty: number;
  askQty: number;
  timestamp: number;
}

@Injectable()
export class AuthenticatedExchangeService {
  private readonly logger = new Logger(AuthenticatedExchangeService.name);

  // Retry configuration
  private readonly defaultRetryOptions: RetryOptions = {
    maxRetries: 3,
    baseDelay: 1000,
    timeout: 10000, // 10 seconds
  };

  // API credentials from .env
  private readonly binanceApiKey = process.env.BINANCE_API_KEY;
  private readonly binanceSecretKey = process.env.BINANCE_SECRET_KEY;
  private readonly mexcApiKey = process.env.MEXC_API_KEY;
  private readonly mexcSecretKey = process.env.MEXC_SECRET_KEY;

  constructor() {
    this.logger.log('🔐 Authenticated Exchange Service initialized');
    this.logger.log(
      `Binance API: ${this.binanceApiKey ? '✅ Configured' : '❌ Missing'}`,
    );
    this.logger.log(
      `MEXC API: ${this.mexcApiKey ? '✅ Configured' : '❌ Missing'}`,
    );
    this.logger.log('📡 Using WebSocket data for cross-exchange arbitrage (Binance Spot → MEXC Futures)');
  }

  /**
   * Get Binance SPOT price data (for buying)
   */
  async getBinanceSpotPrice(
    symbol: string,
  ): Promise<AuthenticatedPrice | null> {
    try {
      if (!this.binanceApiKey || !this.binanceSecretKey) {
        this.logger.warn('Binance API credentials not configured');
        return null;
      }

      // Binance SPOT orderbook - for buying crypto
      const url = `https://api.binance.com/api/v3/depth?symbol=${symbol}&limit=5`;

      const response = await this.fetchWithRetry(url, {
        headers: {
          'X-MBX-APIKEY': this.binanceApiKey,
        },
      });

      if (!response.ok) {
        this.logger.warn(
          `Binance SPOT API error for ${symbol}: ${response.status}`,
        );
        return null;
      }

      const data = (await response.json()) as any;

      if (data.bids?.length > 0 && data.asks?.length > 0) {
        const bestBid = data.bids[0];
        const bestAsk = data.asks[0];

        return {
          exchange: 'binance_spot',
          symbol,
          bidPrice: parseFloat(bestBid[0]),
          askPrice: parseFloat(bestAsk[0]), // Use ask price for buying
          bidQty: parseFloat(bestBid[1]),
          askQty: parseFloat(bestAsk[1]),
          timestamp: Date.now(),
        };
      }

      return null;
    } catch (error) {
      this.logger.error(`Binance SPOT ${symbol} fetch error:`, error.message);
      return null;
    }
  }

  /**
   * Get MEXC SPOT price data
   */
  async getMexcSpotPrice(symbol: string): Promise<AuthenticatedPrice | null> {
    try {
      // MEXC SPOT orderbook - public endpoint (no auth needed for orderbook)
      const url = `https://api.mexc.com/api/v3/depth?symbol=${symbol}&limit=5`;

      const response = await this.fetchWithRetry(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
          'Accept': 'application/json',
          'Accept-Language': 'en-US,en;q=0.9',
          'Cache-Control': 'no-cache'
        }
      });

      if (!response.ok) {
        this.logger.warn(
          `MEXC SPOT API error for ${symbol}: ${response.status}`,
        );
        return null;
      }

      const data = (await response.json()) as any;

      if (data.bids?.length > 0 && data.asks?.length > 0) {
        const bestBid = data.bids[0];
        const bestAsk = data.asks[0];

        return {
          exchange: 'mexc_spot',
          symbol,
          bidPrice: parseFloat(bestBid[0]),
          askPrice: parseFloat(bestAsk[0]),
          bidQty: parseFloat(bestBid[1]),
          askQty: parseFloat(bestAsk[1]),
          timestamp: Date.now(),
        };
      }

      return null;
    } catch (error) {
      this.logger.error(`MEXC SPOT ${symbol} fetch error:`, error.message);
      
      // Fallback: tentar endpoint alternativo
      try {
        this.logger.debug(`Tentando endpoint alternativo para MEXC SPOT ${symbol}`);
        const fallbackUrl = `https://api.mexc.com/api/v3/ticker/24hr?symbol=${symbol}`;
        const fallbackResponse = await this.fetchWithRetry(fallbackUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            'Accept': 'application/json'
          }
        });
        
        if (fallbackResponse.ok) {
          const fallbackData = (await fallbackResponse.json()) as any;
          if (fallbackData.lastPrice) {
            const lastPrice = parseFloat(fallbackData.lastPrice);
            return {
              exchange: 'mexc_spot',
              symbol,
              bidPrice: lastPrice * 0.999, // Estimar bid
              askPrice: lastPrice * 1.001, // Estimar ask
              bidQty: 1000,
              askQty: 1000,
              timestamp: Date.now(),
            };
          }
        }
      } catch (fallbackError) {
        this.logger.debug(`Fallback também falhou para ${symbol}: ${fallbackError.message}`);
      }
      
      return null;
    }
  }

  /**
   * Get MEXC FUTURES price data (for selling)
   */
  async getMexcFuturesPrice(
    symbol: string,
  ): Promise<AuthenticatedPrice | null> {
    try {
      // Convert USDT to _USDT format for MEXC futures (e.g., BTCUSDT -> BTC_USDT)
      let futuresSymbol = symbol;
      if (symbol.includes('USDT')) {
        futuresSymbol = symbol.replace('USDT', '_USDT');
      }

      // MEXC FUTURES public ticker endpoint (no auth required)
      const url = `https://contract.mexc.com/api/v1/contract/ticker?symbol=${futuresSymbol}`;

      const response = await this.fetchWithRetry(url);

      if (!response.ok) {
        this.logger.warn(
          `MEXC FUTURES API error for ${futuresSymbol}: ${response.status}`,
        );
        return null;
      }

      const data = (await response.json()) as any;

      if (data.data && data.data.bid1 && data.data.ask1) {
        return {
          exchange: 'mexc_futures',
          symbol: futuresSymbol,
          bidPrice: parseFloat(data.data.bid1), // Use bid price for selling
          askPrice: parseFloat(data.data.ask1),
          bidQty: parseFloat(data.data.bidSize1 || '1000'),
          askQty: parseFloat(data.data.askSize1 || '1000'),
          timestamp: Date.now(),
        };
      }

      return null;
    } catch (error) {
      this.logger.error(`MEXC FUTURES ${symbol} fetch error:`, error.message);
      return null;
    }
  }

  /**
   * Get all prices for arbitrage (Binance SPOT, MEXC SPOT, MEXC FUTURES)
   */
  async getPricesForSymbol(symbol: string): Promise<AuthenticatedPrice[]> {
    // Use API calls for comprehensive data
    this.logger.debug(`🔍 Getting prices for ${symbol} from APIs`);
    const promises = [
      this.getBinanceSpotPrice(symbol), // Binance SPOT (for cross-exchange arbitrage)
      this.getMexcSpotPrice(symbol), // MEXC SPOT 
      this.getMexcFuturesPrice(symbol), // MEXC FUTURES 
    ];

    const results = await Promise.allSettled(promises);

    return results
      .filter(
        (result): result is PromiseFulfilledResult<AuthenticatedPrice> =>
          result.status === 'fulfilled' && result.value !== null,
      )
      .map((result) => result.value);
  }

  /**
   * Calculate arbitrage opportunities (MEXC SPOT ↔ MEXC FUTURES) - INTER-EXCHANGE FOCUS
   */
  calculateArbitrage(prices: AuthenticatedPrice[]): Array<{
    type: string;
    buyExchange: string;
    sellExchange: string;
    buyPrice: number;
    sellPrice: number;
    profitPercentage: number;
    volume: number;
  }> {
    const opportunities = [];

    // Find MEXC spot and futures prices only
    const mexcSpot = prices.find((p) => p.exchange === 'mexc_spot');
    const mexcFutures = prices.find((p) => p.exchange === 'mexc_futures');

    // Inter-Exchange Arbitrage: MEXC SPOT ↔ MEXC FUTURES
    if (mexcSpot && mexcFutures) {
      // 1. Buy MEXC SPOT, Sell MEXC FUTURES (if futures price > spot price)
      if (mexcFutures.bidPrice > mexcSpot.askPrice) {
        const profit =
          ((mexcFutures.bidPrice - mexcSpot.askPrice) / mexcSpot.askPrice) *
          100;
        if (profit > 0.05) { // Lowered threshold for inter-exchange
          opportunities.push({
            type: 'inter-exchange',
            buyExchange: 'MEXC SPOT',
            sellExchange: 'MEXC FUTURES', 
            buyPrice: mexcSpot.askPrice,
            sellPrice: mexcFutures.bidPrice,
            profitPercentage: parseFloat(profit.toFixed(4)),
            volume:
              Math.min(mexcSpot.askQty, mexcFutures.bidQty) * mexcSpot.askPrice,
          });
        }
      }

      // 2. Buy MEXC FUTURES, Sell MEXC SPOT (if spot price > futures price)
      if (mexcSpot.bidPrice > mexcFutures.askPrice) {
        const profit =
          ((mexcSpot.bidPrice - mexcFutures.askPrice) / mexcFutures.askPrice) *
          100;
        if (profit > 0.05) { // Lowered threshold for inter-exchange
          opportunities.push({
            type: 'inter-exchange',
            buyExchange: 'MEXC FUTURES',
            sellExchange: 'MEXC SPOT',
            buyPrice: mexcFutures.askPrice,
            sellPrice: mexcSpot.bidPrice,
            profitPercentage: parseFloat(profit.toFixed(4)),
            volume:
              Math.min(mexcFutures.askQty, mexcSpot.bidQty) * mexcFutures.askPrice,
          });
        }
      }
    } else {
      this.logger.warn('🔍 Missing price data for inter-exchange arbitrage:', {
        mexcSpot: !!mexcSpot,
        mexcFutures: !!mexcFutures,
      });
    }

    // Sort by profit percentage
    return opportunities.sort(
      (a, b) => b.profitPercentage - a.profitPercentage,
    );
  }

  /**
   * Fetch with retry logic and timeout handling
   */
  private async fetchWithRetry(
    url: string,
    options: any = {},
    retryOptions: RetryOptions = this.defaultRetryOptions,
  ): Promise<any> {
    let lastError: Error;

    for (let attempt = 0; attempt <= retryOptions.maxRetries; attempt++) {
      try {
        this.logger.debug(
          `🔄 API call attempt ${attempt + 1}/${retryOptions.maxRetries + 1}: ${url}`,
        );

        const response = await fetch(url, {
          ...options,
          timeout: retryOptions.timeout,
        });

        if (response.ok) {
          this.logger.debug(`✅ API call successful: ${url}`);
          return response;
        } else {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`);
        }
      } catch (error) {
        lastError = error;
        this.logger.warn(
          `⚠️ API call failed (attempt ${attempt + 1}): ${error.message}`,
        );

        // Don't retry on the last attempt
        if (attempt < retryOptions.maxRetries) {
          const delay = retryOptions.baseDelay * Math.pow(2, attempt);
          this.logger.debug(`🕐 Retrying in ${delay}ms...`);
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      }
    }

    throw new Error(
      `Failed after ${retryOptions.maxRetries + 1} attempts: ${lastError.message}`,
    );
  }

  /**
   * Generate HMAC SHA256 signature for authenticated requests
   */
  private generateSignature(queryString: string, secretKey: string): string {
    return crypto
      .createHmac('sha256', secretKey)
      .update(queryString)
      .digest('hex');
  }

  /**
   * Get available symbols for arbitrage (common symbols across all configured exchanges)
   */
  async getAvailableArbitrageSymbols(): Promise<string[]> {
    try {
      const [mexcSpotSymbols, mexcFuturesSymbols] =
        await Promise.allSettled([
          this.getMexcSpotSymbols(),
          this.getMexcFuturesSymbols(),
        ]);

      const mexcSpot =
        mexcSpotSymbols.status === 'fulfilled' ? mexcSpotSymbols.value : [];
      const mexcFutures =
        mexcFuturesSymbols.status === 'fulfilled'
          ? mexcFuturesSymbols.value
          : [];

      this.logger.log(`📈 MEXC SPOT: ${mexcSpot.length} symbols`);
      this.logger.log(`📈 MEXC FUTURES: ${mexcFutures.length} symbols`);

      // Find symbols available in both MEXC spot and futures (for inter-exchange arbitrage)
      const commonSymbols = mexcSpot.filter((symbol) => {
        const baseSymbol = symbol.replace('USDT', '');
        
        // Check if this symbol exists in MEXC Futures (with USD suffix)
        const mexcFuturesMatch = mexcFutures.some(
          (futureSymbol) => futureSymbol.replace('USD', '') === baseSymbol,
        );

        return mexcFuturesMatch;
      });

      this.logger.log(
        `📊 Found ${commonSymbols.length} symbols available for arbitrage`,
      );

      // Return top symbols first, then others
      const topSymbols = [
        'BTCUSDT',
        'ETHUSDT',
        'SOLUSDT',
        'ADAUSDT',
        'DOTUSDT',
        'MATICUSDT',
        'AVAXUSDT',
        'LINKUSDT',
      ];
      const sortedSymbols = [
        ...topSymbols.filter((s) => commonSymbols.includes(s)),
        ...commonSymbols.filter((s) => !topSymbols.includes(s)),
      ];

      return sortedSymbols.slice(0, 50); // Limit to top 50
    } catch (error) {
      this.logger.error('Failed to get available symbols:', error.message);
      return ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'ADAUSDT', 'DOTUSDT']; // Fallback symbols
    }
  }

  /**
   * Get Binance SPOT symbols - COMMENTED OUT FOR WEBSOCKET-ONLY APPROACH
   */
  // private async getBinanceSpotSymbols(): Promise<string[]> {
  //   try {
  //     const response = await this.fetchWithRetry(
  //       'https://api.binance.com/api/v3/exchangeInfo',
  //     );
  //     const data = (await response.json()) as any;

  //     return (
  //       data.symbols
  //         ?.filter(
  //           (s: any) => s.status === 'TRADING' && s.symbol.endsWith('USDT'),
  //         )
  //         ?.map((s: any) => s.symbol)
  //         ?.slice(0, 100) || []
  //     ); // Limit to top 100
  //   } catch (error) {
  //     this.logger.error('Failed to fetch Binance Spot symbols:', error.message);
  //     return [];
  //   }
  // }

  /**
   * Get MEXC SPOT symbols
   */
  private async getMexcSpotSymbols(): Promise<string[]> {
    try {
      const response = await this.fetchWithRetry('https://api.mexc.com/api/v3/exchangeInfo');
      const data = (await response.json()) as any;

      return (
        data.symbols
          ?.filter(
            (s: any) =>
              (s.status === 'ENABLED' || s.status === '1') &&
              s.quoteAsset === 'USDT',
          )
          ?.map((s: any) => s.symbol)
          ?.slice(0, 100) || []
      ); // Limit to top 100
    } catch (error) {
      this.logger.error('Failed to fetch MEXC Spot symbols:', error.message);
      return [];
    }
  }

  /**
   * Get MEXC FUTURES symbols
   */
  private async getMexcFuturesSymbols(): Promise<string[]> {
    try {
      const response = await this.fetchWithRetry(
        'https://contract.mexc.com/api/v1/contract/detail',
      );
      const data = (await response.json()) as any;

      return (
        data.data
          ?.filter(
            (s: any) => s.state === 0 && !s.isHidden && s.quoteCoin === 'USDT',
          )
          ?.map((s: any) => s.symbol.replace('_', '')) // Convert BTC_USDT to BTCUSDT for consistency
          ?.slice(0, 100) || []
      ); // Limit to top 100
    } catch (error) {
      this.logger.error('Failed to fetch MEXC Futures symbols:', error.message);
      return [];
    }
  }

  /**
   * Check if API credentials are properly configured - WEBSOCKET MODE
   */
  isConfigured(): { mexc: boolean } {
    return {
      mexc: !!(this.mexcApiKey && this.mexcSecretKey),
    };
  }
}
