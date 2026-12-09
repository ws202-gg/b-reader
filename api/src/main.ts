import 'reflect-metadata';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ReaderModule } from './module';
async function main() {
  const app = await NestFactory.create<NestExpressApplication>(ReaderModule, { abortOnError: false });
  try {
  app.use((_req: unknown, response: { setHeader: (k: string, v: string) => void }, next: () => void) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('X-DNS-Prefetch-Control', 'off');
    response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.useStaticAssets(resolve(__dirname, '../../admin-web'), {
    prefix: '/admin/',
    setHeaders(response) {
      response.setHeader('Content-Security-Policy', "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'");
      response.setHeader('X-Content-Type-Options', 'nosniff');
    },
  });
  app.useBodyParser('json', { limit: '1mb' });
  const origins = (
    process.env.WEB_ORIGINS || 'http://localhost:8081,http://127.0.0.1:8081'
  ).split(',').map(origin => origin.trim()).filter(Boolean);
  app.enableCors({
    origin: origins,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'Range'],
  });
  app.enableShutdownHooks();
  await app.listen(
    Number(process.env.PORT || 4317),
    process.env.HOST || '127.0.0.1',
  );
  process.send?.({ type: 'api-ready' });
  } catch (error) {
    await app.close().catch(() => {});
    throw error;
  }
}
main().catch((error) => {
  console.error(error?.code === 'EADDRINUSE'
    ? 'API port is already in use. Stop the previous development server and retry.'
    : /PAYMENT_PROVIDER/.test(String(error?.message))
      ? error.message
      : 'API startup failed. Check MongoDB and the listening address.');
  process.exitCode = 1;
});
