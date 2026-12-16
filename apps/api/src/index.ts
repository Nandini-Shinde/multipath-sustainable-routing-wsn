import { DEFAULT_JWT_SECRET, envConfig } from './config.js';
import { buildApp } from './app.js';

async function start() {
  const { app, db } = await buildApp({ seed: true, logger: true });

  if (envConfig.nodeEnv === 'production' && envConfig.jwtSecret === DEFAULT_JWT_SECRET) {
    app.log.warn('JWT_SECRET is using the development fallback; configure a strong JWT_SECRET environment variable in production.');
  }

  const shutdown = async () => {
    await app.close();
    db.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  try {
    await app.listen({ port: envConfig.port, host: envConfig.host });
    console.log(`Sustainable Routing Lab API listening on http://${envConfig.host}:${envConfig.port}`);
  } catch (err) {
    app.log.error(err);
    db.close();
    process.exit(1);
  }
}

start();
