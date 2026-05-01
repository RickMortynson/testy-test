import { Module } from '@nestjs/common';
import { NOTIFICATION_CHANNEL } from '../notifications/notification-channel.interface';
import { WsNotificationChannel } from '../notifications/ws-notification.channel';
import { EventsController } from './events.controller';
import { EventsService } from './events.service';

@Module({
  controllers: [EventsController],
  providers: [
    EventsService,
    WsNotificationChannel,
    {
      provide: NOTIFICATION_CHANNEL,
      useExisting: WsNotificationChannel,
    },
  ],
})
export class EventsModule {}
