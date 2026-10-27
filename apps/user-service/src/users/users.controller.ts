import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { USER_PATTERNS, type CreateUserInput } from '@repo/contracts';
import { UsersService } from './users.service';

@Controller()
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @MessagePattern(USER_PATTERNS.FIND_ALL)
  findAll() {
    return this.users.findAll();
  }

  @MessagePattern(USER_PATTERNS.FIND_ONE)
  findOne(@Payload() { id }: { id: string }) {
    return this.users.findOne(id);
  }

  @MessagePattern(USER_PATTERNS.CREATE)
  create(@Payload() input: CreateUserInput) {
    return this.users.create(input);
  }

  @MessagePattern(USER_PATTERNS.DELETE)
  remove(@Payload() { id }: { id: string }) {
    return this.users.remove(id);
  }
}
