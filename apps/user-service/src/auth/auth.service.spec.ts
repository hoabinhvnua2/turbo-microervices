import { Test, TestingModule } from '@nestjs/testing';
import { RpcException } from '@nestjs/microservices';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma';

const makeUser = (overrides = {}) => ({
  id: 'user-id-1',
  email: 'alice@example.com',
  name: 'Alice',
  passwordHash: 'placeholder',
  role: 'user',
  createdAt: new Date('2024-01-01T00:00:00.000Z'),
  updatedAt: new Date('2024-01-01T00:00:00.000Z'),
  ...overrides,
});

const prismaMock = {
  user: {
    create: jest.fn(),
    findUnique: jest.fn(),
  },
};

/** Run `fn`, expect it to reject with an RpcException, and return its payload. */
async function catchRpc(
  fn: () => Promise<unknown>,
): Promise<{ statusCode: number; message: string }> {
  try {
    await fn();
  } catch (e) {
    expect(e).toBeInstanceOf(RpcException);
    return (e as RpcException).getError() as { statusCode: number; message: string };
  }
  throw new Error('Expected promise to reject, but it resolved');
}

describe('AuthService', () => {
  let service: AuthService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [AuthService, { provide: PrismaService, useValue: prismaMock }],
    }).compile();
    service = module.get(AuthService);
  });

  // ─── register ──────────────────────────────────────────────────────────────

  describe('register', () => {
    it('hashes the password, stores it, and returns a DTO without the hash', async () => {
      prismaMock.user.create.mockImplementation(({ data }: any) =>
        Promise.resolve(makeUser({ passwordHash: data.passwordHash })),
      );

      const result = await service.register({
        email: 'alice@example.com',
        name: 'Alice',
        password: 'super-secret-pw',
      });

      expect(result).toEqual({
        id: 'user-id-1',
        email: 'alice@example.com',
        name: 'Alice',
        role: 'user',
      });
      expect(result).not.toHaveProperty('passwordHash');

      // Password was hashed (not stored in plaintext) and the hash verifies.
      const stored = prismaMock.user.create.mock.calls[0][0].data.passwordHash as string;
      expect(stored).not.toBe('super-secret-pw');
      expect(await bcrypt.compare('super-secret-pw', stored)).toBe(true);
    });

    it('maps a duplicate-email (P2002) to CONFLICT', async () => {
      prismaMock.user.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: '6' }),
      );

      const payload = await catchRpc(() =>
        service.register({ email: 'alice@example.com', name: 'Alice', password: 'pw1234567' }),
      );
      expect(payload.statusCode).toBe(409);
    });
  });

  // ─── login ─────────────────────────────────────────────────────────────────

  describe('login', () => {
    it('returns a DTO when the password matches', async () => {
      const passwordHash = await bcrypt.hash('correct-pw', 10);
      prismaMock.user.findUnique.mockResolvedValue(makeUser({ passwordHash }));

      const result = await service.login({ email: 'alice@example.com', password: 'correct-pw' });

      expect(result).toEqual({
        id: 'user-id-1',
        email: 'alice@example.com',
        name: 'Alice',
        role: 'user',
      });
    });

    it('returns role "admin" for an admin row', async () => {
      const passwordHash = await bcrypt.hash('correct-pw', 10);
      prismaMock.user.findUnique.mockResolvedValue(makeUser({ passwordHash, role: 'admin' }));

      const result = await service.login({ email: 'alice@example.com', password: 'correct-pw' });

      expect(result.role).toBe('admin');
    });

    it('rejects with 401 when the password is wrong', async () => {
      const passwordHash = await bcrypt.hash('correct-pw', 10);
      prismaMock.user.findUnique.mockResolvedValue(makeUser({ passwordHash }));

      const payload = await catchRpc(() =>
        service.login({ email: 'alice@example.com', password: 'WRONG' }),
      );
      expect(payload.statusCode).toBe(401);
    });

    it('rejects with 401 (generic) when the email is unknown — no user enumeration', async () => {
      prismaMock.user.findUnique.mockResolvedValue(null);

      const payload = await catchRpc(() =>
        service.login({ email: 'ghost@example.com', password: 'whatever' }),
      );
      expect(payload.statusCode).toBe(401);
      expect(payload.message).toBe('Invalid email or password');
    });
  });
});
