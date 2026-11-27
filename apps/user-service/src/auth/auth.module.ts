import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  // PrismaModule is @Global, so PrismaService is injected without importing it here.
  controllers: [AuthController],
  providers: [AuthService],
})
export class AuthModule {}
