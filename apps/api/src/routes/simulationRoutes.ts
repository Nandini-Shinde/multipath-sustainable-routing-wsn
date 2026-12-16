import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import {
  benchmarkRunSchema,
  computeLifecycleSustainability,
  DEFAULT_SUSTAINABILITY_ASSUMPTIONS,
  runMultiSeedBenchmark,
  simulationConfigSchema,
  sustainabilityAssumptionsSchema,
  topologyCreateSchema,
  topologyUpdateSchema,
  type SimulationMetrics,
  type TopologyConfig,
  WsnSimulationEngine,
} from '@wsn-lab/shared';
import { z } from 'zod';
import { resolveOptionalUser } from '../services/authService.js';

function mapTopologyRow(row: Record<string, unknown>): TopologyConfig {
  return {
    id: String(row.id),
    name: String(row.name),
    presetType: String(row.preset_type) as TopologyConfig['presetType'],
    description: String(row.description),
    areaWidthM: Number(row.area_width_m),
    areaHeightM: Number(row.area_height_m),
    nodes: JSON.parse(String(row.nodes_json)),
    links: JSON.parse(String(row.links_json)),
    correlationZones: JSON.parse(String(row.correlation_zones_json)),
    isPreset: Boolean(row.is_preset),
    provenance: String(row.provenance) as TopologyConfig['provenance'],
  };
}

export async function registerSimulationRoutes(fastify: FastifyInstance, db: DatabaseSync) {
  fastify.get('/api/topologies', async () => {
    const rows = db
      .prepare('SELECT * FROM network_topologies ORDER BY is_preset DESC, updated_at DESC')
      .all() as Array<Record<string, unknown>>;
    return { items: rows.map(mapTopologyRow) };
  });

  fastify.get('/api/topologies/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const row = db.prepare('SELECT * FROM network_topologies WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Topology not found.' } });
    }
    return mapTopologyRow(row);
  });

  fastify.post('/api/topologies', async (request, reply) => {
    const parsed = topologyCreateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid topology configuration.', details: parsed.error.flatten() },
      });
    }
    const user = await resolveOptionalUser(request);
    const id = `topo-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const d = parsed.data;
    db.prepare(
      `INSERT INTO network_topologies (
        id, name, preset_type, description, area_width_m, area_height_m,
        nodes_json, links_json, correlation_zones_json, is_preset, provenance,
        owner_user_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'simulated', ?, ?, ?)`,
    ).run(
      id,
      d.name,
      d.presetType,
      d.description,
      d.areaWidthM,
      d.areaHeightM,
      JSON.stringify(d.nodes),
      JSON.stringify(d.links),
      JSON.stringify(d.correlationZones),
      user?.id ?? null,
      now,
      now,
    );
    const row = db.prepare('SELECT * FROM network_topologies WHERE id = ?').get(id) as Record<string, unknown>;
    return reply.code(201).send(mapTopologyRow(row));
  });

  fastify.patch('/api/topologies/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = db.prepare('SELECT * FROM network_topologies WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Topology not found.' } });
    }
    if (existing.is_preset) {
      return reply.code(403).send({
        error: { code: 'PRESET_IMMUTABLE', message: 'Built-in preset topologies cannot be overwritten. Save as a custom topology instead.' },
      });
    }
    const parsed = topologyUpdateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid topology update.', details: parsed.error.flatten() },
      });
    }
    const d = parsed.data;
    db.prepare(
      `UPDATE network_topologies SET
        name = COALESCE(?, name),
        description = COALESCE(?, description),
        nodes_json = COALESCE(?, nodes_json),
        links_json = COALESCE(?, links_json),
        correlation_zones_json = COALESCE(?, correlation_zones_json),
        updated_at = ?
       WHERE id = ?`,
    ).run(
      d.name ?? null,
      d.description ?? null,
      d.nodes ? JSON.stringify(d.nodes) : null,
      d.links ? JSON.stringify(d.links) : null,
      d.correlationZones ? JSON.stringify(d.correlationZones) : null,
      new Date().toISOString(),
      id,
    );
    const updated = db.prepare('SELECT * FROM network_topologies WHERE id = ?').get(id) as Record<string, unknown>;
    return mapTopologyRow(updated);
  });

  fastify.delete('/api/topologies/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = db.prepare('SELECT id, is_preset FROM network_topologies WHERE id = ?').get(id) as { id: string; is_preset: number } | undefined;
    if (!existing) {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Topology not found.' } });
    }
    if (existing.is_preset) {
      return reply.code(403).send({ error: { code: 'PRESET_IMMUTABLE', message: 'Preset topologies cannot be deleted.' } });
    }
    db.prepare('DELETE FROM network_topologies WHERE id = ?').run(id);
    return { deleted: true, id };
  });

  fastify.get('/api/simulations', async () => {
    const rows = db
      .prepare(
        `SELECT sr.id, sr.topology_id, nt.name AS topology_name, sr.strategy_id,
                sr.total_energy_j, sr.energy_per_useful_obs_j, sr.pdr,
                sr.service_on_time_ratio, sr.mean_aoi_ticks, sr.p95_delay_ticks,
                sr.lifetime_ticks, sr.service_uptime_ratio, sr.created_at,
                sc.seed, sc.duration_ticks, sc.lifetime_definition
         FROM simulation_runs sr
         JOIN network_topologies nt ON nt.id = sr.topology_id
         JOIN simulation_configurations sc ON sc.id = sr.config_id
         ORDER BY sr.created_at DESC
         LIMIT 50`,
      )
      .all();
    return { items: rows };
  });

  fastify.get('/api/simulations/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const row = db.prepare('SELECT * FROM simulation_runs WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Simulation run not found.' } });
    }
    const cfg = db.prepare('SELECT * FROM simulation_configurations WHERE id = ?').get(String(row.config_id)) as Record<string, unknown>;
    return {
      id: String(row.id),
      topologyId: String(row.topology_id),
      strategyId: String(row.strategy_id),
      createdAt: String(row.created_at),
      config: {
        topologyId: String(cfg.topology_id),
        strategyId: String(cfg.strategy_id),
        seed: Number(cfg.seed),
        durationTicks: Number(cfg.duration_ticks),
        tickDurationSec: Number(cfg.tick_duration_sec),
        packetSizeBytes: Number(cfg.packet_size_bytes),
        offeredLoadMultiplier: Number(cfg.offered_load_multiplier),
        reliabilityTarget: Number(cfg.reliability_target),
        deadlineTicks: Number(cfg.deadline_ticks),
        telemetryProbeInterval: Number(cfg.telemetry_probe_interval),
        multipathCopies: Number(cfg.multipath_copies),
        harvestUncertaintyStd: Number(cfg.harvest_uncertainty_std),
        brownoutThresholdFrac: Number(cfg.brownout_threshold_frac),
        restartEnergyCostJ: Number(cfg.restart_energy_cost_j),
        recoveryDurationTicks: Number(cfg.recovery_duration_ticks),
        correlatedFailureSeverity: Number(cfg.correlated_failure_severity),
        distributionShiftTick: cfg.distribution_shift_tick !== null ? Number(cfg.distribution_shift_tick) : null,
        aiInferenceEnergyMj: Number(cfg.ai_inference_energy_mj),
        aiRetrainIntervalTicks: Number(cfg.ai_retrain_interval_ticks),
        lifetimeDefinition: String(cfg.lifetime_definition),
      },
      metrics: JSON.parse(String(row.metrics_json)),
      telemetryHistory: JSON.parse(String(row.telemetry_history_json)),
      recentEvents: JSON.parse(String(row.events_json)),
      nodes: JSON.parse(String(row.final_nodes_json)),
      links: JSON.parse(String(row.final_links_json)),
    };
  });

  fastify.post('/api/simulations/run', async (request, reply) => {
    const parsed = simulationConfigSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid simulation configuration.', details: parsed.error.flatten() },
      });
    }
    const cfg = parsed.data;
    const topoRow = db.prepare('SELECT * FROM network_topologies WHERE id = ?').get(cfg.topologyId) as Record<string, unknown> | undefined;
    if (!topoRow) {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: `Topology ${cfg.topologyId} not found.` } });
    }
    const topology = mapTopologyRow(topoRow);
    const engine = new WsnSimulationEngine(topology, cfg);
    const snap = engine.runToCompletion();
    const user = await resolveOptionalUser(request);

    const cfgId = `cfg-${crypto.randomUUID().slice(0, 8)}`;
    const runId = `sim-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();

    db.exec('BEGIN');
    try {
      db.prepare(
        `INSERT INTO simulation_configurations (
          id, topology_id, strategy_id, seed, duration_ticks, tick_duration_sec, packet_size_bytes,
          offered_load_multiplier, reliability_target, deadline_ticks, telemetry_probe_interval,
          multipath_copies, harvest_uncertainty_std, brownout_threshold_frac, restart_energy_cost_j,
          recovery_duration_ticks, correlated_failure_severity, distribution_shift_tick,
          ai_inference_energy_mj, ai_retrain_interval_ticks, lifetime_definition, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        cfgId,
        cfg.topologyId,
        cfg.strategyId,
        cfg.seed,
        cfg.durationTicks,
        cfg.tickDurationSec,
        cfg.packetSizeBytes,
        cfg.offeredLoadMultiplier,
        cfg.reliabilityTarget,
        cfg.deadlineTicks,
        cfg.telemetryProbeInterval,
        cfg.multipathCopies,
        cfg.harvestUncertaintyStd,
        cfg.brownoutThresholdFrac,
        cfg.restartEnergyCostJ,
        cfg.recoveryDurationTicks,
        cfg.correlatedFailureSeverity,
        cfg.distributionShiftTick,
        cfg.aiInferenceEnergyMj,
        cfg.aiRetrainIntervalTicks,
        cfg.lifetimeDefinition,
        now,
      );

      db.prepare(
        `INSERT INTO simulation_runs (
          id, config_id, topology_id, strategy_id, owner_user_id,
          total_energy_j, energy_per_useful_obs_j, pdr, service_on_time_ratio,
          mean_aoi_ticks, p95_delay_ticks, lifetime_ticks, service_uptime_ratio,
          metrics_json, telemetry_history_json, events_json, final_nodes_json, final_links_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        runId,
        cfgId,
        cfg.topologyId,
        cfg.strategyId,
        user?.id ?? null,
        snap.metrics.totalEnergyJ,
        snap.metrics.energyPerUsefulObservationJ,
        snap.metrics.packetDeliveryRatio,
        snap.metrics.serviceEquivalentOnTimeRatio,
        snap.metrics.meanAoITicks,
        snap.metrics.p95DelayTicks,
        snap.metrics.lifetimeTicks,
        snap.metrics.serviceUptimeRatio,
        JSON.stringify(snap.metrics),
        JSON.stringify(snap.telemetryHistory),
        JSON.stringify(snap.recentEvents),
        JSON.stringify(snap.nodes),
        JSON.stringify(snap.links),
        now,
      );
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return reply.code(201).send({ id: runId, configId: cfgId, snapshot: snap });
  });

  fastify.delete('/api/simulations/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const res = db.prepare('DELETE FROM simulation_runs WHERE id = ?').run(id);
    if (res.changes === 0) {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Simulation run not found.' } });
    }
    return { deleted: true, id };
  });

  fastify.get('/api/benchmarks', async () => {
    const rows = db
      .prepare(
        `SELECT sc.*, nt.name AS topology_name
         FROM saved_comparisons sc
         JOIN network_topologies nt ON nt.id = sc.topology_id
         ORDER BY sc.created_at DESC`,
      )
      .all() as Array<Record<string, unknown>>;

    return {
      items: rows.map((r) => ({
        id: String(r.id),
        title: String(r.title),
        topologyId: String(r.topology_id),
        topologyName: String(r.topology_name),
        seedCount: Number(r.seed_count),
        baseSeed: Number(r.base_seed),
        strategyIds: JSON.parse(String(r.strategy_ids_json)),
        baseConfig: JSON.parse(String(r.base_config_json)),
        results: JSON.parse(String(r.results_json)),
        createdAt: String(r.created_at),
      })),
    };
  });

  fastify.post('/api/benchmarks/run', async (request, reply) => {
    const parsed = benchmarkRunSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid benchmark specification.', details: parsed.error.flatten() },
      });
    }
    const b = parsed.data;
    const topoRow = db.prepare('SELECT * FROM network_topologies WHERE id = ?').get(b.topologyId) as Record<string, unknown> | undefined;
    if (!topoRow) {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Topology not found.' } });
    }
    const topology = mapTopologyRow(topoRow);
    const results = runMultiSeedBenchmark(topology, b.strategyIds, b.baseConfig, b.baseSeed, b.seedCount);
    const user = await resolveOptionalUser(request);
    const id = `bench-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO saved_comparisons (
        id, title, topology_id, owner_user_id, seed_count, base_seed,
        strategy_ids_json, base_config_json, results_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      b.title,
      b.topologyId,
      user?.id ?? null,
      b.seedCount,
      b.baseSeed,
      JSON.stringify(b.strategyIds),
      JSON.stringify(b.baseConfig),
      JSON.stringify(results),
      now,
    );

    return reply.code(201).send({
      id,
      title: b.title,
      topologyId: b.topologyId,
      topologyName: topology.name,
      seedCount: b.seedCount,
      baseSeed: b.baseSeed,
      strategyIds: b.strategyIds,
      baseConfig: b.baseConfig,
      results,
      createdAt: now,
    });
  });

  fastify.post('/api/sustainability/evaluate', async (request, reply) => {
    const bodySchema = z.object({
      simulationRunId: z.string().optional(),
      assumptions: sustainabilityAssumptionsSchema.optional(),
    });
    const parsed = bodySchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid sustainability assumptions.', details: parsed.error.flatten() },
      });
    }

    const runRow = (parsed.data.simulationRunId
      ? db.prepare('SELECT * FROM simulation_runs WHERE id = ?').get(parsed.data.simulationRunId)
      : db.prepare('SELECT * FROM simulation_runs ORDER BY created_at DESC LIMIT 1').get()) as Record<string, unknown> | undefined;

    if (!runRow) {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'No simulation run found.' } });
    }
    const cfg = db.prepare('SELECT * FROM simulation_configurations WHERE id = ?').get(String(runRow.config_id)) as Record<string, unknown>;
    const metrics = JSON.parse(String(runRow.metrics_json)) as SimulationMetrics;
    const nodes = JSON.parse(String(runRow.final_nodes_json)) as Array<{ role: string; initialEnergyJ: number }>;
    const initialTotal = nodes.filter((n) => n.role !== 'sink').reduce((s, n) => s + n.initialEnergyJ, 0);
    const assumptions = parsed.data.assumptions ?? DEFAULT_SUSTAINABILITY_ASSUMPTIONS;

    const lca = computeLifecycleSustainability(
      metrics,
      nodes.length,
      initialTotal,
      Number(cfg.tick_duration_sec),
      Number(cfg.duration_ticks),
      assumptions,
    );

    return {
      simulationRunId: String(runRow.id),
      strategyId: String(runRow.strategy_id),
      simulationMetrics: metrics,
      lcaResult: lca,
      provenance: 'simulated + modeled_estimate',
    };
  });
}
