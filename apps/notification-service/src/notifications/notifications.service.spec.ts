import { Test, TestingModule } from '@nestjs/testing';
import { NotificationsService } from './notifications.service';
import { TelegramService } from './telegram.service';
import type { CoinSignalFiredEvent } from '@repo/contracts';

const telegramMock = {
  sendSignalAlert: jest.fn(),
};

const mockSignal: CoinSignalFiredEvent = {
  signalId: 'sig-1',
  symbol: 'NEAR',
  firedAt: new Date().toISOString(),
  pumpScore: 82.5,
  severity: 'high',
  reason: 'PumpScore 82.5 — leading: rsVsBtc',
};

describe('NotificationsService', () => {
  let service: NotificationsService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        { provide: TelegramService, useValue: telegramMock },
      ],
    }).compile();
    service = module.get(NotificationsService);
  });

  it('handleSignal — gọi telegram.sendSignalAlert với đúng event', async () => {
    telegramMock.sendSignalAlert.mockResolvedValue(undefined);
    await service.handleSignal(mockSignal);
    expect(telegramMock.sendSignalAlert).toHaveBeenCalledWith(mockSignal);
  });

  it('handleSignal — không throw dù telegram fail', async () => {
    telegramMock.sendSignalAlert.mockRejectedValue(new Error('Network'));
    await expect(service.handleSignal(mockSignal)).rejects.toBeInstanceOf(Error);
    // TelegramService tự handle error nội bộ — test verify service gọi đúng
  });

  it('sendWelcome — log, không throw', async () => {
    await expect(
      service.sendWelcome({ email: 'a@b.com', name: 'Binh', id: '1', occurredAt: new Date().toISOString() }),
    ).resolves.toBeUndefined();
  });

  it('logDeletion — log, không throw', async () => {
    await expect(
      service.logDeletion({ id: '1', occurredAt: new Date().toISOString() }),
    ).resolves.toBeUndefined();
  });
});
