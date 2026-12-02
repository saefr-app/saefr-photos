import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { type NestFastifyApplication } from '@nestjs/platform-fastify';

import { parseTrustProxy, RuntimeConfigError } from './runtime-config.js';
import { safeErrorCode } from './errors/safe-error-code.js';
import { registerAssetAccess } from './auth/asset-lockdown.js';
import { AuthSessionService } from './auth/auth-session.service.js';
import { M12ApplicationReadinessService } from './storage/m12-application-readiness.service.js';
import { createHttpAdapter } from './http-adapter.js';

/** Mirror ConfigModule's env files before Fastify is constructed. */
function loadEnvironmentFiles(): void {
  for (const path of [
    resolve(process.cwd(), '../.env'),
    resolve(process.cwd(), '.env'),
  ]) {
    if (existsSync(path)) process.loadEnvFile(path);
  }
}

async function bootstrap(): Promise<void> {
  let app: NestFastifyApplication | undefined;

  try {
    loadEnvironmentFiles();
    const trustProxy = parseTrustProxy(process.env.TRUST_PROXY);
    const { AppModule } = await import('./app.module.js');

    app = await NestFactory.create<NestFastifyApplication>(
      AppModule,
      createHttpAdapter(trustProxy),
      { abortOnError: false },
    );

    app.enableShutdownHooks();
    registerAssetAccess(app);

    const config = app.get(ConfigService);

    // Swagger is disabled by default during the M10 authorization transition.

    const schema = await app.get(AuthSessionService).assertReady();
    if (schema === 'm12') {
      // Storage outages permit authenticated metadata only. Every media
      // operation still rechecks both roles through the bound provider.
      await app.get(M12ApplicationReadinessService).assess();
    }

    await app.listen({
      port: config.getOrThrow<number>('PORT'),
      host: config.getOrThrow<string>('HOST'),
    });
  } catch (error: unknown) {
    try {
      await app?.close();
    } catch (cleanupError: unknown) {
      console.error(
        `Application cleanup failed after startup error; ${safeErrorCode(cleanupError)}`,
      );
    }

    if (error instanceof RuntimeConfigError) {
      console.error(error.message);
    } else {
      console.error(`Application startup failed; ${safeErrorCode(error)}`);
    }

    process.exitCode = 1;
  }
}

await bootstrap();
