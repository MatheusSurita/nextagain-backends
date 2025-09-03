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
import { Logger } from '@nestjs/common';
import { ExchangeWebSocketService } from './exchange-websocket.service';

interface SubscribeRequest {
  symbols: Array<{
    exchange: string;
    symbol: string;
  }>;
}

interface PriceUpdate {
  exchange: string;
  symbol: string;
  price: number;
  volume?: number;
  timestamp: number;
  type: 'spot' | 'futures';
}

@WebSocketGateway({
  cors: {
    origin: '*',
    credentials: true,
  },
  namespace: 'realtime-prices',
})
export class RealtimePriceGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private logger: Logger = new Logger('RealtimePriceGateway');
  private clientSubscriptions = new Map<string, Set<string>>();

  constructor(
    private readonly exchangeWebSocketService: ExchangeWebSocketService,
  ) {}

  afterInit(server: Server) {
    this.logger.log('Realtime Price Gateway initialized');

    // Listen for price updates from exchange service
    const priceEmitter = this.exchangeWebSocketService.getPriceEmitter();
    priceEmitter.on('price', (priceData) => {
      this.broadcastPriceUpdate(priceData);
    });
  }

  async handleConnection(client: Socket) {
    this.logger.log(`Client connected to realtime prices: ${client.id}`);

    // Send current connection statuses
    const statuses = this.exchangeWebSocketService.getAllConnectionStatuses();
    client.emit('exchange:statuses', statuses);

    client.emit('connected', {
      message: 'Connected to realtime price gateway',
      exchanges: {
        spot: ['binance_spot'],
        futures: ['mexc_futures'],
      },
    });
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected from realtime prices: ${client.id}`);
    this.clientSubscriptions.delete(client.id);
  }

  @SubscribeMessage('subscribe')
  async handleSubscribe(
    @MessageBody() data: SubscribeRequest,
    @ConnectedSocket() client: Socket,
  ) {
    this.logger.log(
      `Client ${client.id} subscribing to symbols:`,
      data.symbols,
    );

    // Initialize client subscriptions
    if (!this.clientSubscriptions.has(client.id)) {
      this.clientSubscriptions.set(client.id, new Set());
    }

    const subscriptions = this.clientSubscriptions.get(client.id)!;
    const subscribedSymbols = [];

    for (const { exchange, symbol } of data.symbols) {
      const key = `${exchange}:${symbol}`;
      subscriptions.add(key);

      // Subscribe to exchange WebSocket
      this.exchangeWebSocketService.subscribeToSymbol(exchange, symbol);
      subscribedSymbols.push(key);
    }

    client.emit('subscribed', {
      message: 'Subscribed to price updates',
      symbols: subscribedSymbols,
    });
  }

  @SubscribeMessage('unsubscribe')
  handleUnsubscribe(
    @MessageBody()
    data: { symbols?: Array<{ exchange: string; symbol: string }> },
    @ConnectedSocket() client: Socket,
  ) {
    const subscriptions = this.clientSubscriptions.get(client.id);
    if (!subscriptions) {
      client.emit('error', { message: 'No active subscriptions' });
      return;
    }

    if (data.symbols) {
      // Unsubscribe from specific symbols
      for (const { exchange, symbol } of data.symbols) {
        const key = `${exchange}:${symbol}`;
        subscriptions.delete(key);
      }
    } else {
      // Unsubscribe from all
      subscriptions.clear();
    }

    client.emit('unsubscribed', {
      message: 'Unsubscribed from price updates',
      remainingSubscriptions: Array.from(subscriptions),
    });
  }

  @SubscribeMessage('getStatus')
  handleGetStatus(@ConnectedSocket() client: Socket) {
    const statuses = this.exchangeWebSocketService.getAllConnectionStatuses();
    client.emit('exchange:statuses', statuses);
  }

  @SubscribeMessage('getAvailableSymbols')
  handleGetAvailableSymbols(@ConnectedSocket() client: Socket) {
    // Common trading pairs
    const symbols = {
      spot: {
        binance: ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'ADAUSDT', 'DOGEUSDT'],
        bybit: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'MATICUSDT', 'AVAXUSDT'],
        gateio: ['BTC_USDT', 'ETH_USDT', 'DOT_USDT', 'LINK_USDT', 'UNI_USDT'],
      },
      futures: {
        mexc: ['BTC_USDT', 'ETH_USDT', 'SOL_USDT', 'MATIC_USDT', 'AVAX_USDT'],
        bitget: [
          'BTCUSDT_UMCBL',
          'ETHUSDT_UMCBL',
          'SOLUSDT_UMCBL',
          'MATICUSDT_UMCBL',
        ],
      },
    };

    client.emit('available:symbols', symbols);
  }

  private broadcastPriceUpdate(priceData: PriceUpdate) {
    // Broadcast to all clients subscribed to this symbol
    for (const [clientId, subscriptions] of this.clientSubscriptions) {
      const key = `${priceData.exchange}:${priceData.symbol}`;
      if (subscriptions.has(key)) {
        this.server.to(clientId).emit('price:update', priceData);
      }
    }
  }

  // Broadcast to all clients
  broadcastToAll(event: string, data: any) {
    this.server.emit(event, data);
  }
}
