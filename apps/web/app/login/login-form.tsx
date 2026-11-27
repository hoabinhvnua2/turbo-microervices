'use client';

import { useActionState, useState, type CSSProperties } from 'react';
import { loginAction, registerAction, type AuthFormState } from './actions';
import type { AuthMode } from './helpers';

const teal = '#00F0FF';
const red = '#F6465D';
const surface = '#161b27';
const border = '#1e2535';
const muted = '#6b7280';

const inputStyle: CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '10px 12px',
  marginBottom: 10,
  background: '#0d0f14',
  border: `1px solid ${border}`,
  borderRadius: 8,
  color: '#e2e8f0',
  fontSize: 14,
};

export function LoginForm() {
  const [mode, setMode] = useState<AuthMode>('login');
  const [loginState, loginDispatch, loginPending] = useActionState<AuthFormState, FormData>(
    loginAction,
    {},
  );
  const [registerState, registerDispatch, registerPending] = useActionState<
    AuthFormState,
    FormData
  >(registerAction, {});

  const isLogin = mode === 'login';
  const state = isLogin ? loginState : registerState;
  const action = isLogin ? loginDispatch : registerDispatch;
  const pending = isLogin ? loginPending : registerPending;

  return (
    <div style={{ maxWidth: 360, margin: '0 auto' }}>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <button type="button" onClick={() => setMode('login')} style={tabStyle(isLogin)}>
          Sign in
        </button>
        <button type="button" onClick={() => setMode('register')} style={tabStyle(!isLogin)}>
          Register
        </button>
      </div>

      <form
        action={action}
        style={{
          background: surface,
          border: `1px solid ${border}`,
          borderRadius: 12,
          padding: 20,
        }}
      >
        {!isLogin && (
          <input name="name" placeholder="Name" required aria-label="Name" style={inputStyle} />
        )}
        <input
          name="email"
          type="email"
          placeholder="Email"
          required
          aria-label="Email"
          style={inputStyle}
        />
        <input
          name="password"
          type="password"
          placeholder="Password"
          required
          aria-label="Password"
          minLength={isLogin ? undefined : 8}
          style={inputStyle}
        />

        {state.error && (
          <p role="alert" style={{ color: red, fontSize: 13, margin: '4px 0 10px' }}>
            {state.error}
          </p>
        )}

        <button
          type="submit"
          disabled={pending}
          style={{
            width: '100%',
            padding: '10px 12px',
            background: teal,
            color: '#02121a',
            border: 'none',
            borderRadius: 8,
            fontWeight: 700,
            fontSize: 14,
            cursor: pending ? 'default' : 'pointer',
            opacity: pending ? 0.6 : 1,
          }}
        >
          {pending ? 'Please wait…' : isLogin ? 'Sign in' : 'Create account'}
        </button>
      </form>
      <p style={{ color: muted, fontSize: 12, textAlign: 'center', marginTop: 12 }}>
        Your watchlist & alerts are private to your account.
      </p>
    </div>
  );
}

function tabStyle(active: boolean): CSSProperties {
  return {
    flex: 1,
    padding: '8px 0',
    background: active ? teal + '22' : 'transparent',
    color: active ? teal : muted,
    border: `1px solid ${active ? teal + '44' : border}`,
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
  };
}
