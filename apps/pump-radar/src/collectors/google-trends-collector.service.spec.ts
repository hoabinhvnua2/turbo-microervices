import { Test, TestingModule } from '@nestjs/testing';
import { GoogleTrendsCollectorService } from './google-trends-collector.service';
import { resetHttpState } from './http';

const mockExploreResponse = (token = 'tok123') =>
  `)]}'\n${JSON.stringify({
    widgets: [{ token, request: { keyword: 'SOL' } }],
  })}`;

const mockWidgetResponse = (values: number[]) =>
  `)]}'\n${JSON.stringify({
    default: {
      timelineData: values.map((v) => ({ value: [v] })),
    },
  })}`;

const r = (ok: boolean, status: number, body: string) =>
  ({
    ok,
    status,
    headers: { get: () => null },
    text: jest.fn().mockResolvedValue(body),
  }) as any;

describe('GoogleTrendsCollectorService', () => {
  let service: GoogleTrendsCollectorService;
  let fetchSpy: jest.SpyInstance;

  beforeEach(async () => {
    resetHttpState();
    const module: TestingModule = await Test.createTestingModule({
      providers: [GoogleTrendsCollectorService],
    }).compile();
    service = module.get(GoogleTrendsCollectorService);
    fetchSpy = jest.spyOn(globalThis, 'fetch');
    jest.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void) => {
      fn();
      return 0 as unknown as NodeJS.Timeout;
    }) as typeof setTimeout);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    resetHttpState();
  });

  describe('fetchTrendScore', () => {
    it('returns peak value from timeline data', async () => {
      fetchSpy
        .mockResolvedValueOnce(r(true, 200, mockExploreResponse()))
        .mockResolvedValueOnce(r(true, 200, mockWidgetResponse([40, 75, 60, 90, 55])));

      const score = await service.fetchTrendScore('SOL');
      expect(score).toBe(90); // max of [40, 75, 60, 90, 55]
    });

    it('returns null when explore API returns non-ok status', async () => {
      fetchSpy.mockResolvedValue(r(false, 429, ''));
      expect(await service.fetchTrendScore('BTC')).toBeNull();
    });

    it('returns null when no widget token in explore response', async () => {
      fetchSpy.mockResolvedValue(r(true, 200, `)]}'\n${JSON.stringify({ widgets: [] })}`));
      expect(await service.fetchTrendScore('BTC')).toBeNull();
    });

    it('returns null when widget API fails', async () => {
      fetchSpy
        .mockResolvedValueOnce(r(true, 200, mockExploreResponse()))
        .mockResolvedValueOnce(r(false, 429, ''));

      expect(await service.fetchTrendScore('SOL')).toBeNull();
    });

    it('returns null when timeline data is empty', async () => {
      fetchSpy
        .mockResolvedValueOnce(r(true, 200, mockExploreResponse()))
        .mockResolvedValueOnce(
          r(true, 200, `)]}'\n${JSON.stringify({ default: { timelineData: [] } })}`),
        );

      expect(await service.fetchTrendScore('SOL')).toBeNull();
    });

    it('returns null on network error (does not throw)', async () => {
      fetchSpy.mockRejectedValue(new Error('ECONNRESET'));
      expect(await service.fetchTrendScore('SOL')).toBeNull();
    });

    it('C3-2: lỗi parse (Google trả HTML) → log warn (không nuốt ở debug)', async () => {
      const warnSpy = jest.spyOn((service as any).logger, 'warn').mockImplementation(() => {});
      // explore trả 200 nhưng body là HTML chặn → JSON.parse ném SyntaxError
      fetchSpy.mockResolvedValueOnce(r(true, 200, '<html>blocked</html>'));

      const score = await service.fetchTrendScore('SOL');
      expect(score).toBeNull();
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('parse lỗi'));
    });
  });

  describe('fetchTrends', () => {
    it('returns map with scores for symbols that succeed', async () => {
      fetchSpy
        .mockResolvedValueOnce(r(true, 200, mockExploreResponse('t1')))
        .mockResolvedValueOnce(r(true, 200, mockWidgetResponse([80, 70])))
        .mockResolvedValueOnce(r(true, 200, mockExploreResponse('t2')))
        .mockResolvedValueOnce(r(true, 200, mockWidgetResponse([30, 40])));

      const result = await service.fetchTrends(['SOL', 'AVAX']);
      expect(result.get('SOL')).toBe(80);
      expect(result.get('AVAX')).toBe(40);
    });

    it('skips symbols where fetch fails (does not throw)', async () => {
      fetchSpy.mockRejectedValue(new Error('network'));

      const result = await service.fetchTrends(['SOL', 'AVAX']);
      expect(result.size).toBe(0);
    });

    it('returns uppercase symbol keys', async () => {
      fetchSpy
        .mockResolvedValueOnce(r(true, 200, mockExploreResponse()))
        .mockResolvedValueOnce(r(true, 200, mockWidgetResponse([55])));

      const result = await service.fetchTrends(['sol']);
      expect(result.has('SOL')).toBe(true);
    });
  });
});
