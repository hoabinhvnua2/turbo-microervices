import { Test, TestingModule } from '@nestjs/testing';
import { HttpException } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { of, throwError } from 'rxjs';
import { AUTH_PATTERNS, SERVICES } from '@repo/contracts';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

const user = { id: 'user-1', email: 'alice@example.com', name: 'Alice', role: 'user' as const };

describe('AuthController', () => {
  let controller: AuthController;
  let userClient: jest.Mocked<ClientProxy>;
  let auth: { sign: jest.Mock };

  beforeEach(async () => {
    userClient = { send: jest.fn() } as any;
    auth = { sign: jest.fn().mockReturnValue('signed.jwt.token') };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: SERVICES.USER, useValue: userClient },
        { provide: AuthService, useValue: auth },
      ],
    }).compile();

    controller = module.get(AuthController);
  });

  describe('register', () => {
    it('forwards to user-service and returns a signed token + user', async () => {
      userClient.send.mockReturnValue(of(user));

      const result = await controller.register({
        email: 'alice@example.com',
        name: 'Alice',
        password: 'pw12345678',
      });

      expect(userClient.send).toHaveBeenCalledWith(AUTH_PATTERNS.REGISTER, {
        email: 'alice@example.com',
        name: 'Alice',
        password: 'pw12345678',
      });
      expect(auth.sign).toHaveBeenCalledWith(user);
      expect(result).toEqual({ accessToken: 'signed.jwt.token', user });
    });

    it('propagates an RPC error (duplicate email) as HttpException', async () => {
      userClient.send.mockReturnValue(throwError(() => ({ statusCode: 409, message: 'dup' })));
      await expect(
        controller.register({ email: 'a@b.com', name: 'A', password: 'pw12345678' }),
      ).rejects.toBeInstanceOf(HttpException);
    });
  });

  describe('login', () => {
    it('forwards credentials and returns a signed token + user', async () => {
      userClient.send.mockReturnValue(of(user));

      const result = await controller.login({ email: 'alice@example.com', password: 'pw12345678' });

      expect(userClient.send).toHaveBeenCalledWith(AUTH_PATTERNS.LOGIN, {
        email: 'alice@example.com',
        password: 'pw12345678',
      });
      expect(result).toEqual({ accessToken: 'signed.jwt.token', user });
    });

    it('propagates a 401 RPC error as HttpException', async () => {
      userClient.send.mockReturnValue(
        throwError(() => ({ statusCode: 401, message: 'Invalid email or password' })),
      );
      await expect(controller.login({ email: 'a@b.com', password: 'nope' })).rejects.toBeInstanceOf(
        HttpException,
      );
    });
  });
});
