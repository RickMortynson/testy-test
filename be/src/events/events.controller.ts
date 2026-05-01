import {
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Logger,
  Post,
  Query,
} from "@nestjs/common";
import type { EventItem } from "../types/event.type";
import { CreateEventDto } from "./create-event.dto";
import { EventsService } from "./events.service";

@Controller("events")
export class EventsController {
  private readonly logger = new Logger(EventsController.name);

  constructor(private readonly eventsService: EventsService) {}

  @Get()
  getEvents(@Query("since") since?: string): EventItem[] {
    try {
      return this.eventsService.list(since);
    } catch (error) {
      const err = error as Error;
      this.logger.error(`Failed to read events: ${err.message}`, err.stack);
      throw new HttpException(
        "Unable to load events",
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post()
  async createEvent(@Body() body: CreateEventDto): Promise<EventItem> {
    try {
      return await this.eventsService.create(body.message, body.status);
    } catch (error) {
      const err = error as Error;
      this.logger.error(`Failed to create event: ${err.message}`, err.stack);
      throw new HttpException(
        "Unable to create event",
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
