import type { Server as HttpServer } from 'node:http';
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { type WebSocket, WebSocketServer } from 'ws';
import type { EventItem } from '../types/event.type';
import type { NotificationChannel } from './notification-channel.interface';

@Injectable()
export class WsNotificationChannel
  implements NotificationChannel, OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(WsNotificationChannel.name);
  private server?: WebSocketServer;

  constructor(private readonly httpAdapterHost: HttpAdapterHost) {}

  onApplicationBootstrap(): void {
    const httpServer = this.httpAdapterHost.httpAdapter?.getHttpServer() as
      | HttpServer
      | undefined;

    if (!httpServer) {
      this.logger.error(
        'HTTP server not available; websocket endpoint disabled',
      );
      return;
    }

    this.server = new WebSocketServer({
      server: httpServer,
      path: '/events/ws',
    });

    this.server.on('connection', (socket: WebSocket) => {
      this.logger.log('WS client connected');

      socket.on('close', () => {
        this.logger.log('WS client disconnected');
      });

      socket.on('error', (error: Error) => {
        this.logger.warn(`WS client error: ${error.message}`);
      });
    });

    this.server.on('error', (error: Error) => {
      this.logger.error(`WS server error: ${error.message}`, error.stack);
    });
  }

  onModuleDestroy(): void {
    this.server?.close();
  }

  broadcastEvent(event: EventItem): Promise<void> {
    if (!this.server) {
      throw new Error('WS server is not initialized');
    }

    const payload = JSON.stringify({ type: 'event.created', data: event });
    const failures: string[] = [];

    for (const client of this.server.clients) {
      if (client.readyState !== client.OPEN) {
        continue;
      }

      try {
        client.send(payload);
      } catch (error) {
        const err = error as Error;
        failures.push(err.message);
      }
    }

    if (failures.length > 0) {
      throw new Error(`Failed to push to ${failures.length} socket(s)`);
    }

    return Promise.resolve();
  }
}
