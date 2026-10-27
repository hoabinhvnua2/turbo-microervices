import { Test, TestingModule } from '@nestjs/testing';
import { DefiLlamaCollectorService } from './defillama-collector.service';

describe('DefiLlamaCollectorService', () => {
  let service: DefiLlamaCollectorService;
  let fetchSpy: jest.SpyInstance;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [DefiLlamaCollectorService],
    }).compile();
    service = module.get(DefiLlamaCollectorService);
    fetchSpy = jest.spyOn(globalThis, 'fetch');
  });

  afterEach(() => jest.restoreAllMocks());

  const makeProtocol = (symbol: string, change_7d: number | null, tvl = 1e9) => ({
    symbol,
    change_7d,
    tvl,
  });

  it('returns map with decimal tvlChange for known DeFi protocols', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue([
        makeProtocol('AAVE', 5.3),
        makeProtocol('UNI', -2.1),
      ]),
    } as any);

    const result = await service.fetchTvlChanges();

    expect(result.get('AAVE')).toBeCloseTo(0.053);
    expect(result.get('UNI')).toBeCloseTo(-0.021);
  });

  it('converts symbol to uppercase', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue([makeProtocol('curve', 3.0)]),
    } as any);

    const result = await service.fetchTvlChanges();
    expect(result.has('CURVE')).toBe(true);
    expect(result.has('curve')).toBe(false);
  });

  it('skips protocols with null or missing change_7d', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue([
        makeProtocol('AAVE', null),
        { symbol: 'UNI' }, // no change_7d
        makeProtocol('CRV', 1.5),
      ]),
    } as any);

    const result = await service.fetchTvlChanges();
    expect(result.has('AAVE')).toBe(false);
    expect(result.has('UNI')).toBe(false);
    expect(result.has('CRV')).toBe(true);
  });

  it('returns empty map when API returns HTTP error', async () => {
    fetchSpy.mockResolvedValue({ ok: false, status: 503 } as any);

    const result = await service.fetchTvlChanges();
    expect(result.size).toBe(0);
  });

  it('returns empty map on network error (does not throw)', async () => {
    fetchSpy.mockRejectedValue(new Error('network timeout'));

    const result = await service.fetchTvlChanges();
    expect(result.size).toBe(0);
  });

  it('skips protocols with no symbol', async () => {
    fetchSpy.mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue([
        { change_7d: 5.0 }, // no symbol
        makeProtocol('LINK', 2.0),
      ]),
    } as any);

    const result = await service.fetchTvlChanges();
    expect(result.size).toBe(1);
    expect(result.has('LINK')).toBe(true);
  });
});
