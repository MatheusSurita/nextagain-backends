import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Inject,
} from '@nestjs/common';
import * as WebSocket from 'ws';
import * as tls from 'tls';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { SocksProxyAgent } from 'socks-proxy-agent';
import { EventEmitter } from 'events';
import { RealtimePriceCacheService } from './realtime-price-cache.service';

// Configuração anti-WAF para MEXC Futures - Proxies residenciais com autenticação
const RESIDENTIAL_PROXIES = [
  '196.17.106.205:8000:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8001:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8002:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8003:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8004:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8005:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8006:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8007:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8008:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8009:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8010:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8011:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8012:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8013:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8014:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8015:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8016:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8017:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8018:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8019:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8020:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8021:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8022:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8023:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8024:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8025:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8026:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8027:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8028:rrmvrrr1:8c3f4cqe6y',
  '196.17.106.205:8029:rrmvrrr1:8c3f4cqe6y',
  '45.127.248.127:5128:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5129:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5130:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5131:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5132:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5133:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5134:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5135:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5136:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5137:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5138:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5139:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5140:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5141:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5142:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5143:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5144:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5145:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5146:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5147:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5148:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5149:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5150:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5151:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5152:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5153:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5154:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5155:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5156:brdnode:3rf5j9bj1qkb',
  '45.127.248.127:5157:brdnode:3rf5j9bj1qkb',
];

const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:109.0) Gecko/20100101 Firefox/121.0',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Edge/120.0.0.0',
];

interface PriceData {
  exchange: string;
  symbol: string;
  price: number;
  bidPrice?: number;
  askPrice?: number;
  bidQty?: number;
  askQty?: number;
  volume?: number;
  timestamp: number;
  type: 'spot' | 'futures';
}

interface ExchangeConnection {
  ws: WebSocket | null;
  reconnectAttempts: number;
  maxReconnectAttempts: number;
  reconnectDelay: number;
  pingInterval?: NodeJS.Timeout;
  subscriptions: Set<string>;
  currentProxyUrl?: string; // Track current proxy URL for failure handling
}

@Injectable()
export class ExchangeWebSocketService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ExchangeWebSocketService.name);
  private readonly priceEmitter = new EventEmitter();
  private connections: Map<string, ExchangeConnection> = new Map();
  
  // Anti-WAF control variables
  private proxyIndex = 0;
  private userAgentIndex = 0;
  private mexcReconnectAttempts = 0;
  private failedProxies = new Set<number>(); // Track failed proxy indices

  constructor(private readonly priceCache: RealtimePriceCacheService) {}

  // Parse residential proxy in format IP:PORT:USERNAME:PASSWORD
  private parseResidentialProxy(proxyString: string) {
    const [host, port, username, password] = proxyString.split(':');
    return {
      host,
      port: parseInt(port, 10),
      username,
      password,
      url: `http://${username}:${password}@${host}:${port}`
    };
  }

  // Get Tor SOCKS proxy for WAF bypassing
  private getTorProxy() {
    return {
      host: '127.0.0.1',
      port: 9050,
      type: 'socks5',
      url: 'socks5://127.0.0.1:9050'
    };
  }

  // Mark proxy as failed
  private markProxyAsFailed(proxyUrl: string) {
    const proxyIndex = RESIDENTIAL_PROXIES.findIndex(proxy => {
      const parsed = this.parseResidentialProxy(proxy);
      return parsed.url === proxyUrl;
    });
    
    if (proxyIndex !== -1) {
      this.failedProxies.add(proxyIndex);
      this.logger.warn(`❌ Marked proxy ${proxyIndex} as failed: ${proxyUrl}`);
    }
  }

  // WebSocket URLs for spot/futures arbitrage - APENAS as 3 exchanges selecionadas
  private readonly wsUrls = {
    // SPOT exchanges - URLs atualizadas para nova API MEXC (Agosto 2025)
    binance_spot: 'wss://stream.binance.com:9443/ws',
    mexc_spot: 'wss://wbs-api.mexc.com/ws', // Novo endpoint MEXC V4 API (Protobuf)

    // FUTURES exchanges - Endpoint oficial
    mexc_futures: 'wss://contract.mexc.com/edge', // Native WS connection address oficial
  };

  // Mapeamento de exchanges para suas credenciais requeridas - APENAS as 3 selecionadas
  private readonly exchangeCredentials = {
    binance_spot: null, // Binance spot WebSocket público não precisa credenciais
    mexc_spot: null, // MEXC Spot não precisa de credenciais para WebSocket público
    mexc_futures: null, // MEXC Futures público também não precisa para dados básicos
  };

  // Verificar se as credenciais estão configuradas
  private hasCredentials(exchange: string): boolean {
    const creds = this.exchangeCredentials[exchange];
    if (creds === undefined) return false; // Exchange não configurada
    if (creds === null) return true; // Exchange que não precisa de credenciais

    const apiKey = process.env[creds.apiKey];
    const secret = process.env[creds.secret];

    return !!(apiKey && secret);
  }

  // Obter apenas exchanges com credenciais válidas
  private getAuthenticatedExchanges(): string[] {
    return Object.keys(this.exchangeCredentials).filter((exchange) =>
      this.hasCredentials(exchange),
    );
  }

  async onModuleInit() {
    this.logger.log('🚀 Initializing Spot/Futures WebSocket connections...');

    // Obter exchanges autenticadas
    const authenticatedExchanges = this.getAuthenticatedExchanges();
    this.logger.log(
      `🔑 Exchanges com credenciais válidas: ${authenticatedExchanges.join(', ')}`,
    );

    if (authenticatedExchanges.length === 0) {
      this.logger.warn(
        '⚠️ Nenhuma exchange com credenciais encontrada. Verifique o arquivo .env',
      );
      return;
    }

    // Initialize connections apenas para exchanges autenticadas
    for (const exchange of authenticatedExchanges) {
      const url = this.wsUrls[exchange];
      if (url) {
        this.logger.log(`🔌 Conectando ${exchange}...`);
        this.initializeConnection(exchange, url);
      } else {
        this.logger.warn(`⚠️ URL não encontrada para ${exchange}`);
      }
    }

    // Auto-subscribe to key symbols after connections are established
    setTimeout(async () => {
      const symbols = [
        // Top 50 cryptocurrencies
        'BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'XRPUSDT', 'SOLUSDT',
        'ADAUSDT', 'DOGEUSDT', 'MATICUSDT', 'AVAXUSDT', 'DOTUSDT',
        'LINKUSDT', 'LTCUSDT', 'UNIUSDT', 'ATOMUSDT', 'AAVEUSDT',
        'FTMUSDT', 'TRXUSDT', 'XLMUSDT', 'VETUSDT', 'FILUSDT',
        'ALGOUSDT', 'ICPUSDT', 'SANDUSDT', 'MANAUSDT', 'APTUSDT',
        'NEARUSDT', 'OPUSDT', 'ARBUSDT', 'INJUSDT', 'SUIUSDT',
        'TIAUSDT', 'RUNEUSDT', 'IMXUSDT', 'GRTUSDT', 'AXSUSDT',
        'FLOWUSDT', 'GMTUSDT', 'APESUSDT', 'GALAUSDT', 'CHZUSDT',
        
        // 50-100
        'ENJUSDT', 'PEPEUSDT', 'SHIBUSDT', 'FLOKIUSDT', 'BONKUSDT',
        'WIFUSDT', 'ORDIUSDT', 'THETAUSDT', 'COMPUSDT', 'MKRUSDT',
        'SUSHIUSDT', 'YFIUSDT', 'CRVUSDT', 'SNXUSDT', 'LRCUSDT',
        'BANDUSDT', 'BALUSDT', 'OCEANUSDT', 'FETUSDT', 'AGIXUSDT',
        'ROSEUSDT', 'RLCUSDT', 'CTSIUSDT', 'STMXUSDT', 'CELRUSDT',
        'HOTUSDT', 'IOTAUSDT', 'NKNUSDT', 'ONTUSDT', 'ZRXUSDT',
        
        // 100-150
        'BATUSDT', 'DASHUSDT', 'ZECUSDT', 'XMRUSDT', 'WAVESUSDT',
        'QTUMUSDT', 'NEOUSDT', 'KNCUSDT', 'ETCUSDT', 'BCHUSDT',
        'KSMUSDT', 'EGLDUSDT', 'ZILUSDT', 'RVNUSDT', 'RAYUSDT',
        'ONEUSDT', 'HBARUSDT', 'KLAYUSDT', 'ANKRUSDT', 'BTTUSDT',
        'WINUSDT', 'STXUSDT', 'SCUSDT', 'DGBUSDT', 'OMGUSDT',
        'ICXUSDT', 'SXPUSDT', 'LSKUSDT', 'ZENUSDT', 'BTGUSDT',
        
        // 150-200
        'ARPAUSDT', 'IOSTUSDT', 'BLZUSDT', 'IRISUSDT', 'KMDUSDT',
        'JSTUSDT', 'STPTUSDT', 'DATAUSDT', 'FUNUSDT', 'DOCKUSDT',
        'WANUSDT', 'MTLUSDT', 'KEYUSDT', 'STORJUSDT', 'MBLXUSDT',
        'CTXCUSDT', 'BCPTUSDT', 'TUSDT', 'PERLAUSDT', 'MITHUSDT',
        'BARUSDT', 'ALPINEUSDT', 'ACMUSDT', 'ASRUSDT', 'ATMUSDT',
        'CITYUSDT', 'ENSUSDT', 'PEOPLEUSDT', 'ALPACAUSDT', 'XVSUSDT',
      ];

      this.logger.log(
        `📊 Auto-subscribing to ${symbols.length} symbols for authenticated exchanges`,
      );

      // Subscribe apenas para exchanges autenticadas e conectadas
      const authenticatedExchanges = this.getAuthenticatedExchanges();

      for (const exchange of authenticatedExchanges) {
        const status = this.getConnectionStatus(exchange);
        if (status === 'connected') {
          this.logger.log(
            `🔗 Subscribing ${exchange} to ${symbols.length} symbols...`,
          );
          for (const symbol of symbols.slice(0, 10)) {
            // Limitar a 10 símbolos para evitar rate limit
            this.subscribeToSymbol(exchange, symbol);
            // Add larger delay between subscriptions to avoid rate limits
            await new Promise((resolve) => setTimeout(resolve, 500)); // Aumentar delay para 500ms
          }
        } else {
          this.logger.warn(
            `⚠️ Skipping subscriptions for ${exchange} - status: ${status}`,
          );
        }
      }

      // Force check connection health after subscriptions
      this.checkAllConnectionsHealth();
    }, 5000);

    // Start connection monitoring
    this.startConnectionMonitoring();

    // Setup periodic health checks
    this.setupPeriodicHealthChecks();
  }

  async onModuleDestroy() {
    this.logger.log('Closing all WebSocket connections...');
    for (const [exchange, connection] of this.connections.entries()) {
      this.closeConnection(exchange);
    }
  }

  private initializeConnection(exchange: string, url: string) {
    const connection: ExchangeConnection = {
      ws: null,
      reconnectAttempts: 0,
      maxReconnectAttempts: 10,
      reconnectDelay: 5000,
      subscriptions: new Set(),
    };

    this.connections.set(exchange, connection);
    this.connect(exchange, url);
  }

  private async connect(exchange: string, url: string) {
    const connection = this.connections.get(exchange);
    if (!connection) return;

    try {
      // Configurações específicas para MEXC Futures anti-WAF
      let wsOptions: any = {
        timeout: 15000,
        handshakeTimeout: 15000,
      };

      if (exchange === 'mexc_futures') {
        const currentUA = USER_AGENTS[this.userAgentIndex % USER_AGENTS.length];
        
        // Primeiro tentar conexão direta (sem proxy)
        if (this.mexcReconnectAttempts < 3) {
          this.logger.log(`🔄 MEXC Futures: Tentativa ${this.mexcReconnectAttempts + 1} - Conexão DIRETA (sem proxy)`);
          
          wsOptions = {
            ...wsOptions,
            headers: {
              'User-Agent': currentUA,
              'Accept': '*/*',
              'Accept-Language': 'en-US,en;q=0.9,pt;q=0.8',
              'Accept-Encoding': 'gzip, deflate, br',
              'Cache-Control': 'no-cache',
              'Pragma': 'no-cache',
              'Origin': 'https://contract.mexc.com',
              'Referer': 'https://contract.mexc.com/',
            }
          };
        } else {
          // Depois de 3 tentativas diretas, tentar com proxy
          const torProxy = this.getTorProxy();
          const randomDelay = Math.floor(Math.random() * 3000) + 2000; // 2-5 segundos
          
          this.logger.log(`🔄 MEXC Futures: Tentativa ${this.mexcReconnectAttempts + 1} - Tor SOCKS5: ${torProxy.host}:${torProxy.port} | UA: ${currentUA.substring(0, 50)}... | Delay: ${randomDelay}ms`);
          
          // Aguardar delay aleatório para não parecer bot
          await new Promise(resolve => setTimeout(resolve, randomDelay));
          
          // Create Tor SOCKS proxy agent
          const socksAgent = new SocksProxyAgent(torProxy.url);
          
          wsOptions = {
            ...wsOptions,
            headers: {
              'User-Agent': currentUA,
              'Accept': '*/*',
              'Accept-Language': 'en-US,en;q=0.9,pt;q=0.8',
              'Accept-Encoding': 'gzip, deflate, br',
              'Cache-Control': 'no-cache',
              'Pragma': 'no-cache',
              'Sec-Fetch-Dest': 'websocket',
              'Sec-Fetch-Mode': 'websocket',
              'Sec-Fetch-Site': 'cross-site',
              'Sec-WebSocket-Extensions': 'permessage-deflate; client_max_window_bits',
              'Sec-WebSocket-Version': '13',
              'Upgrade': 'websocket',
              'Origin': 'https://contract.mexc.com',
              'Referer': 'https://contract.mexc.com/',
            },
            // Use Tor SOCKS5 proxy agent
            agent: socksAgent
          };
          
          // Store current proxy URL for failure tracking
          connection.currentProxyUrl = torProxy.url;
        }
        
        // Incrementar índices para próxima tentativa
        this.userAgentIndex = (this.userAgentIndex + 1) % USER_AGENTS.length;
        this.mexcReconnectAttempts++;
      }

      const ws = new WebSocket(url, wsOptions);
      connection.ws = ws;

      ws.on('open', () => {
        this.logger.log(`✅ Connected to ${exchange} WebSocket`);
        connection.reconnectAttempts = 0;
        
        // Reset MEXC counter on successful connection
        if (exchange === 'mexc_futures') {
          this.mexcReconnectAttempts = 0;
          this.logger.log(`🎯 MEXC Futures conectado com sucesso via proxy!`);
        }

        // Log connection details for Binance
        if (exchange === 'binance_spot') {
          this.logger.log(`🔗 Binance connection established at ${url}`);
        }

        // Setup ping/pong to keep connection alive
        this.setupPingPong(exchange);

        // For MEXC exchanges, send initial handshake
        if (exchange === 'mexc_futures') {
          this.logger.log('🔐 Sending MEXC Futures handshake...');
          ws.send(
            JSON.stringify({
              method: 'ping',
            }),
          );
        } else if (exchange === 'mexc_spot') {
          this.logger.log('🔐 Sending MEXC Spot handshake...');
          const handshake = {
            method: 'ping',
            id: Date.now(),
          };
          ws.send(JSON.stringify(handshake));
          this.logger.log(`📤 MEXC Spot handshake sent: ${JSON.stringify(handshake)}`);
        }

        // Resubscribe to previous subscriptions after a short delay
        setTimeout(() => {
          if (connection.subscriptions.size > 0) {
            this.resubscribe(exchange);
          }
        }, 1000);
      });

      ws.on('message', (data: WebSocket.Data) => {
        try {
          const message = JSON.parse(data.toString());
          this.handleMessage(exchange, message);
        } catch (error) {
          this.logger.error(`Error parsing message from ${exchange}:`, error);
        }
      });

      ws.on('error', (error) => {
        this.logger.error(`WebSocket error from ${exchange}:`, error);
        
        // Mark proxy as failed if it's MEXC Futures and we have a proxy URL
        if (exchange === 'mexc_futures' && connection.currentProxyUrl) {
          this.markProxyAsFailed(connection.currentProxyUrl);
          this.logger.warn(`🚫 Marking MEXC Futures proxy as failed due to error: ${connection.currentProxyUrl}`);
        }
        
        // Don't immediately reconnect on error, let close event handle it
      });

      ws.on('close', (code, reason) => {
        this.logger.warn(
          `WebSocket connection closed for ${exchange} - Code: ${code}, Reason: ${reason}`,
        );

        // Mark proxy as failed for specific error codes (403 = WAF block, 502 = bad gateway, etc.)
        if (exchange === 'mexc_futures' && connection.currentProxyUrl) {
          const failureCodes = [403, 502, 503, 504, 1006]; // Common proxy failure codes
          if (failureCodes.includes(code)) {
            this.markProxyAsFailed(connection.currentProxyUrl);
            this.logger.warn(`🚫 Marking MEXC Futures proxy as failed due to close code ${code}: ${connection.currentProxyUrl}`);
          }
        }

        // Clear ping interval to prevent memory leaks
        if (connection.pingInterval) {
          clearInterval(connection.pingInterval);
          connection.pingInterval = undefined;
        }

        this.handleReconnect(exchange, url);
      });

      // Handle ping/pong for Binance
      if (exchange === 'binance_spot') {
        ws.on('pong', (data) => {
          this.logger.debug('✅ Binance pong received');
        });

        // Handle possible connection timeout
        ws.on('timeout', () => {
          this.logger.warn('⚠️ Binance WebSocket timeout');
        });
      }
    } catch (error) {
      this.logger.error(`Failed to connect to ${exchange}:`, error);
      
      // Mark proxy as failed if it's MEXC Futures and we have a proxy URL
      if (exchange === 'mexc_futures' && connection.currentProxyUrl) {
        this.markProxyAsFailed(connection.currentProxyUrl);
        this.logger.warn(`🚫 Marking MEXC Futures proxy as failed due to connection error: ${connection.currentProxyUrl}`);
      }
      
      this.handleReconnect(exchange, url);
    }
  }

  private handleReconnect(exchange: string, url: string) {
    const connection = this.connections.get(exchange);
    if (!connection) return;

    // Don't reconnect if we're already trying to reconnect
    if (connection.ws && connection.ws.readyState === WebSocket.CONNECTING) {
      this.logger.debug(`${exchange} already reconnecting, skipping...`);
      return;
    }

    if (connection.reconnectAttempts < connection.maxReconnectAttempts) {
      connection.reconnectAttempts++;

      // Exponential backoff with jitter
      const baseDelay = Math.min(
        connection.reconnectDelay *
          Math.pow(2, connection.reconnectAttempts - 1),
        60000,
      );
      const jitter = Math.random() * 1000;
      const delay = baseDelay + jitter;

      this.logger.log(
        `🔄 Reconnecting to ${exchange} in ${Math.round(delay)}ms (attempt ${connection.reconnectAttempts}/${connection.maxReconnectAttempts})`,
      );

      setTimeout(() => {
        // Double-check connection is still needed
        if (this.connections.has(exchange)) {
          this.connect(exchange, url);
        }
      }, delay);
    } else {
      this.logger.error(`❌ Max reconnection attempts reached for ${exchange}`);
      // Reset attempts for potential manual retry later
      connection.reconnectAttempts = 0;
    }
  }

  private setupPingPong(exchange: string) {
    const connection = this.connections.get(exchange);
    if (!connection || !connection.ws) return;

    // Clear existing ping interval
    if (connection.pingInterval) {
      clearInterval(connection.pingInterval);
    }

    // Different exchanges have different ping/pong mechanisms
    switch (exchange) {
      case 'binance_spot':
        connection.pingInterval = setInterval(() => {
          if (connection.ws?.readyState === WebSocket.OPEN) {
            connection.ws.ping();
          }
        }, 20000); // Mudou para 20 segundos conforme nova documentação
        break;

      case 'mexc_spot':
        // MEXC V4 API: ping a cada 30s para evitar desconexão (60s timeout)
        connection.pingInterval = setInterval(() => {
          if (connection.ws?.readyState === WebSocket.OPEN) {
            const pingMsg = {
              method: 'ping',
              id: Date.now(),
            };
            connection.ws.send(JSON.stringify(pingMsg));
            this.logger.debug(`📤 MEXC Spot ping sent: ${JSON.stringify(pingMsg)}`);
          }
        }, 30000);
        break;

      case 'mexc_futures':
        // MEXC Futures: ping a cada 25s para manter conexão estável
        connection.pingInterval = setInterval(() => {
          if (connection.ws?.readyState === WebSocket.OPEN) {
            const pingMsg = {
              method: 'ping',
              id: Date.now(),
            };
            connection.ws.send(JSON.stringify(pingMsg));
            this.logger.debug(`📤 MEXC Futures ping sent: ${JSON.stringify(pingMsg)}`);
          }
        }, 25000);
        break;

      case 'bybit':
        connection.pingInterval = setInterval(() => {
          if (connection.ws?.readyState === WebSocket.OPEN) {
            connection.ws.send(JSON.stringify({ op: 'ping' }));
          }
        }, 20000);
        break;

      case 'gateio':
        connection.pingInterval = setInterval(() => {
          if (connection.ws?.readyState === WebSocket.OPEN) {
            connection.ws.send(
              JSON.stringify({
                time: Math.floor(Date.now() / 1000),
                channel: 'spot.ping',
              }),
            );
          }
        }, 30000);
        break;

      case 'mexc':
        connection.pingInterval = setInterval(() => {
          if (connection.ws?.readyState === WebSocket.OPEN) {
            connection.ws.send(JSON.stringify({ method: 'ping' }));
          }
        }, 20000);
        break;

      case 'bitget':
        connection.pingInterval = setInterval(() => {
          if (connection.ws?.readyState === WebSocket.OPEN) {
            connection.ws.send('ping');
          }
        }, 30000);
        break;
    }
  }

  private handleMessage(exchange: string, message: any) {
    try {
      let priceData: PriceData | null = null;

      switch (exchange) {
        case 'binance_spot':
          priceData = this.parseBinanceSpotMessage(message);
          break;
        case 'mexc_spot':
          priceData = this.parseMexcSpotMessage(message);
          break;
        case 'bybit_spot':
          priceData = this.parseBybitSpotMessage(message);
          break;
        case 'gateio_spot':
          priceData = this.parseGateioSpotMessage(message);
          break;
        case 'mexc_futures':
          priceData = this.parseMexcFuturesMessage(message);
          break;
        case 'bitget_futures':
          priceData = this.parseBitgetFuturesMessage(message);
          break;
        default:
          this.logger.debug(`Unknown exchange message from: ${exchange}`);
          return;
      }

      if (priceData && priceData.price > 0) {
        // Track price update for quality monitoring
        this.trackPriceUpdate(exchange, priceData.symbol);

        // Use actual bid/ask if available, otherwise calculate realistic spreads
        const spreadMultiplier = this.getSpreadForExchange(
          exchange,
          priceData.type,
        );
        const bidPrice =
          priceData.bidPrice || priceData.price * (1 - spreadMultiplier);
        const askPrice =
          priceData.askPrice || priceData.price * (1 + spreadMultiplier);

        this.priceCache.updatePrice(exchange, priceData.symbol, {
          askPrice, // Ask price (buy)
          bidPrice, // Bid price (sell)
          askQty: priceData.askQty || priceData.volume || 1000,
          bidQty: priceData.bidQty || priceData.volume || 1000,
        });

        this.priceEmitter.emit('price', priceData);

        const spreadPercent = (
          ((askPrice - bidPrice) / priceData.price) *
          100
        ).toFixed(3);
        this.logger.debug(
          `📈 ${exchange.toUpperCase()}: ${priceData.symbol} = $${priceData.price.toFixed(4)} (spread: ${spreadPercent}%)`,
        );

        // Reset reconnect attempts on successful message
        const connection = this.connections.get(exchange);
        if (connection) {
          connection.reconnectAttempts = 0;
        }
      }
    } catch (error) {
      this.logger.error(`Error handling message from ${exchange}:`, error);
    }
  }

  // Parser methods for spot/futures
  private parseBinanceSpotMessage(message: any): PriceData | null {
    // Debug log to see what we're receiving
    this.logger.debug(
      `Binance Spot message received: ${JSON.stringify(message)}`,
    );

    // Handle subscription confirmation
    if (message.result === null && message.id) {
      this.logger.log('✅ Binance Spot subscription confirmed');
      return null;
    }

    // Handle Binance ticker message
    if (message.e === '24hrTicker') {
      this.logger.debug(`📊 Binance Spot ticker: ${message.s} = $${message.c}`);
      return {
        exchange: 'binance_spot',
        symbol: message.s,
        price: parseFloat(message.c),
        bidPrice: parseFloat(message.b),
        askPrice: parseFloat(message.a),
        bidQty: parseFloat(message.B),
        askQty: parseFloat(message.A),
        volume: parseFloat(message.v),
        timestamp: message.E,
        type: 'spot',
      };
    }

    // Handle aggregated trade updates - more frequent price updates
    if (message.e === 'aggTrade') {
      this.logger.debug(`📈 Binance Spot trade: ${message.s} = $${message.p}`);
      return {
        exchange: 'binance_spot',
        symbol: message.s,
        price: parseFloat(message.p),
        volume: parseFloat(message.q),
        timestamp: message.T,
        type: 'spot',
      };
    }

    // Handle mini ticker
    if (message.e === '24hrMiniTicker') {
      this.logger.debug(
        `📈 Binance Spot miniTicker: ${message.s} = $${message.c}`,
      );
      return {
        exchange: 'binance_spot',
        symbol: message.s,
        price: parseFloat(message.c),
        volume: parseFloat(message.v),
        timestamp: message.E,
        type: 'spot',
      };
    }

    // Handle bookTicker (best bid/ask prices) - ESSENTIAL for arbitrage
    if (
      message.e === 'bookTicker' ||
      (message.u && message.s && message.b && message.a)
    ) {
      const midPrice = (parseFloat(message.b) + parseFloat(message.a)) / 2;
      this.logger.debug(
        `📊 Binance Spot bookTicker: ${message.s} = $${midPrice.toFixed(4)} (${message.b}/${message.a})`,
      );
      return {
        exchange: 'binance_spot',
        symbol: message.s,
        price: midPrice,
        bidPrice: parseFloat(message.b),
        askPrice: parseFloat(message.a),
        bidQty: parseFloat(message.B),
        askQty: parseFloat(message.A),
        timestamp: message.E || Date.now(),
        type: 'spot',
      };
    }

    // Handle depth (orderbook) updates
    if (message.e === 'depthUpdate') {
      // Find best bid and ask from the update
      const bestBid = message.b && message.b.length > 0 ? message.b[0] : null;
      const bestAsk = message.a && message.a.length > 0 ? message.a[0] : null;

      if (bestBid || bestAsk) {
        const midPrice =
          bestBid && bestAsk
            ? (parseFloat(bestBid[0]) + parseFloat(bestAsk[0])) / 2
            : bestBid
              ? parseFloat(bestBid[0])
              : parseFloat(bestAsk[0]);

        return {
          exchange: 'binance_spot',
          symbol: message.s,
          price: midPrice,
          bidPrice: bestBid ? parseFloat(bestBid[0]) : undefined,
          askPrice: bestAsk ? parseFloat(bestAsk[0]) : undefined,
          bidQty: bestBid ? parseFloat(bestBid[1]) : undefined,
          askQty: bestAsk ? parseFloat(bestAsk[1]) : undefined,
          timestamp: message.E,
          type: 'spot',
        };
      }
    }

    // Handle error responses
    if (message.error) {
      this.logger.error(`Binance Spot error: ${JSON.stringify(message.error)}`);
      return null;
    }

    // Log unknown message types for debugging
    if (!message.result && !message.id) {
      this.logger.debug(
        `Unknown Binance Spot message type: ${JSON.stringify(message)}`,
      );
    }

    return null;
  }

  private parseMexcSpotMessage(message: any): PriceData | null {
    // Debug log to see what we're receiving - elevated to log level for debugging
    this.logger.log(`MEXC Spot message received: ${JSON.stringify(message)}`);

    // Handle subscription confirmation
    if (message.result === null && message.id) {
      this.logger.log('✅ MEXC Spot subscription confirmed');
      return null;
    }

    // Handle ping/pong
    if (message.result === 'pong') {
      this.logger.debug('MEXC Spot pong received');
      return null;
    }

    // Handle MEXC subscription success
    if (message.code === 200 && message.msg === 'success') {
      this.logger.log(
        `✅ MEXC Spot subscription success: ${JSON.stringify(message)}`,
      );
      return null;
    }

    // Handle aggregated deals format (new format from documentation)
    // Format: spot@public.aggre.deals.v3.api.pb@100ms@BTCUSDT
    if (message.channel && message.channel.includes('aggre.deals') && message.data) {
      const data = message.data;
      if (data.deals && data.deals.length > 0) {
        const latestDeal = data.deals[data.deals.length - 1];
        if (latestDeal.p && data.s) {
          this.logger.debug(`📈 MEXC Spot aggre.deal: ${data.s} = $${latestDeal.p}`);
          return {
            exchange: 'mexc_spot',
            symbol: data.s,
            price: parseFloat(latestDeal.p),
            volume: parseFloat(latestDeal.v || '0'),
            timestamp: latestDeal.t || Date.now(),
            type: 'spot',
          };
        }
      }
    }

    // Handle miniTicker data format
    if (message.c && message.s) {
      // MEXC miniTicker format: {"s":"BTCUSDT","c":"100000.00","o":"99000.00","h":"101000.00","l":"98000.00","v":"123.456","t":1705234567000}
      this.logger.debug(
        `📊 MEXC Spot miniTicker: ${message.s} = $${message.c}`,
      );
      return {
        exchange: 'mexc_spot',
        symbol: message.s,
        price: parseFloat(message.c),
        volume: parseFloat(message.v || '0'),
        timestamp: message.t || Date.now(),
        type: 'spot',
      };
    }

    // Handle bookTicker data format (bid/ask prices) - enhanced for arbitrage
    if (message.data && message.data.s) {
      const data = message.data;
      // MEXC bookTicker format: {"data":{"s":"BTCUSDT","b":"100000.00","a":"100001.00","B":"1.000","A":"1.000"}}
      if (data.b && data.a) {
        const midPrice = (parseFloat(data.b) + parseFloat(data.a)) / 2;
        this.logger.debug(
          `📊 MEXC Spot bookTicker: ${data.s} = $${midPrice.toFixed(4)} (bid:${data.b} ask:${data.a})`,
        );
        return {
          exchange: 'mexc_spot',
          symbol: data.s,
          price: midPrice,
          bidPrice: parseFloat(data.b),
          askPrice: parseFloat(data.a),
          bidQty: parseFloat(data.B || '1'),
          askQty: parseFloat(data.A || '1'),
          timestamp: Date.now(),
          type: 'spot',
        };
      }
    }

    // Handle legacy deals (trade) data format
    if (message.d && message.s) {
      // MEXC deals format: {"s":"BTCUSDT","d":[{"p":"100000.00","v":"0.001","t":1705234567000,"m":true}]}
      const trade = message.d[0];
      if (trade && trade.p) {
        this.logger.debug(`📈 MEXC Spot deal: ${message.s} = $${trade.p}`);
        return {
          exchange: 'mexc_spot',
          symbol: message.s,
          price: parseFloat(trade.p),
          volume: parseFloat(trade.v || '0'),
          timestamp: trade.t || Date.now(),
          type: 'spot',
        };
      }
    }

    // Handle direct price data (fallback format)
    if (message.symbol && message.price) {
      this.logger.debug(
        `📈 MEXC Spot direct: ${message.symbol} = $${message.price}`,
      );
      return {
        exchange: 'mexc_spot',
        symbol: message.symbol,
        price: parseFloat(message.price),
        volume: parseFloat(message.volume || '0'),
        timestamp: message.timestamp || Date.now(),
        type: 'spot',
      };
    }

    // Handle error responses
    if (message.error) {
      this.logger.error(`MEXC Spot error: ${JSON.stringify(message.error)}`);
      return null;
    }

    // Log unknown message types for debugging - elevated to log level
    if (!message.result && !message.id && !message.code) {
      this.logger.log(
        `🤔 Unknown MEXC Spot message type: ${JSON.stringify(message)}`,
      );
    }

    return null;
  }

  private parseBybitSpotMessage(message: any): PriceData | null {
    // Handle Bybit V5 spot ticker data
    if (message.topic && message.topic.startsWith('tickers.') && message.data) {
      const data = message.data;
      return {
        exchange: 'bybit_spot',
        symbol: data.symbol,
        price: parseFloat(data.lastPrice),
        volume: parseFloat(data.volume24h),
        timestamp: parseInt(data.ts) || Date.now(),
        type: 'spot',
      };
    }

    // Handle trade updates
    if (
      message.topic &&
      message.topic.startsWith('publicTrade.') &&
      message.data
    ) {
      const trades = Array.isArray(message.data)
        ? message.data
        : [message.data];
      const trade = trades[0];

      if (trade) {
        return {
          exchange: 'bybit_spot',
          symbol: trade.s,
          price: parseFloat(trade.p),
          volume: parseFloat(trade.v),
          timestamp: parseInt(trade.T) || Date.now(),
          type: 'spot',
        };
      }
    }

    return null;
  }

  private parseBybitMessage(message: any): PriceData | null {
    if (message.topic && message.topic.startsWith('tickers.') && message.data) {
      const data = message.data;
      return {
        exchange: 'bybit',
        symbol: data.symbol,
        price: parseFloat(data.lastPrice),
        volume: parseFloat(data.volume24h),
        timestamp: Date.now(),
        type: 'spot',
      };
    }
    return null;
  }

  private parseGateioSpotMessage(message: any): PriceData | null {
    // Handle Gate.io ticker updates
    if (
      message.channel === 'spot.tickers' &&
      message.event === 'update' &&
      message.result
    ) {
      const data = message.result;
      const normalizedSymbol = data.currency_pair.replace('_', ''); // BTC_USDT -> BTCUSDT

      return {
        exchange: 'gateio_spot',
        symbol: normalizedSymbol,
        price: parseFloat(data.last),
        volume: parseFloat(data.base_volume),
        timestamp: parseInt(data.timestamp) * 1000 || Date.now(),
        type: 'spot',
      };
    }

    // Handle trade updates
    if (
      message.channel === 'spot.trades' &&
      message.event === 'update' &&
      message.result
    ) {
      const trades = Array.isArray(message.result)
        ? message.result
        : [message.result];
      const trade = trades[0];

      if (trade) {
        const normalizedSymbol = trade.currency_pair.replace('_', '');
        return {
          exchange: 'gateio_spot',
          symbol: normalizedSymbol,
          price: parseFloat(trade.price),
          volume: parseFloat(trade.amount),
          timestamp: parseInt(trade.create_time) * 1000 || Date.now(),
          type: 'spot',
        };
      }
    }

    return null;
  }

  private parseGateioMessage(message: any): PriceData | null {
    if (
      message.channel === 'spot.tickers' &&
      message.event === 'update' &&
      message.result
    ) {
      const data = message.result;
      return {
        exchange: 'gateio',
        symbol: data.currency_pair,
        price: parseFloat(data.last),
        volume: parseFloat(data.base_volume),
        timestamp: Date.now(),
        type: 'spot',
      };
    }
    return null;
  }

  private parseMexcFuturesMessage(message: any): PriceData | null {
    // Elevate to log level for debugging
    this.logger.log(
      `📡 MEXC Futures message received: ${JSON.stringify(message)}`,
    );

    // Handle pong response
    if (message.msg === 'pong') {
      this.logger.debug('MEXC Futures pong received');
      return null;
    }

    // Handle subscription confirmations
    if (message.code === 0 && message.msg === 'success') {
      this.logger.log(
        `✅ MEXC Futures subscription confirmed: ${JSON.stringify(message)}`,
      );
      return null;
    }

    // Handle ticker data (push.ticker) - new API format
    if (message.channel === 'push.ticker' && message.data) {
      const data = message.data;
      if (data.symbol) {
        const normalizedSymbol = data.symbol.replace('_USDT', 'USDT'); // Convert BTC_USDT to BTCUSDT

        this.logger.debug(`📊 MEXC Futures ticker: ${normalizedSymbol} = $${data.lastPrice || data.c}`);

        return {
          exchange: 'mexc_futures',
          symbol: normalizedSymbol,
          price: parseFloat(data.lastPrice || data.c || '0'),
          bidPrice: parseFloat(data.bid1 || data.lastPrice || '0'),
          askPrice: parseFloat(data.ask1 || data.lastPrice || '0'),
          bidQty: parseFloat(data.bidSize1 || '1000'),
          askQty: parseFloat(data.askSize1 || '1000'),
          volume: parseFloat(data.vol24 || data.volume || '0'),
          timestamp: parseInt(data.timestamp) || Date.now(),
          type: 'futures',
        };
      }
    }

    // Handle depth data (push.depth.full) - orderbook updates
    if (message.channel === 'push.depth.full' && message.data) {
      const data = message.data;
      if (data.symbol && data.bids && data.asks && data.bids.length > 0 && data.asks.length > 0) {
        const normalizedSymbol = data.symbol.replace('_USDT', 'USDT');
        
        const bestBid = data.bids[0]; // [price, quantity]
        const bestAsk = data.asks[0]; // [price, quantity]
        const midPrice = (parseFloat(bestBid[0]) + parseFloat(bestAsk[0])) / 2;

        this.logger.debug(`📊 MEXC Futures depth: ${normalizedSymbol} = $${midPrice.toFixed(4)} (${bestBid[0]}/${bestAsk[0]})`);

        return {
          exchange: 'mexc_futures',
          symbol: normalizedSymbol,
          price: midPrice,
          bidPrice: parseFloat(bestBid[0]),
          askPrice: parseFloat(bestAsk[0]),
          bidQty: parseFloat(bestBid[1]),
          askQty: parseFloat(bestAsk[1]),
          timestamp: parseInt(data.version) || Date.now(),
          type: 'futures',
        };
      }
    }

    // Handle deal (trade) data (push.deal) - new format
    if (message.channel === 'push.deal' && message.data) {
      // Handle format: {"symbol":"SOL_USDT","data":{"p":175.04,"v":171,"T":1,"O":1,"M":2,"t":1754610094045},"channel":"push.deal","ts":1754610094045}
      if (message.symbol && message.data) {
        const normalizedSymbol = message.symbol.replace('_USDT', 'USDT'); // Convert SOL_USDT to SOLUSDT
        const data = message.data;

        this.logger.debug(`📈 MEXC Futures deal: ${normalizedSymbol} = $${data.p}`);

        return {
          exchange: 'mexc_futures',
          symbol: normalizedSymbol,
          price: parseFloat(data.p),
          volume: parseFloat(data.v || '0'),
          timestamp: data.t || message.ts || Date.now(),
          type: 'futures',
        };
      }

      // Handle alternative format where data contains symbol
      const data = message.data;
      if (data && data.symbol && data.p) {
        const normalizedSymbol = data.symbol.replace('_USDT', 'USDT');

        this.logger.debug(`📈 MEXC Futures deal (alt): ${normalizedSymbol} = $${data.p}`);

        return {
          exchange: 'mexc_futures',
          symbol: normalizedSymbol,
          price: parseFloat(data.p),
          volume: parseFloat(data.v || '0'),
          timestamp: parseInt(data.t) || Date.now(),
          type: 'futures',
        };
      }
    }

    // Handle legacy ticker format if it still exists
    if (message.channel && message.channel.includes('ticker') && message.data) {
      const data = message.data;
      if (data && data.symbol && data.lastPrice) {
        const normalizedSymbol = data.symbol.replace('_USDT', 'USDT');

        return {
          exchange: 'mexc_futures',
          symbol: normalizedSymbol,
          price: parseFloat(data.lastPrice),
          bidPrice: parseFloat(data.bid1 || data.lastPrice),
          askPrice: parseFloat(data.ask1 || data.lastPrice),
          bidQty: 1000,
          askQty: 1000,
          volume: parseFloat(data.vol24 || '0'),
          timestamp: parseInt(data.timestamp) || Date.now(),
          type: 'futures',
        };
      }
    }

    // Handle direct symbol/data format (fallback)
    if (message.symbol && message.data) {
      const symbol = message.symbol;
      const data = message.data;

      // Check if it's a ticker update
      if (data.lastPrice || data.c) {
        const normalizedSymbol = symbol.replace('_USDT', 'USDT');

        return {
          exchange: 'mexc_futures',
          symbol: normalizedSymbol,
          price: parseFloat(data.lastPrice || data.c || '0'),
          volume: parseFloat(data.vol24 || data.v || '0'),
          timestamp: Date.now(),
          type: 'futures',
        };
      }

      // Check if it's a deal/trade
      if (data.p) {
        const normalizedSymbol = symbol.replace('_USDT', 'USDT');

        return {
          exchange: 'mexc_futures',
          symbol: normalizedSymbol,
          price: parseFloat(data.p),
          volume: parseFloat(data.v || '0'),
          timestamp: data.t || Date.now(),
          type: 'futures',
        };
      }
    }

    return null;
  }

  private parseBitgetFuturesMessage(message: any): PriceData | null {
    // Handle Bitget futures ticker updates
    if (
      message.action === 'update' &&
      message.arg &&
      message.arg.channel === 'ticker' &&
      message.data
    ) {
      const data = Array.isArray(message.data) ? message.data[0] : message.data;

      if (data && data.instId) {
        const normalizedSymbol = data.instId.replace('USDT_UMCBL', 'USDT'); // BTCUSDT_UMCBL -> BTCUSDT

        return {
          exchange: 'bitget_futures',
          symbol: normalizedSymbol,
          price: parseFloat(data.last),
          volume: parseFloat(data.baseVol || data.vol24h || '0'),
          timestamp: parseInt(data.ts) || Date.now(),
          type: 'futures',
        };
      }
    }

    // Handle trade updates
    if (
      message.action === 'update' &&
      message.arg &&
      message.arg.channel === 'trade' &&
      message.data
    ) {
      const trades = Array.isArray(message.data)
        ? message.data
        : [message.data];
      const trade = trades[0];

      if (trade && trade.instId) {
        const normalizedSymbol = trade.instId.replace('USDT_UMCBL', 'USDT');

        return {
          exchange: 'bitget_futures',
          symbol: normalizedSymbol,
          price: parseFloat(trade.px),
          volume: parseFloat(trade.sz),
          timestamp: parseInt(trade.ts) || Date.now(),
          type: 'futures',
        };
      }
    }

    return null;
  }

  private parseBitgetMessage(message: any): PriceData | null {
    if (
      message.action === 'update' &&
      message.arg &&
      message.arg.channel === 'ticker' &&
      message.data
    ) {
      const data = message.data[0];
      return {
        exchange: 'bitget',
        symbol: data.symbol,
        price: parseFloat(data.last),
        volume: parseFloat(data.baseVolume),
        timestamp: parseInt(data.ts),
        type: 'futures',
      };
    }
    return null;
  }

  // Subscribe to price updates for a symbol
  public subscribeToSymbol(exchange: string, symbol: string) {
    const connection = this.connections.get(exchange);
    if (
      !connection ||
      !connection.ws ||
      connection.ws.readyState !== WebSocket.OPEN
    ) {
      this.logger.warn(
        `Cannot subscribe to ${symbol} on ${exchange} - not connected`,
      );
      return;
    }

    connection.subscriptions.add(symbol);

    switch (exchange) {
      case 'binance_spot':
        this.subscribeBinanceSpot(connection.ws, symbol);
        break;
      case 'mexc_spot':
        this.subscribeMexcSpot(connection.ws, symbol);
        break;
      case 'bybit_spot':
        this.subscribeBybitSpot(connection.ws, symbol);
        break;
      case 'gateio_spot':
        this.subscribeGateioSpot(connection.ws, symbol);
        break;
      case 'mexc_futures':
        this.subscribeMexcFutures(connection.ws, symbol);
        break;
      case 'bitget_futures':
        this.subscribeBitgetFutures(connection.ws, symbol);
        break;
      case 'binance':
        this.subscribeBinance(connection.ws, symbol);
        break;
      case 'bybit':
        this.subscribeBybit(connection.ws, symbol);
        break;
      case 'gateio':
        this.subscribeGateio(connection.ws, symbol);
        break;
      case 'mexc':
        this.subscribeMexc(connection.ws, symbol);
        break;
      case 'bitget':
        this.subscribeBitget(connection.ws, symbol);
        break;
    }
  }

  // Exchange-specific subscription methods
  private subscribeBinanceSpot(ws: WebSocket, symbol: string) {
    const stream = `${symbol.toLowerCase()}@ticker`;
    ws.send(
      JSON.stringify({
        method: 'SUBSCRIBE',
        params: [stream],
        id: Date.now(),
      }),
    );
    this.logger.log(`📊 Binance Spot subscribed to ${symbol}`);

    // Subscribe to bookTicker for orderbook data (essential for arbitrage)
    setTimeout(() => {
      const bookTickerStream = `${symbol.toLowerCase()}@bookTicker`;
      ws.send(
        JSON.stringify({
          method: 'SUBSCRIBE',
          params: [bookTickerStream],
          id: Date.now() + 1,
        }),
      );
      this.logger.log(`📊 Binance Spot subscribed to ${symbol} bookTicker`);
    }, 1000);

    // Skip aggTrade subscription to reduce API calls
    // setTimeout(() => {
    //   const aggTradeStream = `${symbol.toLowerCase()}@aggTrade`;
    //   ws.send(JSON.stringify({
    //     method: 'SUBSCRIBE',
    //     params: [aggTradeStream],
    //     id: Date.now() + 2,
    //   }));
    //   this.logger.log(`📊 Binance Spot subscribed to ${symbol} aggTrade`);
    // }, 1500);
  }

  private subscribeMexcSpot(ws: WebSocket, symbol: string) {
    // MEXC Spot WebSocket Market Streams - using new format from documentation
    // Base: ws://wbs-api.mexc.com/ws
    
    // 1. Subscribe to aggregated deals for real-time trades
    const aggrDealsSubscription = {
      method: 'SUBSCRIPTION',
      params: [`spot@public.aggre.deals.v3.api.pb@100ms@${symbol}`],
      id: Date.now(),
    };
    ws.send(JSON.stringify(aggrDealsSubscription));
    this.logger.log(`📊 MEXC Spot subscribed to ${symbol} aggre.deals (100ms)`);
    this.logger.log(`📤 MEXC Spot subscription sent: ${JSON.stringify(aggrDealsSubscription)}`);

    // 2. Subscribe to miniTicker for price updates
    setTimeout(() => {
      const miniTickerSubscription = {
        method: 'SUBSCRIPTION',
        params: [`spot@public.miniTicker.v3.api@${symbol}`],
        id: Date.now() + 1,
      };
      ws.send(JSON.stringify(miniTickerSubscription));
      this.logger.log(`📊 MEXC Spot subscribed to ${symbol} miniTicker`);
    }, 200);

    // 3. Subscribe to bookTicker for orderbook data (essential for arbitrage)
    setTimeout(() => {
      const bookTickerSubscription = {
        method: 'SUBSCRIPTION',
        params: [`spot@public.bookTicker.v3.api@${symbol}`],
        id: Date.now() + 2,
      };
      ws.send(JSON.stringify(bookTickerSubscription));
      this.logger.log(`📊 MEXC Spot subscribed to ${symbol} bookTicker`);
    }, 400);
  }

  private subscribeBybitSpot(ws: WebSocket, symbol: string) {
    ws.send(
      JSON.stringify({
        op: 'subscribe',
        args: [`tickers.${symbol}`],
        req_id: `bybit_${Date.now()}`,
      }),
    );
    this.logger.log(`📊 Bybit Spot subscribed to ${symbol}`);
  }

  private subscribeGateioSpot(ws: WebSocket, symbol: string) {
    const formattedSymbol = symbol.replace('USDT', '_USDT'); // BTCUSDT -> BTC_USDT
    ws.send(
      JSON.stringify({
        time: Math.floor(Date.now() / 1000),
        channel: 'spot.tickers',
        event: 'subscribe',
        payload: [formattedSymbol],
      }),
    );
    this.logger.log(`📊 Gate.io Spot subscribed to ${formattedSymbol}`);
  }

  private subscribeBitgetFutures(ws: WebSocket, symbol: string) {
    const formattedSymbol = `${symbol}_UMCBL`; // BTCUSDT -> BTCUSDT_UMCBL
    ws.send(
      JSON.stringify({
        op: 'subscribe',
        args: [
          {
            instType: 'UMCBL',
            channel: 'ticker',
            instId: formattedSymbol,
          },
        ],
      }),
    );
    this.logger.log(`📊 Bitget Futures subscribed to ${formattedSymbol}`);
  }

  private subscribeMexcFutures(ws: WebSocket, symbol: string) {
    // MEXC futures format: BTC_USDT for BTC perpetual
    const formattedSymbol = this.formatMexcFuturesSymbol(symbol);

    this.logger.log(`📈 Subscribing to MEXC Futures: ${formattedSymbol} (using proper API format)`);

    // Subscribe to ticker for price updates using correct MEXC Futures API format
    const tickerSub = {
      method: 'sub.ticker',
      param: {
        symbol: formattedSymbol,
      },
    };

    ws.send(JSON.stringify(tickerSub));
    this.logger.log(`📊 MEXC Futures ticker subscription sent: ${JSON.stringify(tickerSub)}`);

    // Subscribe to depth.full for orderbook data (essential for arbitrage)
    setTimeout(() => {
      const depthSub = {
        method: 'sub.depth.full',
        param: {
          symbol: formattedSymbol,
          level: 5, // Get top 5 levels
        },
      };

      ws.send(JSON.stringify(depthSub));
      this.logger.log(`📊 MEXC Futures depth subscription sent: ${JSON.stringify(depthSub)}`);
    }, 300);

    // Subscribe to deals (trades) for real-time price updates
    setTimeout(() => {
      const dealsSub = {
        method: 'sub.deal',
        param: {
          symbol: formattedSymbol,
        },
      };

      ws.send(JSON.stringify(dealsSub));
      this.logger.log(`📊 MEXC Futures deals subscription sent: ${JSON.stringify(dealsSub)}`);
    }, 600);
  }

  private subscribeBinance(ws: WebSocket, symbol: string) {
    const stream = `${symbol.toLowerCase()}@ticker`;
    ws.send(
      JSON.stringify({
        method: 'SUBSCRIBE',
        params: [stream],
        id: Date.now(),
      }),
    );
  }

  private subscribeBybit(ws: WebSocket, symbol: string) {
    ws.send(
      JSON.stringify({
        op: 'subscribe',
        args: [`tickers.${symbol}`],
      }),
    );
  }

  private subscribeGateio(ws: WebSocket, symbol: string) {
    ws.send(
      JSON.stringify({
        time: Math.floor(Date.now() / 1000),
        channel: 'spot.tickers',
        event: 'subscribe',
        payload: [symbol],
      }),
    );
  }

  private subscribeMexc(ws: WebSocket, symbol: string) {
    ws.send(
      JSON.stringify({
        method: 'SUBSCRIPTION',
        params: [`spot@public.bookTicker.v3.api@${symbol}`],
      }),
    );
  }

  private subscribeBitget(ws: WebSocket, symbol: string) {
    ws.send(
      JSON.stringify({
        op: 'subscribe',
        args: [
          {
            instType: 'mc',
            channel: 'ticker',
            instId: symbol,
          },
        ],
      }),
    );
  }

  // Resubscribe after reconnection
  private resubscribe(exchange: string) {
    const connection = this.connections.get(exchange);
    if (!connection) return;

    for (const symbol of connection.subscriptions) {
      this.subscribeToSymbol(exchange, symbol);
    }
  }

  // Close connection
  private closeConnection(exchange: string) {
    const connection = this.connections.get(exchange);
    if (!connection) return;

    if (connection.pingInterval) {
      clearInterval(connection.pingInterval);
    }

    if (connection.ws) {
      connection.ws.close();
      connection.ws = null;
    }
  }

  // Get price emitter for external listeners
  public getPriceEmitter() {
    return this.priceEmitter;
  }

  // Get connection status
  public getConnectionStatus(
    exchange: string,
  ): 'connected' | 'disconnected' | 'unknown' {
    const connection = this.connections.get(exchange);
    if (!connection || !connection.ws) return 'unknown';

    return connection.ws.readyState === WebSocket.OPEN
      ? 'connected'
      : 'disconnected';
  }

  // Get all connection statuses
  public getAllConnectionStatuses() {
    const statuses: Record<string, string> = {};
    for (const [exchange] of this.connections) {
      statuses[exchange] = this.getConnectionStatus(exchange);
    }
    return statuses;
  }

  // Obter exchanges autenticadas (método público)
  public getActiveExchanges(): string[] {
    return this.getAuthenticatedExchanges();
  }

  // Helper method to format MEXC Futures symbols
  private formatMexcFuturesSymbol(symbol: string): string {
    // Convert BTCUSDT to BTC_USDT format for MEXC Futures
    if (symbol.endsWith('USDT') && !symbol.includes('_')) {
      const base = symbol.replace('USDT', '');
      return `${base}_USDT`;
    }
    return symbol;
  }

  // Helper method to normalize MEXC Futures symbols back to standard format
  private normalizeMexcFuturesSymbol(symbol: string): string {
    // Convert BTC_USDT back to BTCUSDT for consistency
    return symbol.replace('_USDT', 'USDT').replace('_USD', 'USD');
  }

  // Calculate realistic spread based on exchange and market type
  private getSpreadForExchange(
    exchange: string,
    type: 'spot' | 'futures',
  ): number {
    const spreads = {
      // Spot markets - generally higher spreads
      spot: {
        binance_spot: 0.0005, // 0.05% - Binance has tight spreads
        mexc_spot: 0.0008, // 0.08% - MEXC slightly wider
        bybit_spot: 0.0006, // 0.06%
        gateio: 0.001, // 0.10%
        bitget: 0.0007, // 0.07%
        default: 0.0008, // 0.08% default for spot
      },
      // Futures markets - typically tighter spreads
      futures: {
        mexc_futures: 0.0003, // 0.03% - Futures generally tighter
        bybit_futures: 0.0002, // 0.02%
        gateio_futures: 0.0004, // 0.04%
        bitget_futures: 0.0003, // 0.03%
        binance_futures: 0.0002, // 0.02%
        default: 0.0003, // 0.03% default for futures
      },
    };

    const typeGroup = spreads[type];
    return typeGroup[exchange] || typeGroup.default;
  }

  // Connection monitoring
  private startConnectionMonitoring() {
    setInterval(() => {
      this.logConnectionStats();
    }, 30000); // Every 30 seconds
  }

  private setupPeriodicHealthChecks() {
    // Check connection health every 10 seconds
    setInterval(() => {
      this.checkAllConnectionsHealth();
    }, 10000);

    // Force reconnect dead connections every minute
    setInterval(() => {
      this.forceReconnectDeadConnections();
    }, 60000);
  }

  private checkAllConnectionsHealth() {
    for (const [exchange, connection] of this.connections.entries()) {
      if (connection.ws) {
        const state = connection.ws.readyState;
        if (state === WebSocket.CLOSED || state === WebSocket.CLOSING) {
          this.logger.warn(
            `🔄 Connection ${exchange} is dead, attempting reconnect...`,
          );
          this.handleReconnect(exchange, this.wsUrls[exchange]);
        }
      }
    }
  }

  private forceReconnectDeadConnections() {
    const deadConnections = [];

    for (const [exchange, connection] of this.connections.entries()) {
      if (!connection.ws || connection.ws.readyState !== WebSocket.OPEN) {
        deadConnections.push(exchange);
      }
    }

    if (deadConnections.length > 0) {
      this.logger.log(
        `💀 Found ${deadConnections.length} dead connections: ${deadConnections.join(', ')}`,
      );

      for (const exchange of deadConnections) {
        // Reset reconnect attempts to allow fresh reconnection
        const connection = this.connections.get(exchange);
        if (connection) {
          connection.reconnectAttempts = 0;
          this.handleReconnect(exchange, this.wsUrls[exchange]);
        }
      }
    }
  }

  // Enhanced subscription methods
  public forceSubscribeToSymbols(symbols: string[]) {
    const authenticatedExchanges = this.getAuthenticatedExchanges();

    for (const exchange of authenticatedExchanges) {
      const status = this.getConnectionStatus(exchange);
      if (status === 'connected') {
        this.logger.log(
          `🔄 Force subscribing ${exchange} to ${symbols.length} symbols...`,
        );

        symbols.forEach((symbol, index) => {
          setTimeout(() => {
            this.subscribeToSymbol(exchange, symbol);
          }, index * 150); // Stagger subscriptions
        });
      }
    }
  }

  // Price data quality monitoring
  private lastPriceTimestamp: Map<string, number> = new Map();

  private trackPriceUpdate(exchange: string, symbol: string) {
    const key = `${exchange}_${symbol}`;
    this.lastPriceTimestamp.set(key, Date.now());
  }

  public getPriceDataStats() {
    const now = Date.now();
    const staleThreshold = 60000; // 1 minute

    const stats = {
      totalPairs: this.lastPriceTimestamp.size,
      freshPairs: 0,
      stalePairs: 0,
      byExchange: {} as Record<string, { fresh: number; stale: number }>,
    };

    for (const [key, timestamp] of this.lastPriceTimestamp.entries()) {
      const [exchange] = key.split('_');
      const isStale = now - timestamp > staleThreshold;

      if (!stats.byExchange[exchange]) {
        stats.byExchange[exchange] = { fresh: 0, stale: 0 };
      }

      if (isStale) {
        stats.stalePairs++;
        stats.byExchange[exchange].stale++;
      } else {
        stats.freshPairs++;
        stats.byExchange[exchange].fresh++;
      }
    }

    return stats;
  }

  // Get cached price for a symbol from WebSocket data
  public getCachedPrice(exchange: string, symbol: string): any {
    return this.priceCache.getPrice(exchange, symbol);
  }

  // Get all prices for a symbol across exchanges
  public getAllPricesForSymbol(symbol: string): any[] {
    return this.priceCache.getAllPricesForSymbol(symbol);
  }

  private logConnectionStats() {
    const statuses = this.getAllConnectionStatuses();
    const connected = Object.values(statuses).filter(
      (s) => s === 'connected',
    ).length;
    const total = Object.keys(statuses).length;

    // Get price data quality stats
    const priceStats = this.getPriceDataStats();

    this.logger.log(
      `🔍 Connection Status: ${connected}/${total} exchanges connected | Price Data: ${priceStats.freshPairs}/${priceStats.totalPairs} fresh pairs`,
    );

    for (const [exchange, status] of Object.entries(statuses)) {
      const connection = this.connections.get(exchange);
      const subscriptions = connection?.subscriptions.size || 0;
      const attempts = connection?.reconnectAttempts || 0;
      const exchangeStats = priceStats.byExchange[exchange];

      const statusIcon = status === 'connected' ? '✅' : '❌';
      const dataQuality = exchangeStats
        ? `${exchangeStats.fresh}/${exchangeStats.fresh + exchangeStats.stale} fresh`
        : 'no data';

      this.logger.debug(
        `${statusIcon} ${exchange}: ${status} (${subscriptions} subs, ${attempts} attempts, ${dataQuality})`,
      );
    }
  }
}
