import { randomUUID } from 'node:crypto';
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  NOTIFICATION_CHANNEL,
  type NotificationChannel,
} from '../notifications/notification-channel.interface';
import type { EventItem } from '../types/event.type';

@Injectable()
export class EventsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EventsService.name);
  private readonly events: EventItem[] = [];
  private readonly retryQueue: EventItem[] = [];
  private retryTimer?: NodeJS.Timeout;

  constructor(
    @Inject(NOTIFICATION_CHANNEL)
    private readonly notificationChannel: NotificationChannel,
  ) {}

  onModuleInit(): void {
    this.retryTimer = setInterval(() => {
      void this.flushRetryQueue();
    }, 3000);
  }

  onModuleDestroy(): void {
    if (this.retryTimer) {
      clearInterval(this.retryTimer);
    }
  }

  list(since?: string): EventItem[] {
    if (!since) {
      return [...this.events];
    }

    const sinceDate = new Date(since);
    if (Number.isNaN(sinceDate.getTime())) {
      return [...this.events];
    }

    return this.events.filter(
      (event) => new Date(event.created_at).getTime() > sinceDate.getTime(),
    );
  }

  async create(message?: string, status?: string): Promise<EventItem> {
    const nextEvent: EventItem = {
      id: randomUUID(),
      message:
        message?.trim() || `Event created at ${new Date().toISOString()}`,
      status: status === 'retrying' ? 'retrying' : 'new',
      created_at: new Date().toISOString(),
    };

    this.events.unshift(nextEvent);

    try {
      await this.notificationChannel.broadcastEvent(nextEvent);
    } catch (error) {
      nextEvent.status = 'retrying';
      this.retryQueue.push(nextEvent);
      const err = error as Error;
      this.logger.error(
        `Realtime delivery failed for event ${nextEvent.id}: ${err.message}`,
        err.stack,
      );
    }

    return nextEvent;
  }

  private async flushRetryQueue(): Promise<void> {
    if (this.retryQueue.length === 0) {
      return;
    }

    const queued = this.retryQueue.splice(0, this.retryQueue.length);

    for (const event of queued) {
      try {
        await this.notificationChannel.broadcastEvent(event);
        event.status = 'new';
      } catch (error) {
        const err = error as Error;
        this.logger.warn(
          `Retry failed for event ${event.id}, requeueing: ${err.message}`,
        );
        this.retryQueue.push(event);
      }
    }
  }
}
