import type { EventItem } from '../types/event.type';

export const NOTIFICATION_CHANNEL = Symbol('NOTIFICATION_CHANNEL');

export interface NotificationChannel {
  broadcastEvent(event: EventItem): Promise<void>;
}
