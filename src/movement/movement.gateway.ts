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
import { MovementService } from './movement.service';
import { WsJwtGuard } from '../auth/ws-jwt.guard';
import { Logger } from '@nestjs/common';

@WebSocketGateway({
  cors: {
    origin: '*',
    credentials: true,
  },
  namespace: 'movement',
})
export class MovementGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private logger: Logger = new Logger('MovementGateway');
  private userSubscriptions = new Map<string, NodeJS.Timeout>();

  constructor(private readonly movementService: MovementService) {}

  async handleConnection(client: Socket) {
    this.logger.log(`Client connected to movement gateway: ${client.id}`);
    client.emit('connected', { message: 'Connected to movement gateway' });
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected from movement gateway: ${client.id}`);
    this.stopMovementUpdates(client.id);
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('subscribeMovements')
  async handleSubscribeMovements(
    @MessageBody() data: { userId: number; interval?: number },
    @ConnectedSocket() client: Socket,
  ) {
    this.logger.log(
      `Client ${client.id} subscribing to movement updates for user ${data.userId}`,
    );

    this.stopMovementUpdates(client.id);

    const interval = data.interval || 5000;

    const emitMovements = async () => {
      try {
        const movements = await this.movementService.findAllByUser(
          data.userId.toString(),
        );
        client.emit('movement:update', movements);
      } catch (error) {
        this.logger.error(`Error fetching movements:`, error);
        client.emit('movement:error', {
          message: 'Failed to fetch movements',
          error: error.message,
        });
      }
    };

    await emitMovements();

    const intervalId = setInterval(emitMovements, interval);
    this.userSubscriptions.set(client.id, intervalId);

    client.emit('movement:subscribed', {
      message: 'Subscribed to movement updates',
      interval,
    });
  }

  @SubscribeMessage('unsubscribeMovements')
  handleUnsubscribeMovements(@ConnectedSocket() client: Socket) {
    this.stopMovementUpdates(client.id);
    client.emit('movement:unsubscribed', {
      message: 'Unsubscribed from movement updates',
    });
  }

  @UseGuards(WsJwtGuard)
  @SubscribeMessage('getRecentMovements')
  async handleGetRecentMovements(
    @MessageBody() data: { userId: number },
    @ConnectedSocket() client: Socket,
  ) {
    try {
      const movements = await this.movementService.findRecentByUser(
        data.userId.toString(),
      );
      client.emit('movement:recent', movements);
    } catch (error) {
      this.logger.error(`Error fetching recent movements:`, error);
      client.emit('movement:error', {
        message: 'Failed to fetch recent movements',
        error: error.message,
      });
    }
  }

  notifyNewMovement(userId: number, movement: any) {
    this.server.emit('movement:new', { userId, movement });
  }

  private stopMovementUpdates(clientId: string) {
    const subscription = this.userSubscriptions.get(clientId);
    if (subscription) {
      clearInterval(subscription);
      this.userSubscriptions.delete(clientId);
    }
  }
}
