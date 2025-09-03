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
import { ExchangeService } from './exchange.service';
import { Logger } from '@nestjs/common';

@WebSocketGateway({
  cors: {
    origin: '*',
    credentials: true,
  },
  namespace: 'exchange',
})
export class ExchangeGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private logger: Logger = new Logger('ExchangeGateway');
  private statusCheckInterval: NodeJS.Timeout;

  constructor(private readonly exchangeService: ExchangeService) {}

  afterInit() {
    this.startExchangeStatusMonitoring();
  }

  async handleConnection(client: Socket) {
    this.logger.log(`Client connected to exchange gateway: ${client.id}`);

    const exchanges = await this.exchangeService.getExchanges();
    client.emit('exchange:list', exchanges);

    client.emit('connected', { message: 'Connected to exchange gateway' });
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected from exchange gateway: ${client.id}`);
  }

  @SubscribeMessage('getExchanges')
  async handleGetExchanges(@ConnectedSocket() client: Socket) {
    try {
      const exchanges = await this.exchangeService.getExchanges();
      client.emit('exchange:list', exchanges);
    } catch (error) {
      this.logger.error(`Error fetching exchanges:`, error);
      client.emit('exchange:error', {
        message: 'Failed to fetch exchanges',
        error: error.message,
      });
    }
  }

  @SubscribeMessage('checkExchangeStatus')
  async handleCheckExchangeStatus(
    @MessageBody() data: { exchangeName: string },
    @ConnectedSocket() client: Socket,
  ) {
    try {
      const status = await this.checkExchangeConnectivity(data.exchangeName);
      client.emit('exchange:status', {
        exchange: data.exchangeName,
        status,
        timestamp: new Date(),
      });
    } catch (error) {
      this.logger.error(`Error checking exchange status:`, error);
      client.emit('exchange:error', {
        message: 'Failed to check exchange status',
        error: error.message,
      });
    }
  }

  private startExchangeStatusMonitoring() {
    this.statusCheckInterval = setInterval(async () => {
      try {
        const exchanges = await this.exchangeService.getExchanges();
        const statusPromises = exchanges.map(async (exchange) => {
          const status = await this.checkExchangeConnectivity(exchange.name);
          return {
            exchange: exchange.name,
            status,
            timestamp: new Date(),
          };
        });

        const statuses = await Promise.allSettled(statusPromises);
        const results = statuses
          .filter((result) => result.status === 'fulfilled')
          .map((result: PromiseFulfilledResult<any>) => result.value);

        this.server.emit('exchange:statusUpdate', results);
      } catch (error) {
        this.logger.error('Error monitoring exchange status:', error);
      }
    }, 60000);
  }

  private async checkExchangeConnectivity(
    exchangeName: string,
  ): Promise<'online' | 'offline' | 'degraded'> {
    try {
      const startTime = Date.now();

      const methodName = `get${exchangeName.charAt(0).toUpperCase()}${exchangeName.slice(1).toLowerCase()}`;
      if (typeof this.exchangeService[methodName] === 'function') {
        await this.exchangeService[methodName]('BTC', 'USDT');
        const responseTime = Date.now() - startTime;

        if (responseTime > 5000) {
          return 'degraded';
        }
        return 'online';
      }

      return 'offline';
    } catch (error) {
      return 'offline';
    }
  }

  notifyExchangeUpdate(exchange: any) {
    this.server.emit('exchange:updated', exchange);
  }

  destroy() {
    if (this.statusCheckInterval) {
      clearInterval(this.statusCheckInterval);
    }
  }
}
