import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// The real actions pull in server-only modules (lib/api, lib/session, next/*);
// stub them so the client component can render under jsdom.
vi.mock('./actions', () => ({
  loginAction: vi.fn(async () => ({})),
  registerAction: vi.fn(async () => ({})),
  logoutAction: vi.fn(async () => {}),
}));

import { LoginForm } from './login-form';

describe('LoginForm', () => {
  it('defaults to sign-in mode: shows email + password, hides name', () => {
    render(<LoginForm />);
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
    // In login mode the submit button reads "Sign in", not "Create account".
    expect(screen.queryByRole('button', { name: 'Create account' })).not.toBeInTheDocument();
  });

  it('reveals the Name field after switching to Register', async () => {
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.click(screen.getByRole('button', { name: 'Register' }));
    expect(screen.getByLabelText('Name')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create account' })).toBeInTheDocument();
  });
});
