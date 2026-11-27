import { HttpStatus, Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import * as bcrypt from 'bcryptjs';
import { Prisma, type User } from '../generated/prisma';
import {
  type AuthUserDto,
  type LoginInput,
  type RegisterInput,
  type RpcErrorPayload,
  type UserRole,
} from '@repo/contracts';
import { PrismaService } from '../prisma/prisma.service';

const BCRYPT_ROUNDS = 10;

/** Map a User row to the public DTO — the password hash never leaves this service. */
const toAuthUserDto = (u: User): AuthUserDto => ({
  id: u.id,
  email: u.email,
  name: u.name,
  role: u.role === 'admin' ? 'admin' : ('user' as UserRole),
});

const rpcError = (statusCode: number, message: string) =>
  new RpcException({ statusCode, message } satisfies RpcErrorPayload);

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  async register(input: RegisterInput): Promise<AuthUserDto> {
    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    try {
      const user = await this.prisma.user.create({
        data: { email: input.email, name: input.name, passwordHash },
      });
      return toAuthUserDto(user);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw rpcError(HttpStatus.CONFLICT, `Email ${input.email} is already registered`);
      }
      throw e;
    }
  }

  async login(input: LoginInput): Promise<AuthUserDto> {
    const user = await this.prisma.user.findUnique({ where: { email: input.email } });
    // Generic message + unconditional compare to avoid leaking which emails exist
    // (user enumeration / timing). bcrypt.compare on a dummy hash when user missing.
    const hash =
      user?.passwordHash ?? '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidin';
    const ok = await bcrypt.compare(input.password, hash);
    if (!user || !ok) {
      throw rpcError(HttpStatus.UNAUTHORIZED, 'Invalid email or password');
    }
    return toAuthUserDto(user);
  }
}
