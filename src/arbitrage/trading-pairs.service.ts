import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import axios from 'axios';

@Injectable()
export class TradingPairsService {
  private readonly logger = new Logger(TradingPairsService.name);

  // Lista massivamente expandida de pares para maximizar oportunidades de arbitragem
  private readonly STATIC_ARBITRAGE_PAIRS = [
    // TOP TIER - Principais criptomoedas
    'BTCUSDT', 'BTCUSDC', 'ETHUSDT', 'ETHUSDC', 'BNBUSDT', 'BNBUSDC',
    'SOLUSDT', 'SOLUSDC', 'XRPUSDT', 'XRPUSDC', 'ADAUSDT', 'ADAUSDC',
    'DOGEUSDT', 'DOGEUSDC', 'AVAXUSDT', 'AVAXUSDC', 'DOTUSDT', 'DOTUSDC',
    'LINKUSDT', 'LINKUSDC', 'MATICUSDT', 'MATICUSDC', 'LTCUSDT', 'LTCUSDC',
    'UNIUSDT', 'UNIUSDC', 'ATOMUSDT', 'ATOMUSDC', 'NEARUSDT', 'NEARUSDC',
    
    // DEFI PROTOCOLS - Maior liquidez
    'AAVEUSDT', 'AAVEUSDC', 'COMPUSDT', 'MKRUSDT', 'MKRUSDC', 'YFIUSDT',
    'CRVUSDT', 'SUSHIUSDT', '1INCHUSDT', 'SNXUSDT', 'BALAUSDT', 'ZRXUSDT',
    'KNCUSDT', 'LRCUSDT', 'BANCUSDT', 'RENUSDT', 'CAKEUSDT', 'ALPACAUSDT',
    'BADGERUSDT', 'FARMUSDT', 'MIRUSDT', 'RAIUSDT', 'ALCXUSDT', 'CVXUSDT',
    'DAIUSDT', 'FRAXUSDT', 'LUSDUSDT', 'FEIUSDT', 'TRIBALCUSDT',
    
    // LAYER 1 BLOCKCHAINS - Alta volatilidade
    'ALGOUSDT', 'ALGOUSDC', 'EGLDUSDT', 'FTMUSDT', 'FTMUSDC', 'ONEUSDT',
    'ZILUSDT', 'ICPUSDT', 'ICPUSDC', 'KASUSDT', 'APTUSDT', 'SUIUSDT',
    'INJUSDT', 'SEIUSDT', 'STRKUSDT', 'TIAUSDT', 'MANTAUSDT', 'BEAMCUSDT',
    'ROSEUSDT', 'SCRTUSDT', 'OSKMOSUSDT', 'JOYUSDT', 'RDNTUSDT',
    
    // LAYER 2 & SCALING - Trending
    'OPUSDT', 'ARBUSDT', 'METISUSDT', 'SKLAUSDT', 'IMXUSDT', 'STGUSDT',
    'CELUSDT', 'GLMRUSDT', 'CTSIUSDT', 'BTTCUSDT', 'POLYUSDT', 'XDAIUSDT',
    'WMETISUSDT', 'DUCKUSDT', 'CKBUSDT', 'NFTUSDT', 'ENSUSDT',
    
    // MEME COINS - Extrema volatilidade
    'SHIBUSDT', 'SHIBUSDC', 'PEPEUSDT', 'WIFUSDT', 'BONKUSDT', 'FLOKIUSDT',
    'BABYDOGEUSDT', 'SAFEUSDT', 'AKITAUSDT', 'HOKAUSDT', 'KISHUUSDT', 'SAMOUSDT',
    'CATUSDT', 'LADYSUSDT', 'TURTLEUSDT', 'MEMEUDT', 'MEMEUSDT', 'DOGEUSDT',
    'AIDOGEUSDT', 'XINUSDT', 'SATSUSDT', 'ORDIUSDT', 'RATSUSDT', 'BRCUSDT',
    'PNUTUSDT', 'ACTZUSDT', 'CHEEMSUSDT', 'BABYPEPUSDT', 'PONKEUSDT',
    
    // GAMING & METAVERSE - Boa liquidez
    'AXSUSDT', 'AXSUSDC', 'SLPUSDT', 'SANDUSDT', 'SANDUSDC', 'MANAUSDT',
    'MANAUSDC', 'ENJUSDT', 'ENJUSDC', 'GALAUSDT', 'CHZUSDT', 'CHZUSDC',
    'FLOWUSDT', 'APESUSDT', 'IMXUSDT', 'GMTUSDT', 'STEPNUSDT', 'RONINUSDT',
    'ALICEUSDT', 'TLMUSDT', 'DEGOUSDT', 'YGGUSDT', 'MCUSDT', 'NFTUSDT',
    'SUPERUSDT', 'ILUVUSDT', 'MAGICUSDT', 'TREASUREUSDT', 'GHSTUSDT',
    'REVVUSDT', 'STARUSDT', 'POLYXUSDT', 'XETAUSDT', 'BLOKUSDT',
    
    // AI & BIG DATA - Narrativa forte
    'AGIXUSDT', 'FETUSDT', 'OCEANUSDT', 'RENDERUSDT', 'GRTUSDT', 'NUMUSDT',
    'CTXCUSDT', 'AIUSDT', 'PHAUSDT', 'COTIUSDT', 'TAOLATAUSDT', 'RNDRLUSDT',
    'ARKMUSDT', 'PHBUSDT', 'MDTUSDT', 'MOBUSDT', 'DREPUSDT', 'DATAUSHUSDT',
    'AIOZUSDT', 'VAITUSDT', 'VECTORUSDT', 'ATAUSDT', 'BLENDSUSDT',
    
    // PRIVACY COINS - Nicho valioso
    'XMRUSDT', 'XMRUSDC', 'ZECUSDT', 'DASHUSDT', 'SCRTUSDT', 'ROSEUSDT',
    'MOBUSDT', 'PIVXUSDT', 'BEAMUSDT', 'NAVUSDT', 'VPNUSDT', 'ATORUSDT',
    'NYMUSDT', 'RAILGUNUSDT', 'TORRNETUSDT', 'OXTUSDT', 'KEEPUSDT',
    
    // INFRASTRUCTURE - Sólidos
    'FILUSDT', 'FILUSDC', 'ARUSDT', 'STORJUSDT', 'HNTUSDT', 'IOTAUSDT',
    'ICXUSDT', 'QTUMUSDT', 'WAVESUSDT', 'LSKUSDT', 'ARKUSDT', 'STRATUSDT',
    'SYSCUSDT', 'BLKUSDT', 'VIACUSDT', 'DCRUSDT', 'DIGUSDT', 'VTCUSDT',
    'NXSUSDT', 'XBYUSDT', 'POKTUSDT', 'AKROUSDT', 'CQTUSDT',
    
    // EXCHANGE TOKENS - Utilidade real
    'FTTUSDT', 'CROUSDT', 'KCSUSDT', 'OKBUSDT', 'HTUSDT', 'BTTUSDT',
    'GTUSDT', 'HBUSDT', 'LEOUSHDT', 'BGBUSDT', 'DEXEUSDT', 'MEXCUSDT',
    'PHBUSDT', 'MDXUSDT', 'SXPUSDT', 'ALPINEUSDT', 'ASRUSDT', 'ATMUSDT',
    
    // STABLECOINS & DERIVATIVES
    'DAIUSDT', 'FRAXUSDT', 'LUSDUSDT', 'FEIUSDT', 'USDCUSDT', 'BUSDUSDT',
    'TUSDUSDT', 'PAXGUSDT', 'USTCUSDT', 'EUROUSDT', 'GBPUSDT', 'AUDUSDT',
    'CADUSDT', 'JPYUSDT', 'CHFUSDT', 'SEKUSDT', 'RUBUSDT', 'TRYUSDT',
    
    // EMERGING SECTORS - RWA, Liquid Staking, etc
    'ONDOUSDT', 'RIOUSDT', 'CFGUSDT', 'POLYSUSDT', 'TREUSDT', 'REALUSDT',
    'STETHUSDT', 'RETHUSDT', 'CBETHUSDT', 'WSTETHUSDT', 'SFRXETHUSDT',
    'ANKRUSUSDT', 'LDOBUSDT', 'RPLLUSDT', 'SWETHUSDT', 'OSETHUSDT',
    
    // TRENDING 2024-2025 - Novas narrativas
    'JUPUSDT', 'DYMUSDT', 'ALTUSDT', 'PYTHUSDT', 'WUSDT', 'MYROUSDT',
    'CLOUDUSDT', 'PERPUSDT', 'DRIFTUSDT', 'KAMOUSDT', 'MNDEUSDT', 'BONKUSDT',
    'RAYUSDT', 'STEPNUSDT', 'ORCAUSDT', 'SAMOUSDT', 'COPERUSDT', 'HNTUSDT',
    'SOLUNAUSDT', 'TURBOUSDT', 'BOMEUSDT', 'SLERRFUSDT', 'BOOKUSDT',
    
    // SOCIAL & CONTENT
    'SOCIALUSDT', 'MASKUSDT', 'RLYUSDT', 'PEOPLEUSDT', 'FORCEUSDT',
    'HUNUSDT', 'CFXUSDT', 'XETAUSDT', 'VIDUSDT', 'STEEMUSDT', 'HIVUSDT',
    'BLURTUSDT', 'DUCKUSDT', 'SMOKEUSDT', 'LENDSUSDT', 'BITTUSDT',
    
    // CROSS-CHAIN & BRIDGES
    'THORUSDT', 'RUNEUSDT', 'ANYUSDT', 'SYNUSDT', 'RELAYUSDT', 'CELERUSDT',
    'POLYNETUSDT', 'MULTIUSDT', 'XDEFIUSDT', 'ROMULUSDT', 'STARGATUSDT',
    'LAYERUSDT', 'WORMHOUSDT', 'ORBITERUSDT', 'HOPUSDT', 'ACROSSUSDT',
    
    // YIELD FARMING & PROTOCOLS
    'PENDLEUSDT', 'FXSUSDT', 'YFIIUSDT', 'ALPACAUSDT', 'VENUSDT', 'RADUSDT',
    'LIDOUSDT', 'ROCKETUSDT', 'BEEFYUSDT', 'AUTOUSUSDT', 'PANTUSDT',
    'BAOUSDT', 'MOOUSICUSDT', 'SSDAOUSDT', 'DEFIUSDT', 'YIELUSDT',
    
    // SPORTS & REAL WORLD
    'PSQUSDT', 'ACMUSDT', 'ASRUSDT', 'ATMUSDT', 'BARUSDT', 'CITYUSDT',
    'FBUSDT', 'GALUSDT', 'IBMUSDT', 'LAZIOUSDT', 'NACLUSDT', 'NOVUSDT',
    'OGUSDT', 'SAINTUSDT', 'THGUSDT', 'TRABUSDT', 'UVCUSDT', 'VTGUSDT',
    
    // LEGACY COINS - Still good volume
    'BCHUSDT', 'BCHUSDC', 'ETCUSDT', 'ETCUSDC', 'NEOUSDT', 'EOSUSDT',
    'EOSUSDC', 'QTUMUSDT', 'IOTAUSDT', 'OMGUSDT', 'ZRXUSDT', 'BATUSDT',
    'BATUSDC', 'RENUSDT', 'RSRUSDT', 'STORJUSDT', 'HOTUSDT', 'DENTUSDT',
    'DOCKUSDT', 'KEYUSDT', 'COCOSUSDT', 'TUSDUSDT', 'XVSUSDT',
    
    // MICRO CAPS WITH POTENTIAL - High volatility
    'CELRUSDT', 'CHRUSDT', 'CVCUSDT', 'BANDUSDT', 'DGBUSDT', 'IOSTUSDT',
    'LAZYUSDT', 'HEMUSDC', 'NSUSDT', 'BIDUSDT', 'FISUSDT', 'CATIUSDT',
    'AZEROUSDT', 'PYRUSDT', 'IDEXUSDT', 'TWTUSDT', 'DSYNCUSDT', 'SKLUSDT',
    'SOLOUSDT', 'BLASTUSDT', 'LUNCUSDT', 'AVAILUSDT', 'CELESTIUSDT',
    
    // ADDITIONAL HIGH VOLUME PAIRS
    'TRXUSDT', 'TRXUSDC', 'VETUSDT', 'VETUSDC', 'XLMUSDT', 'XLMUSDC',
    'XTZUSDT', 'XTZUSDC', 'THETAUSDT', 'THETAUSDC', 'TFUELUSDT', 'WBTCUSDT',
    'WINUSDT', 'HBARUSDT', 'GASUSDT', 'NMRUSDT', 'NUUSDT', 'ONTUSDT',
    'QNTUSDT', 'QUICKUSDT', 'RVNUSDT', 'WAVESUSDT', 'COMPUSDT',
    
    // NFT & COLLECTIBLES
    'LOOKSUSDT', 'FLOKIUSDT', 'X2Y2USDT', 'SUDOUSDT', 'RARIBLEUSDT',
    'SUPRARUSDT', 'TRIBEUSUSDT', 'DEGUSDT', 'WILDUSDT', 'CHZUSDT',
    
    // PREDICTION MARKETS & BETTING
    'AUGUSDT', 'REPUSDT', 'GNOUSDT', 'PLOTUSDT', 'PREDUSDT', 'VOXYUSDT',
    'BETUSDT', 'FUNUSDT', 'WINGSUSDT', 'STOXUSDT', 'EVENTUSDT', 'BODUSUSDT',
    
    // ENERGY & SUSTAINABILITY
    'POWTUSDT', 'SOLGUSDT', 'CARBONUSDT', 'TREESUSDT', 'PLANETUSDT',
    'ECOSUSDT', 'GREENUSDT', 'CLEANUSDT', 'ENERGYUSDT', 'SUNUSDT',
    
    // COMPLIANCE & REGULATION READY
    'QNTUSDT', 'ALGOUSDT', 'XLMUSDT', 'HBARUSDT', 'IOTAUSDT', 'VEUSDT',
    'WALRUSDT', 'NODEUSDT', 'TRUSTUSDT', 'VERIFYUSDT', 'SECURUSDT',
  ];

  constructor(private prisma: PrismaService) {}

  // Buscar pares SPOT do banco de dados (tabela Coin)
  async getSpotPairsFromDatabase() {
    const coins = await this.prisma.coin.findMany({
      where: { active: true },
      select: {
        ticker: true,
        name: true,
        image_url: true,
      },
    });

    return coins.map((coin) => ({
      symbol: `${coin.ticker}USDT`,
      baseAsset: coin.ticker,
      quoteAsset: 'USDT',
      name: coin.name,
      image_url: coin.image_url,
      type: 'SPOT' as const,
    }));
  }

  // Buscar pares FUTURES do banco de dados (tabela CoinFuture)
  async getFuturesPairsFromDatabase() {
    const coins = await this.prisma.coinFuture.findMany({
      where: { active: true },
      select: {
        ticker: true,
        name: true,
        image_url: true,
      },
    });

    return coins.map((coin) => ({
      symbol: `${coin.ticker}USDT`,
      baseAsset: coin.ticker,
      quoteAsset: 'USDT',
      name: coin.name,
      image_url: coin.image_url,
      type: 'FUTURES' as const,
    }));
  }

  // Buscar top pares por popularidade (usando dados existentes)
  async getTopPairsByVolume(limit: number = 100) {
    const pairs = await this.getArbitragePairs();
    return pairs.arbitragePairs.slice(0, limit);
  }

  // Buscar pares para arbitragem (usando método híbrido por padrão)
  async getArbitragePairs() {
    this.logger.log('🔧 Using hybrid arbitrage pairs as default method');
    
    // Usar método híbrido (estático + dinâmico) para máxima cobertura
    return await this.getHybridArbitragePairs();
  }

  async syncPairsFromExchanges() {
    this.logger.log(
      '🔄 Syncing trading pairs from database - using existing Coin and CoinFuture tables',
    );

    try {
      // Já temos os dados no banco, apenas log
      const spotCount = await this.prisma.coin.count({
        where: { active: true },
      });
      const futuresCount = await this.prisma.coinFuture.count({
        where: { active: true },
      });

      this.logger.log(
        `✅ Found ${spotCount} SPOT pairs and ${futuresCount} FUTURES pairs in database`,
      );

      return {
        spotPairs: spotCount,
        futuresPairs: futuresCount,
        message: 'Using existing database pairs',
      };
    } catch (error) {
      this.logger.error('Error checking database pairs:', error);
      throw error;
    }
  }

  // Salvar oportunidades encontradas no histórico
  async saveArbitrageOpportunity(opportunity: any) {
    try {
      // Como não temos a tabela ArbitrageOpportunity ainda criada, vamos apenas logar
      this.logger.debug(
        `Opportunity found: ${opportunity.symbol} - ${opportunity.spreadPercent}%`,
      );
      return opportunity;
    } catch (error) {
      this.logger.error('Error saving opportunity:', error);
    }
  }

  async getRecentArbitrageOpportunities() {
    try {
      // Retornar array vazio por enquanto
      return [];
    } catch (error) {
      this.logger.error('Error fetching recent opportunities:', error);
      return [];
    }
  }

  // MÉTODO 1: Buscar pares usando lista estática predefinida
  async getStaticArbitragePairs() {
    this.logger.log('🔧 Using static arbitrage pairs list');

    const staticPairs = this.STATIC_ARBITRAGE_PAIRS.map((symbol) => {
      const baseAsset = symbol.replace(/USDT$|USDC$/, '');
      const quoteAsset = symbol.endsWith('USDC') ? 'USDC' : 'USDT';

      return {
        symbol,
        baseAsset,
        quoteAsset,
        name: `${baseAsset} / ${quoteAsset}`,
        image_url: null,
        hasSpot: true,
        hasFutures: true,
        method: 'static',
      };
    });

    return {
      arbitragePairs: staticPairs,
      commonSymbols: this.STATIC_ARBITRAGE_PAIRS,
      spotExchanges: ['binance_spot', 'mexc_spot'],
      futuresExchanges: ['mexc_futures'],
      totalPairs: staticPairs.length,
      method: 'static',
      description: 'Static predefined pairs list',
    };
  }

  // MÉTODO 2: Buscar pares dinamicamente das corretoras via API
  async getDynamicArbitragePairs() {
    this.logger.log('🌐 Fetching dynamic arbitrage pairs from exchanges');

    try {
      // Buscar pares do Binance Spot
      const binanceSpotPairs = await this.fetchBinanceSpotPairs();

      // Buscar pares do MEXC Spot
      const mexcSpotPairs = await this.fetchMexcSpotPairs();

      // Buscar pares do MEXC Futures
      const mexcFuturesPairs = await this.fetchMexcFuturesPairs();

      // Encontrar intersecções para arbitragem
      const spotSymbols = new Set([
        ...binanceSpotPairs.map((p) => p.symbol),
        ...mexcSpotPairs.map((p) => p.symbol),
      ]);

      const futuresSymbols = new Set(mexcFuturesPairs.map((p) => p.symbol));

      // Pares que existem tanto em SPOT quanto em FUTURES
      const commonSymbols = [...spotSymbols].filter((symbol) =>
        futuresSymbols.has(symbol),
      );

      // Filtrar apenas pares USDT e USDC
      const filteredSymbols = commonSymbols.filter(
        (symbol) => symbol.endsWith('USDT') || symbol.endsWith('USDC'),
      );

      const dynamicPairs = filteredSymbols.map((symbol) => {
        const baseAsset = symbol.replace(/USDT$|USDC$/, '');
        const quoteAsset = symbol.endsWith('USDC') ? 'USDC' : 'USDT';

        return {
          symbol,
          baseAsset,
          quoteAsset,
          name: `${baseAsset} / ${quoteAsset}`,
          image_url: null,
          hasSpot: true,
          hasFutures: true,
          method: 'dynamic',
        };
      });

      this.logger.log(
        `✅ Found ${dynamicPairs.length} dynamic arbitrage pairs`,
      );

      return {
        arbitragePairs: dynamicPairs,
        commonSymbols: filteredSymbols,
        spotExchanges: ['binance_spot', 'mexc_spot'],
        futuresExchanges: ['mexc_futures'],
        totalPairs: dynamicPairs.length,
        totalBinanceSpot: binanceSpotPairs.length,
        totalMexcSpot: mexcSpotPairs.length,
        totalMexcFutures: mexcFuturesPairs.length,
        method: 'dynamic',
        description: 'Dynamic pairs fetched from exchanges',
      };
    } catch (error) {
      this.logger.error('Error fetching dynamic pairs:', error);
      throw error;
    }
  }

  // Buscar pares do Binance Spot via API
  private async fetchBinanceSpotPairs() {
    try {
      const response = await axios.get(
        'https://api.binance.com/api/v3/exchangeInfo',
        { timeout: 10000 },
      );

      const pairs = response.data.symbols
        .filter(
          (symbol: any) =>
            symbol.status === 'TRADING' &&
            (symbol.symbol.endsWith('USDT') || symbol.symbol.endsWith('USDC')),
        )
        .map((symbol: any) => ({
          symbol: symbol.symbol,
          baseAsset: symbol.baseAsset,
          quoteAsset: symbol.quoteAsset,
          exchange: 'binance_spot',
        }));

      this.logger.log(`📊 Binance Spot: ${pairs.length} pairs found`);
      return pairs;
    } catch (error) {
      this.logger.error('Error fetching Binance Spot pairs:', error);
      return [];
    }
  }

  // Buscar pares do MEXC Spot via API
  private async fetchMexcSpotPairs() {
    try {
      const response = await axios.get(
        'https://api.mexc.com/api/v3/exchangeInfo',
        { timeout: 10000 },
      );

      const pairs = response.data.symbols
        .filter(
          (symbol: any) =>
            symbol.status === 'ENABLED' &&
            (symbol.symbol.endsWith('USDT') || symbol.symbol.endsWith('USDC')),
        )
        .map((symbol: any) => ({
          symbol: symbol.symbol,
          baseAsset: symbol.baseAsset,
          quoteAsset: symbol.quoteAsset,
          exchange: 'mexc_spot',
        }));

      this.logger.log(`📊 MEXC Spot: ${pairs.length} pairs found`);
      return pairs;
    } catch (error) {
      this.logger.error('Error fetching MEXC Spot pairs:', error);
      return [];
    }
  }

  // Buscar pares do MEXC Futures via API
  private async fetchMexcFuturesPairs() {
    try {
      const response = await axios.get(
        'https://contract.mexc.com/api/v1/contract/detail',
        { timeout: 10000 },
      );

      const pairs = response.data.data
        .filter(
          (contract: any) =>
            contract.state === 1 && // Ativo
            (contract.symbol.endsWith('_USDT') ||
              contract.symbol.endsWith('_USDC')),
        )
        .map((contract: any) => {
          // Converter formato MEXC Futures (BTC_USDT) para formato padrão (BTCUSDT)
          const symbol = contract.symbol.replace('_', '');
          const baseAsset = contract.symbol.split('_')[0];
          const quoteAsset = contract.symbol.split('_')[1];

          return {
            symbol,
            baseAsset,
            quoteAsset,
            exchange: 'mexc_futures',
          };
        });

      this.logger.log(`📊 MEXC Futures: ${pairs.length} pairs found`);
      return pairs;
    } catch (error) {
      this.logger.error('Error fetching MEXC Futures pairs:', error);
      return [];
    }
  }

  // Método híbrido: combina pares estáticos com dinâmicos
  async getHybridArbitragePairs() {
    this.logger.log('🔄 Using hybrid approach (static + dynamic)');

    try {
      const [staticResult, dynamicResult] = await Promise.all([
        this.getStaticArbitragePairs(),
        this.getDynamicArbitragePairs(),
      ]);

      // Combinar pares únicos
      const allSymbols = new Set([
        ...staticResult.commonSymbols,
        ...dynamicResult.commonSymbols,
      ]);

      const hybridPairs = Array.from(allSymbols).map((symbol) => {
        const baseAsset = symbol.replace(/USDT$|USDC$/, '');
        const quoteAsset = symbol.endsWith('USDC') ? 'USDC' : 'USDT';

        const isInStatic = staticResult.commonSymbols.includes(symbol);
        const isInDynamic = dynamicResult.commonSymbols.includes(symbol);

        return {
          symbol,
          baseAsset,
          quoteAsset,
          name: `${baseAsset} / ${quoteAsset}`,
          image_url: null,
          hasSpot: true,
          hasFutures: true,
          method: isInStatic && isInDynamic ? 'both' : isInStatic ? 'static' : 'dynamic',
          priority: isInStatic ? 'high' : 'normal',
        };
      });

      return {
        arbitragePairs: hybridPairs,
        commonSymbols: Array.from(allSymbols),
        spotExchanges: ['binance_spot', 'mexc_spot'],
        futuresExchanges: ['mexc_futures'],
        totalPairs: hybridPairs.length,
        staticPairs: staticResult.totalPairs,
        dynamicPairs: dynamicResult.totalPairs,
        method: 'hybrid',
        description: 'Hybrid approach combining static and dynamic pairs',
      };
    } catch (error) {
      this.logger.error('Error in hybrid approach:', error);
      // Fallback para método estático
      return this.getStaticArbitragePairs();
    }
  }
}
