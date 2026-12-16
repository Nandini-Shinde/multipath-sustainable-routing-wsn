# Render Free Tier Deployment Guide

This guide describes how to deploy **Sustainable Routing Lab** (`@wsn-lab/shared`, `@wsn-lab/api`, `@wsn-lab/web`) on **Render using free services only**, while preserving local development behavior.

---

## 1. Deployment Architecture

Because this repository is an npm workspaces monorepo (`packages/shared`, `apps/api`, `apps/web`), both Render services build from the **repository root** so workspace resolution and `@wsn-lab/shared` build cleanly:

1. **Backend — Render Web Service (Free)**:
   - Runs the Fastify 5 + TypeScript API (`@wsn-lab/api`).
   - Uses Node.js built-in `node:sqlite` (`apps/api/data/wsn_lab.db`).
   - Automatically runs SQL migrations and seeds demonstration data on startup (`buildApp({ seed: true })`).
2. **Frontend — Render Static Site (Free)**:
   - Serves the compiled React 19 + Vite SPA (`@wsn-lab/web`).
   - Communicates with the backend over HTTPS using `VITE_API_URL` baked in at build time.

Deploy the **Backend Web Service first** so you have its `https://*.onrender.com` URL ready for the frontend build, then update `CORS_ORIGIN` on the backend with your frontend's `https://*.onrender.com` URL.

---

## 2. Backend Service (Render Web Service — Free)

Create a **Web Service** connected to your repository with:

- **Root Directory**: `.` (leave blank / repository root)
- **Runtime**: `Node`
- **Instance Type**: `Free`
- **Build Command**:
  ```bash
  npm ci --include=dev && npm run build -w @wsn-lab/shared && npm run build -w @wsn-lab/api
  ```
  > `--include=dev` is required when `NODE_ENV=production` is set so TypeScript (`typescript`, `@types/node`, `@types/pdfkit`) is installed during the build step.
- **Start Command**:
  ```bash
  npm run start -w @wsn-lab/api
  ```
- **Health Check Path**: `/api/health`

### Backend Environment Variables

| Variable | Required | Value / Notes |
| --- | --- | --- |
| `NODE_ENV` | Yes | `production` |
| `HOST` | Yes | `0.0.0.0` |
| `PORT` | Auto-set by Render | Provided by Render automatically; do not hardcode a conflicting port |
| `CORS_ORIGIN` | Yes | Comma-separated frontend origins, e.g. `https://your-web-service.onrender.com` (never `*`) |
| `JWT_SECRET` | Yes | Strong random string (32+ characters) for researcher JWT signing |
| `DATABASE_URL` | Optional | `file:./data/wsn_lab.db` (default if omitted) |
| `SESSION_TTL_HOURS` | Optional | `168` (7 days default) |
| `NODE_VERSION` | Optional | `24.19.0` (must satisfy `package.json` `engines.node`: `>=22.13.0 <25.0.0` for unflagged `node:sqlite`) |

---

## 3. Frontend Service (Render Static Site — Free)

Create a **Static Site** connected to the same repository with:

- **Root Directory**: `.` (leave blank / repository root)
- **Build Command**:
  ```bash
  npm ci --include=dev && npm run build -w @wsn-lab/shared && npm run build -w @wsn-lab/web
  ```
- **Publish Directory**:
  ```text
  apps/web/dist
  ```

### Frontend Environment Variables

| Variable | Required | Value / Notes |
| --- | --- | --- |
| `VITE_API_URL` | Yes | Full backend URL without trailing slash, e.g. `https://your-api-service.onrender.com` |
| `NODE_VERSION` | Optional | `24.19.0` (matches `engines.node`: `>=22.13.0 <25.0.0`) |

> Note: Vite embeds `VITE_API_URL` at **build time**. If you change `VITE_API_URL`, trigger a new deploy of the Static Site.

### SPA Routing Rewrite Rule

Because the frontend uses client-side routing (`BrowserRouter`), configure a **Rewrite** rule under **Redirects / Rewrites** in the Render Static Site dashboard so direct visits and refreshes on routes like `/topology`, `/workspace`, or `/settings` work:

- **Source**: `/*`
- **Destination**: `/index.html`
- **Action**: `Rewrite`

---

## 4. Temporary SQLite Persistence on Render Free

This free demonstration deployment intentionally keeps Node.js built-in SQLite (`node:sqlite`) without paid database add-ons or paid Render persistent disks:

- On startup, `@wsn-lab/api` automatically creates the SQLite directory/file if missing, applies SQL migrations (`apps/api/src/db/migrations/001_initial_schema.sql`), and seeds the demonstration research gaps, programs, verified literature, routing strategies, preset topologies, baseline simulation/benchmark, and demo researcher account (`researcher@wsnlab.org`).
- **Important limitation**: Render Free Web Services use an **ephemeral container filesystem**. Any new custom topologies, simulation runs, benchmarks, workspace projects/hypotheses/notes, literature edits, registered accounts, or export audit records created while running are **temporary** and **will disappear after service restarts, redeployments, or free-tier idle spin-down** (when the instance restarts, the database cleanly re-initializes with the seeded demonstration data).

---

## 5. Local Development Configuration

### Prerequisites
- **Node.js**: `>=22.13.0 <25.0.0` (tested on `v24.19.0`, providing unflagged `node:sqlite`)
- **npm**: `>=10.0.0`

### Steps

1. Install dependencies:
   ```bash
   npm install
   ```
2. Build the shared workspace package:
   ```bash
   npm run build -w @wsn-lab/shared
   ```
3. Optional environment configuration:
   - Copy `.env.example` to `.env` if you want to customize backend settings (`PORT`, `HOST`, `CORS_ORIGIN`, `DATABASE_URL`, `JWT_SECRET`).
   - Keep `VITE_API_URL` **unset** (or empty) in local development so frontend requests (`apiClient` and `/api/docs`) use relative `/api/...` paths and flow through Vite's dev proxy (`apps/web/vite.config.ts` -> `http://127.0.0.1:4000`).
4. Start both servers concurrently:
   ```bash
   npm run dev
   ```
   - Frontend: `http://127.0.0.1:5173` (or `http://localhost:5173`)
   - Backend API: `http://127.0.0.1:4000`
   - Health check: `http://127.0.0.1:4000/api/health`

### Verification Commands
```bash
npm run typecheck
npm test
npm run build
npm run test:e2e
```
