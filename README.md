# Sustainable Routing Lab

**Multipath Sustainable Routing for Wireless Sensor Networks (WSNs) — Full-Stack Interactive Research Platform**

Sustainable Routing Lab is a full-stack scientific research workbench designed for wireless sensor network researchers, network engineers, and evaluators. It integrates a curated 13-gap research taxonomy (`G01`–`G13`), four structured research programs (`Program A`–`D`), an independently verified literature library with strict provenance tracking, a deterministic Web Worker / Node.js discrete-time WSN simulation engine, multi-seed statistical benchmarking, life-cycle sustainability modeling (LCA), persistent workspace management, and real PDF/CSV/JSON/Markdown report generation.

---

## Architecture & Technology Stack

- **Monorepo**: npm workspaces (`packages/shared`, `apps/api`, `apps/web`)
- **Shared Core & Simulation Engine (`@wsn-lab/shared`)**:
  - Pure TypeScript simulation kernel (`WsnSimulationEngine`), decoupled from UI and DOM, running identically in Node.js (API/tests) and Web Workers (browser 60fps simulation).
  - Zod schemas for end-to-end validation across frontend and backend.
  - Curated foundational research gaps (`G01`–`G13`), programs (`A`–`D`), verified external publications, 12 routing strategy profiles, and 9 network topology presets.
- **Backend API & Relational Persistence (`@wsn-lab/api`)**:
  - Fastify 5 + TypeScript + Pino structured logging + Helmet + CORS + Rate Limiting.
  - Zero-config SQLite database using Node.js 24 built-in `node:sqlite` (`PRAGMA foreign_keys = ON`, WAL mode) with versioned SQL migrations (`apps/api/src/db/migrations/`) and deterministic seeding.
  - Production PostgreSQL schema mirror (`apps/api/postgres/schema.sql`) and `docker-compose.yml`.
  - JWT researcher authentication (`jose`, `scrypt` salted password hashing) plus open collaborative research workspace endpoints.
  - Real report generation engine (`pdfkit` for multi-section PDFs, RFC-4180 CSV, structured JSON, and Markdown).
  - OpenAPI 3.1 JSON specification served at `GET /api/docs`.
- **Frontend Workbench (`@wsn-lab/web`)**:
  - React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + D3.js v7 + Motion (`motion/react` with `reducedMotion="user"`).
  - Route-level code splitting (`React.lazy`), Web Worker off-thread simulation execution, interactive vector SVG topology editor, D3 force-directed gap relationship graph, accessible tabular chart fallbacks, and responsive desktop/tablet/mobile layouts.

---

## Quick Start (Local Development)

### Prerequisites
- **Node.js** `>= 22.13` (`< 25.0.0`, tested on Node `v24.19.0`; unflagged `node:sqlite` requires `>= 22.13.0`)
- **npm** `>= 10`

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment
Copy `.env.example` to `.env` (optional for default local development; defaults work out of the box):
```bash
cp .env.example .env
```

### 3. Build Shared Package, Initialize Database Migrations, and Seed Research Data
```bash
npm run build -w @wsn-lab/shared
npm run db:migrate
npm run db:seed
```

### 4. Run Backend and Frontend Concurrently
```bash
npm run dev
```
- Frontend Workbench: `http://localhost:5173`
- Backend REST API: `http://127.0.0.1:4000`
- API Health Check: `http://127.0.0.1:4000/api/health`
- OpenAPI Specification: `http://127.0.0.1:4000/api/docs`

### Seeded Demo Researcher Credentials (Optional Authentication)
- **Email**: `researcher@wsnlab.org`
- **Password**: `ResearchLab2026!`

---

## Testing & Verification

### Unit & Integration Tests
```bash
npm test
```
Runs Vitest suites across `@wsn-lab/shared` (simulation determinism, non-double-counting energy accounting, brownout recovery, multi-seed confidence intervals, LCA boundary calculations) and `@wsn-lab/api` (all REST endpoints, SQLite persistence, auth/authorization, PDF/CSV/JSON/MD exports).

### Type Checking & Production Build
```bash
npm run typecheck
npm run build
```

### End-to-End Browser Tests (Playwright)
```bash
npm run test:e2e
```

---

## Production Deployment

### Option A: Node.js Production Build
```bash
npm run build
NODE_ENV=production PORT=4000 npm start
```
Serve `apps/web/dist/` behind a reverse proxy (Nginx / Caddy / Cloudflare) routing `/api/*` to the Fastify API on port `4000`.

### Option B: PostgreSQL via Docker Compose
```bash
docker compose up -d postgres
```
Set `DATABASE_URL=postgresql://wsnlab:wsnlab_change_me@localhost:5432/wsn_lab` and configure strong `JWT_SECRET` and `CORS_ORIGIN` values before deploying. Note: the default runtime uses `node:sqlite` (`DATABASE_URL=file:./data/wsn_lab.db`), while `apps/api/postgres/schema.sql` provides the full PostgreSQL 15+ relational schema.

---

## Documentation Index

- [Render Free Tier Deployment Guide](RENDER_DEPLOYMENT.md)
- [Architecture & Data Model](docs/ARCHITECTURE.md)
- [Scientific Modeling Assumptions & Limitations](docs/SCIENTIFIC_MODEL.md)
- [REST API Reference](docs/API.md)
