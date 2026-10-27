import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ClientProxy, RpcException } from '@nestjs/microservices';
import { Prisma, type User } from '@prisma/client';
import {
  EVENTS,
  SERVICES,
  type CreateUserInput,
  type RpcErrorPayload,
  type UserCreatedEvent,
  type UserDeletedEvent,
  type UserDto,
} from '@repo/contracts';
import { PrismaService } from '../prisma/prisma.service';

const toDto = (u: User): UserDto => ({
  id: u.id,
  email: u.email,
  name: u.name,
  createdAt: u.createdAt.toISOString(),
});

const rpcError = (statusCode: number, message: string) =>
  new RpcException({ statusCode, message } satisfies RpcErrorPayload);

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(SERVICES.EVENT_BUS) private readonly events: ClientProxy,
  ) {}

  async findAll(): Promise<UserDto[]> {
    const users = await this.prisma.user.findMany({ orderBy: { createdAt: 'desc' } });
    return users.map(toDto);
  }

  async findOne(id: string): Promise<UserDto> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw rpcError(HttpStatus.NOT_FOUND, `User ${id} not found`);
    return toDto(user);
  }

  async create(input: CreateUserInput): Promise<UserDto> {
    try {
      const user = await this.prisma.user.create({ data: input });
      this.publish<UserCreatedEvent>(EVENTS.USER_CREATED, {
        id: user.id,
        email: user.email,
        name: user.name,
        occurredAt: new Date().toISOString(),
      });
      return toDto(user);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw rpcError(HttpStatus.CONFLICT, `Email ${input.email} is already registered`);
      }
      throw e;
    }
  }

  async remove(id: string): Promise<{ id: string }> {
    const { count } = await this.prisma.user.deleteMany({ where: { id } });
    if (count === 0) throw rpcError(HttpStatus.NOT_FOUND, `User ${id} not found`);
    this.publish<UserDeletedEvent>(EVENTS.USER_DELETED, {
      id,
      occurredAt: new Date().toISOString(),
    });
    return { id };
  }

  /** Fire-and-forget: a broker outage must not fail the write that already happened. */
  private publish<T>(pattern: string, payload: T) {
    this.events.emit(pattern, payload).subscribe({
      error: (err: unknown) => this.logger.warn(`Failed to publish ${pattern}: ${String(err)}`),
    });
  }
}
