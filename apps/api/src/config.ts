import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(__dirname, '..');

function resolveDbPath(rawUrl: string | undefined): string {
  if (!rawUrl) {
    return path.join(apiRoot, 'data', 'wsn_lab.db');
  }
  if (rawUrl === ':memory:') return ':memory:';
  const cleaned = rawUrl.startsWith('file:') ? rawUrl.slice(5) : rawUrl;
  return path.isAbsolute(cleaned) ? cleaned : path.resolve(apiRoot, cleaned);
}

export const envConfig = {
  port: Number(process.env.PORT ?? 4000),
  host: process.env.HOST ?? '127.0.0.1',
  nodeEnv: process.env.NODE_ENV ?? 'development',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173,http://127.0.0.1:5173',
  dbPath: resolveDbPath(process.env.DATABASE_URL),
  jwtSecret: process.env.JWT_SECRET ?? 'dev-only-sustainable-routing-lab-secret-change-in-prod',
  sessionTtlHours: Number(process.env.SESSION_TTL_HOURS ?? 168),
};
