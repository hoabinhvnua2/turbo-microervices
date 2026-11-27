// ─── Inputs ───────────────────────────────────────────────────────────────────

export interface RegisterInput {
  email: string;
  name: string;
  password: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

// ─── DTOs ────────────────────────────────────────────────────────────────────

/** Authorization role. `admin` may call privileged model-config/clamp endpoints. */
export type UserRole = 'user' | 'admin';

/** Public user shape returned after auth — never includes the password hash. */
export interface AuthUserDto {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

/** Gateway response for /auth/register and /auth/login. */
export interface AuthResponseDto {
  accessToken: string;
  user: AuthUserDto;
}

/** Claims the gateway signs into the JWT and verifies on every guarded request. */
export interface JwtPayload {
  /** User id (subject). */
  sub: string;
  email: string;
  role: UserRole;
}
