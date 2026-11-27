'use server';

import { redirect } from 'next/navigation';
import { ApiError, api } from '@/lib/api';
import { setSession, clearSession } from '@/lib/session';
import { validateLogin, validateRegister } from './helpers';

export interface AuthFormState {
  error?: string;
}

export async function loginAction(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const { value, error } = validateLogin(
    String(formData.get('email') ?? ''),
    String(formData.get('password') ?? ''),
  );
  if (!value) return { error };

  try {
    const res = await api.login(value);
    await setSession(res);
  } catch (e) {
    return { error: e instanceof ApiError ? e.message : 'Unexpected error' };
  }
  redirect('/radar/watchlist');
}

export async function registerAction(
  _prev: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const { value, error } = validateRegister(
    String(formData.get('email') ?? ''),
    String(formData.get('name') ?? ''),
    String(formData.get('password') ?? ''),
  );
  if (!value) return { error };

  try {
    const res = await api.register(value);
    await setSession(res);
  } catch (e) {
    return { error: e instanceof ApiError ? e.message : 'Unexpected error' };
  }
  redirect('/radar/watchlist');
}

export async function logoutAction(): Promise<void> {
  await clearSession();
  redirect('/login');
}
