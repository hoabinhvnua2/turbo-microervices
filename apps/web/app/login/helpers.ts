import type { LoginInput, RegisterInput } from '@repo/contracts';

export type AuthMode = 'login' | 'register';

export interface ValidationResult<T> {
  value?: T;
  error?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD_LENGTH = 8;

/** Validate the login form fields. Mirrors the gateway LoginDto rules. */
export function validateLogin(email: string, password: string): ValidationResult<LoginInput> {
  const e = email.trim();
  if (!EMAIL_RE.test(e)) return { error: 'Enter a valid email address' };
  if (!password) return { error: 'Password is required' };
  return { value: { email: e, password } };
}

/** Validate the register form fields. Mirrors the gateway RegisterDto rules. */
export function validateRegister(
  email: string,
  name: string,
  password: string,
): ValidationResult<RegisterInput> {
  const e = email.trim();
  const n = name.trim();
  if (!EMAIL_RE.test(e)) return { error: 'Enter a valid email address' };
  if (!n) return { error: 'Name is required' };
  if (password.length < MIN_PASSWORD_LENGTH) {
    return { error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` };
  }
  return { value: { email: e, name: n, password } };
}
