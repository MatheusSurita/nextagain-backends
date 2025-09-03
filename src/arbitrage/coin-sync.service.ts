import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import axios from 'axios';

interface CoinGeckoToken {
  id: string;
  symbol: string;
  name: string;
  image: string;
}

interface ExchangePairInfo {
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  status: string;
}

@Injectable()
export class CoinSyncService {
  private readonly logger = new Logger(CoinSyncService.name);

  constructor(private prisma: PrismaService) {}

  async syncAllCoinsFromSources() {
    this.logger.log(
      '🚀 Starting comprehensive coin sync from CoinGecko + Exchanges',
    );

    try {
      // 1. Buscar lista de moedas da CoinGecko (com imagens e metadados)
      const coinGeckoCoins = await this.fetchCoinGeckoList();
      this.logger.log(
        `📊 CoinGecko: ${coinGeckoCoins.length} moedas encontradas`,
      );

      // 2. Buscar pares das exchanges
      const exchangePairs = await this.fetchExchangePairs();

      // 3. Fazer intersecção - quais moedas da CoinGecko estão disponíveis nas exchanges
      const compatibleCoins = await this.findCompatibleCoins(
        coinGeckoCoins,
        exchangePairs,
      );

      // 4. Popular banco de dados
      await this.populateDatabase(compatibleCoins);

      return {
        success: true,
        coinGeckoTotal: coinGeckoCoins.length,
        spotPairs: compatibleCoins.spot.length,
        futuresPairs: compatibleCoins.futures.length,
        arbitragePairs: compatibleCoins.arbitrage.length,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      this.logger.error('Error in comprehensive sync:', error);
      throw error;
    }
  }

  private async fetchCoinGeckoList(): Promise<CoinGeckoToken[]> {
    try {
      // Buscar lista de todas as moedas com metadados
      const response = await axios.get(
        'https://api.coingecko.com/api/v3/coins/list',
        {
          params: {
            include_platform: false,
          },
          timeout: 30000,
        },
      );

      if (!response.data || !Array.isArray(response.data)) {
        throw new Error('Invalid CoinGecko API response');
      }

      this.logger.log(
        `✅ CoinGecko API: ${response.data.length} moedas carregadas`,
      );

      // Buscar imagens para moedas populares (top 500)
      const topCoins = await this.fetchTopCoinsWithImages();

      // Combinar dados
      return response.data.map((coin) => {
        const topCoin = topCoins.find((t) => t.id === coin.id);
        return {
          id: coin.id,
          symbol: coin.symbol.toUpperCase(),
          name: coin.name,
          image:
            topCoin?.image ||
            `https://assets.coingecko.com/coins/images/1/small/${coin.id}.png`,
        };
      });
    } catch (error) {
      this.logger.error('Error fetching CoinGecko list:', error);
      throw error;
    }
  }

  private async fetchTopCoinsWithImages(): Promise<CoinGeckoToken[]> {
    try {
      const response = await axios.get(
        'https://api.coingecko.com/api/v3/coins/markets',
        {
          params: {
            vs_currency: 'usd',
            order: 'market_cap_desc',
            per_page: 500,
            page: 1,
            sparkline: false,
          },
          timeout: 30000,
        },
      );

      return response.data.map((coin) => ({
        id: coin.id,
        symbol: coin.symbol.toUpperCase(),
        name: coin.name,
        image: coin.image,
      }));
    } catch (error) {
      this.logger.warn('Could not fetch top coins with images:', error.message);
      return [];
    }
  }

  private async fetchExchangePairs() {
    this.logger.log('🔄 Fetching pairs from exchanges...');

    const [binanceSpot, mexcSpot, mexcFutures] = await Promise.all([
      this.fetchBinanceSpotPairs(),
      this.fetchMexcSpotPairs(),
      this.fetchMexcFuturesPairs(),
    ]);

    return {
      binance_spot: binanceSpot,
      mexc_spot: mexcSpot,
      mexc_futures: mexcFutures,
    };
  }

  private async fetchBinanceSpotPairs(): Promise<ExchangePairInfo[]> {
    try {
      const response = await axios.get(
        'https://api.binance.com/api/v3/exchangeInfo',
        {
          timeout: 15000,
        },
      );

      if (!response.data.symbols) return [];

      const pairs = response.data.symbols
        .filter(
          (symbol) =>
            symbol.status === 'TRADING' &&
            symbol.quoteAsset === 'USDT' &&
            symbol.isSpotTradingAllowed !== false,
        )
        .map((symbol) => ({
          symbol: symbol.symbol,
          baseAsset: symbol.baseAsset,
          quoteAsset: symbol.quoteAsset,
          status: symbol.status,
        }));

      this.logger.log(
        `✅ Binance Spot: ${pairs.length} pares USDT encontrados`,
      );
      return pairs;
    } catch (error) {
      this.logger.error('Error fetching Binance spot pairs:', error.message);
      return [];
    }
  }

  private async fetchMexcSpotPairs(): Promise<ExchangePairInfo[]> {
    try {
      const response = await axios.get(
        'https://api.mexc.com/api/v3/exchangeInfo',
        {
          timeout: 15000,
        },
      );

      if (!response.data.symbols) return [];

      const pairs = response.data.symbols
        .filter(
          (symbol) =>
            (symbol.status === 'ENABLED' || symbol.status === '1') &&
            symbol.quoteAsset === 'USDT',
        )
        .map((symbol) => ({
          symbol: symbol.symbol,
          baseAsset: symbol.baseAsset,
          quoteAsset: symbol.quoteAsset,
          status: symbol.status,
        }));

      this.logger.log(`✅ MEXC Spot: ${pairs.length} pares USDT encontrados`);
      return pairs;
    } catch (error) {
      this.logger.error('Error fetching MEXC spot pairs:', error.message);
      return [];
    }
  }

  private async fetchMexcFuturesPairs(): Promise<ExchangePairInfo[]> {
    try {
      const response = await axios.get(
        'https://contract.mexc.com/api/v1/contract/detail',
        {
          timeout: 15000,
        },
      );

      if (!response.data.data) return [];

      const pairs = response.data.data
        .filter(
          (contract) =>
            contract.state === 0 &&
            !contract.isHidden &&
            contract.quoteCoin === 'USDT',
        )
        .map((contract) => ({
          symbol: contract.symbol.replace('_', ''),
          baseAsset: contract.baseCoin,
          quoteAsset: contract.quoteCoin,
          status: 'ACTIVE',
        }));

      this.logger.log(
        `✅ MEXC Futures: ${pairs.length} pares USDT encontrados`,
      );
      return pairs;
    } catch (error) {
      this.logger.error('Error fetching MEXC futures pairs:', error.message);
      return [];
    }
  }

  private async findCompatibleCoins(
    coinGeckoCoins: CoinGeckoToken[],
    exchangePairs: any,
  ) {
    this.logger.log('🔍 Finding compatible coins across all sources...');

    // Criar mapas de símbolos para busca rápida
    const binanceSpotSymbols = new Set(
      exchangePairs.binance_spot.map((p) => p.baseAsset),
    );
    const mexcSpotSymbols = new Set(
      exchangePairs.mexc_spot.map((p) => p.baseAsset),
    );
    const mexcFuturesSymbols = new Set(
      exchangePairs.mexc_futures.map((p) => p.baseAsset),
    );

    const compatibleSpot = [];
    const compatibleFutures = [];
    const arbitragePairs = [];

    for (const coin of coinGeckoCoins) {
      const symbol = coin.symbol;
      const hasSpot =
        binanceSpotSymbols.has(symbol) || mexcSpotSymbols.has(symbol);
      const hasFutures = mexcFuturesSymbols.has(symbol);

      if (hasSpot) {
        compatibleSpot.push({
          ...coin,
          ticker: symbol,
          exchanges: [
            ...(binanceSpotSymbols.has(symbol) ? ['binance_spot'] : []),
            ...(mexcSpotSymbols.has(symbol) ? ['mexc_spot'] : []),
          ],
        });
      }

      if (hasFutures) {
        compatibleFutures.push({
          ...coin,
          ticker: symbol,
          exchanges: ['mexc_futures'],
        });
      }

      // Pares de arbitragem (presentes em SPOT e FUTURES)
      if (hasSpot && hasFutures) {
        arbitragePairs.push({
          ...coin,
          ticker: symbol,
          spotExchanges: [
            ...(binanceSpotSymbols.has(symbol) ? ['binance_spot'] : []),
            ...(mexcSpotSymbols.has(symbol) ? ['mexc_spot'] : []),
          ],
          futuresExchanges: ['mexc_futures'],
        });
      }
    }

    this.logger.log(`🎯 Compatible coins found:`);
    this.logger.log(`  📈 SPOT: ${compatibleSpot.length}`);
    this.logger.log(`  📉 FUTURES: ${compatibleFutures.length}`);
    this.logger.log(`  💰 ARBITRAGE: ${arbitragePairs.length}`);

    return {
      spot: compatibleSpot,
      futures: compatibleFutures,
      arbitrage: arbitragePairs,
    };
  }

  private async populateDatabase(compatibleCoins: any) {
    this.logger.log('💾 Populating database with compatible coins...');

    try {
      // Limpar tabelas existentes
      await this.prisma.coinFuture.deleteMany({});
      await this.prisma.coin.deleteMany({});

      this.logger.log('🗑️ Cleared existing coin tables');

      // Inserir coins SPOT usando upsert para evitar duplicados
      for (const coin of compatibleCoins.spot) {
        await this.prisma.coin.upsert({
          where: { name: coin.name },
          update: {
            ticker: coin.ticker,
            image_url: coin.image,
            active: true,
            updatedAt: new Date(),
          },
          create: {
            name: coin.name,
            ticker: coin.ticker,
            image_url: coin.image,
            active: true,
            isFanToken: false,
          },
        });
      }

      // Inserir coins FUTURES usando upsert para evitar duplicados
      for (const coin of compatibleCoins.futures) {
        await this.prisma.coinFuture.upsert({
          where: { name: coin.name },
          update: {
            ticker: coin.ticker,
            image_url: coin.image,
            active: true,
            updatedAt: new Date(),
          },
          create: {
            id: coin.id,
            name: coin.name,
            ticker: coin.ticker,
            image_url: coin.image,
            active: true,
            isFanToken: false,
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        });
      }

      this.logger.log(`✅ Database populated:`);
      this.logger.log(
        `  📈 ${compatibleCoins.spot.length} SPOT coins inserted`,
      );
      this.logger.log(
        `  📉 ${compatibleCoins.futures.length} FUTURES coins inserted`,
      );
      this.logger.log(
        `  💰 ${compatibleCoins.arbitrage.length} pairs available for arbitrage`,
      );
    } catch (error) {
      this.logger.error('Error populating database:', error);
      throw error;
    }
  }

  // Método para sincronização rápida (apenas arbitragem)
  async syncArbitragePairs() {
    this.logger.log('⚡ Quick sync for arbitrage pairs only...');

    try {
      const exchangePairs = await this.fetchExchangePairs();

      // Buscar apenas moedas que têm SPOT + FUTURES
      const spotSymbols = new Set([
        ...exchangePairs.binance_spot.map((p) => p.baseAsset),
        ...exchangePairs.mexc_spot.map((p) => p.baseAsset),
      ]);

      const futuresSymbols = new Set(
        exchangePairs.mexc_futures.map((p) => p.baseAsset),
      );

      // Intersecção para arbitragem
      const arbitrageSymbols = [...spotSymbols].filter((s) =>
        futuresSymbols.has(s),
      );

      this.logger.log(
        `🎯 Found ${arbitrageSymbols.length} symbols available for arbitrage`,
      );

      // Buscar metadados do CoinGecko apenas para esses símbolos
      const coinGeckoData =
        await this.fetchCoinGeckoBySymbols(arbitrageSymbols);

      return {
        arbitrageSymbols,
        coinGeckoData,
        count: arbitrageSymbols.length,
      };
    } catch (error) {
      this.logger.error('Error in quick arbitrage sync:', error);
      throw error;
    }
  }

  private async fetchCoinGeckoBySymbols(symbols: string[]) {
    // Implementação simplificada - retorna dados básicos
    return symbols.map((symbol) => ({
      symbol,
      name: symbol,
      image: `https://assets.coingecko.com/coins/images/1/small/${symbol.toLowerCase()}.png`,
    }));
  }
}
