import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true, rawBody: true });
  app.enableShutdownHooks();
  app.useLogger(app.get(Logger));
  app.use(helmet());
  const origins = (process.env.WEB_ORIGINS ?? 'http://localhost:3000').split(',').map((s) => s.trim());
  const isDev = process.env.NODE_ENV !== 'production';
  app.enableCors({ origin: isDev ? true : origins, credentials: true, methods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS'], allowedHeaders: ['Content-Type','Authorization','Idempotency-Key','X-Request-Id'] });
  app.setGlobalPrefix('api', { exclude: ['/', 'favicon.ico'] });
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: true } }));
  const swagger = new DocumentBuilder().setTitle('Kathir Travels API').setDescription('Guest booking, driver dispatch and taxi operations API').setVersion('1.0').addCookieAuth('kathir_admin_session').addCookieAuth('kathir_driver_session').build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, swagger), { swaggerOptions: { persistAuthorization: true }, useGlobalPrefix: true });
  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port, '0.0.0.0');
  app.get(Logger).log(`API listening on port ${port}`, 'Bootstrap');
}
void bootstrap();
