import {
  startOfUtcDay,
  addUtcDays,
  OUTCOME_HORIZON_DAYS,
  OUTCOME_HORIZON_MS,
} from './pipeline.util';

describe('pipeline.util', () => {
  describe('startOfUtcDay', () => {
    it('truncates a mid-day timestamp to UTC midnight', () => {
      const d = startOfUtcDay(new Date('2026-10-28T13:45:03.123Z'));
      expect(d.toISOString()).toBe('2026-10-28T00:00:00.000Z');
      expect(d.getUTCHours()).toBe(0);
      expect(d.getUTCMinutes()).toBe(0);
    });

    it('is idempotent (already-midnight stays the same)', () => {
      const mid = new Date('2026-10-28T00:00:00.000Z');
      expect(startOfUtcDay(mid).getTime()).toBe(mid.getTime());
    });

    it('does not mutate the input', () => {
      const input = new Date('2026-10-28T13:45:03.123Z');
      const before = input.getTime();
      startOfUtcDay(input);
      expect(input.getTime()).toBe(before);
    });

    it('two different times on the same UTC day map to the same instant', () => {
      const a = startOfUtcDay(new Date('2026-10-28T00:15:03.000Z'));
      const b = startOfUtcDay(new Date('2026-10-28T23:59:59.000Z'));
      expect(a.getTime()).toBe(b.getTime());
    });
  });

  describe('addUtcDays', () => {
    it('adds exactly N*24h', () => {
      const start = new Date('2026-10-28T00:00:00.000Z');
      expect(addUtcDays(start, OUTCOME_HORIZON_DAYS).toISOString()).toBe(
        '2026-11-11T00:00:00.000Z',
      );
    });
  });

  it('horizon constants are consistent', () => {
    expect(OUTCOME_HORIZON_DAYS).toBe(14);
    expect(OUTCOME_HORIZON_MS).toBe(14 * 24 * 60 * 60 * 1000);
  });
});
