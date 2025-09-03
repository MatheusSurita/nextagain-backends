import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { UseGuards } from '@nestjs/common';
import { BalanceService } from './balance.service';
import { WsJwtGuard } from '../auth/ws-jwt.guard';
import { Logger } from '@nestjs/common';

@WebSocketGateway({
  cors: {
    origin: '*',
    credentials: true,
  },
  namespace: 'balance',
})
export class BalanceGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private logger: Logger = new Logger('BalanceGateway');
  private userSubscriptions = new Map<string, NodeJS.Timeout>();

  constructor(private readonly balanceService: BalanceService) {}

  async handleConnection(client: Socket) {
    this.logger.log(`Client connected to balance gateway: ${client.id}`);
    client.emit('connected', { message: 'Connected to balance gateway' });
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected from balance gateway: ${client.id}`);
    this.stopBalanceUpdates(client.id);
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('subscribeBalance')
  async handleSubscribeBalance(
    @MessageBody() data: { userId: number; interval?: number },
    @ConnectedSocket() client: Socket,
  ) {
    this.logger.log(
      `Client ${client.id} subscribing to balance updates for user ${data.userId}`,
    );

    this.stopBalanceUpdates(client.id);

    const interval = data.interval || 10000;

    const emitBalance = async () => {
      try {
        const balances = await this.balanceService.getBalancesByUser(
          data.userId.toString(),
        );
        client.emit('balance:update', balances);
      } catch (error) {
        this.logger.error(`Error fetching balance:`, error);
        client.emit('balance:error', {
          message: 'Failed to fetch balance',
          error: error.message,
        });
      }
    };

    await emitBalance();

    const intervalId = setInterval(emitBalance, interval);
    this.userSubscriptions.set(client.id, intervalId);

    client.emit('balance:subscribed', {
      message: 'Subscribed to balance updates',
      interval,
    });
  }

  @SubscribeMessage('unsubscribeBalance')
  handleUnsubscribeBalance(@ConnectedSocket() client: Socket) {
    this.stopBalanceUpdates(client.id);
    client.emit('balance:unsubscribed', {
      message: 'Unsubscribed from balance updates',
    });
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('getBalanceHistory')
  async handleGetBalanceHistory(
    @MessageBody() data: { userId: number },
    @ConnectedSocket() client: Socket,
  ) {
    try {
      const history = await this.balanceService.getBalanceHistory(
        data.userId.toString(),
      );
      client.emit('balance:history', history);
    } catch (error) {
      this.logger.error(`Error fetching balance history:`, error);
      client.emit('balance:error', {
        message: 'Failed to fetch balance history',
        error: error.message,
      });
    }
  }

  notifyBalanceUpdate(userId: number, balance: any) {
    this.server.emit('balance:changed', { userId, balance });
  }

  private stopBalanceUpdates(clientId: string) {
    const subscription = this.userSubscriptions.get(clientId);
    if (subscription) {
      clearInterval(subscription);
      this.userSubscriptions.delete(clientId);
    }
  }
}
