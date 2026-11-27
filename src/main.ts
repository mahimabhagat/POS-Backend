import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { AppConfig } from './config/configuration';

async function bootstrap() {
  const app = configureApp(await NestFactory.create(AppModule));
  const port = app.get(ConfigService<AppConfig, true>).get('app.port', { infer: true });
  await app.listen(port);
  Logger.log(`POS API listening on http://localhost:${port}/api`, 'Bootstrap');
}

void bootstrap();
