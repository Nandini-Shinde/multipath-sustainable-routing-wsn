import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from './db/connection.js';
import { buildApp } from './app.js';
import { parseCorsOrigins, resolveHost, resolvePort } from './config.js';

describe('Sustainable Routing Lab API Integration', () => {
  let app: FastifyInstance;
  let db: DatabaseSync;

  beforeAll(async () => {
    db = openDatabase(':memory:');
    const built = await buildApp({ db, seed: true, logger: false });
    app = built.app;
  });

  afterAll(async () => {
    await app.close();
    db.close();
  });

  it('GET /api/health reports seeded counts', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.status).toBe('ok');
    expect(body.counts.researchGaps).toBe(13);
    expect(body.counts.publications).toBeGreaterThanOrEqual(19);
    expect(body.counts.topologies).toBe(9);
  });

  it('serves all 13 research gaps, relationship graph, and 4 research programs', async () => {
    const gapsRes = await app.inject({ method: 'GET', url: '/api/gaps?program=B' });
    expect(gapsRes.statusCode).toBe(200);
    const bGaps = gapsRes.json().items as Array<{ id: string }>;
    expect(bGaps.map((g) => g.id)).toEqual(['G02', 'G06', 'G11']);

    const graphRes = await app.inject({ method: 'GET', url: '/api/gaps/graph' });
    expect(graphRes.statusCode).toBe(200);
    expect(graphRes.json().nodes).toHaveLength(17); // 4 programs + 13 gaps

    const progRes = await app.inject({ method: 'GET', url: '/api/programs' });
    expect(progRes.statusCode).toBe(200);
    expect(progRes.json().items).toHaveLength(4);
  });

  it('supports literature filtering, reading list toggles, and user reference creation', async () => {
    const searchRes = await app.inject({ method: 'GET', url: '/api/literature?search=FlockLab' });
    expect(searchRes.statusCode).toBe(200);
    expect(searchRes.json().items[0].doi).toBe('10.1145/2461381.2461402');

    const patchRes = await app.inject({
      method: 'PATCH',
      url: '/api/literature/pub-lim-2013',
      payload: { inReadingList: true, userNotes: 'Baseline synchronized trace profiling' },
    });
    expect(patchRes.statusCode).toBe(200);

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/literature',
      payload: {
        title: 'User Working Note on Correlation Estimation',
        authors: ['Lab Researcher'],
        year: 2026,
        venue: 'Internal Working Draft',
        abstractSummary: 'Working notes evaluating pairwise link outage estimators.',
        topic: 'Correlated Faults',
        relevantGapIds: ['G02'],
        methodology: 'Trace analysis',
        evaluationEnvironment: 'Simulator',
        evidenceClassification: 'Analytical / Optimization',
        provenance: 'user_hypothesis',
      },
    });
    expect(createRes.statusCode).toBe(201);
  });

  it('persists custom topologies, runs deterministic simulations, and evaluates sustainability', async () => {
    const createTopo = await app.inject({
      method: 'POST',
      url: '/api/topologies',
      payload: {
        name: 'API Test Mini Mesh',
        description: 'Custom 3-node test topology',
        nodes: [
          { id: 'SINK', label: 'SINK', role: 'sink', x: 400, y: 180, txRange: 220, initialEnergyJ: 100, residualEnergyJ: 100, storageCapacityJ: 100, harvestRateMw: 0, queueCapacity: 50, isTrafficSource: false },
          { id: 'R1', label: 'R1', role: 'relay', x: 250, y: 180, txRange: 220, initialEnergyJ: 5, residualEnergyJ: 5, storageCapacityJ: 5, harvestRateMw: 0, queueCapacity: 12, isTrafficSource: false },
          { id: 'S1', label: 'S1', role: 'sensor', x: 100, y: 180, txRange: 220, initialEnergyJ: 5, residualEnergyJ: 5, storageCapacityJ: 5, harvestRateMw: 0, queueCapacity: 12, isTrafficSource: true, trafficRatePerTick: 0.5 },
        ],
        links: [
          { id: 'S1-R1', source: 'S1', target: 'R1', distanceM: 150, baseReliability: 0.92, currentReliability: 0.92, bandwidthCapacity: 6 },
          { id: 'R1-SINK', source: 'R1', target: 'SINK', distanceM: 150, baseReliability: 0.95, currentReliability: 0.95, bandwidthCapacity: 6 },
        ],
      },
    });
    expect(createTopo.statusCode).toBe(201);
    const topoId = createTopo.json().id as string;

    const simRes = await app.inject({
      method: 'POST',
      url: '/api/simulations/run',
      payload: {
        topologyId: topoId,
        strategyId: 'threshold-feasibility-mpc',
        seed: 7,
        durationTicks: 40,
        tickDurationSec: 2,
        packetSizeBytes: 128,
        offeredLoadMultiplier: 1.0,
        reliabilityTarget: 0.9,
        deadlineTicks: 8,
        telemetryProbeInterval: 10,
        multipathCopies: 1,
        harvestUncertaintyStd: 0.2,
        brownoutThresholdFrac: 0.15,
        restartEnergyCostJ: 0.3,
        recoveryDurationTicks: 4,
        correlatedFailureSeverity: 0.5,
        distributionShiftTick: null,
        aiInferenceEnergyMj: 2.0,
        aiRetrainIntervalTicks: 20,
        lifetimeDefinition: 'first_node_death',
      },
    });
    expect(simRes.statusCode).toBe(201);
    const runId = simRes.json().id as string;

    const lcaRes = await app.inject({
      method: 'POST',
      url: '/api/sustainability/evaluate',
      payload: { simulationRunId: runId },
    });
    expect(lcaRes.statusCode).toBe(200);
    expect(lcaRes.json().lcaResult.totalLifecycleCarbonKgCo2).toBeGreaterThan(0);

    const delRes = await app.inject({ method: 'DELETE', url: `/api/topologies/${topoId}` });
    expect(delRes.statusCode).toBe(200);
  });

  it('persists workspace projects, hypotheses, notes, auth, and generates PDF/CSV/JSON/MD exports', async () => {
    // Test authentication flow
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'researcher@wsnlab.org', password: 'ResearchLab2026!' },
    });
    expect(loginRes.statusCode).toBe(200);
    const token = loginRes.json().token as string;

    const meRes = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json().user.email).toBe('researcher@wsnlab.org');

    const unauthMe = await app.inject({ method: 'GET', url: '/api/auth/me' });
    expect(unauthMe.statusCode).toBe(401);

    // Create project -> hypothesis -> note
    const projRes = await app.inject({
      method: 'POST',
      url: '/api/projects',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        title: 'Program B Intermittent Recovery Study',
        description: 'Testing reserve hysteresis under correlated cloud shadow.',
        programId: 'B',
        selectedGapIds: ['G02', 'G06'],
      },
    });
    expect(projRes.statusCode).toBe(201);
    const projId = projRes.json().id as string;

    const hypRes = await app.inject({
      method: 'POST',
      url: `/api/projects/${projId}/hypotheses`,
      payload: {
        title: 'Reserve Hysteresis Cuts Brownout Tax',
        statement: 'Maintaining 22% reserve margin halves total recovery energy E_recovery.',
        programId: 'B',
        gapIds: ['G06'],
        falsificationCriteria: 'Falsified if recoveryJ >= baseline single-path across 5 seeds.',
      },
    });
    expect(hypRes.statusCode).toBe(201);

    // Exports in all 4 formats
    for (const format of ['pdf', 'csv', 'json', 'markdown'] as const) {
      const expRes = await app.inject({
        method: 'POST',
        url: '/api/exports',
        payload: {
          title: `Gaps Verification Report (${format})`,
          format,
          scope: 'gaps',
          gapIds: ['G01', 'G02'],
        },
      });
      expect(expRes.statusCode).toBe(200);
      expect(expRes.rawPayload.byteLength).toBeGreaterThan(50);
      if (format === 'pdf') {
        expect(expRes.rawPayload.subarray(0, 4).toString('ascii')).toBe('%PDF');
      }
    }
  });

  it('supports configurable comma-separated CORS origins with credentials and rejects wildcards', async () => {
    expect(
      parseCorsOrigins(' https://wsn-web.onrender.com/ , http://localhost:5173 , *, https://wsn-web.onrender.com '),
    ).toEqual(['https://wsn-web.onrender.com', 'http://localhost:5173']);

    expect(resolvePort('10000')).toBe(10000);
    expect(resolvePort('')).toBe(4000);
    expect(resolveHost('0.0.0.0')).toBe('0.0.0.0');

    const corsDb = openDatabase(':memory:');
    const { app: corsApp } = await buildApp({
      db: corsDb,
      seed: true,
      logger: false,
      corsOrigin: 'https://wsn-web.onrender.com/, http://localhost:5173, *',
    });

    try {
      const allowedRes = await corsApp.inject({
        method: 'GET',
        url: '/api/health',
        headers: { origin: 'https://wsn-web.onrender.com' },
      });
      expect(allowedRes.statusCode).toBe(200);
      expect(allowedRes.headers['access-control-allow-origin']).toBe('https://wsn-web.onrender.com');
      expect(allowedRes.headers['access-control-allow-credentials']).toBe('true');

      const preflightRes = await corsApp.inject({
        method: 'OPTIONS',
        url: '/api/exports',
        headers: {
          origin: 'http://localhost:5173',
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'content-type,authorization',
        },
      });
      expect(preflightRes.statusCode).toBe(204);
      expect(preflightRes.headers['access-control-allow-origin']).toBe('http://localhost:5173');
      expect(preflightRes.headers['access-control-allow-credentials']).toBe('true');

      const disallowedRes = await corsApp.inject({
        method: 'GET',
        url: '/api/health',
        headers: { origin: 'https://untrusted.example.com' },
      });
      expect(disallowedRes.statusCode).toBe(200);
      expect(disallowedRes.headers['access-control-allow-origin']).toBeUndefined();
    } finally {
      await corsApp.close();
      corsDb.close();
    }
  });
});
