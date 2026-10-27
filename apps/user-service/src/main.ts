import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { AppModule } from './app.module';

async function bootstrap() {
  const host = process.env.TCP_HOST ?? '127.0.0.1';
  const port = Number(process.env.TCP_PORT ?? 4001);

  const app = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, {
    transport: Transport.TCP,
    options: { host, port },
  });
  app.enableShutdownHooks();
  await app.listen();
  Logger.log(`User service listening on tcp://${host}:${port}`, 'Bootstrap');
}
void bootstrap();
