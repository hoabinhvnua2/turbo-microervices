import { Test, TestingModule } from '@nestjs/testing';
import { OutcomeProcessor } from './outcome.processor';
import { PrismaService } from '../../prisma/prisma.service';
import { JOB_NAMES } from '@repo/contracts';
import { startOfUtcDay, addUtcDays } from '../pipeline.util';

// Candle giờ MANG openTime (UTC-day) — bắt buộc để test alignment đúng (P0-3).
const candle = (dayIso: string, close: number) => ({ openTime: new Date(dayIso), close });

const prismaMock = {
  signal: {
    findMany: jest.fn(),
    updateMany: jest.fn(),
  },
  priceCandle: {
    findMany: jest.fn(),
  },
};

describe('OutcomeProcessor', () => {
  let processor: OutcomeProcessor;

  beforeEach(async () => {
    jest.clearAllMocks();
    prismaMock.signal.updateMany.mockResolvedValue({ count: 1 });

    const module: TestingModule = await Test.createTestingModule({
      providers: [OutcomeProcessor, { provide: PrismaService, useValue: prismaMock }],
    }).compile();
    processor = module.get(OutcomeProcessor);
  });

  const makeJob = (name: string, date = '2026-01-01T00:00:00.000Z') =>
    ({ name, data: { runId: 'test-run', date: new Date(date).toISOString() } }) as any;

  const openSignal = (symbol: string, firedAt: string, id = 'sig-1') => [
    { id, symbol, firedAt: new Date(firedAt) },
  ];

  it('ignores jobs that are not EVAL_OUTCOME', async () => {
    await processor.process(makeJob('some.other.job'));
    expect(prismaMock.signal.findMany).not.toHaveBeenCalled();
  });

  it('returns null (no update) when fewer than 2 aligned days', async () => {
    prismaMock.signal.findMany.mockResolvedValue(openSignal('NEAR', '2026-01-01T00:00:00Z'));
    prismaMock.priceCandle.findMany.mockImplementation(({ where }: any) => {
      if (where.symbol === 'BTC')
        return Promise.resolve([candle('2026-01-01', 40000), candle('2026-01-15', 42000)]);
      return Promise.resolve([candle('2026-01-01', 1.0)]); // only 1 coin candle
    });

    await processor.process(makeJob(JOB_NAMES.EVAL_OUTCOME));
    expect(prismaMock.signal.updateMany).not.toHaveBeenCalled();
  });

  it('computes coin−BTC return correctly on aligned days', async () => {
    prismaMock.signal.findMany.mockResolvedValue(openSignal('NEAR', '2026-01-01T00:00:00Z'));
    // Coin 1.0 → 1.5 (+50%), BTC 40000 → 44000 (+10%) → diff = +40%
    prismaMock.priceCandle.findMany.mockImplementation(({ where }: any) => {
      if (where.symbol === 'BTC')
        return Promise.resolve([candle('2026-01-01', 40000), candle('2026-01-15', 44000)]);
      return Promise.resolve([candle('2026-01-01', 1.0), candle('2026-01-15', 1.5)]);
    });

    await processor.process(makeJob(JOB_NAMES.EVAL_OUTCOME));

    expect(prismaMock.signal.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ forwardReturn: expect.closeTo(0.4, 5), outcome: 'hit' }),
      }),
    );
  });

  it('REGRESSION P0-3: baseline uses day D0 (candle at firedAt day is included)', async () => {
    // firedAt có giờ 00:15 — candle D0 openTime 00:00 phải vẫn được tính làm baseline.
    prismaMock.signal.findMany.mockResolvedValue(openSignal('NEAR', '2026-01-01T00:15:00Z'));
    prismaMock.priceCandle.findMany.mockImplementation(({ where }: any) => {
      if (where.symbol === 'BTC')
        return Promise.resolve([candle('2026-01-01', 100), candle('2026-01-15', 100)]); // BTC flat
      // Nếu D0 bị loại, baseline sẽ là 2.0 → return = 0 (miss). Đúng phải lấy 1.0 → +100% (hit).
      return Promise.resolve([
        candle('2026-01-01', 1.0),
        candle('2026-01-02', 2.0),
        candle('2026-01-15', 2.0),
      ]);
    });

    await processor.process(makeJob(JOB_NAMES.EVAL_OUTCOME));

    expect(prismaMock.signal.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ forwardReturn: expect.closeTo(1.0, 5), outcome: 'hit' }),
      }),
    );
    // Query phải dùng gte = startOfUtcDay(firedAt), KHÔNG phải firedAt (loại D0).
    const coinCall = prismaMock.priceCandle.findMany.mock.calls.find(
      (c: any) => c[0].where.symbol === 'NEAR',
    );
    expect(coinCall[0].where.openTime.gte.getTime()).toBe(
      startOfUtcDay(new Date('2026-01-01T00:15:00Z')).getTime(),
    );
  });

  it('REGRESSION P0-3: window is fixed [D0, D0+14d], not dependent on now', async () => {
    prismaMock.signal.findMany.mockResolvedValue(openSignal('NEAR', '2026-01-01T00:00:00Z'));
    prismaMock.priceCandle.findMany.mockResolvedValue([]); // không quan trọng kết quả

    await processor.process(makeJob(JOB_NAMES.EVAL_OUTCOME));

    const coinCall = prismaMock.priceCandle.findMany.mock.calls.find(
      (c: any) => c[0].where.symbol === 'NEAR',
    );
    const start = startOfUtcDay(new Date('2026-01-01T00:00:00Z'));
    expect(coinCall[0].where.openTime.gte.getTime()).toBe(start.getTime());
    expect(coinCall[0].where.openTime.lte.getTime()).toBe(addUtcDays(start, 14).getTime());
  });

  it('REGRESSION P0-3: ignores coin days that have no matching BTC day (no phase shift)', async () => {
    prismaMock.signal.findMany.mockResolvedValue(openSignal('NEAR', '2026-01-01T00:00:00Z'));
    prismaMock.priceCandle.findMany.mockImplementation(({ where }: any) => {
      if (where.symbol === 'BTC')
        // BTC thiếu ngày 2026-01-02 (chỉ có 01 và 15)
        return Promise.resolve([candle('2026-01-01', 100), candle('2026-01-15', 110)]);
      // Coin có thêm ngày 01-02 (giá rác 9.9) — phải bị loại vì BTC không có ngày đó
      return Promise.resolve([
        candle('2026-01-01', 1.0),
        candle('2026-01-02', 9.9),
        candle('2026-01-15', 1.2),
      ]);
    });

    await processor.process(makeJob(JOB_NAMES.EVAL_OUTCOME));

    // coin 1.0→1.2 = +20%, BTC 100→110 = +10% → diff = +10% (miss). Nếu dùng nhầm 9.9 sẽ sai hoàn toàn.
    expect(prismaMock.signal.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ forwardReturn: expect.closeTo(0.1, 5), outcome: 'miss' }),
      }),
    );
  });

  it('marks "miss" when coin−BTC return < 0.30', async () => {
    prismaMock.signal.findMany.mockResolvedValue(
      openSignal('NEAR', '2026-01-01T00:00:00Z', 'sig-miss'),
    );
    prismaMock.priceCandle.findMany.mockImplementation(({ where }: any) => {
      if (where.symbol === 'BTC')
        return Promise.resolve([candle('2026-01-01', 40000), candle('2026-01-15', 42000)]);
      return Promise.resolve([candle('2026-01-01', 1.0), candle('2026-01-15', 1.05)]);
    });

    await processor.process(makeJob(JOB_NAMES.EVAL_OUTCOME));

    expect(prismaMock.signal.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ outcome: 'miss' }) }),
    );
  });

  it('selects only open signals matured by horizon (firedAt <= now - 14d)', async () => {
    prismaMock.signal.findMany.mockResolvedValue([]);
    await processor.process(makeJob(JOB_NAMES.EVAL_OUTCOME));
    const where = prismaMock.signal.findMany.mock.calls[0][0].where;
    expect(where.status).toBe('open');
    expect(where.firedAt.lte).toBeInstanceOf(Date);
    // Cửa sổ due ≈ now - 14 ngày
    const ms = Date.now() - where.firedAt.lte.getTime();
    expect(ms).toBeGreaterThanOrEqual(14 * 24 * 60 * 60 * 1000 - 5000);
  });
});
