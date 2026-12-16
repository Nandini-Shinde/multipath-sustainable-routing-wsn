import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import type { DatabaseSync } from 'node:sqlite';
import { envConfig, parseCorsOrigins } from './config.js';
import { openDatabase } from './db/connection.js';
import { seedDatabase } from './db/seed.js';
import { registerResearchRoutes } from './routes/researchRoutes.js';
import { registerSimulationRoutes } from './routes/simulationRoutes.js';
import { registerWorkspaceRoutes } from './routes/workspaceRoutes.js';
import { buildOpenApiSpec } from './services/openApiSpec.js';

export interface BuildAppOptions {
  db?: DatabaseSync;
  seed?: boolean;
  logger?: boolean;
  corsOrigin?: string;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<{
  app: FastifyInstance;
  db: DatabaseSync;
}> {
  const db = options.db ?? openDatabase();
  if (options.seed !== false) {
    seedDatabase(db);
  }

  const app = Fastify({
    trustProxy: true,
    logger:
      options.logger === false
        ? false
        : {
            level: envConfig.nodeEnv === 'production' ? 'info' : 'warn',
          },
    bodyLimit: 2 * 1024 * 1024,
  });

  await app.register(helmet, {
    contentSecurityPolicy: false,
  });

  const allowedOrigins = parseCorsOrigins(options.corsOrigin ?? envConfig.corsOrigin);
  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) {
        cb(null, false);
        return;
      }
      const normalized = origin.trim().replace(/\/+$/, '');
      cb(null, allowedOrigins.includes(normalized));
    },
    credentials: true,
    exposedHeaders: ['Content-Disposition', 'X-Export-Job-Id'],
  });

  await app.register(rateLimit, {
    max: 300,
    timeWindow: '1 minute',
  });

  app.setErrorHandler((err, _request, reply) => {
    const statusCode = (err as { statusCode?: number }).statusCode ?? 500;
    const msg = err instanceof Error ? err.message : 'An unexpected server error occurred.';
    reply.code(statusCode).send({
      error: {
        code: statusCode >= 500 ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_ERROR',
        message: statusCode >= 500 && envConfig.nodeEnv === 'production'
          ? 'An unexpected server error occurred.'
          : msg,
      },
    });
  });

  app.get('/api/health', async () => {
    const gapCount = (db.prepare('SELECT COUNT(*) AS cnt FROM research_gaps').get() as { cnt: number }).cnt;
    const pubCount = (db.prepare('SELECT COUNT(*) AS cnt FROM publications').get() as { cnt: number }).cnt;
    const topoCount = (db.prepare('SELECT COUNT(*) AS cnt FROM network_topologies').get() as { cnt: number }).cnt;
    return {
      status: 'ok',
      service: 'sustainable-routing-lab-api',
      timestamp: new Date().toISOString(),
      counts: {
        researchGaps: gapCount,
        publications: pubCount,
        topologies: topoCount,
      },
    };
  });

  app.get('/api/docs', async () => buildOpenApiSpec());

  await registerResearchRoutes(app, db);
  await registerSimulationRoutes(app, db);
  await registerWorkspaceRoutes(app, db);

  return { app, db };
}
