import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { AppModule } from './app.module';

async function bootstrap() {
  const url = new URL(process.env.REDIS_URL ?? 'redis://localhost:6379');

  const app = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, {
    transport: Transport.REDIS,
    options: {
      host: url.hostname,
      port: Number(url.port || 6379),
      password: url.password || undefined,
    },
  });
  app.enableShutdownHooks();
  await app.listen();
  Logger.log(`Notification service subscribed to redis://${url.host}`, 'Bootstrap');
}
void bootstrap();
