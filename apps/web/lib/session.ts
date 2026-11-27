import 'server-only';
import { cookies } from 'next/headers';
import type { AuthResponseDto, AuthUserDto } from '@repo/contracts';
import {
  SESSION_MAX_AGE,
  TOKEN_COOKIE,
  USER_COOKIE,
  parseUserCookie,
  serializeUser,
} from './session-utils';

export interface Session {
  token: string;
  user: AuthUserDto;
}

/** Raw access token (used by lib/api to authenticate gateway calls). */
export async function getAuthToken(): Promise<string | undefined> {
  const store = await cookies();
  return store.get(TOKEN_COOKIE)?.value;
}

/** The current session, or null when the user is not logged in. */
export async function getSession(): Promise<Session | null> {
  const store = await cookies();
  const token = store.get(TOKEN_COOKIE)?.value;
  const user = parseUserCookie(store.get(USER_COOKIE)?.value);
  return token && user ? { token, user } : null;
}

/** Persist a login/registration result into cookies. */
export async function setSession(res: AuthResponseDto): Promise<void> {
  const store = await cookies();
  const secure = process.env.NODE_ENV === 'production';
  // Token is httpOnly (JS cannot read it); user info is readable so the UI can
  // greet the user and know their id without decoding the JWT.
  store.set(TOKEN_COOKIE, res.accessToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: SESSION_MAX_AGE,
  });
  store.set(USER_COOKIE, serializeUser(res.user), {
    httpOnly: false,
    sameSite: 'lax',
    secure,
    path: '/',
    maxAge: SESSION_MAX_AGE,
  });
}

export async function clearSession(): Promise<void> {
  const store = await cookies();
  store.delete(TOKEN_COOKIE);
  store.delete(USER_COOKIE);
}
