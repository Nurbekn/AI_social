import { INestApplication, ValidationPipe } from '@nestjs/common';
import { json, type NextFunction, type Request, type Response } from 'express';

export function configureApplication(app: INestApplication) {
  const studioJson = json({ limit: '1mb' });
  app.use((request: Request, response: Response, next: NextFunction) => {
    if (
      request.method === 'PATCH' &&
      /^\/api\/studio\/projects\/[a-f0-9-]{36}$/i.test(request.path)
    )
      studioJson(request, response, next);
    else next();
  });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  return app;
}
