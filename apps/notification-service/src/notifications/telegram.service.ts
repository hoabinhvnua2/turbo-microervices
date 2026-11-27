import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Bot } from 'grammy';
import type { CoinSignalFiredEvent } from '@repo/contracts';

const SEVERITY_ICON: Record<string, string> = {
  high: '🔴',
  medium: '🟡',
  low: '🔵',
};

/** Timeout cho mỗi request tới Telegram API (grammy client). */
const TELEGRAM_TIMEOUT_SECONDS = 10;
/** Số lần thử gửi (1 lần đầu + retry) khi lỗi mạng/5xx. */
const SEND_ATTEMPTS = 3;
/** Khoảng cách tối thiểu giữa 2 lần gửi (Telegram ~1 msg/s mỗi chat). */
const MIN_SEND_INTERVAL_MS = 1000;

@Injectable()
export class TelegramService implements OnModuleInit {
  private readonly logger = new Logger(TelegramService.name);
  private bot: Bot | undefined;
  private chatId: string | undefined;
  private lastSentAt = 0;

  constructor(private readonly config: ConfigService) {}

  onModuleInit() {
    const token = this.config.get<string>('TELEGRAM_BOT_TOKEN');
    this.chatId = this.config.get<string>('TELEGRAM_CHAT_ID');

    if (!token || !this.chatId) {
      this.logger.warn('TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set — Telegram alerts disabled');
      return;
    }

    // Timeout mỗi request để không treo event handler nếu Telegram API hang.
    this.bot = new Bot(token, { client: { timeoutSeconds: TELEGRAM_TIMEOUT_SECONDS } });
    this.logger.log('Telegram bot initialized');
  }

  /** Gửi alert khi signal bắn. Có timeout + retry + rate-limit. Không throw — degrade gracefully. */
  async sendSignalAlert(event: CoinSignalFiredEvent): Promise<void> {
    if (!this.bot || !this.chatId) return;

    await this.respectRateLimit();

    const text = this.formatSignalMessage(event);
    for (let attempt = 1; attempt <= SEND_ATTEMPTS; attempt++) {
      try {
        await this.bot.api.sendMessage(this.chatId, text, { parse_mode: 'HTML' });
        this.lastSentAt = Date.now();
        this.logger.log(`Telegram alert sent: ${event.symbol} (${event.severity})`);
        return;
      } catch (err) {
        const last = attempt === SEND_ATTEMPTS;
        this.logger.error(
          `Telegram send failed (attempt ${attempt}/${SEND_ATTEMPTS}): ${(err as Error).message}`,
        );
        if (last) return; // degrade gracefully — không throw
        await this.delay(200 * 2 ** (attempt - 1)); // exp backoff: 200ms, 400ms
      }
    }
  }

  /** Giữ khoảng cách tối thiểu giữa 2 lần gửi để tránh 429 từ Telegram. */
  private async respectRateLimit(): Promise<void> {
    const elapsed = Date.now() - this.lastSentAt;
    if (this.lastSentAt > 0 && elapsed < MIN_SEND_INTERVAL_MS) {
      await this.delay(MIN_SEND_INTERVAL_MS - elapsed);
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /** Format message — pure, testable. */
  formatSignalMessage(event: CoinSignalFiredEvent): string {
    const icon = SEVERITY_ICON[event.severity] ?? '⚡';
    const score = event.pumpScore.toFixed(1);
    const time = new Date(event.firedAt).toUTCString();

    return [
      `⚡ <b>PUMP RADAR SIGNAL</b>`,
      ``,
      `${icon} <b>${event.symbol}</b> — ${event.severity.toUpperCase()}`,
      `<b>PumpScore:</b> ${score}`,
      `<b>Reason:</b> ${event.reason}`,
      `<b>Time:</b> ${time}`,
      ``,
      `<i>Đây là tín hiệu xác suất, không phải khuyến nghị đầu tư.</i>`,
    ].join('\n');
  }
}
