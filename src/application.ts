import 'reflect-metadata';
import { Module, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

@Module({})
class ScaffoldModule {}

export async function createApplication(_config: unknown): Promise<INestApplication> {
  const app = await NestFactory.create(ScaffoldModule, { logger: false });
  await app.init();
  return app;
}
