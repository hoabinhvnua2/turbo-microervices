import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { GithubCollectorService, COIN_REPOS } from './github-collector.service';

const makeWeeks = (counts: number[]) =>
  counts.map((total, i) => ({ total, week: 1000000 + i * 604800 }));

describe('GithubCollectorService', () => {
  let service: GithubCollectorService;
  let fetchSpy: jest.SpyInstance;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GithubCollectorService,
        { provide: ConfigService, useValue: { get: jest.fn().mockReturnValue(undefined) } },
      ],
    }).compile();
    service = module.get(GithubCollectorService);
    fetchSpy = jest.spyOn(globalThis, 'fetch');
    jest.spyOn(globalThis, 'setTimeout').mockImplementation((fn: any) => { fn(); return 0 as any; });
  });

  afterEach(() => jest.restoreAllMocks());

  describe('fetchCommitCount', () => {
    it('sums last 4 weeks of commit activity', async () => {
      const weeks52 = makeWeeks(Array(48).fill(5).concat([10, 20, 15, 25]));
      fetchSpy.mockResolvedValue({
        ok: true,
        status: 200,
        json: jest.fn().mockResolvedValue(weeks52),
      } as any);

      const count = await service.fetchCommitCount('solana-labs', 'solana');
      expect(count).toBe(10 + 20 + 15 + 25);
    });

    it('returns null when HTTP 404', async () => {
      fetchSpy.mockResolvedValue({ ok: false, status: 404 } as any);
      expect(await service.fetchCommitCount('unknown', 'repo')).toBeNull();
    });

    it('returns null when GitHub returns 202 (computing stats)', async () => {
      fetchSpy.mockResolvedValue({ ok: false, status: 202 } as any);
      expect(await service.fetchCommitCount('owner', 'repo')).toBeNull();
    });

    it('returns null on network error (does not throw)', async () => {
      fetchSpy.mockRejectedValue(new Error('ECONNREFUSED'));
      expect(await service.fetchCommitCount('owner', 'repo')).toBeNull();
    });

    it('returns null when response is empty array', async () => {
      fetchSpy.mockResolvedValue({
        ok: true,
        status: 200,
        json: jest.fn().mockResolvedValue([]),
      } as any);
      expect(await service.fetchCommitCount('owner', 'repo')).toBeNull();
    });

    it('uses Authorization header when GITHUB_TOKEN is set', async () => {
      const configMock = { get: jest.fn().mockReturnValue('ghp_mytoken') };
      const mod = await Test.createTestingModule({
        providers: [
          GithubCollectorService,
          { provide: ConfigService, useValue: configMock },
        ],
      }).compile();
      const svc = mod.get(GithubCollectorService);
      fetchSpy.mockResolvedValue({
        ok: true,
        status: 200,
        json: jest.fn().mockResolvedValue(makeWeeks([1, 2, 3, 4])),
      } as any);

      await svc.fetchCommitCount('owner', 'repo');
      const callArgs = fetchSpy.mock.calls[0];
      const headers = callArgs[1]?.headers as Record<string, string>;
      expect(headers['Authorization']).toBe('Bearer ghp_mytoken');
    });
  });

  describe('fetchCommitCounts', () => {
    it('returns data for known symbols', async () => {
      fetchSpy.mockResolvedValue({
        ok: true,
        status: 200,
        json: jest.fn().mockResolvedValue(makeWeeks(Array(52).fill(10))),
      } as any);

      const result = await service.fetchCommitCounts(['SOL', 'AVAX']);
      expect(result.has('SOL')).toBe(true);
      expect(result.has('AVAX')).toBe(true);
      expect(result.get('SOL')).toBe(40); // last 4 weeks × 10
    });

    it('skips symbols with no known repo', async () => {
      const result = await service.fetchCommitCounts(['DOGE', 'SHIB', 'PEPE']);
      expect(result.size).toBe(0);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('normalises symbol to uppercase before lookup', async () => {
      fetchSpy.mockResolvedValue({
        ok: true,
        status: 200,
        json: jest.fn().mockResolvedValue(makeWeeks(Array(52).fill(5))),
      } as any);
      const result = await service.fetchCommitCounts(['sol']);
      expect(result.has('SOL')).toBe(true);
    });
  });

  describe('COIN_REPOS static map', () => {
    it('contains well-known L1 chains', () => {
      expect(COIN_REPOS['SOL']).toBeDefined();
      expect(COIN_REPOS['ADA']).toBeDefined();
      expect(COIN_REPOS['AVAX']).toBeDefined();
      expect(COIN_REPOS['NEAR']).toBeDefined();
    });

    it('all entries have owner and repo', () => {
      for (const [sym, info] of Object.entries(COIN_REPOS)) {
        expect(info.owner).toBeTruthy();
        expect(info.repo).toBeTruthy();
      }
    });
  });
});
