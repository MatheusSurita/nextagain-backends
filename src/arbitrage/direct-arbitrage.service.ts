import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';

export interface DirectArbitrageOpportunity {
  id: string;
  symbol: string;
  baseAsset: string;
  quoteAsset: string;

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

  // Timestamps
  timestamp: Date;
}

@Injectable()
export class DirectArbitrageService {
  private readonly logger = new Logger(DirectArbitrageService.name);

  constructor() {
    this.logger.log('🔥 Direct Arbitrage Service inicializado');
  }

  /**
   * Buscar oportunidades usando APIs diretas das exchanges
   */
  async findDirectArbitrageOpportunities(
    symbols: string[] = [
      'BTCUSDT',
      'RBNTUSDT',
      'RBNTUSDC',
      'ETHUSDT',
      'SOLUSDT',
      'XRPUSDT',
      'ADAUSDT',
      'DOGEUSDT',
      'LTCUSDT',
      'LINKUSDT',
    ],
    minSpreadPercent: number = 0.01,
  ): Promise<{
    opportunities: DirectArbitrageOpportunity[];
    stats: {
      totalSymbolsTested: number;
      validPricesFound: number;
      totalOpportunities: number;
      bestSpread: number;
      averageSpread: number;
      binanceToMexcOpportunities: number;
      mexcSpotToFuturesOpportunities: number;
    };
  }> {
    this.logger.log(
      `🚀 Buscando arbitragem direta para ${symbols.length} símbolos em PARALELO (Binance→MEXC + MEXC Spot→MEXC Futures)...`,
    );

    const opportunities: DirectArbitrageOpportunity[] = [];
    let validPricesFound = 0;
    let binanceToMexcOpportunities = 0;
    let mexcSpotToFuturesOpportunities = 0;

    // Processar todos os símbolos em paralelo para máxima eficiência
    const symbolPromises = symbols.map(async (symbol) => {
      try {
        // Buscar preços de todas as exchanges em paralelo para este símbolo
        const [binanceSpot, mexcSpot, mexcFutures] = await Promise.all([
          this.getBinanceSpotPrice(symbol),
          this.getMEXCSpotPrice(symbol),
          this.getMEXCFuturesPrice(symbol),
        ]);

        const symbolOpportunities: DirectArbitrageOpportunity[] = [];
        let symbolValidPrices = 0;
        let symbolBinanceToMexc = 0;
        let symbolMexcSpotToFutures = 0;

        if (binanceSpot) symbolValidPrices++;
        if (mexcSpot) symbolValidPrices++;
        if (mexcFutures) symbolValidPrices++;

        // ROTA 1: Binance Spot -> MEXC Futures
        if (binanceSpot && mexcFutures) {
          const opp1 = this.calculateDirectArbitrage(
            symbol,
            'binance_spot',
            'mexc_futures',
            binanceSpot.askPrice,
            binanceSpot.bidPrice,
            mexcFutures.bidPrice,
            mexcFutures.askPrice,
            minSpreadPercent,
          );
          if (opp1) {
            symbolOpportunities.push(opp1);
            symbolBinanceToMexc++;
          }
        }

        // ROTA 2: MEXC Spot -> MEXC Futures
        if (mexcSpot && mexcFutures) {
          const opp2 = this.calculateDirectArbitrage(
            symbol,
            'mexc_spot',
            'mexc_futures',
            mexcSpot.askPrice,
            mexcSpot.bidPrice,
            mexcFutures.bidPrice,
            mexcFutures.askPrice,
            minSpreadPercent,
          );
          if (opp2) {
            symbolOpportunities.push(opp2);
            symbolMexcSpotToFutures++;
          }
        }

        return {
          opportunities: symbolOpportunities,
          validPrices: symbolValidPrices,
          binanceToMexc: symbolBinanceToMexc,
          mexcSpotToFutures: symbolMexcSpotToFutures,
        };
      } catch (error) {
        this.logger.debug(`Erro ao processar ${symbol}: ${error.message}`);
        return {
          opportunities: [],
          validPrices: 0,
          binanceToMexc: 0,
          mexcSpotToFutures: 0,
        };
      }
    });

    // Aguardar todas as promessas em paralelo
    const results = await Promise.all(symbolPromises);

    // Agregar todos os resultados
    results.forEach((result) => {
      opportunities.push(...result.opportunities);
      validPricesFound += result.validPrices;
      binanceToMexcOpportunities += result.binanceToMexc;
      mexcSpotToFuturesOpportunities += result.mexcSpotToFutures;
    });

    // Ordenar por melhor spread
    opportunities.sort((a, b) => b.netProfitPercent - a.netProfitPercent);

    const stats = {
      totalSymbolsTested: symbols.length,
      validPricesFound,
      totalOpportunities: opportunities.length,
      binanceToMexcOpportunities,
      mexcSpotToFuturesOpportunities,
      bestSpread:
        opportunities.length > 0 ? opportunities[0].netProfitPercent : 0,
      averageSpread:
        opportunities.length > 0
          ? opportunities.reduce((sum, op) => sum + op.netProfitPercent, 0) /
            opportunities.length
          : 0,
    };

    this.logger.log(
      `💰 Encontradas ${opportunities.length} oportunidades diretas SIMULTÂNEAS:`,
    );
    this.logger.log(
      `   🔵 Binance→MEXC: ${binanceToMexcOpportunities} oportunidades`,
    );
    this.logger.log(
      `   🟢 MEXC Spot→MEXC Futures: ${mexcSpotToFuturesOpportunities} oportunidades`,
    );
    if (opportunities.length > 0) {
      this.logger.log(`🔥 Melhor spread: ${stats.bestSpread.toFixed(4)}%`);
    }

    return { opportunities, stats };
  }

  /**
   * Buscar preço da Binance Spot
   */
  private async getBinanceSpotPrice(
    symbol: string,
  ): Promise<{ bidPrice: number; askPrice: number; lastPrice: number } | null> {
    try {
      const response = await axios.get(
        `https://api.binance.com/api/v3/ticker/bookTicker?symbol=${symbol}`,
        {
          timeout: 20000,
          headers: { 'User-Agent': 'ArbitrageBot/1.0' },
        },
      );

      if (response.data) {
        const data = response.data;
        return {
          bidPrice: parseFloat(data.bidPrice) || 0,
          askPrice: parseFloat(data.askPrice) || 0,
          lastPrice:
            (parseFloat(data.bidPrice) + parseFloat(data.askPrice)) / 2,
        };
      }
    } catch (error) {
      this.logger.debug(`Erro Binance ${symbol}: ${error.message}`);
    }
    return null;
  }

  /**
   * Buscar preço da MEXC Spot
   */
  private async getMEXCSpotPrice(
    symbol: string,
  ): Promise<{ bidPrice: number; askPrice: number; lastPrice: number } | null> {
    try {
      const response = await axios.get(
        `https://api.mexc.com/api/v3/ticker/bookTicker?symbol=${symbol}`,
        {
          timeout: 20000,
          headers: { 'User-Agent': 'ArbitrageBot/1.0' },
        },
      );

      if (response.data) {
        const data = response.data;
        return {
          bidPrice: parseFloat(data.bidPrice) || 0,
          askPrice: parseFloat(data.askPrice) || 0,
          lastPrice:
            (parseFloat(data.bidPrice) + parseFloat(data.askPrice)) / 2,
        };
      }
    } catch (error) {
      this.logger.debug(`Erro MEXC Spot ${symbol}: ${error.message}`);
    }
    return null;
  }

  /**
   * Buscar preço da MEXC Futures
   */
  private async getMEXCFuturesPrice(
    symbol: string,
  ): Promise<{ bidPrice: number; askPrice: number; lastPrice: number } | null> {
    try {
      // Converter símbolo para formato MEXC Futures
      let mexcSymbol = symbol;
      if (symbol.includes('USDT')) {
        mexcSymbol = symbol.replace('USDT', '_USDT');
      } else if (symbol.includes('USDC')) {
        mexcSymbol = symbol.replace('USDC', '_USDC');
      }
      
      const response = await axios.get(
        `https://contract.mexc.com/api/v1/contract/ticker?symbol=${mexcSymbol}`,
        {
          timeout: 20000,
          headers: { 'User-Agent': 'ArbitrageBot/1.0' },
        },
      );

      if (response.data && response.data.data) {
        const data = response.data.data;
        const bid = parseFloat(data.bid1) || 0;
        const ask = parseFloat(data.ask1) || 0;
        const last = parseFloat(data.lastPrice) || 0;

        return {
          bidPrice: bid > 0 ? bid : last * 0.999,
          askPrice: ask > 0 ? ask : last * 1.001,
          lastPrice: last || (bid + ask) / 2,
        };
      }
    } catch (error) {
      this.logger.debug(`Erro MEXC Futures ${symbol}: ${error.message}`);
    }
    return null;
  }

  /**
   * Calcular oportunidade de arbitragem direta
   */
  private calculateDirectArbitrage(
    symbol: string,
    spotExchange: string,
    futuresExchange: string,
    spotAskPrice: number,
    spotBidPrice: number,
    futuresBidPrice: number,
    futuresAskPrice: number,
    minSpreadPercent: number,
  ): DirectArbitrageOpportunity | null {
    if (spotAskPrice <= 0 || futuresBidPrice <= 0) return null;

    // Arbitragem: compra spot (ask), vende futures (bid)
    const spotBuyPrice = spotAskPrice;
    const futuresSellPrice = futuresBidPrice;

    // Calcular taxas
    const spotFee = this.getExchangeFee(spotExchange) * spotBuyPrice;
    const futuresFee = this.getExchangeFee(futuresExchange) * futuresSellPrice;
    const totalFees = spotFee + futuresFee;

    // Calcular spreads
    const spread = futuresSellPrice - spotBuyPrice;
    const spreadPercent = (spread / spotBuyPrice) * 100;
    const netProfit = spread - totalFees;
    const netProfitPercent = (netProfit / spotBuyPrice) * 100;

    // Apenas oportunidades lucrativas
    if (netProfitPercent < minSpreadPercent || netProfit <= 0) return null;

    return {
      id: `${symbol}_${spotExchange}_${futuresExchange}_${Date.now()}`,
      symbol,
      baseAsset: symbol.replace('USDT', '').replace('USDC', ''),
      quoteAsset: symbol.includes('USDT') ? 'USDT' : 'USDC',

      spotExchange,
      spotBuyPrice,
      spotBidPrice,
      spotAskPrice,

      futuresExchange,
      futuresSellPrice,
      futuresBidPrice,
      futuresAskPrice,

      spread,
      spreadPercent,
      estimatedProfit: netProfit,
      recommendation: `💰 Comprar ${symbol} SPOT (${spotExchange}) $${spotBuyPrice.toFixed(6)} → Vender FUTURES (${futuresExchange}) $${futuresSellPrice.toFixed(6)}`,

      spotFee,
      futuresFee,
      totalFees,
      netProfit,
      netProfitPercent,

      timestamp: new Date(),
    };
  }

  /**
   * Obter taxas por exchange
   */
  private getExchangeFee(exchangeId: string): number {
    const fees = {
      binance_spot: 0.001, // 0.1% taker
      mexc_spot: 0.0002, // 0.02% taker
      mexc_futures: 0.0006, // 0.06% taker
    };

    return fees[exchangeId] || 0.001;
  }

  /**
   * Testar conectividade com todas as exchanges
   */
  async testExchangeConnectivity(): Promise<{
    binance: { status: string; latency?: number; error?: string };
    mexc_spot: { status: string; latency?: number; error?: string };
    mexc_futures: { status: string; latency?: number; error?: string };
  }> {
    const results: {
      binance: { status: string; latency?: number; error?: string };
      mexc_spot: { status: string; latency?: number; error?: string };
      mexc_futures: { status: string; latency?: number; error?: string };
    } = {
      binance: { status: 'unknown' },
      mexc_spot: { status: 'unknown' },
      mexc_futures: { status: 'unknown' },
    };

    // Testar Binance
    try {
      const start = Date.now();
      await axios.get('https://api.binance.com/api/v3/ping', { timeout: 3000 });
      results.binance = { status: 'online', latency: Date.now() - start };
    } catch (error) {
      results.binance = { status: 'offline', error: error.message };
    }

    // Testar MEXC Spot
    try {
      const start = Date.now();
      await axios.get('https://api.mexc.com/api/v3/ping', { timeout: 3000 });
      results.mexc_spot = { status: 'online', latency: Date.now() - start };
    } catch (error) {
      results.mexc_spot = { status: 'offline', error: error.message };
    }

    // Testar MEXC Futures
    try {
      const start = Date.now();
      await axios.get('https://contract.mexc.com/api/v1/contract/ping', {
        timeout: 3000,
      });
      results.mexc_futures = { status: 'online', latency: Date.now() - start };
    } catch (error) {
      results.mexc_futures = { status: 'offline', error: error.message };
    }

    return results;
  }
}
