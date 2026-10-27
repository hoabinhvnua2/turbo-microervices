import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Bot } from 'grammy';
import type { CoinSignalFiredEvent } from '@repo/contracts';

const SEVERITY_ICON: Record<string, string> = {
  high:   '🔴',
  medium: '🟡',
  low:    '🔵',
};

@Injectable()
export class TelegramService implements OnModuleInit {
  private readonly logger = new Logger(TelegramService.name);
  private bot: Bot | undefined;
  private chatId: string | undefined;

  constructor(private readonly config: ConfigService) {}

  onModuleInit() {
    const token = this.config.get<string>('TELEGRAM_BOT_TOKEN');
    this.chatId = this.config.get<string>('TELEGRAM_CHAT_ID');

    if (!token || !this.chatId) {
      this.logger.warn('TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not set — Telegram alerts disabled');
      return;
    }

    this.bot = new Bot(token);
    this.logger.log('Telegram bot initialized');
  }

  /** Gửi alert khi signal bắn. Không throw — degrade gracefully. */
  async sendSignalAlert(event: CoinSignalFiredEvent): Promise<void> {
    if (!this.bot || !this.chatId) return;

    const text = this.formatSignalMessage(event);
    try {
      await this.bot.api.sendMessage(this.chatId, text, { parse_mode: 'HTML' });
      this.logger.log(`Telegram alert sent: ${event.symbol} (${event.severity})`);
    } catch (err) {
      this.logger.error(`Telegram send failed: ${(err as Error).message}`);
    }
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
