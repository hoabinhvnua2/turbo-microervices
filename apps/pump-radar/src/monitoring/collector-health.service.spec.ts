import { Test, TestingModule } from '@nestjs/testing';
import { CollectorHealthService } from './collector-health.service';
import { PrismaService } from '../prisma/prisma.service';

const DATE = new Date('2024-04-01T00:00:00.000Z');
const SYMBOLS = ['BTC', 'ETH', 'SOL', 'NEAR', 'AVAX'];

const prismaMock = {
  feature: {
    findMany: jest.fn(),
    count: jest.fn(),
  },
};

describe('CollectorHealthService', () => {
  let service: CollectorHealthService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CollectorHealthService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();
    service = module.get(CollectorHealthService);
  });

  // ─── checkCoverage ─────────────────────────────────────────────────────────

  describe('checkCoverage', () => {
    it('is healthy when all symbols covered', async () => {
      prismaMock.feature.findMany.mockResolvedValue(
        SYMBOLS.map((symbol) => ({ symbol })),
      );
      const report = await service.checkCoverage(DATE, SYMBOLS);
      expect(report.isHealthy).toBe(true);
      expect(report.foundSymbols).toBe(5);
      expect(report.coveragePct).toBeCloseTo(1.0, 5);
      expect(report.gapSymbols).toEqual([]);
    });

    it('is unhealthy when coverage < 80%', async () => {
      // Only 3 of 5 covered = 60%
      prismaMock.feature.findMany.mockResolvedValue([
        { symbol: 'BTC' }, { symbol: 'ETH' }, { symbol: 'SOL' },
      ]);
      const report = await service.checkCoverage(DATE, SYMBOLS);
      expect(report.isHealthy).toBe(false);
      expect(report.foundSymbols).toBe(3);
      expect(report.gapSymbols).toEqual(expect.arrayContaining(['NEAR', 'AVAX']));
    });

    it('is healthy at exactly 80% coverage', async () => {
      // 4 of 5 = 80%
      prismaMock.feature.findMany.mockResolvedValue([
        { symbol: 'BTC' }, { symbol: 'ETH' }, { symbol: 'SOL' }, { symbol: 'NEAR' },
      ]);
      const report = await service.checkCoverage(DATE, SYMBOLS);
      expect(report.coveragePct).toBeCloseTo(0.8, 5);
      expect(report.isHealthy).toBe(true);
    });

    it('returns correct date string (YYYY-MM-DD)', async () => {
      prismaMock.feature.findMany.mockResolvedValue([]);
      const report = await service.checkCoverage(DATE, SYMBOLS);
      expect(report.date).toBe('2024-04-01');
    });

    it('reports correct gapSymbols', async () => {
      prismaMock.feature.findMany.mockResolvedValue([
        { symbol: 'BTC' }, { symbol: 'ETH' },
      ]);
      const report = await service.checkCoverage(DATE, SYMBOLS);
      expect(report.gapSymbols).toEqual(
        expect.arrayContaining(['SOL', 'NEAR', 'AVAX']),
      );
      expect(report.gapSymbols).not.toContain('BTC');
      expect(report.gapSymbols).not.toContain('ETH');
    });

    it('is healthy when expected list is empty', async () => {
      prismaMock.feature.findMany.mockResolvedValue([]);
      const report = await service.checkCoverage(DATE, []);
      expect(report.isHealthy).toBe(true);
      expect(report.coveragePct).toBe(1);
    });

    it('queries feature table with correct date range', async () => {
      prismaMock.feature.findMany.mockResolvedValue([]);
      await service.checkCoverage(new Date('2024-06-15T12:00:00Z'), SYMBOLS);
      const call = prismaMock.feature.findMany.mock.calls[0][0];
      expect(call.where.eventDate.gte.toISOString()).toBe('2024-06-15T00:00:00.000Z');
      expect(call.where.eventDate.lt.toISOString()).toBe('2024-06-16T00:00:00.000Z');
    });
  });

  // ─── getRecentHealth ───────────────────────────────────────────────────────

  describe('getRecentHealth', () => {
    it('returns N reports for the last N days', async () => {
      prismaMock.feature.count.mockResolvedValue(50);
      prismaMock.feature.findMany.mockResolvedValue(
        Array.from({ length: 50 }, (_, i) => ({ symbol: `COIN${i}` })),
      );
      const result = await service.getRecentHealth(3, 60);
      expect(result).toHaveLength(3);
    });

    it('marks day as unhealthy when count=0 (no ingest ran)', async () => {
      prismaMock.feature.count.mockResolvedValue(0);
      const result = await service.getRecentHealth(1, 60);
      expect(result[0].isHealthy).toBe(false);
      expect(result[0].foundSymbols).toBe(0);
    });

    it('computes coveragePct correctly', async () => {
      prismaMock.feature.count.mockResolvedValue(30);
      prismaMock.feature.findMany.mockResolvedValue(
        Array.from({ length: 48 }, (_, i) => ({ symbol: `COIN${i}` })),
      );
      const result = await service.getRecentHealth(1, 60);
      expect(result[0].coveragePct).toBeCloseTo(48 / 60, 3);
    });
  });
});
