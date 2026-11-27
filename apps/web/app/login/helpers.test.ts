import { describe, it, expect } from 'vitest';
import { validateLogin, validateRegister, MIN_PASSWORD_LENGTH } from './helpers';

describe('validateLogin', () => {
  it('accepts a valid email + password and trims the email', () => {
    expect(validateLogin('  alice@example.com ', 'pw')).toEqual({
      value: { email: 'alice@example.com', password: 'pw' },
    });
  });

  it('rejects an invalid email', () => {
    expect(validateLogin('not-an-email', 'pw').error).toBeDefined();
  });

  it('rejects an empty password', () => {
    expect(validateLogin('alice@example.com', '').error).toBeDefined();
  });
});

describe('validateRegister', () => {
  it('accepts valid input and trims email + name', () => {
    expect(validateRegister(' alice@example.com ', ' Alice ', 'pw12345678')).toEqual({
      value: { email: 'alice@example.com', name: 'Alice', password: 'pw12345678' },
    });
  });

  it('rejects a name that is blank', () => {
    expect(validateRegister('alice@example.com', '   ', 'pw12345678').error).toBeDefined();
  });

  it(`rejects a password shorter than ${MIN_PASSWORD_LENGTH} chars`, () => {
    const short = 'a'.repeat(MIN_PASSWORD_LENGTH - 1);
    expect(validateRegister('alice@example.com', 'Alice', short).error).toBeDefined();
  });

  it('accepts a password exactly at the minimum length (boundary)', () => {
    const exact = 'a'.repeat(MIN_PASSWORD_LENGTH);
    expect(validateRegister('alice@example.com', 'Alice', exact).value).toBeDefined();
  });
});
