// Stub for the `server-only` guard package so modules that import it (e.g. lib/api.ts)
// can be unit-tested under vitest/jsdom. In production the real package enforces
// server-component-only usage; in tests we no-op it.
export {};
