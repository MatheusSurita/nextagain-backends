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
import { UseGuards } from '@nestjs/common';
import { OrderbookService } from './orderbook.service';
import { WsJwtGuard } from '../auth/ws-jwt.guard';
import { Logger } from '@nestjs/common';

interface SubscriptionOptions {
  buyExchanges?: string[];
  sellExchanges?: string[];
  email?: string;
  isChecked?: boolean;
  dollarValue?: number;
  limit?: number;
  interval?: number;
}

@WebSocketGateway({
  cors: {
    origin: '*',
    credentials: true,
  },
  namespace: 'orderbook',
})
export class OrderbookGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private logger: Logger = new Logger('OrderbookGateway');
  private subscriptions = new Map<string, NodeJS.Timeout>();
  private userRooms = new Map<string, string>();

  constructor(private readonly orderbookService: OrderbookService) {}

  afterInit(server: Server) {
    this.logger.log('WebSocket Gateway initialized');
  }

  async handleConnection(client: Socket) {
    this.logger.log(`Client connected: ${client.id}`);

    try {
      const token =
        client.handshake.auth.token || client.handshake.headers.authorization;
      if (token) {
        const userId = await this.validateToken(token);
        if (userId) {
          const roomName = `user-${userId}`;
          client.join(roomName);
          this.userRooms.set(client.id, roomName);
          this.logger.log(`Client ${client.id} joined room ${roomName}`);
        }
      }
    } catch (error) {
      this.logger.error(`Authentication error for client ${client.id}:`, error);
    }

    client.emit('connected', { message: 'Connected to orderbook gateway' });
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);

    this.stopSubscription(client.id);

    const roomName = this.userRooms.get(client.id);
    if (roomName) {
      client.leave(roomName);
      this.userRooms.delete(client.id);
    }
  }

  @SubscribeMessage('subscribe')
  async handleSubscribe(
    @MessageBody() options: SubscriptionOptions,
    @ConnectedSocket() client: Socket,
  ) {
    this.logger.log(`Client ${client.id} subscribing with options:`, options);

    this.stopSubscription(client.id);

    const interval = options.interval || 5000;

    const emitData = async () => {
      try {
        const data = await this.orderbookService.getPaginatedOptimized({
          buyExchanges: options.buyExchanges,
          sellExchanges: options.sellExchanges,
          email: options.email,
          isChecked: options.isChecked,
          dollarValue: options.dollarValue,
          limit: options.limit || 50,
        });

        client.emit('orderbook:update', data);
      } catch (error) {
        this.logger.error(`Error fetching orderbook data:`, error);
        client.emit('orderbook:error', {
          message: 'Failed to fetch orderbook data',
          error: error.message,
        });
      }
    };

    await emitData();

    const intervalId = setInterval(emitData, interval);
    this.subscriptions.set(client.id, intervalId);

    client.emit('subscribed', {
      message: 'Subscribed to orderbook updates',
      interval,
    });
  }

  @SubscribeMessage('unsubscribe')
  handleUnsubscribe(@ConnectedSocket() client: Socket) {
    this.stopSubscription(client.id);
    client.emit('unsubscribed', {
      message: 'Unsubscribed from orderbook updates',
    });
  }

  @SubscribeMessage('getDollarRates')
  async handleGetDollarRates(@ConnectedSocket() client: Socket) {
    try {
      const rates = await this.orderbookService.getDollar();
      client.emit('dollar:rates', rates);
    } catch (error) {
      this.logger.error(`Error fetching dollar rates:`, error);
      client.emit('dollar:error', {
        message: 'Failed to fetch dollar rates',
        error: error.message,
      });
    }
  }

  @SubscribeMessage('subscribeDollarRates')
  async handleSubscribeDollarRates(
    @MessageBody() data: { interval?: number },
    @ConnectedSocket() client: Socket,
  ) {
    const interval = data.interval || 30000;

    const emitRates = async () => {
      try {
        const rates = await this.orderbookService.getDollar();
        client.emit('dollar:update', rates);
      } catch (error) {
        this.logger.error(`Error fetching dollar rates:`, error);
      }
    };

    await emitRates();

    const intervalId = setInterval(emitRates, interval);

    const existingInterval = this.subscriptions.get(`${client.id}-dollar`);
    if (existingInterval) {
      clearInterval(existingInterval);
    }

    this.subscriptions.set(`${client.id}-dollar`, intervalId);

    client.emit('dollar:subscribed', {
      message: 'Subscribed to dollar rate updates',
      interval,
    });
  }

  broadcastToUser(userId: string, event: string, data: any) {
    const roomName = `user-${userId}`;
    this.server.to(roomName).emit(event, data);
  }

  broadcastToAll(event: string, data: any) {
    this.server.emit(event, data);
  }

  private stopSubscription(clientId: string) {
    const subscription = this.subscriptions.get(clientId);
    if (subscription) {
      clearInterval(subscription);
      this.subscriptions.delete(clientId);
    }

    const dollarSubscription = this.subscriptions.get(`${clientId}-dollar`);
    if (dollarSubscription) {
      clearInterval(dollarSubscription);
      this.subscriptions.delete(`${clientId}-dollar`);
    }
  }

  private async validateToken(token: string): Promise<string | null> {
    try {
      return null;
    } catch (error) {
      return null;
    }
  }
}
