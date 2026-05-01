export type EventStatus = 'new' | 'retrying';

export interface EventItem {
  id: string;
  message: string;
  status: EventStatus;
  created_at: string;
}
