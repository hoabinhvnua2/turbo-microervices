import { describe, it, expect } from 'vitest';
import { formatDate, formatDateTime } from './format';

describe('formatDate', () => {
  it('format cố định UTC (không phụ thuộc TZ runtime)', () => {
    // 2026-11-03T23:30:00Z vẫn là Nov 3 ở UTC (ở TZ +7 sẽ là Nov 4 nếu không ép UTC)
    expect(formatDate('2026-11-03T23:30:00.000Z')).toBe('Nov 3, 2026');
  });

  it('nhận Date object', () => {
    expect(formatDate(new Date('2024-01-15T00:00:00.000Z'))).toBe('Jan 15, 2024');
  });

  it('input rỗng/không hợp lệ → "—"', () => {
    expect(formatDate(null)).toBe('—');
    expect(formatDate(undefined)).toBe('—');
    expect(formatDate('')).toBe('—');
    expect(formatDate('not-a-date')).toBe('—');
  });
});

describe('formatDateTime', () => {
  it('kèm giờ UTC', () => {
    expect(formatDateTime('2026-10-27T00:15:00.000Z')).toBe('Oct 27, 2026, 00:15 UTC');
  });

  it('input không hợp lệ → "—"', () => {
    expect(formatDateTime('nope')).toBe('—');
    expect(formatDateTime(null)).toBe('—');
  });
});
