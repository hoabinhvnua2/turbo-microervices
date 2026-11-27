import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { TelegramService } from './telegram.service';
import type { CoinSignalFiredEvent } from '@repo/contracts';

const mockEvent: CoinSignalFiredEvent = {
  signalId: 'sig-1',
  symbol: 'NEAR',
  firedAt: '2026-10-27T00:15:00.000Z',
  pumpScore: 82.5,
  severity: 'high',
  reason: 'PumpScore 82.5 — leading: rsVsBtc',
};

function makeService(token?: string, chatId?: string) {
  const configMock = {
    get: jest.fn((key: string) => {
      if (key === 'TELEGRAM_BOT_TOKEN') return token;
      if (key === 'TELEGRAM_CHAT_ID') return chatId;
      return undefined;
    }),
  };
  return Test.createTestingModule({
    providers: [TelegramService, { provide: ConfigService, useValue: configMock }],
  }).compile();
}

describe('TelegramService', () => {
  describe('formatSignalMessage', () => {
    let service: TelegramService;

    beforeEach(async () => {
      const module = await makeService('fake-token', '-100123');
      service = module.get(TelegramService);
    });

    it('inclui symbol, severity icon, pumpScore', () => {
      const msg = service.formatSignalMessage(mockEvent);
      expect(msg).toContain('NEAR');
      expect(msg).toContain('82.5');
      expect(msg).toContain('🔴'); // high severity
      expect(msg).toContain('HIGH');
    });

    it('medium severity → 🟡', () => {
      const msg = service.formatSignalMessage({ ...mockEvent, severity: 'medium' });
      expect(msg).toContain('🟡');
    });

    it('low severity → 🔵', () => {
      const msg = service.formatSignalMessage({ ...mockEvent, severity: 'low' });
      expect(msg).toContain('🔵');
    });

    it('inclui reason text', () => {
      const msg = service.formatSignalMessage(mockEvent);
      expect(msg).toContain('rsVsBtc');
    });

    it('inclui thời gian UTC từ firedAt', () => {
      const msg = service.formatSignalMessage(mockEvent);
      expect(msg).toContain('2026');
    });

    it('có disclaimer cuối message', () => {
      const msg = service.formatSignalMessage(mockEvent);
      expect(msg).toContain('không phải khuyến nghị');
    });
  });

  describe('sendSignalAlert', () => {
    it('không throw khi token không có — skip silently', async () => {
      const module = await makeService(undefined, undefined);
      const service = module.get(TelegramService);
      service.onModuleInit();

      // Không throw, không gọi bot
      await expect(service.sendSignalAlert(mockEvent)).resolves.toBeUndefined();
    });

    it('gọi bot.api.sendMessage khi configured', async () => {
      const module = await makeService('test-token', '-100123');
      const service = module.get(TelegramService);
      service.onModuleInit();

      // Mock bot.api.sendMessage
      const sendMessageMock = jest.fn().mockResolvedValue({});
      (service as any).bot = { api: { sendMessage: sendMessageMock } };

      await service.sendSignalAlert(mockEvent);

      expect(sendMessageMock).toHaveBeenCalledWith(
        '-100123',
        expect.stringContaining('NEAR'),
        expect.objectContaining({ parse_mode: 'HTML' }),
      );
    });

    it('không throw khi bot.api.sendMessage fails — retry rồi degrade gracefully', async () => {
      // backoff instant để test nhanh
      jest.spyOn(global, 'setTimeout').mockImplementation(((fn: () => void) => {
        fn();
        return 0 as unknown as NodeJS.Timeout;
      }) as typeof setTimeout);

      const module = await makeService('test-token', '-100123');
      const service = module.get(TelegramService);
      service.onModuleInit();

      const sendMessageMock = jest.fn().mockRejectedValue(new Error('Network error'));
      (service as any).bot = { api: { sendMessage: sendMessageMock } };

      await expect(service.sendSignalAlert(mockEvent)).resolves.toBeUndefined();
      // thử lại đủ 3 lần trước khi bỏ cuộc
      expect(sendMessageMock).toHaveBeenCalledTimes(3);

      jest.restoreAllMocks();
    });

    it('thành công ở lần retry thứ 2 — không throw, chỉ gửi 1 message', async () => {
      jest.spyOn(global, 'setTimeout').mockImplementation(((fn: () => void) => {
        fn();
        return 0 as unknown as NodeJS.Timeout;
      }) as typeof setTimeout);

      const module = await makeService('test-token', '-100123');
      const service = module.get(TelegramService);
      service.onModuleInit();

      const sendMessageMock = jest
        .fn()
        .mockRejectedValueOnce(new Error('503'))
        .mockResolvedValueOnce({});
      (service as any).bot = { api: { sendMessage: sendMessageMock } };

      await expect(service.sendSignalAlert(mockEvent)).resolves.toBeUndefined();
      expect(sendMessageMock).toHaveBeenCalledTimes(2);

      jest.restoreAllMocks();
    });
  });
});
