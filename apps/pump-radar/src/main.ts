import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();

  const port = process.env.PORT ?? 4002;
  await app.listen(port);
  Logger.log(`Pump Radar listening on http://localhost:${port}`, 'Bootstrap');
}

void bootstrap();
