import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger, UseGuards } from '@nestjs/common';
import { ArbitrageService, ArbitrageOpportunity } from './arbitrage.service';
import { TradingPairsService } from './trading-pairs.service';
import { RealtimePriceCacheService } from '../exchange/realtime-price-cache.service';
import { ExchangeWebSocketService } from '../exchange/exchange-websocket.service';
// import { WsJwtGuard } from '../auth/ws-jwt.guard';

interface ArbitrageSubscription {
  minSpread: number;
  symbols?: string[];
  exchanges?: string[];
  maxOpportunities?: number;
  useDatabase?: boolean;
}

interface RealtimeArbitrageData {
  opportunities: ArbitrageOpportunity[];
  priceUpdates: {
    exchange: string;
    symbol: string;
    bidPrice: number;
    askPrice: number;
    timestamp: number;
  }[];
  stats: {
    totalOpportunities: number;
    bestSpread: number;
    activeExchanges: number;
    lastUpdate: Date;
    totalPairsMonitored: number;
  };
}

@WebSocketGateway({
  namespace: '/arbitrage',
  cors: {
    origin: '*',
    credentials: true,
  },
})
export class ArbitrageGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer() server: Server;
  private readonly logger = new Logger(ArbitrageGateway.name);
  private subscriptions: Map<string, ArbitrageSubscription> = new Map();
  private updateInterval: NodeJS.Timeout;
  private priceUpdateBuffer: Map<string, any[]> = new Map();
  private readonly UPDATE_FREQUENCY = 500; // Atualizar a cada 500ms para tempo real
  private readonly BATCH_SIZE = 50; // Enviar até 50 oportunidades por vez
  private cachedPairs: string[] = [];
  private lastPairsFetch: number = 0;
  private readonly PAIRS_CACHE_TTL = 60000; // 1 minuto

  constructor(
    private readonly arbitrageService: ArbitrageService,
    private readonly tradingPairsService: TradingPairsService,
    private readonly priceCache: RealtimePriceCacheService,
    private readonly exchangeWebSocketService: ExchangeWebSocketService,
  ) {}

  afterInit(server: Server) {
    this.logger.log('✅ Arbitrage WebSocket Gateway initialized');
    this.startRealtimeMonitoring();
    this.syncTradingPairs(); // Sincronizar pares ao inicializar
  }

  handleConnection(client: Socket) {
    this.logger.log(`📡 Client connected to arbitrage: ${client.id}`);

    // Enviar status inicial
    this.sendInitialStatus(client);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`📡 Client disconnected from arbitrage: ${client.id}`);
    this.subscriptions.delete(client.id);

    // Se não há mais clientes, pausar o monitoramento
    if (this.subscriptions.size === 0 && this.updateInterval) {
      clearInterval(this.updateInterval);
      this.updateInterval = null;
      this.logger.log('⏸️ Paused real-time monitoring (no active clients)');
    }
  }

  // @UseGuards(WsJwtGuard)
  @SubscribeMessage('subscribe')
  async handleSubscribe(
    @MessageBody() data: ArbitrageSubscription,
    @ConnectedSocket() client: Socket,
  ) {
    try {
      // Se usar banco de dados, buscar pares dinamicamente
      let symbols = data.symbols;
      if (data.useDatabase !== false) {
        symbols = await this.getSymbolsFromDatabase();
        this.logger.log(`📊 Using ${symbols.length} pairs from database`);
      }

      // Validar e configurar assinatura
      const subscription: ArbitrageSubscription = {
        minSpread: data.minSpread || 0.01,
        symbols: symbols || [],
        exchanges: data.exchanges || [
          'binance_spot',
          'mexc_spot',
          'mexc_futures',
        ],
        maxOpportunities: data.maxOpportunities || 100,
        useDatabase: data.useDatabase !== false,
      };

      this.subscriptions.set(client.id, subscription);
      this.logger.log(
        `✅ Client ${client.id} subscribed with minSpread: ${subscription.minSpread}%`,
      );

      // Enviar dados iniciais
      await this.sendArbitrageUpdate(client, subscription);

      // Reiniciar monitoramento se necessário
      if (!this.updateInterval) {
        this.startRealtimeMonitoring();
      }

      return {
        status: 'subscribed',
        subscription: {
          ...subscription,
          totalPairs: subscription.symbols.length,
        },
        message: 'Successfully subscribed to real-time arbitrage updates',
      };
    } catch (error) {
      this.logger.error('Error subscribing client:', error);
      return {
        status: 'error',
        message: error.message,
      };
    }
  }

  // @UseGuards(WsJwtGuard)
  @SubscribeMessage('unsubscribe')
  handleUnsubscribe(@ConnectedSocket() client: Socket) {
    this.subscriptions.delete(client.id);
    this.logger.log(`Client ${client.id} unsubscribed from arbitrage`);

    return {
      status: 'unsubscribed',
      message: 'Successfully unsubscribed from arbitrage updates',
    };
  }

  // @UseGuards(WsJwtGuard)
  @SubscribeMessage('getOpportunities')
  async handleGetOpportunities(
    @MessageBody()
    data: { minSpread?: number; symbols?: string[]; useDatabase?: boolean },
    @ConnectedSocket() client: Socket,
  ) {
    try {
      let symbols = data.symbols;
      if (data.useDatabase !== false && (!symbols || symbols.length === 0)) {
        symbols = await this.getSymbolsFromDatabase();
      }

      const opportunities =
        await this.arbitrageService.findArbitrageOpportunities(
          data.minSpread || 0.01,
          symbols || [],
        );

      // Salvar oportunidades no banco
      for (const opp of opportunities.slice(0, 10)) {
        // Salvar top 10
        try {
          await this.tradingPairsService.saveArbitrageOpportunity(opp);
        } catch (error) {
          this.logger.debug(`Failed to save opportunity: ${error.message}`);
        }
      }

      return {
        status: 'success',
        opportunities,
        timestamp: new Date(),
        totalPairs: symbols?.length || 0,
      };
    } catch (error) {
      this.logger.error('Error getting opportunities:', error);
      return {
        status: 'error',
        message: error.message,
      };
    }
  }

  // @UseGuards(WsJwtGuard)
  @SubscribeMessage('syncPairs')
  async handleSyncPairs(@ConnectedSocket() client: Socket) {
    try {
      await this.tradingPairsService.syncPairsFromExchanges();
      this.cachedPairs = []; // Limpar cache para forçar reload

      const pairs = await this.tradingPairsService.getArbitragePairs();

      return {
        status: 'success',
        message: 'Trading pairs synced successfully',
        stats: pairs,
      };
    } catch (error) {
      this.logger.error('Error syncing pairs:', error);
      return {
        status: 'error',
        message: error.message,
      };
    }
  }

  // @UseGuards(WsJwtGuard)
  @SubscribeMessage('getCardsStats')
  async handleGetCardsStats(@ConnectedSocket() client: Socket) {
    try {
      const cardsStats = this.arbitrageService.getArbitrageCardsStats();
      const activeCards = this.arbitrageService.getActiveArbitrageCards();

      return {
        status: 'success',
        cardsStats,
        activeCards: activeCards.slice(0, 20), // Retornar top 20 cards
        timestamp: new Date(),
      };
    } catch (error) {
      this.logger.error('Error getting cards stats:', error);
      return {
        status: 'error',
        message: error.message,
      };
    }
  }

  // @UseGuards(WsJwtGuard)
  @SubscribeMessage('getPriceUpdates')
  async handleGetPriceUpdates(
    @MessageBody()
    data: { symbols?: string[]; exchanges?: string[]; useDatabase?: boolean },
    @ConnectedSocket() client: Socket,
  ) {
    try {
      let symbols = data.symbols;
      if (data.useDatabase !== false && (!symbols || symbols.length === 0)) {
        symbols = await this.getSymbolsFromDatabase();
        symbols = symbols.slice(0, 20); // Limitar para performance
      }

      const exchanges = data.exchanges || [
        'binance_spot',
        'mexc_spot',
        'mexc_futures',
      ];
      const priceUpdates = [];

      for (const exchange of exchanges) {
        for (const symbol of symbols) {
          const price = this.priceCache.getPrice(exchange, symbol);
          if (price) {
            priceUpdates.push({
              exchange,
              symbol,
              bidPrice: price.bidPrice,
              askPrice: price.askPrice,
              timestamp: price.timestamp,
              age: Date.now() - price.timestamp,
            });

            // Preço atualizado via cache em tempo real
          }
        }
      }

      return {
        status: 'success',
        priceUpdates,
        stats: {
          totalPrices: priceUpdates.length,
          exchanges: exchanges.length,
          symbols: symbols.length,
        },
        timestamp: new Date(),
      };
    } catch (error) {
      this.logger.error('Error getting price updates:', error);
      return {
        status: 'error',
        message: error.message,
      };
    }
  }

  private startRealtimeMonitoring() {
    if (this.updateInterval) {
      return;
    }

    this.logger.log('🚀 Starting real-time arbitrage monitoring');

    // Monitorar mudanças de preço em tempo real
    this.updateInterval = setInterval(async () => {
      try {
        // Processar cada cliente assinado
        if (!this.server || !this.server.sockets) {
          this.logger.warn('Server not ready for real-time monitoring');
          return;
        }

        for (const [clientId, subscription] of this.subscriptions.entries()) {
          try {
            const client = this.server.sockets.sockets?.get(clientId);
            if (client && client.connected) {
              // Atualizar símbolos do banco se necessário
              if (subscription.useDatabase) {
                subscription.symbols = await this.getSymbolsFromDatabase();
              }
              await this.sendArbitrageUpdate(client, subscription);
            } else {
              this.logger.debug(
                `Client ${clientId} not connected, removing subscription`,
              );
              this.subscriptions.delete(clientId);
            }
          } catch (err) {
            this.logger.error(`Error processing client ${clientId}:`, err);
          }
        }
      } catch (error) {
        this.logger.error('Error in real-time monitoring:', error);
      }
    }, this.UPDATE_FREQUENCY);
  }

  private async sendArbitrageUpdate(
    client: Socket,
    subscription: ArbitrageSubscription,
  ) {
    try {
      // Limpar cards expirados antes de buscar oportunidades
      this.arbitrageService.cleanupExpiredCards();

      // Buscar oportunidades de arbitragem (usa sistema de cards)
      const opportunities =
        await this.arbitrageService.findArbitrageOpportunities(
          subscription.minSpread,
          subscription.symbols,
        );

      // Obter cards ativos do cache
      const activeCards = this.arbitrageService.getActiveArbitrageCards();

      // Combinar oportunidades novas com cards existentes
      const uniqueOpportunities = this.mergeOpportunitiesWithCards(
        opportunities,
        activeCards,
      );

      // Limitar número de oportunidades
      const limitedOpportunities = uniqueOpportunities.slice(
        0,
        subscription.maxOpportunities,
      );

      // Coletar atualizações de preços recentes
      const priceUpdates = this.collectRecentPriceUpdates(
        subscription.symbols,
        subscription.exchanges,
      );

      // Obter estatísticas dos cards
      const cardsStats = this.arbitrageService.getArbitrageCardsStats();

      // Calcular estatísticas
      const stats = {
        totalOpportunities: limitedOpportunities.length,
        bestSpread:
          limitedOpportunities.length > 0
            ? Math.max(
                ...limitedOpportunities.map((o) => Math.abs(o.spreadPercent)),
              )
            : 0,
        activeExchanges:
          this.exchangeWebSocketService.getActiveExchanges().length,
        lastUpdate: new Date(),
        totalPairsMonitored: subscription.symbols?.length || 0,
        cardsStats: cardsStats, // Estatísticas do sistema de cards
      };

      // Enviar dados em tempo real com informações de cards
      const realtimeData: RealtimeArbitrageData = {
        opportunities: limitedOpportunities,
        priceUpdates,
        stats,
      };

      client.emit('arbitrageUpdate', realtimeData);

      // Log de debug do sistema de cards
      this.logger.debug(
        `📊 Enviando update: ${limitedOpportunities.length} oportunidades, ${cardsStats.totalCards} cards ativos`,
      );
    } catch (error) {
      this.logger.error(`Error sending update to client ${client.id}:`, error);
    }
  }

  /**
   * Combinar oportunidades novas com cards existentes, evitando duplicatas
   */
  private mergeOpportunitiesWithCards(
    opportunities: ArbitrageOpportunity[],
    activeCards: ArbitrageOpportunity[],
  ): ArbitrageOpportunity[] {
    const merged = new Map<string, ArbitrageOpportunity>();

    // Adicionar cards ativos primeiro
    for (const card of activeCards) {
      if (card.cardKey) {
        merged.set(card.cardKey, card);
      }
    }

    // Atualizar com novas oportunidades (substitui se já existir)
    for (const opportunity of opportunities) {
      if (opportunity.cardKey) {
        merged.set(opportunity.cardKey, opportunity);
      }
    }

    return Array.from(merged.values()).sort(
      (a, b) => Math.abs(b.spreadPercent) - Math.abs(a.spreadPercent),
    );
  }

  private collectRecentPriceUpdates(symbols: string[], exchanges: string[]) {
    const updates = [];
    const symbolsToCheck = symbols.slice(0, 20); // Limitar para performance

    for (const exchange of exchanges) {
      for (const symbol of symbolsToCheck) {
        const price = this.priceCache.getPrice(exchange, symbol);
        if (price && Date.now() - price.timestamp < 5000) {
          // Apenas preços dos últimos 5 segundos
          updates.push({
            exchange,
            symbol,
            bidPrice: price.bidPrice,
            askPrice: price.askPrice,
            timestamp: price.timestamp,
          });
        }
      }
    }

    return updates;
  }

  private async sendInitialStatus(client: Socket) {
    try {
      // Status das conexões
      const connectionStatus =
        await this.arbitrageService.getExchangeConnectionStatus();

      // Estatísticas do cache
      const cacheStats = this.priceCache.getCacheStats();

      // Pares do banco de dados
      const pairsData = await this.tradingPairsService.getArbitragePairs();

      // Oportunidades recentes do banco
      const recentOpportunities =
        await this.tradingPairsService.getRecentArbitrageOpportunities();

      client.emit('initialStatus', {
        connections: connectionStatus,
        cacheStats,
        pairsData,
        recentOpportunities,
        serverTime: new Date(),
        updateFrequency: this.UPDATE_FREQUENCY,
      });
    } catch (error) {
      this.logger.error('Error sending initial status:', error);
    }
  }

  private async getSymbolsFromDatabase(): Promise<string[]> {
    // Cache de pares para evitar muitas consultas ao banco
    if (
      this.cachedPairs.length > 0 &&
      Date.now() - this.lastPairsFetch < this.PAIRS_CACHE_TTL
    ) {
      return this.cachedPairs;
    }

    try {
      const pairs = await this.tradingPairsService.getArbitragePairs();
      this.cachedPairs = pairs.commonSymbols;
      this.lastPairsFetch = Date.now();
      return this.cachedPairs;
    } catch (error) {
      this.logger.error('Error fetching pairs from database:', error);
      return [];
    }
  }

  private async syncTradingPairs() {
    try {
      this.logger.log('🔄 Initial sync of trading pairs...');
      await this.tradingPairsService.syncPairsFromExchanges();
      this.logger.log('✅ Trading pairs synced');
    } catch (error) {
      this.logger.error('Failed to sync trading pairs:', error);
    }
  }

  // Broadcast para todos os clientes conectados
  broadcastToAll(event: string, data: any) {
    this.server.emit(event, data);
  }

  // Broadcast para clientes específicos
  broadcastToSubscribers(
    event: string,
    data: any,
    filter?: (sub: ArbitrageSubscription) => boolean,
  ) {
    for (const [clientId, subscription] of this.subscriptions.entries()) {
      if (!filter || filter(subscription)) {
        const client = this.server.sockets.sockets.get(clientId);
        if (client) {
          client.emit(event, data);
        }
      }
    }
  }
}
