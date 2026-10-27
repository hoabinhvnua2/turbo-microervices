import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { SERVICES, USER_PATTERNS, type UserDto } from '@repo/contracts';
import { rpc } from '../common/rpc-to-http';
import { CreateUserDto } from './create-user.dto';

@Controller('users')
export class UsersController {
  constructor(@Inject(SERVICES.USER) private readonly users: ClientProxy) {}

  @Get()
  findAll() {
    return rpc(this.users.send<UserDto[]>(USER_PATTERNS.FIND_ALL, {}));
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return rpc(this.users.send<UserDto>(USER_PATTERNS.FIND_ONE, { id }));
  }

  @Post()
  create(@Body() body: CreateUserDto) {
    return rpc(this.users.send<UserDto>(USER_PATTERNS.CREATE, body));
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await rpc(this.users.send<{ id: string }>(USER_PATTERNS.DELETE, { id }));
  }
}
