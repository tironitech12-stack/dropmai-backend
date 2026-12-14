import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { resolveCorsOrigins } from './cors';

// cookie-parser is CJS; Nest nodenext needs require
// eslint-disable-next-line @typescript-eslint/no-require-imports
const cookieParser = require('cookie-parser') as () => unknown;

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  const origins = resolveCorsOrigins(process.env.CORS_ORIGINS);
  console.log(`CORS origins: ${origins.join(', ')}`);

  app.enableCors({
    origin: origins,
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Cookie',
      'X-Dropmai-User',
      'X-Requested-With',
    ],
    optionsSuccessStatus: 204,
  });
  // Image uploads arrive as raw bytes (Content-Type: image/*); the controller validates them by content.
  app.useBodyParser('raw', { type: 'image/*', limit: '3mb' });
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    }),
  );

  // Render / cloud: bind 0.0.0.0:$PORT
  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port, '0.0.0.0');
  console.log(`Dropmai Backend listening on http://0.0.0.0:${port}`);
}
bootstrap();
