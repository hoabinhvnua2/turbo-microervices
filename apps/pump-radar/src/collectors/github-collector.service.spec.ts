import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { GithubCollectorService, COIN_REPOS } from './github-collector.service';
import { resetHttpState } from './http';

const makeWeeks = (counts: number[]) =>
  counts.map((total, i) => ({ total, week: 1000000 + i * 604800 }));

const res = (ok: boolean, status: number, data: unknown) =>
  ({
    ok,
    status,
    headers: { get: () => null },
    text: jest.fn().mockResolvedValue(typeof data === 'string' ? data : JSON.stringify(data)),
  }) as any;

describe('GithubCollectorService', () => {
  let service: GithubCollectorService;
  let fetchSpy: jest.SpyInstance;

  beforeEach(async () => {
    resetHttpState();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GithubCollectorService,
        { provide: ConfigService, useValue: { get: jest.fn().mockReturnValue(undefined) } },
      ],
    }).compile();
    service = module.get(GithubCollectorService);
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

  describe('fetchCommitCount', () => {
    it('sums last 4 weeks of commit activity', async () => {
      const weeks52 = makeWeeks(Array(48).fill(5).concat([10, 20, 15, 25]));
      fetchSpy.mockResolvedValue(res(true, 200, weeks52));

      const count = await service.fetchCommitCount('solana-labs', 'solana');
      expect(count).toBe(10 + 20 + 15 + 25);
    });

    it('returns null when HTTP 404', async () => {
      fetchSpy.mockResolvedValue(res(false, 404, ''));
      expect(await service.fetchCommitCount('unknown', 'repo')).toBeNull();
    });

    it('returns null when GitHub returns 202 (computing stats, empty body)', async () => {
      fetchSpy.mockResolvedValue(res(true, 202, {}));
      expect(await service.fetchCommitCount('owner', 'repo')).toBeNull();
    });

    it('returns null on network error (does not throw)', async () => {
      fetchSpy.mockRejectedValue(new Error('ECONNREFUSED'));
      expect(await service.fetchCommitCount('owner', 'repo')).toBeNull();
    });

    it('returns null when response is empty array', async () => {
      fetchSpy.mockResolvedValue(res(true, 200, []));
      expect(await service.fetchCommitCount('owner', 'repo')).toBeNull();
    });

    it('uses Authorization header when GITHUB_TOKEN is set', async () => {
      const configMock = { get: jest.fn().mockReturnValue('ghp_mytoken') };
      const mod = await Test.createTestingModule({
        providers: [GithubCollectorService, { provide: ConfigService, useValue: configMock }],
      }).compile();
      const svc = mod.get(GithubCollectorService);
      fetchSpy.mockResolvedValue(res(true, 200, makeWeeks([1, 2, 3, 4])));

      await svc.fetchCommitCount('owner', 'repo');
      const callArgs = fetchSpy.mock.calls[0];
      const headers = callArgs[1]?.headers as Record<string, string>;
      expect(headers['Authorization']).toBe('Bearer ghp_mytoken');
    });
  });

  describe('fetchCommitCounts', () => {
    it('returns data for known symbols', async () => {
      fetchSpy.mockResolvedValue(res(true, 200, makeWeeks(Array(52).fill(10))));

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
      fetchSpy.mockResolvedValue(res(true, 200, makeWeeks(Array(52).fill(5))));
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
      for (const [, info] of Object.entries(COIN_REPOS)) {
        expect(info.owner).toBeTruthy();
        expect(info.repo).toBeTruthy();
      }
    });
  });
});
