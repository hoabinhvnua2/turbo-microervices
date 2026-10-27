import { Injectable, Logger } from '@nestjs/common';
import type { CoinSignalFiredEvent, UserCreatedEvent, UserDeletedEvent } from '@repo/contracts';
import { TelegramService } from './telegram.service';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private readonly telegram: TelegramService) {}

  async sendWelcome(event: UserCreatedEvent) {
    this.logger.log(`Welcome email -> ${event.email} (hi ${event.name}!)`);
  }

  async logDeletion(event: UserDeletedEvent) {
    this.logger.log(`User ${event.id} deleted at ${event.occurredAt}`);
  }

  /** Xử lý signal từ pump-radar → gửi Telegram alert. */
  async handleSignal(event: CoinSignalFiredEvent): Promise<void> {
    this.logger.log(
      `Signal received: ${event.symbol} score=${event.pumpScore.toFixed(1)} severity=${event.severity}`,
    );
    await this.telegram.sendSignalAlert(event);
  }
}
