import { Test, TestingModule } from '@nestjs/testing';
import { OutcomeProcessor } from './outcome.processor';
import { PrismaService } from '../../prisma/prisma.service';
import { JOB_NAMES } from '@repo/contracts';

const makeCandle = (close: number) => ({ close });

const prismaMock = {
  signal: {
    findMany: jest.fn(),
    update: jest.fn(),
  },
  priceCandle: {
    findMany: jest.fn(),
  },
};

describe('OutcomeProcessor', () => {
  let processor: OutcomeProcessor;

  beforeEach(async () => {
    jest.clearAllMocks();
    prismaMock.signal.update.mockResolvedValue({});

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OutcomeProcessor,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();
    processor = module.get(OutcomeProcessor);
  });

  const makeJob = (name: string, date = '2024-01-01') => ({
    name,
    data: { runId: 'test-run', date: new Date(date).toISOString() },
  } as any);

  it('returns null when fewer than 2 coin candles', async () => {
    prismaMock.signal.findMany.mockResolvedValue([
      { id: 'sig-1', symbol: 'NEAR', firedAt: new Date('2024-01-01') },
    ]);
    prismaMock.priceCandle.findMany.mockImplementation(({ where }: any) => {
      if (where.symbol === 'BTC') return Promise.resolve([makeCandle(40000), makeCandle(42000)]);
      return Promise.resolve([makeCandle(1.0)]); // only 1 candle for NEAR
    });

    await processor.process(makeJob(JOB_NAMES.EVAL_OUTCOME));

    // When null returned → signal not updated (continues)
    expect(prismaMock.signal.update).not.toHaveBeenCalled();
  });

  it('returns null when fewer than 2 BTC candles', async () => {
    prismaMock.signal.findMany.mockResolvedValue([
      { id: 'sig-1', symbol: 'NEAR', firedAt: new Date('2024-01-01') },
    ]);
    prismaMock.priceCandle.findMany.mockImplementation(({ where }: any) => {
      if (where.symbol === 'BTC') return Promise.resolve([makeCandle(40000)]); // only 1 BTC candle
      return Promise.resolve([makeCandle(1.0), makeCandle(1.3)]);
    });

    await processor.process(makeJob(JOB_NAMES.EVAL_OUTCOME));

    expect(prismaMock.signal.update).not.toHaveBeenCalled();
  });

  it('computes coin−BTC return correctly', async () => {
    prismaMock.signal.findMany.mockResolvedValue([
      { id: 'sig-1', symbol: 'NEAR', firedAt: new Date('2024-01-01') },
    ]);
    // Coin: 1.0 → 1.5 = +50%
    // BTC: 40000 → 44000 = +10%
    // forward return = 0.50 - 0.10 = 0.40
    prismaMock.priceCandle.findMany.mockImplementation(({ where }: any) => {
      if (where.symbol === 'BTC') return Promise.resolve([makeCandle(40000), makeCandle(44000)]);
      return Promise.resolve([makeCandle(1.0), makeCandle(1.5)]);
    });

    await processor.process(makeJob(JOB_NAMES.EVAL_OUTCOME));

    expect(prismaMock.signal.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          forwardReturn: expect.closeTo(0.4, 5),
          outcome: 'hit', // 0.40 >= 0.30
        }),
      }),
    );
  });

  it('marks signal "hit" when coin−BTC return >= 0.30', async () => {
    prismaMock.signal.findMany.mockResolvedValue([
      { id: 'sig-hit', symbol: 'NEAR', firedAt: new Date('2024-01-01') },
    ]);
    // Coin: +50%, BTC: +10% → diff = +40% >= 30%
    prismaMock.priceCandle.findMany.mockImplementation(({ where }: any) => {
      if (where.symbol === 'BTC') return Promise.resolve([makeCandle(40000), makeCandle(44000)]);
      return Promise.resolve([makeCandle(1.0), makeCandle(1.5)]);
    });

    await processor.process(makeJob(JOB_NAMES.EVAL_OUTCOME));

    expect(prismaMock.signal.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ outcome: 'hit' }),
      }),
    );
  });

  it('marks signal "miss" when coin−BTC return < 0.30', async () => {
    prismaMock.signal.findMany.mockResolvedValue([
      { id: 'sig-miss', symbol: 'NEAR', firedAt: new Date('2024-01-01') },
    ]);
    // Coin: +5%, BTC: +5% → diff = 0% < 30%
    prismaMock.priceCandle.findMany.mockImplementation(({ where }: any) => {
      if (where.symbol === 'BTC') return Promise.resolve([makeCandle(40000), makeCandle(42000)]);
      return Promise.resolve([makeCandle(1.0), makeCandle(1.05)]);
    });

    await processor.process(makeJob(JOB_NAMES.EVAL_OUTCOME));

    expect(prismaMock.signal.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ outcome: 'miss' }),
      }),
    );
  });
});
