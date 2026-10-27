import { Controller } from '@nestjs/common';
import { EventPattern, Payload } from '@nestjs/microservices';
import {
  EVENTS,
  type CoinSignalFiredEvent,
  type UserCreatedEvent,
  type UserDeletedEvent,
} from '@repo/contracts';
import { NotificationsService } from './notifications.service';

@Controller()
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @EventPattern(EVENTS.USER_CREATED)
  onUserCreated(@Payload() event: UserCreatedEvent) {
    return this.notifications.sendWelcome(event);
  }

  @EventPattern(EVENTS.USER_DELETED)
  onUserDeleted(@Payload() event: UserDeletedEvent) {
    return this.notifications.logDeletion(event);
  }

  /** Nhận signal từ pump-radar → Telegram alert (dedup bởi pump-radar cooldown). */
  @EventPattern(EVENTS.COIN_SIGNAL_FIRED)
  onSignalFired(@Payload() event: CoinSignalFiredEvent) {
    return this.notifications.handleSignal(event);
  }
}
