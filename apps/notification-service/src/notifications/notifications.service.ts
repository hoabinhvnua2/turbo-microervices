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

  /**
   * Xử lý signal từ pump-radar → gửi Telegram alert.
   * Không bao giờ throw: event handler không được crash dù alert lỗi
   * (TelegramService đã tự degrade, đây là lớp phòng vệ thứ hai).
   */
  async handleSignal(event: CoinSignalFiredEvent): Promise<void> {
    this.logger.log(
      `Signal received: ${event.symbol} score=${event.pumpScore.toFixed(1)} severity=${event.severity}`,
    );
    try {
      await this.telegram.sendSignalAlert(event);
    } catch (err) {
      this.logger.error(`handleSignal — alert lỗi, bỏ qua: ${(err as Error).message}`);
    }
  }
}
