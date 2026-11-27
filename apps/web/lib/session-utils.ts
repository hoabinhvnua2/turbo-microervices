import type { AuthUserDto } from '@repo/contracts';

/** Pure session helpers — no `next/headers` / `server-only`, so they are unit-testable. */

export const TOKEN_COOKIE = 'pr_token';
export const USER_COOKIE = 'pr_user';
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 days, matches JWT expiry

export function isValidAuthUser(value: unknown): value is AuthUserDto {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === 'string' &&
    typeof v.email === 'string' &&
    typeof v.name === 'string' &&
    (v.role === 'user' || v.role === 'admin')
  );
}

/** Parse the (non-httpOnly) user cookie back into a DTO, tolerating tampering. */
export function parseUserCookie(raw: string | undefined): AuthUserDto | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return isValidAuthUser(parsed)
      ? { id: parsed.id, email: parsed.email, name: parsed.name, role: parsed.role }
      : null;
  } catch {
    return null;
  }
}

export function serializeUser(user: AuthUserDto): string {
  return JSON.stringify({ id: user.id, email: user.email, name: user.name, role: user.role });
}
