import { describe, it, expect } from 'vitest';
import { parseUserCookie, serializeUser, isValidAuthUser } from './session-utils';

const user = { id: 'u1', email: 'a@b.com', name: 'Alice', role: 'user' as const };

describe('parseUserCookie', () => {
  it('round-trips a serialized user', () => {
    expect(parseUserCookie(serializeUser(user))).toEqual(user);
  });

  it('returns null for undefined / empty input', () => {
    expect(parseUserCookie(undefined)).toBeNull();
    expect(parseUserCookie('')).toBeNull();
  });

  it('returns null for malformed JSON', () => {
    expect(parseUserCookie('{not json')).toBeNull();
  });

  it('returns null when required fields are missing (tampered cookie)', () => {
    expect(parseUserCookie(JSON.stringify({ id: 'u1', email: 'a@b.com', name: 'A' }))).toBeNull();
    expect(
      parseUserCookie(JSON.stringify({ id: 1, email: 'a@b.com', name: 'A', role: 'user' })),
    ).toBeNull();
  });

  it('returns null for an invalid role value', () => {
    expect(parseUserCookie(JSON.stringify({ ...user, role: 'superadmin' }))).toBeNull();
  });

  it('preserves the admin role', () => {
    const admin = { ...user, role: 'admin' as const };
    expect(parseUserCookie(serializeUser(admin))).toEqual(admin);
  });

  it('strips any extra fields, keeping only id/email/name/role', () => {
    const raw = JSON.stringify({ ...user, token: 'x', isSuperuser: true });
    expect(parseUserCookie(raw)).toEqual(user);
  });
});

describe('isValidAuthUser', () => {
  it('rejects non-objects', () => {
    expect(isValidAuthUser(null)).toBe(false);
    expect(isValidAuthUser('x')).toBe(false);
  });
  it('accepts a well-formed user', () => {
    expect(isValidAuthUser(user)).toBe(true);
  });
});
