import { Test, TestingModule } from '@nestjs/testing';
import { DataQualityService } from './data-quality.service';
import { PrismaService } from '../prisma/prisma.service';

const FROM = new Date('2024-04-01T00:00:00.000Z');
const TO = new Date('2024-04-03T00:00:00.000Z');

const makeFeature = (id: string, symbol: string, value: number, date = FROM) => ({
  id,
  symbol,
  name: 'rsVsBtc',
  value,
  eventDate: date,
});

const prismaMock = {
  feature: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    count: jest.fn(),
    update: jest.fn(),
  },
};

describe('DataQualityService', () => {
  let service: DataQualityService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [DataQualityService, { provide: PrismaService, useValue: prismaMock }],
    }).compile();
    service = module.get(DataQualityService);
  });

  // ─── getDataGapReport ──────────────────────────────────────────────────────

  describe('getDataGapReport', () => {
    it('marks days with 0 features as gap', async () => {
      prismaMock.feature.count.mockResolvedValue(0);
      const result = await service.getDataGapReport(FROM, FROM);
      expect(result).toHaveLength(1);
      expect(result[0].isGap).toBe(true);
      expect(result[0].date).toBe('2024-04-01');
    });

    it('marks days with ≥ 60 features as healthy', async () => {
      prismaMock.feature.count.mockResolvedValue(300);
      const result = await service.getDataGapReport(FROM, FROM);
      expect(result[0].isGap).toBe(false);
    });

    it('returns one entry per day in range', async () => {
      prismaMock.feature.count.mockResolvedValue(100);
      const result = await service.getDataGapReport(FROM, TO);
      expect(result).toHaveLength(3); // Apr 1, Apr 2, Apr 3
    });

    it('returns correct date strings', async () => {
      prismaMock.feature.count.mockResolvedValue(200);
      const result = await service.getDataGapReport(FROM, TO);
      expect(result.map((r) => r.date)).toEqual(['2024-04-01', '2024-04-02', '2024-04-03']);
    });

    it('handles single-day range', async () => {
      prismaMock.feature.count.mockResolvedValue(50);
      const result = await service.getDataGapReport(FROM, FROM);
      expect(result).toHaveLength(1);
      expect(result[0].featureCount).toBe(50);
    });
  });

  // ─── detectOutliers ────────────────────────────────────────────────────────

  describe('detectOutliers', () => {
    it('returns empty array when fewer than 2 rows', async () => {
      prismaMock.feature.findMany.mockResolvedValue([makeFeature('f1', 'BTC', 0.5)]);
      expect(await service.detectOutliers('rsVsBtc')).toEqual([]);
    });

    it('returns empty array when std=0 (all values identical)', async () => {
      prismaMock.feature.findMany.mockResolvedValue([
        makeFeature('f1', 'BTC', 0.5),
        makeFeature('f2', 'ETH', 0.5),
        makeFeature('f3', 'SOL', 0.5),
      ]);
      expect(await service.detectOutliers('rsVsBtc')).toEqual([]);
    });

    it('detects outlier with |z| > 3', async () => {
      // Mean ≈ 0, std ≈ 1 → value 10 is z=10
      const rows = [
        ...Array.from({ length: 30 }, (_, i) => makeFeature(`f${i}`, `C${i}`, i < 15 ? -0.1 : 0.1)),
        makeFeature('outlier', 'MOON', 100), // extreme outlier
      ];
      prismaMock.feature.findMany.mockResolvedValue(rows);
      const result = await service.detectOutliers('rsVsBtc');
      expect(result.some((r) => r.symbol === 'MOON')).toBe(true);
      const moon = result.find((r) => r.symbol === 'MOON')!;
      expect(moon.zScore).toBeGreaterThan(3);
    });

    it('returns zScore and date for each outlier', async () => {
      const rows = [
        ...Array.from({ length: 20 }, (_, i) => makeFeature(`f${i}`, `C${i}`, 0.0)),
        makeFeature('out', 'BIG', 999),
      ];
      prismaMock.feature.findMany.mockResolvedValue(rows);
      const result = await service.detectOutliers('rsVsBtc');
      const outlier = result.find((r) => r.symbol === 'BIG')!;
      expect(outlier).toBeDefined();
      expect(typeof outlier.zScore).toBe('number');
      expect(typeof outlier.date).toBe('string');
    });

    it('robust: một outlier cực trị KHÔNG tự che (median/MAD, không bị kéo như mean/std)', async () => {
      // 10 giá trị quanh 1.0 + 1 outlier 1000. Với mean/std, std bị outlier thổi phồng
      // → z của chính nó ~3.0 (sát ngưỡng, dễ lọt); median/MAD cho z rất lớn → chắc chắn bắt.
      const rows = [
        ...Array.from({ length: 10 }, (_, i) =>
          makeFeature(`f${i}`, `C${i}`, 1.0 + (i % 2 === 0 ? 0.01 : -0.01)),
        ),
        makeFeature('ext', 'EXTREME', 1000),
      ];
      prismaMock.feature.findMany.mockResolvedValue(rows);
      const result = await service.detectOutliers('rsVsBtc');
      const ext = result.find((r) => r.symbol === 'EXTREME')!;
      expect(ext).toBeDefined();
      expect(Math.abs(ext.zScore)).toBeGreaterThan(100); // robust z khổng lồ
      // các giá trị bình thường quanh median không bị gắn cờ
      expect(result.every((r) => r.symbol === 'EXTREME')).toBe(true);
    });

    it('MAD=0 (đa số trùng) vẫn bắt được 1 giá trị cực trị nhờ fallback mean-AD', async () => {
      const rows = [
        ...Array.from({ length: 30 }, (_, i) => makeFeature(`z${i}`, `C${i}`, 0.0)),
        makeFeature('solo', 'SOLO', 50),
      ];
      prismaMock.feature.findMany.mockResolvedValue(rows);
      const result = await service.detectOutliers('rsVsBtc');
      expect(result.some((r) => r.symbol === 'SOLO')).toBe(true);
    });
  });

  // ─── clampOutlier ─────────────────────────────────────────────────────────

  describe('clampOutlier', () => {
    it('returns unchanged value when fewer than 2 peers', async () => {
      prismaMock.feature.findUnique.mockResolvedValue(makeFeature('f1', 'BTC', 5.0));
      prismaMock.feature.findMany.mockResolvedValue([]);
      const result = await service.clampOutlier('f1', 'rsVsBtc');
      expect(result.newValue).toBe(5.0);
      expect(prismaMock.feature.update).not.toHaveBeenCalled();
    });

    it('clamps high outlier to mean + 3σ', async () => {
      // peers mean=0, std=1 → upper bound = 3
      const peers = Array.from({ length: 30 }, (_, i) => ({ value: i % 2 === 0 ? -0.5 : 0.5 }));
      prismaMock.feature.findUnique.mockResolvedValue(makeFeature('out', 'MOON', 100));
      prismaMock.feature.findMany.mockResolvedValue(peers);

      const result = await service.clampOutlier('out', 'rsVsBtc');
      expect(result.oldValue).toBe(100);
      expect(result.newValue).toBeLessThan(100);
      expect(prismaMock.feature.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'out' } }),
      );
    });

    it('does not update when value is already within bounds', async () => {
      const peers = Array.from({ length: 30 }, () => ({ value: 0.5 }));
      // value = 0.5 = mean, so no clamping needed
      prismaMock.feature.findUnique.mockResolvedValue(makeFeature('f1', 'BTC', 0.5));
      prismaMock.feature.findMany.mockResolvedValue(peers);

      const result = await service.clampOutlier('f1', 'rsVsBtc');
      expect(result.newValue).toBeCloseTo(result.oldValue, 5);
      expect(prismaMock.feature.update).not.toHaveBeenCalled();
    });

    it('throws when feature not found', async () => {
      prismaMock.feature.findUnique.mockResolvedValue(null);
      await expect(service.clampOutlier('missing', 'rsVsBtc')).rejects.toThrow();
    });
  });
});
