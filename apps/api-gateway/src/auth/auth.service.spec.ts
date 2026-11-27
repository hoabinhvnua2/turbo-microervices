import { JwtService } from '@nestjs/jwt';
import type { JwtPayload } from '@repo/contracts';
import { AuthService } from './auth.service';

describe('AuthService (gateway)', () => {
  const jwt = new JwtService({ secret: 'test-secret' });
  const service = new AuthService(jwt);

  it('signs a token carrying sub, email and role', () => {
    const token = service.sign({ id: 'u1', email: 'a@b.com', name: 'A', role: 'admin' });
    const payload = jwt.verify<JwtPayload>(token);
    expect(payload).toMatchObject({ sub: 'u1', email: 'a@b.com', role: 'admin' });
  });

  it('defaults role into the token for a normal user', () => {
    const token = service.sign({ id: 'u2', email: 'b@b.com', name: 'B', role: 'user' });
    expect(jwt.verify<JwtPayload>(token).role).toBe('user');
  });
});
