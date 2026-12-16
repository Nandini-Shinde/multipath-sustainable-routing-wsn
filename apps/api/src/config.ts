import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(__dirname, '..');

export const DEFAULT_JWT_SECRET = 'dev-only-sustainable-routing-lab-secret-change-in-prod';

export function resolveDbPath(rawUrl: string | undefined): string {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return path.join(apiRoot, 'data', 'wsn_lab.db');
  }
  if (trimmed === ':memory:') return ':memory:';
  const cleaned = trimmed.startsWith('file:') ? trimmed.slice(5) : trimmed;
  return path.isAbsolute(cleaned) ? cleaned : path.resolve(apiRoot, cleaned);
}

export function resolvePort(rawPort: string | undefined): number {
  const trimmed = rawPort?.trim();
  if (!trimmed) return 4000;
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
    return 4000;
  }
  return parsed;
}

export function resolveHost(rawHost: string | undefined): string {
  const trimmed = rawHost?.trim();
  if (trimmed) return trimmed;
  return process.env.RENDER === 'true' ? '0.0.0.0' : '127.0.0.1';
}

export function parseCorsOrigins(rawOrigin: string): string[] {
  const entries = rawOrigin
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  if (entries.includes('*')) {
    console.warn(
      '[CORS] Wildcard "*" origin is disallowed with credentials enabled and will be ignored. Specify explicit origins in CORS_ORIGIN.',
    );
  }

  return Array.from(new Set(entries.filter((s) => s !== '*')));
}

function resolveSessionTtlHours(rawTtl: string | undefined): number {
  const parsed = Number(rawTtl);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 168;
}

export const envConfig = {
  port: resolvePort(process.env.PORT),
  host: resolveHost(process.env.HOST),
  nodeEnv: process.env.NODE_ENV?.trim() || 'development',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173,http://127.0.0.1:5173',
  dbPath: resolveDbPath(process.env.DATABASE_URL),
  jwtSecret: process.env.JWT_SECRET?.trim() || DEFAULT_JWT_SECRET,
  sessionTtlHours: resolveSessionTtlHours(process.env.SESSION_TTL_HOURS),
};
