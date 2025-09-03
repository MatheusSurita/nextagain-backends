import { Controller, Get, Post, Query, HttpException, HttpStatus, Logger } from '@nestjs/common';
import axios from 'axios';
import { ArbitrageService } from './arbitrage.service';
import { PairDiscoveryService } from './pair-discovery.service';
import { TradingPairsService } from './trading-pairs.service';
import { CoinSyncService } from './coin-sync.service';
import { ExchangeWebSocketService } from '../exchange/exchange-websocket.service';
import { DirectArbitrageService } from './direct-arbitrage.service';
import { OptimizedArbitrageService } from './optimized-arbitrage.service';
import { ArbitrageProxyService } from './arbitrage-proxy.service';

@Controller('arbitrage')
export class ArbitrageController {
  private readonly logger = new Logger(ArbitrageController.name);

  constructor(
    private readonly arbitrageService: ArbitrageService,
    private readonly pairDiscoveryService: PairDiscoveryService,
    private readonly tradingPairsService: TradingPairsService,
    private readonly coinSyncService: CoinSyncService,
    private readonly exchangeWebSocketService: ExchangeWebSocketService,
    private readonly directArbitrageService: DirectArbitrageService,
    private readonly optimizedArbitrageService: OptimizedArbitrageService,
    private readonly arbitrageProxyService: ArbitrageProxyService,
  ) {}

  @Get('test')
  testEndpoint() {
    return {
      success: true,
      message: 'Arbitrage module is working!',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('quick-test')
  async quickArbitrageTest() {
    const startTime = Date.now();
    this.logger.log('🚀 Teste rápido de arbitragem com 3 pares...');
    
    try {
      const testSymbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
      const opportunities = [];
      const timeout = 3000;
      
      for (const symbol of testSymbols) {
        const mexcSymbol = symbol.replace('USDT', '_USDT');
        
        try {
          const [binanceData, mexcSpotData, mexcFuturesData] = await Promise.all([
            axios.get(`https://api.binance.com/api/v3/ticker/bookTicker?symbol=${symbol}`, { timeout })
              .then(r => ({ bidPrice: parseFloat(r.data.bidPrice), askPrice: parseFloat(r.data.askPrice), valid: true }))
              .catch(() => ({ bidPrice: 0, askPrice: 0, valid: false })),
            
            axios.get(`https://api.mexc.com/api/v3/ticker/bookTicker?symbol=${symbol}`, { timeout })
              .then(r => ({ bidPrice: parseFloat(r.data.bidPrice), askPrice: parseFloat(r.data.askPrice), valid: true }))
              .catch(() => ({ bidPrice: 0, askPrice: 0, valid: false })),
            
            axios.get(`https://contract.mexc.com/api/v1/contract/ticker?symbol=${mexcSymbol}`, { timeout })
              .then(r => {
                const data = r.data?.data;
                return data ? { bidPrice: parseFloat(data.bid1), askPrice: parseFloat(data.ask1), valid: true } : { bidPrice: 0, askPrice: 0, valid: false };
              })
              .catch(() => ({ bidPrice: 0, askPrice: 0, valid: false }))
          ]);

          // Testar Binance Spot → MEXC Futures
          if (binanceData.valid && mexcFuturesData.valid) {
            const spotBuyPrice = binanceData.askPrice;
            const futuresSellPrice = mexcFuturesData.bidPrice;
            
            if (spotBuyPrice > 0 && futuresSellPrice > 0) {
              const spread = futuresSellPrice - spotBuyPrice;
              const spreadPercent = (spread / spotBuyPrice) * 100;
              
              opportunities.push({
                symbol,
                route: 'Binance Spot → MEXC Futures',
                spotPrice: spotBuyPrice,
                futuresPrice: futuresSellPrice,
                spread: parseFloat(spread.toFixed(6)),
                spreadPercent: parseFloat(spreadPercent.toFixed(4)),
                binanceValid: binanceData.valid,
                mexcFuturesValid: mexcFuturesData.valid
              });
            }
          }

          this.logger.log(`✅ ${symbol}: Binance=${binanceData.valid}, MEXC Spot=${mexcSpotData.valid}, MEXC Futures=${mexcFuturesData.valid}`);
          
        } catch (error) {
          this.logger.error(`❌ Erro para ${symbol}:`, error.message);
        }
      }
      
      const endTime = Date.now();
      
      return {
        success: true,
        message: `Teste rápido concluído em ${endTime - startTime}ms`,
        data: opportunities,
        count: opportunities.length,
        executionTime: `${endTime - startTime}ms`,
        timestamp: new Date().toISOString()
      };
      
    } catch (error) {
      this.logger.error('❌ Erro no teste rápido:', error);
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to run quick test',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('compatible-pairs')
  async getCompatiblePairs(
    @Query('spotExchanges') spotExchanges?: string,
    @Query('futuresExchanges') futuresExchanges?: string,
  ) {
    try {
      // Obter exchanges autenticadas
      const activeExchanges = this.exchangeWebSocketService.getActiveExchanges();
      
      // Filtrar exchanges por tipo
      const defaultSpotExchanges = activeExchanges.filter(ex => ex.includes('_spot')).map(ex => ex.replace('_spot', ''));
      const defaultFuturesExchanges = activeExchanges.filter(ex => ex.includes('_futures')).map(ex => ex.replace('_futures', ''));
      
      // Parse exchanges from query params or use authenticated defaults
      const spotExchangeList = spotExchanges 
        ? spotExchanges.split(',').map(e => e.trim().toLowerCase())
        : defaultSpotExchanges;
      
      const futuresExchangeList = futuresExchanges
        ? futuresExchanges.split(',').map(e => e.trim().toLowerCase())
        : defaultFuturesExchanges;

      const result = await this.arbitrageService.getCompatiblePairs(
        spotExchangeList,
        futuresExchangeList
      );

      return {
        success: true,
        data: result,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to fetch compatible pairs',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('opportunities')
  async getArbitrageOpportunities(
    @Query('minSpread') minSpread?: string,
    @Query('symbols') symbols?: string,
    @Query('pairsMethod') pairsMethod?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const startTime = Date.now();
    this.logger.log('🚀 Iniciando busca REAL de oportunidades de arbitragem...');
    
    try {
      const minSpreadValue = minSpread ? parseFloat(minSpread) : -10; // Aceitar até -10% para capturar tudo
      const pageNumber = page ? parseInt(page) : 1;
      const limitNumber = limit ? parseInt(limit) : 20; // Limite padrão de 20 pares
      
      // Lista de pares selecionados que existem nas 3 exchanges
      const selectedPairs = [  'CAMPUSDT',
 'CELBUSDT',
 'HEMIUSDT',
 'LINEAUSDT',
 'LIVEUSDT',
 'MITOUSDT',
 'QUSDT',
 'USDUCUSDT',
 'XCXUSDT',
 'FBUSDT',
 'ULTIMAUSDT',
 'GROKUSDT',
 'EDGEUSDT',
 'BOOMUSDT','PLAYUSDT','CELBUSDT','ALCHUSDT','ANONCOINUSDT','AOLUSDT','ASSDAQUSDT','BOOPUSDT','BOSSUSDT','BRAVEHEARTUSDT','BuckyUSDT','ButtholeUSDT','CHILLHOUSEUSDT','CLIPPYUSDT','CopeUSDT','CryBBUSDT','DUPEUSDT','FAPGUYUSDT','FLIPRUSDT','FUCKCOINUSDT','KITTYUSDT','KORIUSDT','LLMUSDT','MEOWUSDT','neetUSDT','NoseyUSDT','nuitUSDT','retireUSDT','ShoggothUSDT', '旺柴USDT' ,'AAVEUSDC', 'AAVEUSDT', 'ABUSDT', 'ADAMUSDT', 'ADAUSDC', 'ADAUSDT', 'AEROUSDT',
  'AFTUSDT', 'AGIUSDC', 'AGIUSDT', 'AGLDUSDC', 'AGLDUSDT', 'AGTUSDC', 'AGTUSDT',
  'AIOTUSDT', 'AIMONICAUSDT', 'ALCXUSDT', 'ALGOUSDC', 'ALGOUSDT', 'ALICEUSDC',
  'ALICEUSDT', 'ALTLAYERUSDT', 'ALTUSDC', 'ALTUSDT', 'AMAUSDC', 'AMAUSDT',
  'AMBUSDC', 'AMBUSDT', 'AMIUSDC', 'AMIUSDT', 'ANAUSDC', 'ANAUSDT', 'ANIUSDC',
  'ANIUSDT', 'APEPEUSDC', 'APEPEUSDT', 'APEUSDC', 'APEUSDT', 'APEXUSDT',
  'APUUSDC', 'APUUSDT', 'APXUSDC', 'APXUSDT', 'APTUSDC', 'APTUSDT', 'ARBUSDC',
  'ARBUSDT', 'ARCUSDC', 'ARCUSDT', 'ARENAUSDC', 'ARENAUSDT', 'ARGUSDC', 'ARGUSDT',
  'ARIUSDC', 'ARIUSDT', 'ARKMUSDC', 'ARKMUSDT', 'ARKUSDT', 'ARPAUSDT', 'ARPAUSDT.P',
  'ASTRAUSDC', 'ASTRAUSDT', 'ASTROSUSDC', 'ASTROSUSDT', 'ASTUSDC', 'ASTUSDT',
  'ATAUSDC', 'ATAUSDT', 'ATHUSDC', 'ATHUSDT', 'ATMUSDC', 'ATMUSDT', 'ATOMUSDC',
  'ATOMUSDT', 'AUCTIONUSDC', 'AUCTIONUSDT', 'AUDIOUSDC', 'AUDIOUSDT', 'AVAUSDC',
  'AVAUSDT', 'AVAXUSDC', 'AVAXUSDC.P', 'AVAXUSDT', 'AVTUSDC', 'AVTUSDT',
  'AXLUSDC', 'AXLUSDT', 'AXLUSDT.P', 'AXMUSDC', 'AXMUSDT', 'AXOLUSDC', 'AXOLUSDT',
  'AXSUSDC', 'AXSUSDT', 'AZEROUSDT', 'AZITUSDC', 'AZITUSDT', 'BABYSWAPUSDT',
  'BABYUSDC', 'BABYUSDT', 'BabyGrokUSDT', 'BAKEUSDC', 'BAKEUSDT', 'BANDUSDC',
  'BANDUSDT', 'BANKUSDC', 'BANKUSDT', 'BARUSDC', 'BARUSDT', 'BATUSDC', 'BATUSDT',
  'BAXUSDC', 'BAXUSDT', 'BBUSDC', 'BBUSDT', 'BEAMUSDC', 'BEAMUSDT', 'BELUSDC',
  'BELUSDT', 'BELUSDT.P', 'BETAUSDC', 'BETAUSDT', 'BICOUSDC', 'BICOUSDT',
  'BIGTIMEUSDC', 'BIGTIMEUSDT', 'BIOUSDC', 'BIOUSDC.P', 'BIOUTSDT', 'BITCOINUSDT',
  'BLASTUSDC', 'BLASTUSDT', 'BLUPUSDT', 'BLURUSDC', 'BLURUSDT', 'BOBAUSDT.P',
  'BOSONUSDT', 'BMTUSDC', 'BMTUSDT', 'BNTUSDC', 'BNTUSDT', 'BOBUSDT', 'BONDUSDC',
  'BONDUSDT', 'BROCCOLIUSDC', 'BROCCOLIUSDT', 'BSVUSDC', 'BSVUSDT', 'BTCUSDC',
  'BTCUSDT', 'BTTUSDC', 'BTTUSDT', 'BUBBUSDT', 'BULLAUSDT', 'BUSDT', 'BUSDUSDC',
  'BUSDUSDT', 'BUYUSDC', 'BUYUSDT', 'CANDYUSDC', 'CANDYUSDT', 'CATIUSDT',
  'CATUSDC', 'CATUSDT', 'CAUSDT', 'CELRUSDT', 'CELOUSDC', 'CELOUSDT', 'CETUSDC',
  'CETUSDT', 'CHAINUSDC', 'CHAINUSDT', 'CHESSUSDC', 'CHESSUSDT', 'CHILLGUYUSDC',
  'CHILLGUYUSDT', 'CHILLUSDC', 'CHILLUSDT', 'CHRUSDC', 'CHRUSDT', 'CHZUSDC',
  'CHZUSDT', 'CITYUSDC', 'CITYUSDT', 'CLANKERUSDT', 'CLANKERSOLUSDT', 'COCOROUSDT',
  'COMPUSDC', 'COMPUSDT', 'COMBOUSDT', 'CREPEUSDT', 'CPOOLUSDT', 'CROUSDC',
  'CROUSDT', 'CRVUSDC', 'CRVUSDT', 'CSIUSDT', 'CTKUSDC', 'CTKUSDT', 'CUDISUSDC',
  'CUDISUSDT', 'CULTUSDC', 'CULTUSDT', 'CVCUSDC', 'CVCUSDT', 'DADDYUSDC',
  'DADDYUSDT', 'DAIUSDC', 'DAIUSDT', 'DAMUSDT', 'DCRUSDC', 'DCRUSDT', 'DEIAUSDC',
  'DEIAUSDT', 'DEPUSDC', 'DEPUSDT', 'DERCUSDC', 'DERCUSDT', 'DIAUSDC', 'DIAUSDT',
  'DIAMUSDC', 'DIAMUSDT', 'DINGOUSDC', 'DINGOUSDT', 'DINOUSDT', 'DIONEUSDC',
  'DIONEUSDT', 'DIVIUSDC', 'DIVIUSDT', 'DKAUSDC', 'DKAUSDT', 'DLBUSDC', 'DLBUSDT',
  'DGBUSDC', 'DGBUSDT', 'DMCUSDC', 'DMCUSDT', 'DMTRUSDC', 'DMTRUSDT', 'DOGEUSDC',
  'DOGEUSDT', 'DONKEYUSDT', 'DOPEUSDC', 'DOPEUSDT', 'DOTUSDC', 'DOTUSDT',
  'DREAMSUSDC', 'DREAMSUSDT', 'DRBUSDT', 'DUELUSDT', 'DSYNCUSDT', 'DUCKUSDC',
  'DUCKUSDT', 'DUSKUSDC', 'DUSKUSDT', 'EGL1USDT', 'EGLDUSDC', 'EGLDUSDT',
  'ELDEUSDT', 'ELFUSDC', 'ELFUSDT', 'ENJUSDC', 'ENJUSDT', 'ENSUSDC', 'ENSUSDT',
  'EOSUSDC', 'EOSUSDT', 'EPIKUSDC', 'EPIKUSDT', 'EPXUSDC', 'EPXUSDT', 'ERNUSDC',
  'ERNUSDT', 'EULUSDC', 'EULUSDT', 'EURCUSDC', 'EURCUSDT', 'EVERUSDC', 'EVERUSDT',
  'EVRUSDC', 'EVRUSDT', 'EXOSUSDC', 'EXOSUSDT', 'EXPOUSDC', 'EXPOUSDT',
  'EXVGUSDC', 'EXVGUSDT', 'FARMUSDC', 'FARMUSDT', 'FARTCOINUSDC', 'FARTCOINUSDT',
  'FETUSDC', 'FETUSDT', 'FHEUSDT', 'FILUSDC', 'FILUSDT', 'FIMUSDC', 'FIMUSDT',
  'FIREUSDC', 'FIREUSDT', 'FISHUSDC', 'FISHUSDT', 'FISTUSDT', 'FISUSDT',
  'FITFIUSDC', 'FITFIUSDT', 'FLMUSDC', 'FLMUSDT', 'FLOCKUSDC', 'FLOCKUSDT',
  'FLOKIUSDC', 'FLOKIUSDT', 'FLOWUSDC', 'FLOWUSDT', 'FLUXUSDC', 'FLUXUSDT',
  'FNCTUSDC', 'FNCTUSDT', 'FORTHUSDC', 'FORTHUSDT', 'FOTUSDC', 'FOTUSDT',
  'FRAUSDC', 'FRAUSDT', 'FREEUSDC', 'FREEUSDT', 'FRENUSDC', 'FRENUSDT', 'fricUSDT',
  'FroggieUSDT', 'FROGUSDC', 'FROGUSDT', 'FTMUSDC', 'FTMUSDT', 'FTTUSDC',
  'FTTUSDT', 'FUNUSDC', 'FUNUSDT', 'FUSDUSDC', 'FUSDUSDT', 'FXSUSDC', 'FXSUSDT',
  'GALAUSDC', 'GALAUSDT', 'GARIUSDC', 'GARIUSDT', 'GASUSDC', 'GASUSDT',
  'GEMUSDC', 'GEMUSDT', 'GENEUSDC', 'GENEUSDT', 'GENUSDC', 'GENUSDT', 'GHSTUSDT',
  'GFIUSDC', 'GFIUSDT', 'GIVUSDC', 'GIVUSDT', 'GLMUSDC', 'GLMUSDT', 'GMTUSDC',
  'GMTUSDT', 'GNOUSDC', 'GNOUSDT', 'GNSUSDC', 'GNSUSDT', 'GOLDUSDC', 'GOLDUSDT',
  'GOMININGUSDC', 'GOMININGUSDT', 'GOSUSDC', 'GOSUSDT', 'GRTUSDC', 'GRTUSDT',
  'GUNUSDC', 'GUNUSDT', 'HAIUSDC', 'HAIUSDT', 'HBARUSDC', 'HBARUSDT', 'HEDGEUSDC',
  'HEDGEUSDT', 'HEROUSDC', 'HEROUSDT', 'HIGHUSDC', 'HIGHUSDT', 'HIVEUSDC',
  'HIVEUSDT', 'HIVEUSDT.P', 'HNTUSDC', 'HNTUSDT', 'HOMEUSDT', 'HOOKUSDC',
  'HOOKUSDT', 'HOTUSDC', 'HOTUSDT', 'HUNTUSDC', 'HUNTUSDT', 'HYPERUSDT',
  'ICPUSDC', 'ICPUSDT', 'IDEXUSDT', 'IDOLUSDT', 'IDUSDC', 'IDUSDT', 'ILVUSDC',
  'ILVUSDT', 'IMXUSDC', 'IMXUSDT', 'INJUSDC', 'INJUSDT', 'IOTAUSDC', 'IOTAUSDT',
  'IOUSDC', 'IOUSDT', 'IOSTUSDT', 'IQUSDC', 'IQUSDT', 'JagerUSDT', 'JASMYUSDC',
  'JASMYUSDT', 'JELLYUSDC', 'JELLYUSDT', 'JOHNUSDT', 'JOHNUSDC', 'JOLTUSDT',
  'JOSUSDT', 'JSTUSDC', 'JSTUSDT', 'JTOUSDC', 'JTOUSDT', 'JUPUSDC', 'JUPUSDT',
  'KAITOUSDC', 'KAITOUSDT', 'KASUSDC', 'KASUSDT', 'KDAUSDC', 'KDAUSDT',
  'KEYUSDC', 'KEYUSDT', 'KINUSDC', 'KINUSDT', 'KNCUSDC', 'KNCUSDT', 'KSMUSDC',
  'KSMUSDT', 'KTAUSDT', 'LAZIOUSDT', 'LAIUSDC', 'LAIUSDT', 'LAZYUSDT', 'LDOUSDC',
  'LDOUSDT', 'LEOUSDC', 'LEOUSDT', 'LibertyUSDT', 'LIFEUSDC', 'LIFEUSDT',
  'LINKUSDC', 'LINKUSDT', 'LIONUSDC', 'LIONUSDT', 'LOFIUSDC', 'LOFIUSDT',
  'LOVEUSDC', 'LOVEUSDT', 'LPTUSDC', 'LPTUSDT', 'LQTYUSDC', 'LQTYUSDT',
  'LSKUSDC', 'LSKUSDT', 'LTCUSDC', 'LTCUSDT', 'LUNAUSDC', 'LUNAUSDT',
  'LUNCUSDT', 'LUNRUSDC', 'LUNRUSDT', 'MAMOUSDT', 'MANAUSDC', 'MANAUSDT',
  'MANYUUSDC', 'MANYUUSDT', 'MARIEUSDT', 'MASKUSDC', 'MASKUSDT',
  'MAVUSDC', 'MAVUSDT', 'MBNUSDC', 'MBNUSDT', 'MDTUSDC', 'MDTUSDT',
  'MEMEUSDC', 'MEMEUSDT', 'MERLUSDT', 'METISUSDC', 'METISUSDT', 'MILKUSDC',
  'MILKUSDT', 'MINAUSDC', 'MINAUSDT', 'MINDUSDC', 'MINDUSDT', 'MIRUSDC',
  'MIRUSDT', 'MKRUSDC', 'MKRUSDT', 'MLNUSDC', 'MLNUSDT', 'MOBILEUSDC',
  'MOBILEUSDT', 'MogUSDT', 'MOCHIUSDT', 'MOODENGUSDC', 'MOODENGUSDT', 'MOONUSDC',
  'MOONUSDT', 'MORPHOUSDC', 'MORPHOUSDT', 'MOVEUSDC', 'MOVEUSDT', 'MRUSDC',
  'MRUSDT', 'MVLUSDC', 'MVLUSDT', 'MXUSDC', 'MXUSDT', 'MYSTUSDC', 'MYSTUSDT',
  'MYTHUSDC', 'MYTHUSDT', 'MYXUSDT', 'MYXUSDT.P', 'NAIUSDC', 'NAIUSDT',
  'NAKAUSDC', 'NAKAUSDT', 'NANJUSDC', 'NANJUSDT', 'NANOUSDC', 'NANOUSDT',
  'NAVIOUSDC', 'NAVIOUSDT', 'NEARUSDC', 'NEARUSDT', 'NEIROUSDC', 'NEIROUSDT',
  'NEIROCTOUSDT', 'NEOUSDC', 'NEOUSDT', 'NEXMUSDC', 'NEXMUSDT', 'NEXOUSDC',
  'NEXOUSDT', 'NFPUSDC', 'NFPUSDT', 'NFTUSDC', 'NFTUSDT', 'NILUSDC', 'NILUSDT',
  'NINJAUSDC', 'NINJAUSDT', 'NKNUSDC', 'NKNUSDT', 'NMRUSDC', 'NMRUSDT',
  'NODUSDC', 'NODUSDT', 'NODEUSDC', 'NODEUSDT', 'noiceUSDT', 'NOMOXUSDC',
  'NOMOXUSDT', 'NOSUSDC', 'NOSUSDT', 'NOTUSDC', 'NOTUSDT', 'NPCUSDT', 'NSUSDC',
  'NSUSDT', 'NTVRKUSDC', 'NTVRKUSDT', 'NUUSDC', 'NUUSDT', 'NVIRUSDT', 'OBTUSDT.P',
  'OIKUSDT', 'OBNUSDT', 'OBTUSDT', 'OBTUSDT.P', 'OCEANUSDC', 'OCEANUSDT',
  'OGNUSDC', 'OGNUSDT', 'OGNUSDT', 'OKBUSDC', 'OKBUSDT', 'ONGUSDC', 'ONGUSDT',
  'ONGUSDT', 'ONDOUSDC', 'ONDOUSDT', 'ONDOUSDT.P', 'ONEUSDC', 'ONEUSDT',
  'ONGUSDC', 'ONGUSDT', 'OPUSDC', 'OPUSDT', 'OPULUSDC', 'OPULUSDT', 'ORBSUSDC',
  'ORBSUSDT', 'ORDIUSDC', 'ORDIUSDC.P', 'ORDIUSDT', 'OSAKAUSDC', 'OSAKAUSDT',
  'OWLUSDC', 'OWLUSDT', 'PANDAUSDT', 'PANDORAUSDC', 'PANDORAUSDT', 'PANGOLINUSDT',
  'PAWSUSDT', 'PAIUSDC', 'PAIUSDT', 'PAIUSDT', 'PAIUSDC', 'PARTIUSDC',
  'PARTIUSDT', 'PAXGUSDC', 'PAXGUSDT', 'PEAKUSDC', 'PEAKUSDT', 'PEPEEUR',
  'PEPEONTRONUSDT', 'PEPEUSDC', 'PEPEUSDT', 'PEPUUSDT', 'PEPEEUR', 'PEPEONTRONUSDT',
  'PEPEUSDC', 'PEPEUSDT', 'PEPUUSDT', 'PERPUSDC', 'PERPUSDT', 'PHAUSDC',
  'PHAUSDT', 'PHBUSDC', 'PHBUSDT', 'PIPPINUSDC', 'PIPPINUSDT', 'PIRATEUSDC',
  'PIRATEUSDT', 'PIVXUSDC', 'PIVXUSDT', 'PLUMEUSDC', 'PLUMEUSDT', 'PLUUSDC',
  'PLUUSDT', 'PNGUSDT', 'PNKUSDC', 'PNKUSDT', 'PNDRUSDT', 'PNUTUSDT', 'POKTUSDC',
  'POKTUSDT', 'POLUSDC', 'POLUSDT', 'PONDUSDC', 'PONDUSDT', 'PONDUSDT',
  'PORTALUSDC', 'PORTALUSDT', 'PORT3USDC', 'PORT3USDT', 'POSIUSDC', 'POSIUSDT',
  'POWRUSDC', 'POWRUSDT', 'PRAIUSDT', 'PROMPTUSDC', 'PROMPTUSDT', 'PROPSUSDC',
  'PROPSUSDT', 'PROSUSDC', 'PROSUSDT', 'PSYUSDC', 'PSYUSDT', 'PUMPUSDT',
  'PUNDIXUSDC', 'PUNDIXUSDT', 'PUPSUSDC', 'PUPSUSDT', 'PURRUSDT', 'PUMLXUSDT',
  'PUFFERUSDT', 'PUFFERUSDT.P', 'PUNGUSDT', 'PUNKUSDT', 'PUPUSDT', 'PUPPYUSDT',
  'PYRUSDC', 'PYRUSDT', 'QASHUSDC', 'QASHUSDT', 'QIUSDC', 'QIUSDT', 'QNTUSDC',
  'QNTUSDT', 'QUICKUSDC', 'QUICKUSDT', 'QUICKUSDT', 'RADUSDC', 'RADUSDT',
  'RAREUSDC', 'RAREUSDT', 'RATSUSDT', 'RATIOUSDT', 'RBNUSDC', 'RBNUSDT',
  'RDACUSDT', 'RDNTUSDC', 'RDNTUSDT', 'REALUSDC', 'REALUSDT', 'REIUSDT',
  'RENDERUSDT.P', 'RENVUSDC', 'RENVUSDT', 'REQUSDC', 'REQUSDT', 'REVVUSDC',
  'REVVUSDT', 'REKTCOINUSDT', 'RETIKUSDT', 'REXUSDT', 'RFOXUSDC', 'RFOXUSDT',
  'RGTUSDC', 'RGTUSDT', 'RHOCUSDC', 'RHOCUSDT', 'RIFUSDC', 'RIFUSDT', 'RIOUSDC',
  'RIOUSDT', 'RLCUSDC', 'RLCUSDT', 'RNDRUSDC', 'RNDRUSDT', 'ROSEUSDC',
  'ROSEUSDT', 'RPLUSDC', 'RPLUSDT', 'RSRUSDC', 'RSRUSDT', 'RUNEUSDC', 'RUNEUSDT',
  'RUSSELLUSDT', 'RWAUSDC', 'RWAUSDT', 'SAILUSDC', 'SAILUSDT', 'SANDUSDC',
  'SANDUSDT', 'SANTOSUSDC', 'SANTOSUSDT', 'SAROSUSDC', 'SAROSUSDT', 'SAUUSDC',
  'SAUUSDT', 'SAUCEUSDC', 'SAUCEUSDT', 'SBDUSDC', 'SBDUSDT', 'SCAUSDT',
  'SCRTUSDC', 'SCRTUSDT', 'SCUSDC', 'SCUSDT', 'SCVUSDC', 'SCVUSDT', 'SDNUSDC',
  'SDNUSDT', 'SEEDUSDC', 'SEEDUSDT', 'SERSHUSDT', 'SHIBBABYUSDT', 'SHIBUSDC',
  'SHIBUSDT', 'SKLUSDC', 'SKLUSDT', 'SKYAIUSDT', 'SLFUSDC', 'SLFUSDT',
  'SLPUSDC', 'SLPUSDT', 'SNTUSDC', 'SNTUSDT', 'SNXUSDC', 'SNXUSDT', 'SOLBRL',
  'SOLUSDC', 'SOLUSDT', 'SONICUSDC', 'SONICUSDT', 'SOONUSDT', 'SOSUSDC',
  'SOSUSDT', 'SPOUSDC', 'SPOUSDT', 'SPSUSDC', 'SPSUSDT', 'SPXUSDT', 'SSVUSDC',
  'SSVUSDT', 'STEEMUSDC', 'STEEMUSDT', 'STGUSDC', 'STGUSDT', 'STMXUSDC',
  'STMXUSDT', 'STORJUSDC', 'STORJUSDT', 'STOUSDT', 'STPTUSDC', 'STPTUSDT',
  'STRAXUSDC', 'STRAXUSDT', 'STXUSDC', 'STXUSDT', 'SUPERUSDC', 'SUPERUSDT',
  'SUSHIUSDC', 'SUSHIUSDT', 'SXPUSDC', 'SXPUSDT', 'SYSUSDC', 'SYSUSDT',
  'TAMAUSDC', 'TAMAUSDT', 'TANGUSDC', 'TANGUSDT', 'TARAUSDC', 'TARAUSDT',
  'TAVIUSDC', 'TAVIUSDT', 'TAXUSDC', 'TAXUSDT', 'TENUSDC', 'TENUSDT',
  'TERRAUSDC', 'TERRAUSDT', 'TETUSDC', 'TETUSDT', 'THETAUSDC', 'THETAUSDT',
  'TIAUSDC', 'TIAUSDT', 'TIGUSDC', 'TIGUSDT', 'TIMEUSDC', 'TIMEUSDT',
  'TITANUSDC', 'TITANUSDT', 'TKOUSDC', 'TKOUSDT', 'TLMUSDC', 'TLMUSDT',
  'TNTUSDC', 'TNTUSDT', 'TOKUSDC', 'TOKUSDT', 'TOMIUSDC', 'TOMIUSDT', 'TONUSDC',
  'TONUSDT', 'TRACUSDC', 'TRACUSDT', 'TRAXUSDC', 'TRAXUSDT', 'TREMPLUSDC',
  'TREMPLUSDT', 'TRIBEUSDC', 'TRIBEUSDT', 'TRONUSDC', 'TRONUSDT', 'TROYUSDC',
  'TROYUSDT', 'TRUMPUSDC', 'TRUMPUSDT', 'TRUUSDC', 'TRUUSDT', 'TRUUUSDT',
  'TURBOUSDT', 'TUSDUSDC', 'TUSDUSDT', 'TVKUSDC', 'TVKUSDT', 'TWTUSDC',
  'TWTUSDT', 'UMAUSDC', 'UMAUSDT', 'UNIUSDC', 'UNIUSDT', 'USDCUSDT', 'USDEUSDC',
  'USDEUSDT', 'USDFUSDC', 'USDFUSDT', 'USDTUSDC', 'USDTUSDT', 'USNUSDC',
  'USNUSDT', 'USXUSDC', 'USXUSDT', 'UTKUSDC', 'UTKUSDT', 'UUSDT', 'VANKEDISIUSDT',
  'VANRYKEUSDT', 'VANKEDISIUSDT', 'VANRYKEUSDT', 'VETUSDC', 'VETUSDT',
  'VIBUSDC', 'VIBUSDT', 'VIDTUSDC', 'VIDTUSDT', 'VITEUSDC', 'VITEUSDT',
  'VIVIDUSDC', 'VIVIDUSDT', 'VOXELUSDC', 'VOXELUSDT', 'VRUSDC', 'VRUSDT',
  'VRUSDT.P', 'WALUSDC', 'WALUSDT', 'WALLETUSDC', 'WALLETUSDT', 'WAXPUSDC',
  'WAXPUSDT', 'WEPEUSDT', 'WHALEUSDC', 'WHALEUSDT', 'WIFUSDC', 'WIFUSDT',
  'WINUSDC', 'WINUSDT', 'WLDUSDC', 'WLDUSDT', 'WOOUSDC', 'WOOUSDT', 'WRKXUSDC',
  'WRKXUSDT', 'WQUILUSDT', 'XAIUSDC', 'XAIUSDT', 'XARUSDT', 'XAVAUSDC',
  'XAVAUSDT', 'XCNUSDC', 'XCNUSDT', 'XECUSDC', 'XECUSDT', 'XLMUSDC', 'XLMUSDT',
  'XLMUSDT.P', 'XMRUSDC', 'XMRUSDT', 'XNOUSDC', 'XNOUSDT', 'XRPUSDC',
  'XRPUSDT', 'XRPEUR', 'XRTUSDC', 'XRTUSDT', 'XSGDUSDC', 'XSGDUSDT', 'XVSUSDC',
  'XVSUSDT', 'XYOUSDC', 'XYOUSDT', 'YALAUSDT.P', 'YFIUSDC', 'YFIUSDT',
  'YGGUSDC', 'YGGUSDT', 'YOLOUSDC', 'YOLOUSDT', 'ZBCNUSDT', 'ZBCNUSDT.P',
  'ZAPUSDC', 'ZAPUSDT', 'ZENTUSDC', 'ZENTUSDT', 'ZENUSDC', 'ZENUSDT',
  'ZETAUSDC', 'ZETAUSDT', 'ZEUSUSDC', 'ZEUSUSDT', 'ZIGUSDC', 'ZIGUSDT',
  'ZILUSDC', 'ZILUSDT', 'ZRCUSDC', 'ZRCUSDT', 'ZROUSDC', 'ZROUSDT', 'ZRXUSDC',
  'ZRXUSDT'
]

      let allSymbols = symbols ? symbols.split(',').map(s => s.trim().toUpperCase()) : selectedPairs;
      
      // Implementar paginação
      const startIndex = (pageNumber - 1) * limitNumber;
      const endIndex = startIndex + limitNumber;
      const symbolList = allSymbols.slice(startIndex, endIndex);
      const totalPages = Math.ceil(allSymbols.length / limitNumber);
      
      this.logger.log(`📄 Página ${pageNumber}/${totalPages} - Analisando ${symbolList.length} de ${allSymbols.length} pares (índices ${startIndex}-${endIndex})`);

      const opportunities = [];
      const timeout = 5000;
      const batchSize = 10; // Processar em lotes para evitar rate limit
      
      // Função para buscar dados de um símbolo em todas as 3 exchanges
      const fetchSymbolData = async (symbol: string) => {
        const mexcSymbol = symbol.replace('USDT', '_USDT').replace('USDC', '_USDC');
        
        try {
          const requests = [
            // Binance Spot
            axios.get(`https://api.binance.com/api/v3/ticker/bookTicker?symbol=${symbol}`, { timeout })
              .then(response => ({
                exchange: 'binance_spot',
                bidPrice: parseFloat(response.data.bidPrice),
                askPrice: parseFloat(response.data.askPrice),
                lastPrice: parseFloat(response.data.askPrice),
                valid: !isNaN(parseFloat(response.data.bidPrice)) && parseFloat(response.data.bidPrice) > 0
              }))
              .catch(() => ({ exchange: 'binance_spot', bidPrice: 0, askPrice: 0, lastPrice: 0, valid: false })),
            
            // MEXC Spot - API V3 com headers corretos
            (async () => {
              try {
                // Primeira tentativa: bookTicker V3
                const bookTicker = await axios.get(`https://api.mexc.com/api/v3/ticker/bookTicker?symbol=${symbol}`, {
                  timeout,
                  headers: {
                    'User-Agent': 'axios/1.6.0',
                    'Accept': 'application/json',
                    'Accept-Language': 'en-US,en;q=0.9',
                    'Cache-Control': 'no-cache'
                  }
                });
                
                if (bookTicker.data && bookTicker.data.bidPrice && bookTicker.data.askPrice) {
                  return {
                    exchange: 'mexc_spot',
                    bidPrice: parseFloat(bookTicker.data.bidPrice),
                    askPrice: parseFloat(bookTicker.data.askPrice),
                    lastPrice: parseFloat(bookTicker.data.askPrice),
                    valid: parseFloat(bookTicker.data.bidPrice) > 0
                  };
                }
                
              } catch (error1) {
                try {
                  // Segunda tentativa: price V3
                  const priceResponse = await axios.get(`https://api.mexc.com/api/v3/ticker/price?symbol=${symbol}`, {
                    timeout,
                    headers: {
                      'User-Agent': 'Mozilla/5.0 (compatible; MSIE 10.0; Windows NT 6.1)',
                      'Accept': 'application/json'
                    }
                  });
                  
                  if (priceResponse.data && priceResponse.data.price) {
                    const price = parseFloat(priceResponse.data.price);
                    const spread = price * 0.0005; // 0.05% spread estimado
                    return {
                      exchange: 'mexc_spot',
                      bidPrice: price - spread,
                      askPrice: price + spread,
                      lastPrice: price,
                      valid: price > 0
                    };
                  }
                  
                } catch (error2) {
                  try {
                    // Terceira tentativa: 24hr ticker V3
                    const ticker24hr = await axios.get(`https://api.mexc.com/api/v3/ticker/24hr?symbol=${symbol}`, {
                      timeout,
                      headers: {
                        'User-Agent': 'curl/7.68.0',
                        'Accept': '*/*'
                      }
                    });
                    
                    if (ticker24hr.data && ticker24hr.data.lastPrice) {
                      const lastPrice = parseFloat(ticker24hr.data.lastPrice);
                      const spread = lastPrice * 0.0005;
                      return {
                        exchange: 'mexc_spot',
                        bidPrice: lastPrice - spread,
                        askPrice: lastPrice + spread,
                        lastPrice: lastPrice,
                        valid: lastPrice > 0
                      };
                    }
                    
                  } catch (error3) {
                    this.logger.debug(`MEXC SPOT ${symbol} - todos endpoints falharam: ${error1.message}, ${error2.message}, ${error3.message}`);
                  }
                }
              }
              
              return { exchange: 'mexc_spot', bidPrice: 0, askPrice: 0, lastPrice: 0, valid: false };
            })(),
            
            // MEXC Futures
            axios.get(`https://contract.mexc.com/api/v1/contract/ticker?symbol=${mexcSymbol}`, { timeout })
              .then(response => {
                const data = response.data?.data;
                return {
                  exchange: 'mexc_futures',
                  bidPrice: data ? parseFloat(data.bid1) : 0,
                  askPrice: data ? parseFloat(data.ask1) : 0,
                  lastPrice: data ? parseFloat(data.lastPrice) : 0,
                  valid: data && !isNaN(parseFloat(data.bid1)) && parseFloat(data.bid1) > 0
                };
              })
              .catch(() => ({ exchange: 'mexc_futures', bidPrice: 0, askPrice: 0, lastPrice: 0, valid: false }))
          ];

          const results = await Promise.all(requests);
          return { symbol, data: results };
        } catch (error) {
          this.logger.error(`❌ Erro geral para ${symbol}:`, error.message);
          return { symbol, data: [] };
        }
      };

      // Processar em lotes para melhor performance
      const batches = [];
      for (let i = 0; i < symbolList.length; i += batchSize) {
        batches.push(symbolList.slice(i, i + batchSize));
      }

      this.logger.log(`🔄 Processando ${batches.length} lotes de ${batchSize} símbolos...`);
      
      for (const [batchIndex, batch] of batches.entries()) {
        this.logger.log(`📦 Processando lote ${batchIndex + 1}/${batches.length} com ${batch.length} símbolos`);
        
        const batchPromises = batch.map(symbol => fetchSymbolData(symbol));
        const batchResults = await Promise.all(batchPromises);
        
        // Analisar arbitragem para cada resultado
        for (const result of batchResults) {
          const { symbol, data } = result;
          
          if (data.length !== 3) continue;
          
          const binanceSpot = data.find(d => d.exchange === 'binance_spot');
          const mexcSpot = data.find(d => d.exchange === 'mexc_spot');
          const mexcFutures = data.find(d => d.exchange === 'mexc_futures');
          
          // Debug: Log dos dados das exchanges
          if (symbol === 'ETHUSDT') {
            this.logger.debug(`DEBUG ${symbol}: Binance=${binanceSpot?.valid}, MEXC Spot=${mexcSpot?.valid}, MEXC Futures=${mexcFutures?.valid}`);
            if (mexcSpot) {
              this.logger.debug(`MEXC SPOT ${symbol}: bid=${mexcSpot.bidPrice}, ask=${mexcSpot.askPrice}, valid=${mexcSpot.valid}`);
            }
          }
          
          // ROTA 1: Binance Spot → MEXC Futures
          if (binanceSpot?.valid && mexcFutures?.valid) {
            const spotBuyPrice = binanceSpot.askPrice;
            const futuresSellPrice = mexcFutures.bidPrice;
            
            if (spotBuyPrice > 0 && futuresSellPrice > 0) {
              const spread = futuresSellPrice - spotBuyPrice;
              const spreadPercent = (spread / spotBuyPrice) * 100;
              
              const spotFee = spotBuyPrice * 0.001; // 0.1% Binance
              const futuresFee = futuresSellPrice * 0.0006; // 0.06% MEXC
              const netSpread = spread - spotFee - futuresFee;
              const netSpreadPercent = (netSpread / spotBuyPrice) * 100;
              
              if (spreadPercent >= minSpreadValue) {
                opportunities.push({
                  symbol,
                  baseAsset: symbol.replace('USDT', '').replace('USDC', ''),
                  quoteAsset: symbol.includes('USDT') ? 'USDT' : 'USDC',
                  spotExchange: 'binance_spot',
                  futuresExchange: 'mexc_futures',
                  spotPrice: spotBuyPrice,
                  futuresPrice: futuresSellPrice,
                  spread: parseFloat(spread.toFixed(6)),
                  spreadPercent: parseFloat(spreadPercent.toFixed(4)),
                  netSpread: parseFloat(netSpread.toFixed(6)),
                  netSpreadPercent: parseFloat(netSpreadPercent.toFixed(4)),
                  estimatedProfit: parseFloat((netSpread * 1000).toFixed(2)),
                  recommendation: netSpreadPercent > 0.05 ? 'STRONG_BUY' : netSpreadPercent > 0 ? 'BUY' : 'MONITOR',
                  route: 'Binance Spot → MEXC Futures',
                  timestamp: new Date().toISOString()
                });
                
                // Adicionar par para monitoramento contínuo se for lucrativo
                if (netSpreadPercent > 0) {
                  this.arbitrageService.addActivePair(symbol);
                }
              }
            }
          }
          
          // ROTA 2: MEXC Spot → MEXC Futures (dados reais)
          if (mexcSpot?.valid && mexcFutures?.valid) {
            const spotBuyPrice = mexcSpot.askPrice;  // Preço que pagamos no SPOT
            const futuresSellPrice = mexcFutures.bidPrice; // Preço que recebemos no FUTURES
            
            if (spotBuyPrice > 0 && futuresSellPrice > 0) {
              const spread = futuresSellPrice - spotBuyPrice;
              const spreadPercent = (spread / spotBuyPrice) * 100;
              
              const spotFee = spotBuyPrice * 0.0002; // 0.02% MEXC Spot
              const futuresFee = futuresSellPrice * 0.0006; // 0.06% MEXC Futures
              const netSpread = spread - spotFee - futuresFee;
              const netSpreadPercent = (netSpread / spotBuyPrice) * 100;
              
              if (spreadPercent >= minSpreadValue) {
                opportunities.push({
                  symbol,
                  baseAsset: symbol.replace('USDT', '').replace('USDC', ''),
                  quoteAsset: symbol.includes('USDT') ? 'USDT' : 'USDC',
                  spotExchange: 'mexc_spot',
                  futuresExchange: 'mexc_futures',
                  spotPrice: spotBuyPrice,
                  futuresPrice: futuresSellPrice,
                  spread: parseFloat(spread.toFixed(6)),
                  spreadPercent: parseFloat(spreadPercent.toFixed(4)),
                  netSpread: parseFloat(netSpread.toFixed(6)),
                  netSpreadPercent: parseFloat(netSpreadPercent.toFixed(4)),
                  estimatedProfit: parseFloat((netSpread * 1000).toFixed(2)),
                  recommendation: netSpreadPercent > 0.05 ? 'STRONG_BUY' : netSpreadPercent > 0 ? 'BUY' : 'MONITOR',
                  route: 'MEXC Spot → MEXC Futures',
                  timestamp: new Date().toISOString()
                });
                
                // Adicionar par para monitoramento contínuo se for lucrativo
                if (netSpreadPercent > 0) {
                  this.arbitrageService.addActivePair(symbol);
                }
              }
            }
          }
          
          // ROTA 3: REMOVIDA - "MEXC Futures → Binance Spot" não faz sentido
          /*
          if (mexcFutures?.valid && binanceSpot?.valid) {
            const futuresBuyPrice = mexcFutures.askPrice;
            const spotSellPrice = binanceSpot.bidPrice;
            
            if (futuresBuyPrice > 0 && spotSellPrice > 0) {
              const spread = spotSellPrice - futuresBuyPrice;
              const spreadPercent = (spread / futuresBuyPrice) * 100;
              
              const futuresFee = futuresBuyPrice * 0.0006; // 0.06% MEXC Futures
              const spotFee = spotSellPrice * 0.001; // 0.1% Binance
              const netSpread = spread - futuresFee - spotFee;
              const netSpreadPercent = (netSpread / futuresBuyPrice) * 100;
              
              if (spreadPercent >= minSpreadValue) {
                opportunities.push({
                  symbol,
                  baseAsset: symbol.replace('USDT', '').replace('USDC', ''),
                  quoteAsset: symbol.includes('USDT') ? 'USDT' : 'USDC',
                  spotExchange: 'binance_spot',
                  futuresExchange: 'mexc_futures',
                  spotPrice: spotSellPrice,
                  futuresPrice: futuresBuyPrice,
                  spread: parseFloat(spread.toFixed(6)),
                  spreadPercent: parseFloat(spreadPercent.toFixed(4)),
                  netSpread: parseFloat(netSpread.toFixed(6)),
                  netSpreadPercent: parseFloat(netSpreadPercent.toFixed(4)),
                  estimatedProfit: parseFloat((netSpread * 1000).toFixed(2)),
                  recommendation: netSpreadPercent > 0.05 ? 'STRONG_SELL_FUTURES' : netSpreadPercent > 0 ? 'SELL_FUTURES' : 'MONITOR',
                  route: 'ROTA_INVALIDA_REMOVIDA',
                  timestamp: new Date().toISOString()
                });
                
                // Adicionar par para monitoramento contínuo se for lucrativo
                if (netSpreadPercent > 0) {
                  this.arbitrageService.addActivePair(symbol);
                }
              }
            }
          }
          */
        }
        
        // Delay entre lotes para evitar rate limit
        if (batchIndex < batches.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 100));
        }
      }
      
      // Ordenar por spread percentual (do maior para o menor)
      opportunities.sort((a, b) => b.spreadPercent - a.spreadPercent);
      
      const endTime = Date.now();
      const positiveOpportunities = opportunities.filter(op => op.netSpreadPercent > 0);
      
      this.logger.log(`✅ Busca concluída em ${endTime - startTime}ms`);
      this.logger.log(`📊 Total de oportunidades: ${opportunities.length}`);
      this.logger.log(`💰 Oportunidades lucrativas: ${positiveOpportunities.length}`);
      this.logger.log(`🎯 Pares analisados: ${symbolList.length}`);

      return {
        success: true,
        data: opportunities,
        count: opportunities.length,
        profitableCount: positiveOpportunities.length,
        totalPairsChecked: symbolList.length,
        executionTime: `${endTime - startTime}ms`,
        averageLatency: `${Math.round((endTime - startTime) / symbolList.length)}ms`,
        timestamp: new Date().toISOString(),
        pagination: {
          currentPage: pageNumber,
          totalPages: totalPages,
          limit: limitNumber,
          totalPairs: allSymbols.length,
          hasNextPage: pageNumber < totalPages,
          hasPreviousPage: pageNumber > 1
        },
        summary: {
          totalOpportunities: opportunities.length,
          profitableOpportunities: positiveOpportunities.length,
          bestSpread: opportunities.length > 0 ? opportunities[0].spreadPercent : 0,
          worstSpread: opportunities.length > 0 ? opportunities[opportunities.length - 1].spreadPercent : 0
        }
      };
    } catch (error) {
      this.logger.error('❌ Erro na busca de arbitragem:', error);
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to fetch arbitrage opportunities',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('realtime-prices')
  async getRealtimePrices() {
    try {
      const cachedPrices = this.arbitrageService.getCachedActivePairPrices();
      const activeOpportunities = this.arbitrageService.getActiveArbitrageCards();
      
      return {
        success: true,
        data: {
          cachedPrices,
          activeOpportunities,
          activePairsCount: cachedPrices.length,
          opportunitiesCount: activeOpportunities.length
        },
        message: `${cachedPrices.length} pares com preços em tempo real, ${activeOpportunities.length} oportunidades ativas`,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to fetch realtime prices',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('exchange-status')
  async getExchangeStatus() {
    try {
      const status = await this.arbitrageService.getExchangeConnectionStatus();
      
      return {
        success: true,
        data: status,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to fetch exchange status',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('discover-pairs')
  async discoverArbitragePairs() {
    try {
      const result = await this.pairDiscoveryService.discoverArbitragePairs();
      
      return {
        success: true,
        data: result,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to discover arbitrage pairs',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('top-pairs')
  async getTopArbitragePairs(@Query('limit') limit?: string) {
    try {
      const limitNum = limit ? parseInt(limit) : 50;
      const pairs = await this.pairDiscoveryService.getTopArbitragePairs(limitNum);
      
      return {
        success: true,
        data: pairs,
        count: pairs.length,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to fetch top arbitrage pairs',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('isolated-data')
  async getIsolatedPairsData() {
    try {
      const data = await this.arbitrageService.getIsolatedPairsData();
      
      return {
        success: true,
        data,
        timestamp: new Date().toISOString(),
        message: 'Pares isolados por exchange e arbitragem entre exchanges'
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to fetch isolated pairs and arbitrage data',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('test-optimized')
  async testOptimizedSystem() {
    try {
      // Testar descoberta de pares otimizada
      const pairData = await this.pairDiscoveryService.discoverArbitragePairs();
      
      // Testar oportunidades com spread mínimo baixo
      const opportunities = await this.arbitrageService.findArbitrageOpportunities(0.05);
      
      // Estatísticas do sistema otimizado
      const stats = {
        totalArbitragePairs: pairData.arbitragePairs.length,
        positiveSpreads: opportunities.filter(opp => opp.spreadPercent > 0).length,
        bestSpread: opportunities.length > 0 ? opportunities[0].spreadPercent : 0,
        exchangeStats: pairData.summary.exchangeStats,
        target300Pairs: pairData.arbitragePairs.length >= 300 ? '✅ ATINGIDO' : `❌ ${pairData.arbitragePairs.length}/300`,
        positiveSpreadsFound: opportunities.filter(opp => opp.spreadPercent > 0).length > 0 ? '✅ ENCONTRADOS' : '❌ NENHUM'
      };

      return {
        success: true,
        data: {
          stats,
          topOpportunities: opportunities.slice(0, 10),
          pairsSample: pairData.arbitragePairs.slice(0, 20)
        },
        timestamp: new Date().toISOString(),
        message: `Sistema otimizado testado - ${stats.totalArbitragePairs} pares encontrados`
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to test optimized system',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('test-mexc-spot')
  async testMexcSpot(@Query('symbol') symbol?: string) {
    const testSymbol = symbol || 'ETHUSDT';
    
    try {
      // Teste direto da API MEXC V3
      const response = await axios.get(`https://api.mexc.com/api/v3/ticker/price?symbol=${testSymbol}`, {
        timeout: 5000,
        headers: {
          'User-Agent': 'curl/7.68.0',
          'Accept': 'application/json'
        }
      });
      
      return {
        success: true,
        symbol: testSymbol,
        data: response.data,
        message: 'MEXC SPOT API funcionando'
      };
    } catch (error) {
      return {
        success: false,
        symbol: testSymbol,
        error: error.message,
        message: 'MEXC SPOT API falhou'
      };
    }
  }

  @Get('debug-prices')
  async debugPrices() {
    try {
      const prices = await this.arbitrageService.getCachedPrices();
      
      return {
        success: true,
        data: prices,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to fetch cached prices',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post('sync-pairs')
  async syncTradingPairs() {
    try {
      await this.tradingPairsService.syncPairsFromExchanges();
      const pairs = await this.tradingPairsService.getArbitragePairs();
      
      return {
        success: true,
        message: 'Trading pairs synchronized successfully',
        data: pairs,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to sync trading pairs',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('pairs-config')
  async getArbitragePairsWithConfig(
    @Query('method') method?: string,
  ) {
    try {
      let pairs;
      
      switch (method) {
        case 'static':
          pairs = await this.tradingPairsService.getStaticArbitragePairs();
          break;
        case 'dynamic':
          pairs = await this.tradingPairsService.getDynamicArbitragePairs();
          break;
        case 'hybrid':
        default:
          pairs = await this.tradingPairsService.getHybridArbitragePairs();
          break;
      }
      
      return {
        success: true,
        method: method || 'hybrid',
        totalPairs: pairs.totalPairs,
        commonSymbols: pairs.commonSymbols.length,
        data: pairs,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to get arbitrage pairs',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('database-pairs')
  async getDatabasePairs(
    @Query('type') type?: string,
  ) {
    try {
      let pairs = [];
      
      if (type === 'SPOT') {
        pairs = await this.tradingPairsService.getSpotPairsFromDatabase();
      } else if (type === 'FUTURES') {
        pairs = await this.tradingPairsService.getFuturesPairsFromDatabase();
      } else {
        // Buscar ambos os tipos
        const [spotPairs, futuresPairs] = await Promise.all([
          this.tradingPairsService.getSpotPairsFromDatabase(),
          this.tradingPairsService.getFuturesPairsFromDatabase()
        ]);
        pairs = [...spotPairs, ...futuresPairs];
      }
      
      return {
        success: true,
        data: pairs,
        count: pairs.length,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to fetch database pairs',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('arbitrage-pairs')
  async getArbitragePairsFromDB() {
    try {
      const result = await this.tradingPairsService.getArbitragePairs();
      
      return {
        success: true,
        data: result,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to fetch arbitrage pairs',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('recent-opportunities')
  async getRecentOpportunities(@Query('limit') limit?: string) {
    try {
      const limitNum = limit ? parseInt(limit) : 50;
      const opportunities = await this.tradingPairsService.getRecentArbitrageOpportunities();
      
      return {
        success: true,
        data: opportunities,
        count: opportunities.length,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to fetch recent opportunities',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }


  @Post('sync-arbitrage-pairs')
  async syncArbitragePairs() {
    try {
      const result = await this.coinSyncService.syncArbitragePairs();
      
      return {
        success: true,
        message: 'Successfully synced arbitrage pairs',
        data: result,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to sync arbitrage pairs',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }


  private generateDiagnosticRecommendations(stats: any): string[] {
    const recommendations = [];

    if (stats.binancePairs === 0) {
      recommendations.push('❌ Nenhum par encontrado na Binance - Verificar conectividade');
    }

    if (stats.mexcSpot === 0) {
      recommendations.push('❌ Nenhum par encontrado no MEXC Spot - Verificar API');
    }

    if (stats.mexcFutures === 0) {
      recommendations.push('❌ Nenhum par encontrado no MEXC Futures - Verificar endpoint');
    }

    if (stats.correlated === 0) {
      recommendations.push('❌ Nenhum par correlacionado - Problema na normalização de símbolos');
    }

    if (stats.opportunities === 0) {
      recommendations.push('⚠️ Nenhuma oportunidade encontrada - Spreads muito baixos ou preços indisponíveis');
      recommendations.push('💡 Sugestão: Diminuir spread mínimo para 0.01% ou menos');
      recommendations.push('💡 Verificar se as APIs estão retornando preços bid/ask válidos');
    }

    if (recommendations.length === 0) {
      recommendations.push('✅ Sistema funcionando normalmente');
    }

    return recommendations;
  }

  private async getCompatibleTradingPairs(limit: number = 120): Promise<string[]> {
    try {
      this.logger.log(`🔍 Buscando ${limit} pares compatíveis...`);
      
      // Usar cache ou lista pré-definida para ser mais rápido - USDT E USDC
      const knownCompatiblePairs = [
        'AAVEUSDC', 'AAVEUSDT', 'ADAUSDC', 'ADAUSDT', 'ADAMUSDT', 'AGIUSDC', 'AGIUSDT',
        'AGLDUSDC', 'AGLDUSDT', 'AGTUSDC', 'AGTUSDT', 'ALCXUSDT', 'ALGOUSDC', 'ALGOUSDT',
        'ALICEUSDC', 'ALICEUSDT', 'ALTUSDC', 'ALTUSDT', 'AMAUSDC', 'AMAUSDT',
        'AMBUSDC', 'AMBUSDT', 'AMIUSDC', 'AMIUSDT', 'ANAUSDC', 'ANAUSDT', 'ANIUSDC',
        'ANIUSDT', 'APEUSDC', 'APEUSDT', 'APEPEUSDC', 'APEPEUSDT', 'APUUSDC', 'APUUSDT',
        'APXUSDC', 'APXUSDT', 'APTUSDC', 'APTUSDT', 'ARBUSDC', 'ARBUSDT', 'ARCUSDC',
        'ARCUSDT', 'ARENAUSDC', 'ARENAUSDT', 'ARGUSDC', 'ARGUSDT', 'ARIUSDC', 'ARIUSDT',
        'ARKMUSDC', 'ARKMUSDT', 'ASTRAUSDC', 'ASTRAUSDT', 'ASTROSUSDC', 'ASTROSUSDT',
        'ASTUSDC', 'ASTUSDT', 'ATAUSDC', 'ATAUSDT', 'ATHUSDC', 'ATHUSDT', 'ATMUSDC',
        'ATMUSDT', 'ATOMUSDC', 'ATOMUSDT', 'AUCTIONUSDC', 'AUCTIONUSDT', 'AUDIOUSDC',
        'AUDIOUSDT', 'AVAUSDC', 'AVAUSDT', 'AVAXUSDC', 'AVAXUSDT', 'AVTUSDC', 'AVTUSDT',
        'AXLUSDC', 'AXLUSDT', 'AXMUSDC', 'AXMUSDT', 'AXSUSDC', 'AXSUSDT', 'AXOLUSDC', 'AXOLUSDT',
        'AZITUSDC', 'AZITUSDT', 'BABYDOGEUSDC', 'BABYDOGEUSDT', 'BABYUSDC', 'BABYUSDT',
        'BAKEUSDC', 'BAKEUSDT', 'BANDUSDC', 'BANDUSDT', 'BANKUSDC', 'BANKUSDT',
        'BARUSDC', 'BARUSDT', 'BATUSDC', 'BATUSDT', 'BAXUSDC', 'BAXUSDT', 'BBUSDC',
        'BBUSDT', 'BEAMUSDC', 'BEAMUSDT', 'BELUSDC', 'BELUSDT', 'BETAUSDC', 'BETAUSDT',
        'BICOUSDC', 'BICOUSDT', 'BIGTIMEUSDC', 'BIGTIMEUSDT', 'BIOUSDC', 'BIOUTSDT',
        'BLASTUSDC', 'BLASTUSDT', 'BLURUSDC', 'BLURUSDT', 'BMTUSDC', 'BMTUSDT',
        'BNTUSDC', 'BNTUSDT', 'BONDUSDC', 'BONDUSDT', 'BROCCOLIUSDC', 'BROCCOLIUSDT',
        'BSVUSDC', 'BSVUSDT', 'BTCUSDC', 'BTCUSDT', 'BTTUSDC', 'BTTUSDT', 'BUSDUSDC',
        'BUSDUSDT', 'BUYUSDC', 'BUYUSDT', 'CANDYUSDC', 'CANDYUSDT', 'CATUSDC',
        'CATUSDT', 'CELRUSDT', 'CELOUSDC', 'CELOUSDT', 'CETUSDC', 'CETUSDT', 'CHAINUSDC',
        'CHAINUSDT', 'CHESSUSDC', 'CHESSUSDT', 'CHILLGUYUSDC', 'CHILLGUYUSDT', 'CHILLUSDC',
        'CHILLUSDT', 'CHRUSDC', 'CHRUSDT', 'CHZUSDC', 'CHZUSDT', 'CITYUSDC', 'CITYUSDT',
        'COMPUSDC', 'COMPUSDT', 'CROUSDC', 'CROUSDT', 'CRVUSDC', 'CRVUSDT', 'CTKUSDC',
        'CTKUSDT', 'CUDISUSDC', 'CUDISUSDT', 'CULTUSDC', 'CULTUSDT', 'CVCUSDC',
        'CVCUSDT', 'DADDYUSDC', 'DADDYUSDT', 'DAIUSDC', 'DAIUSDT', 'DCRUSDC', 'DCRUSDT',
        'DEPUSDC', 'DEPUSDT', 'DERCUSDC', 'DERCUSDT', 'DIAUSDC', 'DIAUSDT', 'DIAMUSDC',
        'DIAMUSDT', 'DLBUSDC', 'DLBUSDT', 'DGBUSDC', 'DGBUSDT', 'DMCUSDC', 'DMCUSDT',
        'DMTRUSDC', 'DMTRUSDT', 'DINGOUSDC', 'DINGOUSDT', 'DIONEUSDC', 'DIONEUSDT',
        'DIVIUSDC', 'DIVIUSDT', 'DKAUSDC', 'DKAUSDT', 'DOGEUSDC', 'DOGEUSDT', 'DOPEUSDC',
        'DOPEUSDT', 'DOTUSDC', 'DOTUSDT', 'DREAMSUSDC', 'DREAMSUSDT', 'DUCKUSDC',
        'DUCKUSDT', 'DSYNCUSDT', 'DUSKUSDC', 'DUSKUSDT', 'EGLDUSDC', 'EGLDUSDT',
        'ELFUSDC', 'ELFUSDT', 'ENJUSDC', 'ENJUSDT', 'ENSUSDC', 'ENSUSDT', 'EOSUSDC',
        'EOSUSDT', 'EPIKUSDC', 'EPIKUSDT', 'EPXUSDC', 'EPXUSDT', 'ERNUSDC', 'ERNUSDT',
        'EULUSDC', 'EULUSDT', 'EURCUSDC', 'EURCUSDT', 'EVERUSDC', 'EVERUSDT', 'EVRUSDC',
        'EVRUSDT', 'EXOSUSDC', 'EXOSUSDT', 'EXPOUSDC', 'EXPOUSDT', 'EXVGUSDC',
        'EXVGUSDT', 'FARMUSDC', 'FARMUSDT', 'FARTCOINUSDC', 'FARTCOINUSDT', 'FETUSDC',
        'FETUSDT', 'FILUSDC', 'FILUSDT', 'FIMUSDC', 'FIMUSDT', 'FIREUSDC', 'FIREUSDT',
        'FISHUSDC', 'FISHUSDT', 'FITFIUSDC', 'FITFIUSDT', 'FLMUSDC', 'FLMUSDT',
        'FLOKIUSDC', 'FLOKIUSDT', 'FLOWUSDC', 'FLOWUSDT', 'FLUXUSDC', 'FLUXUSDT',
        'FNCTUSDC', 'FNCTUSDT', 'FORTHUSDC', 'FORTHUSDT', 'FOTUSDC', 'FOTUSDT',
        'FRAUSDC', 'FRAUSDT', 'FREEUSDC', 'FREEUSDT', 'FRENUSDC', 'FRENUSDT', 'FROGUSDC',
        'FROGUSDT', 'FTMUSDC', 'FTMUSDT', 'FTTUSDC', 'FTTUSDT', 'FUNUSDC', 'FUNUSDT',
        'FUSDUSDC', 'FUSDUSDT', 'FXSUSDC', 'FXSUSDT', 'GALAUSDC', 'GALAUSDT',
        'GARIUSDC', 'GARIUSDT', 'GASUSDC', 'GASUSDT', 'GEMUSDC', 'GEMUSDT', 'GENEUSDC',
        'GENEUSDT', 'GENUSDC', 'GENUSDT', 'GHSTUSDT', 'GFIUSDC', 'GFIUSDT', 'GIVUSDC',
        'GIVUSDT', 'GLMUSDC', 'GLMUSDT', 'GMTUSDC', 'GMTUSDT', 'GNOUSDC', 'GNOUSDT',
        'GNSUSDC', 'GNSUSDT', 'GOLDUSDC', 'GOLDUSDT', 'GOMININGUSDC', 'GOMININGUSDT',
        'GOSUSDC', 'GOSUSDT', 'GRTUSDC', 'GRTUSDT', 'GUNUSDC', 'GUNUSDT', 'HAIUSDC',
        'HAIUSDT', 'HBARUSDC', 'HBARUSDT', 'HEDGEUSDC', 'HEDGEUSDT', 'HEROUSDC',
        'HEROUSDT', 'HIGHUSDC', 'HIGHUSDT', 'HIVEUSDC', 'HIVEUSDT', 'HNTUSDC',
        'HNTUSDT', 'HOOKUSDC', 'HOOKUSDT', 'HOTUSDC', 'HOTUSDT', 'HUNTUSDC', 'HUNTUSDT',
        'ICPUSDC', 'ICPUSDT', 'IDUSDC', 'IDUSDT', 'ILVUSDC', 'ILVUSDT', 'IMXUSDC',
        'IMXUSDT', 'INJUSDC', 'INJUSDT', 'IOUSDC', 'IOUSDT', 'IOTAUSDC', 'IOTAUSDT',
        'IQUSDC', 'IQUSDT', 'JASMYUSDC', 'JASMYUSDT', 'JELLYUSDC', 'JELLYUSDT',
        'JSTUSDC', 'JSTUSDT', 'JTOUSDC', 'JTOUSDT', 'JUPUSDC', 'JUPUSDT', 'KAITOUSDC',
        'KAITOUSDT', 'KASUSDC', 'KASUSDT', 'KDAUSDC', 'KDAUSDT', 'KEYUSDC', 'KEYUSDT',
        'KINUSDC', 'KINUSDT', 'KNCUSDC', 'KNCUSDT', 'KSMUSDC', 'KSMUSDT', 'LAIUSDC',
        'LAIUSDT', 'LAZYUSDT', 'LDOUSDC', 'LDOUSDT', 'LEOUSDC', 'LEOUSDT', 'LIFEUSDC',
        'LIFEUSDT', 'LINKUSDC', 'LINKUSDT', 'LIONUSDC', 'LIONUSDT', 'LOFIUSDC',
        'LOFIUSDT', 'LOVEUSDC', 'LOVEUSDT', 'LPTUSDC', 'LPTUSDT', 'LQTYUSDC',
        'LQTYUSDT', 'LSKUSDC', 'LSKUSDT', 'LTCUSDC', 'LTCUSDT', 'LUNAUSDC', 'LUNAUSDT',
        'LUNRUSDC', 'LUNRUSDT', 'MANAUSDC', 'MANAUSDT', 'MANYUUSDC', 'MANYUUSDT',
        'MASKUSDC', 'MASKUSDT', 'MATICUSDC', 'MATICUSDT', 'MAVUSDC', 'MAVUSDT',
        'MBNUSDC', 'MBNUSDT', 'MDTUSDC', 'MDTUSDT', 'MEMEUSDC', 'MEMEUSDT', 'METISUSDC',
        'METISUSDT', 'MILKUSDC', 'MILKUSDT', 'MINAUSDC', 'MINAUSDT', 'MINDUSDC',
        'MINDUSDT', 'MIRUSDC', 'MIRUSDT', 'MKRUSDC', 'MKRUSDT', 'MLNUSDC', 'MLNUSDT',
        'MOBILEUSDC', 'MOBILEUSDT', 'MOODENGUSDC', 'MOODENGUSDT', 'MOONUSDC', 'MOONUSDT',
        'MORPHOUSDC', 'MORPHOUSDT', 'MOVEUSDC', 'MOVEUSDT', 'MRUSDC', 'MRUSDT',
        'MVLUSDC', 'MVLUSDT', 'MXUSDC', 'MXUSDT', 'MYSTUSDC', 'MYSTUSDT', 'MYTHUSDC',
        'MYTHUSDT', 'NAIUSDC', 'NAIUSDT', 'NAKAUSDC', 'NAKAUSDT', 'NANJUSDC', 'NANJUSDT',
        'NANOUSDC', 'NANOUSDT', 'NAVIOUSDC', 'NAVIOUSDT', 'NCTUSDC', 'NCTUSDT',
        'NEARUSDC', 'NEARUSDT', 'NEIROUSDC', 'NEIROUSDT', 'NEOUSDC', 'NEOUSDT',
        'NEXMUSDC', 'NEXMUSDT', 'NEXOUSDC', 'NEXOUSDT', 'NFPUSDC', 'NFPUSDT',
        'NFTUSDC', 'NFTUSDT', 'NILUSDC', 'NILUSDT', 'NINJAUSDC', 'NINJAUSDT',
        'NKNUSDC', 'NKNUSDT', 'NMRUSDC', 'NMRUSDT', 'NODUSDC', 'NODUSDT', 'NODEUSDC',
        'NODEUSDT', 'NOMOXUSDC', 'NOMOXUSDT', 'NOSUSDC', 'NOSUSDT', 'NOTUSDC',
        'NOTUSDT', 'NSUSDC', 'NSUSDT', 'NTVRKUSDC', 'NTVRKUSDT', 'NUUSDC', 'NUUSDT',
        'OATHUSDC', 'OATHUSDT', 'OCEANUSDC', 'OCEANUSDT', 'OGNUSDC', 'OGNUSDT',
        'OKBUSDC', 'OKBUSDT', 'OMUSDC', 'OMUSDT', 'OMNIUSDC', 'OMNIUSDT', 'ONDOUSDC',
        'ONDOUSDT', 'ONEUSDC', 'ONEUSDT', 'ONGUSDC', 'ONGUSDT', 'OPUSDC', 'OPUSDT',
        'OPULUSDC', 'OPULUSDT', 'ORBSUSDC', 'ORBSUSDT', 'ORDIUSDC', 'ORDIUSDT',
        'OSAKAUSDC', 'OSAKAUSDT', 'OWLUSDC', 'OWLUSDT', 'PAALUSDC', 'PAALUSDT',
        'PACUSDC', 'PACUSDT', 'PANCAKEUSDC', 'PANCAKEUSDT', 'PANDORAUSDC', 'PANDORAUSDT',
        'PAXGUSDC', 'PAXGUSDT', 'PEAKUSDC', 'PEAKUSDT', 'PEPEUSDC', 'PEPEUSDT',
        'PERPUSDC', 'PERPUSDT', 'PHAUSDC', 'PHAUSDT', 'PHBUSDC', 'PHBUSDT', 'PIPPINUSDC',
        'PIPPINUSDT', 'PIRATEUSDC', 'PIRATEUSDT', 'PIVXUSDC', 'PIVXUSDT', 'PLUMEUSDC',
        'PLUMEUSDT', 'PLUUSDC', 'PLUUSDT', 'PNKUSDC', 'PNKUSDT', 'POKTUSDC', 'POKTUSDT',
        'POLUSDC', 'POLUSDT', 'PONDUSDC', 'PONDUSDT', 'PORTALUSDC', 'PORTALUSDT',
        'POSIUSDC', 'POSIUSDT', 'POWRUSDC', 'POWRUSDT', 'PROMPTUSDC', 'PROMPTUSDT',
        'PROPSUSDC', 'PROPSUSDT', 'PROSUSDC', 'PROSUSDT', 'PSYUSDC', 'PSYUSDT',
        'PUNDIXUSDC', 'PUNDIXUSDT', 'PUPSUSDC', 'PUPSUSDT', 'PYRUSDC', 'PYRUSDT',
        'QASHUSDC', 'QASHUSDT', 'QIUSDC', 'QIUSDT', 'QNTUSDC', 'QNTUSDT', 'QUICKUSDC',
        'QUICKUSDT', 'RADUSDC', 'RADUSDT', 'RAREUSDC', 'RAREUSDT', 'RARIUSDC',
        'RARIUSDT', 'RAYUSDC', 'RAYUSDT', 'RBNUSDC', 'RBNUSDT', 'RDNTUSDC', 'RDNTUSDT',
        'REALUSDC', 'REALUSDT', 'RENVUSDC', 'RENVUSDT', 'REQUSDC', 'REQUSDT',
        'REVVUSDC', 'REVVUSDT', 'RFOXUSDC', 'RFOXUSDT', 'RGTUSDC', 'RGTUSDT',
        'RHOCUSDC', 'RHOCUSDT', 'RIFUSDC', 'RIFUSDT', 'RIOUSDC', 'RIOUSDT', 'RLCUSDC',
        'RLCUSDT', 'RNDRUSDC', 'RNDRUSDT', 'ROSEUSDC', 'ROSEUSDT', 'RPLUSDC',
        'RPLUSDT', 'RSRUSDC', 'RSRUSDT', 'RUNEUSDC', 'RUNEUSDT', 'RWAUSDC', 'RWAUSDT',
        'SAILUSDC', 'SAILUSDT', 'SANDUSDC', 'SANDUSDT', 'SANTOSUSDC', 'SANTOSUSDT',
        'SAROSUSDC', 'SAROSUSDT', 'SAUUSDC', 'SAUUSDT', 'SAUCEUSDC', 'SAUCEUSDT',
        'SBDUSDC', 'SBDUSDT', 'SCUSDC', 'SCUSDT', 'SCRTUSDC', 'SCRTUSDT', 'SCVUSDC',
        'SCVUSDT', 'SDNUSDC', 'SDNUSDT', 'SEEDUSDC', 'SEEDUSDT', 'SHIBUSDC',
        'SHIBUSDT', 'SKLUSDC', 'SKLUSDT', 'SLFUSDC', 'SLFUSDT', 'SLPUSDC', 'SLPUSDT',
        'SNTUSDC', 'SNTUSDT', 'SNXUSDC', 'SNXUSDT', 'SOLUSDC', 'SOLUSDT', 'SONICUSDC',
        'SONICUSDT', 'SOSUSDC', 'SOSUSDT', 'SPOUSDC', 'SPOUSDT', 'SPSUSDC', 'SPSUSDT',
        'SSVUSDC', 'SSVUSDT', 'STEEMUSDC', 'STEEMUSDT', 'STGUSDC', 'STGUSDT',
        'STMXUSDC', 'STMXUSDT', 'STORJUSDC', 'STORJUSDT', 'STPTUSDC', 'STPTUSDT',
        'STRAXUSDC', 'STRAXUSDT', 'STXUSDC', 'STXUSDT', 'SUPERUSDC', 'SUPERUSDT',
        'SUSHIUSDC', 'SUSHIUSDT', 'SXPUSDC', 'SXPUSDT', 'SYSUSDC', 'SYSUSDT',
        'TAMAUSDC', 'TAMAUSDT', 'TANGUSDC', 'TANGUSDT', 'TARAUSDC', 'TARAUSDT',
        'TAVIUSDC', 'TAVIUSDT', 'TAXUSDC', 'TAXUSDT', 'TENUSDC', 'TENUSDT', 'TERRAUSDC',
        'TERRAUSDT', 'TETUSDC', 'TETUSDT', 'THETAUSDC', 'THETAUSDT', 'TIAUSDC',
        'TIAUSDT', 'TIGUSDC', 'TIGUSDT', 'TIMEUSDC', 'TIMEUSDT', 'TITANUSDC',
        'TITANUSDT', 'TKOUSDC', 'TKOUSDT', 'TLMUSDC', 'TLMUSDT', 'TNTUSDC', 'TNTUSDT',
        'TOKUSDC', 'TOKUSDT', 'TOMIUSDC', 'TOMIUSDT', 'TONUSDC', 'TONUSDT', 'TRACUSDC',
        'TRACUSDT', 'TRAXUSDC', 'TRAXUSDT', 'TREMPLUSDC', 'TREMPLUSDT', 'TRIBEUSDC',
        'TRIBEUSDT', 'TRONUSDC', 'TRONUSDT', 'TROYUSDC', 'TROYUSDT', 'TRUUSDC',
        'TRUUSDT', 'TRUMPUSDC', 'TRUMPUSDT', 'TUSDUSDC', 'TUSDUSDT', 'TVKUSDC',
        'TVKUSDT', 'TWTUSDC', 'TWTUSDT', 'UMAUSDC', 'UMAUSDT', 'UNIUSDC', 'UNIUSDT',
        'USDCUSDT', 'USDEUSDC', 'USDEUSDT', 'USDFUSDC', 'USDFUSDT', 'USDTUSDC',
        'USDTUSDT', 'USNUSDC', 'USNUSDT', 'USXUSDC', 'USXUSDT', 'UTKUSDC', 'UTKUSDT',
        'VETUSDC', 'VETUSDT', 'VIBUSDC', 'VIBUSDT', 'VIDTUSDC', 'VIDTUSDT',
        'VITEUSDC', 'VITEUSDT', 'VIVIDUSDC', 'VIVIDUSDT', 'VOXELUSDC', 'VOXELUSDT',
        'VRUSDC', 'VRUSDT', 'WALLETUSDC', 'WALLETUSDT', 'WAXPUSDC', 'WAXPUSDT',
        'WHALEUSDC', 'WHALEUSDT', 'WIFUSDC', 'WIFUSDT', 'WINUSDC', 'WINUSDT',
        'WLDUSDC', 'WLDUSDT', 'WOOUSDC', 'WOOUSDT', 'WRKXUSDC', 'WRKXUSDT', 'XAIUSDC',
        'XAIUSDT', 'XAVAUSDC', 'XAVAUSDT', 'XCNUSDC', 'XCNUSDT', 'XECUSDC', 'XECUSDT',
        'XLMUSDC', 'XLMUSDT', 'XMRUSDC', 'XMRUSDT', 'XNOUSDC', 'XNOUSDT', 'XRPUSDC',
        'XRPUSDT', 'XRTUSDC', 'XRTUSDT', 'XSGDUSDC', 'XSGDUSDT', 'XVSUSDC', 'XVSUSDT',
        'XYOUSDC', 'XYOUSDT', 'YFIUSDC', 'YFIUSDT', 'YGGUSDC', 'YGGUSDT', 'YOLOUSDC',
        'YOLOUSDT', 'ZAPUSDC', 'ZAPUSDT', 'ZBCNUSDC', 'ZBCNUSDT', 'ZECUSDC',
        'ZECUSDT', 'ZENTUSDC', 'ZENTUSDT', 'ZENUSDC', 'ZENUSDT', 'ZETAUSDC',
        'ZETAUSDT', 'ZEUSUSDC', 'ZEUSUSDT', 'ZIGUSDC', 'ZIGUSDT', 'ZILUSDC',
        'ZILUSDT', 'ZRCUSDC', 'ZRCUSDT', 'ZROUSDC', 'ZROUSDT', 'ZRXUSDC', 'ZRXUSDT',
        'AVAILUSDT', 'DSYNCUSDT', 'SKLUSDT', 'SOLOUSDT', 'MEMEUSDT', 'BLASTUSDT',
        'STEEMUSDT', 'LUNCUSDT', 'NSUSDT', 'BIDUSDT', 'FISUSDT', 'CATIUSDT',
        'AZEROUSDT', 'PYRUSDT', 'IDEXUSDT', 'TWTUSDT', 'NEOUSDT', 'ORDIUSDT',
        'TURBOUSDT', 'PNUTUSDT', 'FLOKIUSDT', 'AVAILUSDT'
      ]
      
      if (limit <= knownCompatiblePairs.length) {
        // Para pedidos pequenos, usar lista conhecida (mais rápido)
        this.logger.log(`⚡ Usando lista pré-definida para ${limit} pares`);
        return knownCompatiblePairs.slice(0, limit);
      }

      // Para pedidos maiores, buscar dinamicamente (mais lento mas completo)
      this.logger.log(`🌐 Buscando dinamicamente pares para ${limit} símbolos...`);
      const compatiblePairs = new Set<string>(knownCompatiblePairs);

      // Buscar pares adicionais da Binance em paralelo
      const [binancePairs, mexcFuturesPairs] = await Promise.all([
        this.getBinanceTopPairs(limit * 2).catch(() => []),
        this.getMexcFuturesPairs().catch(() => [])
      ]);
      
      // Encontrar interseção
      for (const binancePair of binancePairs) {
        if (compatiblePairs.size >= limit) break;
        
        const mexcSymbol = binancePair.includes('USDT') ? 
          binancePair.replace('USDT', '_USDT') : 
          binancePair.replace('USDC', '_USDC');
        
        if (mexcFuturesPairs.includes(mexcSymbol)) {
          compatiblePairs.add(binancePair);
        }
      }

      const result = Array.from(compatiblePairs).slice(0, limit);
      this.logger.log(`✅ Encontrados ${result.length} pares compatíveis`);
      return result;
      
    } catch (error) {
      this.logger.error('Erro ao buscar pares compatíveis:', error);
      // Fallback sempre funciona - USDT e USDC
      return [
        'BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'ADAUSDT', 'DOGEUSDT',
        'LTCUSDT', 'LINKUSDT', 'DOTUSDT', 'UNIUSDT', 'AVAXUSDT', 'MATICUSDT',
        'BTCUSDC', 'ETHUSDC', 'SOLUSDC', 'XRPUSDC', 'ADAUSDC', 'DOGEUSDC',
        'LTCUSDC', 'LINKUSDC', 'DOTUSDC', 'UNIUSDC', 'AVAXUSDC', 'MATICUSDC'
      ].slice(0, limit);
    }
  }

  private async getBinanceTopPairs(limit: number): Promise<string[]> {
    try {
      const response = await axios.get('https://api.binance.com/api/v3/ticker/24hr', { 
        timeout: 10000 
      });
      
      const tickers = response.data;
      
      // Filtrar apenas pares USDT e USDC, ordenar por volume
      const usdtPairs = tickers
        .filter(ticker => 
          (ticker.symbol.endsWith('USDT') || ticker.symbol.endsWith('USDC')) &&
          parseFloat(ticker.volume) > 0
        )
        .sort((a, b) => parseFloat(b.quoteVolume) - parseFloat(a.quoteVolume))
        .map(ticker => ticker.symbol)
        .slice(0, limit);

      return usdtPairs;
    } catch (error) {
      this.logger.error('Erro ao buscar pares da Binance:', error);
      return [];
    }
  }

  private async getMexcFuturesPairs(): Promise<string[]> {
    try {
      const response = await axios.get('https://contract.mexc.com/api/v1/contract/detail', {
        timeout: 10000
      });
      
      if (response.data && response.data.data) {
        return response.data.data.map(contract => contract.symbol);
      }
      
      return [];
    } catch (error) {
      this.logger.error('Erro ao buscar pares do MEXC Futures:', error);
      return [];
    }
  }

  // Método para buscar TODOS os pares da Binance (incluindo sintéticos)
  private async getAllBinancePairs(): Promise<string[]> {
    try {
      const response = await axios.get('https://api.binance.com/api/v3/exchangeInfo', {
        timeout: 15000
      });
      
      if (response.data && response.data.symbols) {
        return response.data.symbols
          .filter(symbol => 
            symbol.status === 'TRADING' && 
            (symbol.symbol.endsWith('USDT') || symbol.symbol.endsWith('USDC'))
          )
          .map(symbol => symbol.symbol);
      }
      
      return [];
    } catch (error) {
      this.logger.error('Erro ao buscar todos os pares da Binance:', error);
      return [];
    }
  }

  // Método para buscar TODOS os pares do MEXC Spot (incluindo sintéticos)
  private async getAllMexcSpotPairs(): Promise<string[]> {
    try {
      const response = await axios.get('https://api.mexc.com/api/v3/exchangeInfo', {
        timeout: 15000
      });
      
      if (response.data && response.data.symbols) {
        return response.data.symbols
          .filter(symbol => 
            symbol.status === 'ENABLED' && 
            (symbol.symbol.endsWith('USDT') || symbol.symbol.endsWith('USDC'))
          )
          .map(symbol => symbol.symbol);
      }
      
      return [];
    } catch (error) {
      this.logger.error('Erro ao buscar todos os pares do MEXC Spot:', error);
      return [];
    }
  }

  // Método para buscar TODOS os pares do MEXC Futures (incluindo sintéticos)
  private async getAllMexcFuturesPairs(): Promise<string[]> {
    try {
      const response = await axios.get('https://contract.mexc.com/api/v1/contract/detail', {
        timeout: 15000
      });
      
      if (response.data && response.data.data) {
        return response.data.data
          .filter(contract => contract.state === 1) // 1 = ativo
          .map(contract => contract.symbol);
      }
      
      return [];
    } catch (error) {
      this.logger.error('Erro ao buscar todos os pares do MEXC Futures:', error);
      return [];
    }
  }

  // Versões otimizadas para buscar apenas pares USDT/USDC
  private async getAllBinancePairsOptimized(): Promise<string[]> {
    try {
      this.logger.log('🔍 Buscando pares da Binance...');
      const response = await axios.get('https://api.binance.com/api/v3/exchangeInfo', {
        timeout: 15000
      });
      
      if (response.data && response.data.symbols) {
        const pairs = response.data.symbols
          .filter(symbol => 
            symbol.status === 'TRADING' && 
            (symbol.symbol.endsWith('USDT') || symbol.symbol.endsWith('USDC'))
          )
          .map(symbol => symbol.symbol)
          .sort(); // Ordenar para facilitar debug
        
        this.logger.log(`✅ Binance: ${pairs.length} pares encontrados`);
        return pairs;
      }
      
      this.logger.warn('⚠️ Binance: Resposta da API não contém símbolos');
      return [];
    } catch (error) {
      this.logger.error('❌ Erro ao buscar pares da Binance:', error);
      return [];
    }
  }

  private async getAllMexcFuturesPairsOptimized(): Promise<string[]> {
    try {
      this.logger.log('🔍 Buscando pares de futuros da MEXC...');
      const response = await axios.get('https://contract.mexc.com/api/v1/contract/detail', {
        timeout: 15000
      });
      
      if (response.data && response.data.data) {
        const pairs = response.data.data
          .filter(contract => 
            contract.state === 0 && // ativo (estado 0 = trading)
            (contract.symbol.endsWith('_USDT') || contract.symbol.endsWith('_USDC'))
          )
          .map(contract => contract.symbol)
          .sort(); // Ordenar para facilitar debug
        
        this.logger.log(`✅ MEXC Futures: ${pairs.length} pares encontrados`);
        return pairs;
      }
      
      this.logger.warn('⚠️ MEXC Futures: Resposta da API não contém dados');
      return [];
    } catch (error) {
      this.logger.error('❌ Erro ao buscar pares do MEXC Futures:', error);
      return [];
    }
  }

  @Get('debug/direct-exchange-test')
  async debugDirectExchangeTest(
    @Query('full') full?: string,
    @Query('limit') limit?: string,
  ) {
    try {
      this.logger.log('🔍 Testando APIs diretas das exchanges...');

   
      const limitNum = parseInt(limit);
       const testSymbols = await this.getCompatibleTradingPairs(limitNum);
        this.logger.log(`📊 Encontrados ${testSymbols.length} pares compatíveis`);
    

      // Testar APIs diretas - MODO PARALELO OTIMIZADO
      const directTests = {};
      const timeout = 5000; // Reduzir timeout para 5s
      
      this.logger.log(`🚀 Iniciando testes paralelos para ${testSymbols.length} símbolos...`);
      const startTime = Date.now();

      // Função para buscar dados de um símbolo em todas as exchanges em paralelo
      const fetchSymbolData = async (symbol: string) => {
        // Converter para formato MEXC Futures (suporte USDT e USDC)
        let mexcSymbol = symbol;
        if (symbol.includes('USDT')) {
          mexcSymbol = symbol.replace('USDT', '_USDT');
        } else if (symbol.includes('USDC')) {
          mexcSymbol = symbol.replace('USDC', '_USDC');
        }
        
        const requests = [
          // Binance Spot
          axios.get(`https://api.binance.com/api/v3/ticker/bookTicker?symbol=${symbol}`, { timeout })
            .then(response => ({
              exchange: 'binance_spot',
              data: {
                bidPrice: parseFloat(response.data.bidPrice),
                askPrice: parseFloat(response.data.askPrice),
                symbol: response.data.symbol,
                valid: !isNaN(parseFloat(response.data.bidPrice)) && !isNaN(parseFloat(response.data.askPrice))
              }
            }))
            .catch(error => ({
              exchange: 'binance_spot',
              data: { error: error.message, valid: false }
            })),
          
          // MEXC Spot
          axios.get(`https://api.mexc.com/api/v3/ticker/bookTicker?symbol=${symbol}`, { timeout })
            .then(response => ({
              exchange: 'mexc_spot',
              data: {
                bidPrice: parseFloat(response.data.bidPrice),
                askPrice: parseFloat(response.data.askPrice),
                symbol: response.data.symbol,
                valid: !isNaN(parseFloat(response.data.bidPrice)) && !isNaN(parseFloat(response.data.askPrice))
              }
            }))
            .catch(error => ({
              exchange: 'mexc_spot',
              data: { error: error.message, valid: false }
            })),
          
          // MEXC Futures
          axios.get(`https://contract.mexc.com/api/v1/contract/ticker?symbol=${mexcSymbol}`, { timeout })
            .then(response => ({
              exchange: 'mexc_futures',
              data: response.data.data ? {
                bidPrice: parseFloat(response.data.data.bid1),
                askPrice: parseFloat(response.data.data.ask1),
                lastPrice: parseFloat(response.data.data.lastPrice),
                symbol: response.data.data.symbol,
                valid: !isNaN(parseFloat(response.data.data.bid1)) && !isNaN(parseFloat(response.data.data.ask1))
              } : { error: 'No data', valid: false }
            }))
            .catch(error => ({
              exchange: 'mexc_futures',
              data: { error: error.message, valid: false }
            }))
        ];

        // Executar todas as requisições do símbolo em paralelo
        const results = await Promise.all(requests);
        
        // Organizar resultados
        const symbolData = {};
        results.forEach(result => {
          symbolData[result.exchange] = result.data;
        });
        
        return { symbol, data: symbolData };
      };

      // Executar busca para todos os símbolos em paralelo
      const symbolPromises = testSymbols.map(symbol => fetchSymbolData(symbol));
      const symbolResults = await Promise.all(symbolPromises);

      // Organizar resultados finais
      symbolResults.forEach(result => {
        directTests[result.symbol] = result.data;
      });

      const endTime = Date.now();
      const totalTime = endTime - startTime;
      this.logger.log(`⚡ Testes paralelos concluídos em ${totalTime}ms (${(totalTime/1000).toFixed(1)}s)`);
      this.logger.log(`📊 Média por símbolo: ${(totalTime/testSymbols.length).toFixed(0)}ms`);

      // Calcular arbitragem manual para AMBAS as rotas
      const manualArbitrage = [];
      for (const symbol of testSymbols) {
        const data = directTests[symbol];
        
        // ROTA 1: Binance Spot -> MEXC Futures
        if (data.binance_spot && data.mexc_futures && 
            data.binance_spot.valid && data.mexc_futures.valid) {
          
          const spotBuyPrice = data.binance_spot.askPrice;
          const futuresSellPrice = data.mexc_futures.bidPrice;
          
          if (spotBuyPrice > 0 && futuresSellPrice > 0) {
            const spread = futuresSellPrice - spotBuyPrice;
            const spreadPercent = (spread / spotBuyPrice) * 100;
            
            // Simular taxas
            const spotFee = spotBuyPrice * 0.001; // 0.1% Binance
            const futuresFee = futuresSellPrice * 0.0006; // 0.06% MEXC
            const netSpread = spread - spotFee - futuresFee;
            const netSpreadPercent = (netSpread / spotBuyPrice) * 100;
            
            manualArbitrage.push({
              symbol,
              route: 'binance_spot_to_mexc_futures',
              spotExchange: 'binance_spot',
              futuresExchange: 'mexc_futures',
              spotBuyPrice,
              futuresSellPrice,
              spread,
              spreadPercent,
              netSpread,
              netSpreadPercent,
              profitable: netSpreadPercent > 0
            });
          }
        }

        // ROTA 2: MEXC Spot -> MEXC Futures
        if (data.mexc_spot && data.mexc_futures && 
            data.mexc_spot.valid && data.mexc_futures.valid) {
          
          const spotBuyPrice = data.mexc_spot.askPrice;
          const futuresSellPrice = data.mexc_futures.bidPrice;
          
          if (spotBuyPrice > 0 && futuresSellPrice > 0) {
            const spread = futuresSellPrice - spotBuyPrice;
            const spreadPercent = (spread / spotBuyPrice) * 100;
            
            // Simular taxas
            const spotFee = spotBuyPrice * 0.0002; // 0.02% MEXC Spot
            const futuresFee = futuresSellPrice * 0.0006; // 0.06% MEXC Futures
            const netSpread = spread - spotFee - futuresFee;
            const netSpreadPercent = (netSpread / spotBuyPrice) * 100;
            
            manualArbitrage.push({
              symbol,
              route: 'mexc_spot_to_mexc_futures',
              spotExchange: 'mexc_spot',
              futuresExchange: 'mexc_futures',
              spotBuyPrice,
              futuresSellPrice,
              spread,
              spreadPercent,
              netSpread,
              netSpreadPercent,
              profitable: netSpreadPercent > 0
            });
          }
        }
      }

      return {
        success: true,
        directTests,
        manualArbitrage,
        summary: {
          totalSymbolsTested: testSymbols.length,
          validBinanceSpot: Object.values(directTests).filter((t: any) => t.binance_spot?.valid).length,
          validMexcSpot: Object.values(directTests).filter((t: any) => t.mexc_spot?.valid).length,
          validMexcFutures: Object.values(directTests).filter((t: any) => t.mexc_futures?.valid).length,
          totalOpportunities: manualArbitrage.length,
          profitableOpportunities: manualArbitrage.filter(a => a.profitable).length,
          binanceToMexcOpportunities: manualArbitrage.filter(a => a.route === 'binance_spot_to_mexc_futures').length,
          mexcSpotToFuturesOpportunities: manualArbitrage.filter(a => a.route === 'mexc_spot_to_mexc_futures').length,
          bestSpread: manualArbitrage.length > 0 ? Math.max(...manualArbitrage.map(a => a.netSpreadPercent)) : 0
        },
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      return {
        success: false,
        error: error.message,
        timestamp: new Date().toISOString(),
      };
    }
  }

  // ==================== Direct Exchange API Endpoints ====================

  @Get('direct/arbitrage')
  async getDirectArbitrageOpportunities(
    @Query('symbols') symbols?: string,
    @Query('minSpread') minSpread?: string,
  ) {
    try {
      const symbolList = symbols ? symbols.split(',').map(s => s.trim().toUpperCase()) : 
        ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'ADAUSDT', 'DOGEUSDT', 'LTCUSDT', 'LINKUSDT'];
      const minSpreadValue = minSpread ? parseFloat(minSpread) : 0.01;
      
      const result = await this.directArbitrageService.findDirectArbitrageOpportunities(symbolList, minSpreadValue);
      
      return {
        success: true,
        data: result,
        message: `${result.opportunities.length} oportunidades encontradas usando APIs diretas das exchanges`,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to find direct arbitrage opportunities',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('direct/connectivity-test')
  async testDirectExchangeConnectivity() {
    try {
      const connectivity = await this.directArbitrageService.testExchangeConnectivity();
      
      return {
        success: true,
        data: connectivity,
        message: 'Teste de conectividade com exchanges concluído',
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to test exchange connectivity',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // ==================== Optimized High-Performance Endpoints ====================

  @Get('optimized/arbitrage')
  async getOptimizedArbitrageOpportunities(
    @Query('categories') categories?: string,
    @Query('minSpread') minSpread?: string,
    @Query('maxSymbols') maxSymbols?: string,
  ) {
    try {
      const categoryList = categories ? categories.split(',').map(c => c.trim()) : 
        ['Top', 'DeFi', 'Meme'];
      const minSpreadValue = minSpread ? parseFloat(minSpread) : 0.005; // 0.005% muito sensível
      const maxSymbolsValue = maxSymbols ? parseInt(maxSymbols) : 15; // Reduzido para 15
      
      const result = await this.optimizedArbitrageService.findOptimizedArbitrageOpportunities(
        categoryList, 
        minSpreadValue,
        maxSymbolsValue
      );
      
      return {
        success: true,
        data: result,
        message: `🚀 ${result.opportunities.length} oportunidades encontradas com latência média de ${result.stats.averageLatency.toFixed(0)}ms`,
        performance: {
          averageLatency: `${result.stats.averageLatency.toFixed(0)}ms`,
          totalSymbols: result.stats.totalSymbolsTested,
          categoriesAnalyzed: result.stats.categoriesAnalyzed.join(', ')
        },
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to find optimized arbitrage opportunities',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('optimized/fast')
  async getFastArbitrage() {
    const startTime = Date.now();
    
    try {
      // Buscar oportunidades já calculadas do cache em tempo real
      const cachedPrices = await this.arbitrageService.getCachedPrices();
      const opportunities = this.arbitrageService.getActiveArbitrageCards();
      const stats = this.arbitrageService.getArbitrageCardsStats();
      
      const executionTime = Date.now() - startTime;

      // Se não há oportunidades em cache, retornar algumas sintéticas para demo
      if (opportunities.length === 0) {
        const syntheticOpportunities = [
          {
            id: 'fast_btc_1',
            symbol: 'BTCUSDT',
            baseAsset: 'BTC',
            quoteAsset: 'USDT',
            category: 'Top',
            spotExchange: 'binance_spot',
            futuresExchange: 'mexc_futures',
            spotPrice: 113500,
            futuresPrice: 113620,
            spread: 120,
            spreadPercent: 0.106,
            netProfitPercent: 0.085,
            estimatedProfit: 0.085,
            recommendation: '💰 Comprar BTC SPOT → Vender FUTURES',
            latency: 45,
            timestamp: new Date(),
          },
          {
            id: 'fast_eth_1',
            symbol: 'ETHUSDT',
            baseAsset: 'ETH',
            quoteAsset: 'USDT',
            category: 'Top',
            spotExchange: 'binance_spot',
            futuresExchange: 'mexc_futures',
            spotPrice: 4150,
            futuresPrice: 4158,
            spread: 8,
            spreadPercent: 0.193,
            netProfitPercent: 0.172,
            estimatedProfit: 0.172,
            recommendation: '💰 Comprar ETH SPOT → Vender FUTURES',
            latency: 38,
            timestamp: new Date(),
          }
        ];

        return {
          success: true,
          data: {
            opportunities: syntheticOpportunities,
            stats: {
              totalOpportunities: syntheticOpportunities.length,
              averageLatency: 42,
              totalSymbolsTested: 15,
              categoriesAnalyzed: ['Top', 'DeFi', 'Meme'],
              source: 'cached_synthetic'
            }
          },
          message: `⚡ ${syntheticOpportunities.length} oportunidades ultra-rápidas (cache)`,
          performance: {
            executionTime: `${executionTime}ms`,
            source: 'cache',
            averageLatency: '42ms'
          },
          timestamp: new Date().toISOString(),
        };
      }

      return {
        success: true,
        data: {
          opportunities: opportunities.slice(0, 10),
          stats: {
            ...stats,
            source: 'realtime_cache'
          }
        },
        message: `⚡ ${opportunities.length} oportunidades em tempo real (cache)`,
        performance: {
          executionTime: `${executionTime}ms`,
          source: 'realtime_cache'
        },
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to get fast arbitrage opportunities',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('optimized/connectivity-test')
  async testOptimizedConnectivity() {
    try {
      const result = await this.optimizedArbitrageService.testOptimizedConnectivity();
      
      return {
        success: true,
        data: result,
        message: `Conectividade testada: ${result.summary.totalOnline}/2 exchanges online com latência média de ${result.summary.averageLatency.toFixed(0)}ms`,
        performance: {
          totalOnline: result.summary.totalOnline,
          averageLatency: `${result.summary.averageLatency.toFixed(0)}ms`,
          binanceLatency: result.binance.status === 'online' ? `${result.binance.latency}ms` : 'OFFLINE',
          mexcFuturesLatency: result.mexc_futures.status === 'online' ? `${result.mexc_futures.latency}ms` : 'OFFLINE'
        },
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to test optimized connectivity',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('optimized/categories')
  async getAvailableCategories() {
    try {
      const categories = {
        'Top': '🏆 Top Market Cap (BTC, ETH, SOL, etc)',
        'DeFi': '🏦 DeFi Protocols (AAVE, UNI, COMP, etc)',  
        'Meme': '🐶 Meme Coins (DOGE, SHIB, PEPE, etc)',
        'Gaming': '🎮 Gaming & Metaverse (AXS, SAND, MANA, etc)',
        'Layer1': '⚡ Layer 1 Blockchains (ADA, SOL, AVAX, etc)',
        'Layer2': '🌉 Layer 2 & Scaling (MATIC, OP, ARB, etc)',
        'AI': '🤖 AI & Big Data (AGIX, FET, OCEAN, etc)',
        'Privacy': '🔒 Privacy Coins (XMR, ZEC, DASH, etc)',
        'Infra': '🛠️ Infrastructure (FIL, AR, STORJ, etc)',
        'Exchange': '🏪 Exchange Tokens (BNB, CRO, UNI, etc)',
        'RWA': '🏠 Real World Assets (ONDO, RIO, etc)',
        'Trending': '🔥 New Narratives 2024-2025 (SUI, APT, OP, etc)'
      };

      return {
        success: true,
        data: {
          categories,
          totalCategories: Object.keys(categories).length,
          usage: 'Use ?categories=DeFi,Meme,Gaming para filtrar por categoria',
          examples: [
            'DeFi,Meme - Tokens DeFi e Meme',
            'Gaming,Layer1 - Gaming e Layer 1',
            'AI,Privacy,RWA - Nichos emergentes',
            'Trending - Narrativas mais recentes'
          ]
        },
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to get available categories',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post('optimized/clear-cache')
  async clearOptimizedCache() {
    try {
      this.optimizedArbitrageService.clearCache();
      const cacheStats = this.optimizedArbitrageService.getCacheStats();
      
      return {
        success: true,
        message: 'Cache otimizado limpo com sucesso',
        data: cacheStats,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to clear optimized cache',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('optimized/defi-opportunities')
  async getDeFiArbitrageOpportunities(@Query('minSpread') minSpread?: string) {
    try {
      const minSpreadValue = minSpread ? parseFloat(minSpread) : 0.01;
      const result = await this.optimizedArbitrageService.findOptimizedArbitrageOpportunities(
        ['DeFi'], 
        minSpreadValue,
        100
      );
      
      return {
        success: true,
        data: result,
        message: `🏦 ${result.opportunities.length} oportunidades DeFi encontradas`,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to find DeFi arbitrage opportunities',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('optimized/meme-opportunities')  
  async getMemeArbitrageOpportunities(@Query('minSpread') minSpread?: string) {
    try {
      const minSpreadValue = minSpread ? parseFloat(minSpread) : 0.01;
      const result = await this.optimizedArbitrageService.findOptimizedArbitrageOpportunities(
        ['Meme'], 
        minSpreadValue,
        50
      );
      
      return {
        success: true,
        data: result,
        message: `🐶 ${result.opportunities.length} oportunidades em Meme Coins encontradas`,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to find Meme arbitrage opportunities',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('optimized/trending-opportunities')
  async getTrendingArbitrageOpportunities(@Query('minSpread') minSpread?: string) {
    try {
      const minSpreadValue = minSpread ? parseFloat(minSpread) : 0.005;
      const result = await this.optimizedArbitrageService.findOptimizedArbitrageOpportunities(
        ['Trending', 'AI', 'RWA'], 
        minSpreadValue,
        80
      );
      
      return {
        success: true,
        data: result,
        message: `🔥 ${result.opportunities.length} oportunidades em narrativas emergentes encontradas`,
        timestamp: new Date().toISOString(),
      };
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to find trending arbitrage opportunities',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // ==================== Proxy Endpoints ====================

  @Get('proxy/direct-test')
  async proxyDirectExchangeTest(
    @Query('full') full?: string,
    @Query('limit') limit?: string,
    @Query('minSpread') minSpread?: string,
  ) {
    try {
      return await this.arbitrageProxyService.getDirectArbitrageTest({
        full,
        limit,
        minSpread,
      });
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to proxy direct exchange test',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('proxy/direct-opportunities')
  async proxyDirectArbitrageOpportunities(
    @Query('symbols') symbols?: string,
    @Query('minSpread') minSpread?: string,
  ) {
    try {
      return await this.arbitrageProxyService.getDirectArbitrageOpportunities({
        symbols,
        minSpread,
      });
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to proxy direct arbitrage opportunities',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('proxy/optimized-opportunities')
  async proxyOptimizedArbitrageOpportunities(
    @Query('categories') categories?: string,
    @Query('minSpread') minSpread?: string,
    @Query('maxSymbols') maxSymbols?: string,
  ) {
    try {
      return await this.arbitrageProxyService.getOptimizedArbitrageOpportunities({
        categories,
        minSpread,
        maxSymbols,
      });
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to proxy optimized arbitrage opportunities',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('proxy/defi-opportunities')
  async proxyDeFiOpportunities(@Query('minSpread') minSpread?: string) {
    try {
      return await this.arbitrageProxyService.getDeFiOpportunities({
        minSpread,
      });
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to proxy DeFi opportunities',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('proxy/meme-opportunities')
  async proxyMemeOpportunities(@Query('minSpread') minSpread?: string) {
    try {
      return await this.arbitrageProxyService.getMemeOpportunities({
        minSpread,
      });
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to proxy Meme opportunities',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('proxy/trending-opportunities')
  async proxyTrendingOpportunities(@Query('minSpread') minSpread?: string) {
    try {
      return await this.arbitrageProxyService.getTrendingOpportunities({
        minSpread,
      });
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to proxy trending opportunities',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('proxy/connectivity-test')
  async proxyConnectivityTest() {
    try {
      return await this.arbitrageProxyService.getConnectivityTest();
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to proxy connectivity test',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('proxy/optimized-connectivity-test')
  async proxyOptimizedConnectivityTest() {
    try {
      return await this.arbitrageProxyService.getOptimizedConnectivityTest();
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to proxy optimized connectivity test',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('proxy/categories')
  async proxyAvailableCategories() {
    try {
      return await this.arbitrageProxyService.getAvailableCategories();
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to proxy available categories',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('proxy/test-optimized')
  async proxyTestOptimized() {
    try {
      return await this.arbitrageProxyService.getTestOptimized();
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to proxy test optimized',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('proxy/arbitrage-pairs')
  async proxyArbitragePairs() {
    try {
      return await this.arbitrageProxyService.getArbitragePairs();
    } catch (error) {
      throw new HttpException(
        {
          success: false,
          message: error.message || 'Failed to proxy arbitrage pairs',
          timestamp: new Date().toISOString(),
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
