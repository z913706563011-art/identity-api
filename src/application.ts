import 'reflect-metadata';
import { Module, ValidationPipe, type DynamicModule, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { APP_CONFIG, type AppConfig } from './config';
import { DatabaseService } from './database.service';
import { IdentitiesController } from './identities/identities.controller';
import { IdentitiesService } from './identities/identities.service';
import { IdentityCache } from './identities/identity-cache';

@Module({})
class AppModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      controllers: [IdentitiesController],
      providers: [
        { provide: APP_CONFIG, useValue: config },
        DatabaseService,
        IdentityCache,
        IdentitiesService,
      ],
    };
  }
}

export async function createApplication(
  config: AppConfig,
  enableLogs = false,
): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule.register(config), {
    logger: enableLogs ? ['log', 'warn', 'error'] : false,
    abortOnError: false,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: false,
    }),
  );
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder().setTitle('Identity API').setVersion('1.0.0').build(),
  );
  SwaggerModule.setup('docs', app, document);
  try {
    await app.init();
    return app;
  } catch (error) {
    await app.close();
    throw error;
  }
}
