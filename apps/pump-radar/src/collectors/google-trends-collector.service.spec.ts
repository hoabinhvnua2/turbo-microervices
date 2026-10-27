import { Test, TestingModule } from '@nestjs/testing';
import { GoogleTrendsCollectorService } from './google-trends-collector.service';

const EXPLORE_PREFIX = 'https://trends.google.com/trends/api/explore';
const WIDGET_PREFIX = 'https://trends.google.com/trends/api/widgetdata/multiline';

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

describe('GoogleTrendsCollectorService', () => {
  let service: GoogleTrendsCollectorService;
  let fetchSpy: jest.SpyInstance;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [GoogleTrendsCollectorService],
    }).compile();
    service = module.get(GoogleTrendsCollectorService);
    fetchSpy = jest.spyOn(globalThis, 'fetch');
    jest.spyOn(globalThis, 'setTimeout').mockImplementation((fn: any) => { fn(); return 0 as any; });
  });

  afterEach(() => jest.restoreAllMocks());

  describe('fetchTrendScore', () => {
    it('returns peak value from timeline data', async () => {
      fetchSpy
        .mockResolvedValueOnce({ ok: true, text: jest.fn().mockResolvedValue(mockExploreResponse()) } as any)
        .mockResolvedValueOnce({ ok: true, text: jest.fn().mockResolvedValue(mockWidgetResponse([40, 75, 60, 90, 55])) } as any);

      const score = await service.fetchTrendScore('SOL');
      expect(score).toBe(90); // max of [40, 75, 60, 90, 55]
    });

    it('returns null when explore API returns non-ok status', async () => {
      fetchSpy.mockResolvedValue({ ok: false, status: 429 } as any);
      expect(await service.fetchTrendScore('BTC')).toBeNull();
    });

    it('returns null when no widget token in explore response', async () => {
      fetchSpy.mockResolvedValue({
        ok: true,
        text: jest.fn().mockResolvedValue(`)]}'\n${JSON.stringify({ widgets: [] })}`),
      } as any);
      expect(await service.fetchTrendScore('BTC')).toBeNull();
    });

    it('returns null when widget API fails', async () => {
      fetchSpy
        .mockResolvedValueOnce({ ok: true, text: jest.fn().mockResolvedValue(mockExploreResponse()) } as any)
        .mockResolvedValueOnce({ ok: false, status: 429 } as any);

      expect(await service.fetchTrendScore('SOL')).toBeNull();
    });

    it('returns null when timeline data is empty', async () => {
      fetchSpy
        .mockResolvedValueOnce({ ok: true, text: jest.fn().mockResolvedValue(mockExploreResponse()) } as any)
        .mockResolvedValueOnce({
          ok: true,
          text: jest.fn().mockResolvedValue(`)]}'\n${JSON.stringify({ default: { timelineData: [] } })}`),
        } as any);

      expect(await service.fetchTrendScore('SOL')).toBeNull();
    });

    it('returns null on network error (does not throw)', async () => {
      fetchSpy.mockRejectedValue(new Error('ECONNRESET'));
      expect(await service.fetchTrendScore('SOL')).toBeNull();
    });
  });

  describe('fetchTrends', () => {
    it('returns map with scores for symbols that succeed', async () => {
      fetchSpy
        .mockResolvedValueOnce({ ok: true, text: jest.fn().mockResolvedValue(mockExploreResponse('t1')) } as any)
        .mockResolvedValueOnce({ ok: true, text: jest.fn().mockResolvedValue(mockWidgetResponse([80, 70])) } as any)
        .mockResolvedValueOnce({ ok: true, text: jest.fn().mockResolvedValue(mockExploreResponse('t2')) } as any)
        .mockResolvedValueOnce({ ok: true, text: jest.fn().mockResolvedValue(mockWidgetResponse([30, 40])) } as any);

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
        .mockResolvedValueOnce({ ok: true, text: jest.fn().mockResolvedValue(mockExploreResponse()) } as any)
        .mockResolvedValueOnce({ ok: true, text: jest.fn().mockResolvedValue(mockWidgetResponse([55])) } as any);

      const result = await service.fetchTrends(['sol']);
      expect(result.has('SOL')).toBe(true);
    });
  });
});
