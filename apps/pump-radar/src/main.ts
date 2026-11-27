import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();

  // M-1: validate all request bodies/queries; strip + reject unknown fields,
  // transform primitives (e.g. query strings → numbers for DTOs).
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
  );

  const port = process.env.PORT ?? 4002;
  await app.listen(port);
  Logger.log(`Pump Radar listening on http://localhost:${port}`, 'Bootstrap');
}

void bootstrap();
