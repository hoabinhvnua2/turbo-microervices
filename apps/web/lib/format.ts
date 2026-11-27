/**
 * Date/time formatting cố định timeZone UTC — tránh hydration mismatch (server TZ ≠
 * browser TZ) và cho output ổn định/testable. Dùng chung thay cho `toLocaleDateString()`
 * không tham số (phụ thuộc locale/TZ runtime).
 */

/** "Nov 3, 2026" (UTC). Trả '—' nếu input rỗng/không hợp lệ. */
export function formatDate(input: string | number | Date | null | undefined): string {
  if (input === null || input === undefined || input === '') return '—';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

/** "Nov 3, 2026, 00:15 UTC" (UTC). Trả '—' nếu input rỗng/không hợp lệ. */
export function formatDateTime(input: string | number | Date | null | undefined): string {
  if (input === null || input === undefined || input === '') return '—';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return '—';
  const date = d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const time = d.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  });
  return `${date}, ${time} UTC`;
}
