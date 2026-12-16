import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DatabaseSync } from 'node:sqlite';
import {
  buildPresetTopologies,
  RESEARCH_GAPS,
  RESEARCH_PROGRAMS,
  ROUTING_STRATEGIES,
  runMultiSeedBenchmark,
  VERIFIED_PUBLICATIONS,
  WsnSimulationEngine,
} from '@wsn-lab/shared';
import { openDatabase } from './connection.js';
import { runMigrations } from './migrate.js';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function seedDatabase(db: DatabaseSync): void {
  runMigrations(db);

  const now = new Date().toISOString();

  db.exec('BEGIN');
  try {
    // 1. Demo researcher account (for auth testing & private projects)
    const userExists = db.prepare('SELECT id FROM users WHERE id = ?').get('user-lead-researcher');
    if (!userExists) {
      db.prepare(
        `INSERT INTO users (id, name, email, password_hash, affiliation, role, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        'user-lead-researcher',
        'Dr. Elena Vance',
        'researcher@wsnlab.org',
        hashPassword('ResearchLab2026!'),
        'Distributed Sensor Systems Group',
        'lead_researcher',
        now,
      );
    }

    // 2. Research Programs A..D
    const upsertProgram = db.prepare(`
      INSERT INTO research_programs (
        id, code, title, research_question, motivation, minimum_contribution,
        difficulty_assessment, difficulty_rationale, evaluation_requirements_json,
        potential_limitations_json, provenance
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        code=excluded.code, title=excluded.title, research_question=excluded.research_question,
        motivation=excluded.motivation, minimum_contribution=excluded.minimum_contribution,
        difficulty_assessment=excluded.difficulty_assessment, difficulty_rationale=excluded.difficulty_rationale,
        evaluation_requirements_json=excluded.evaluation_requirements_json,
        potential_limitations_json=excluded.potential_limitations_json, provenance=excluded.provenance
    `);

    for (const prog of RESEARCH_PROGRAMS) {
      upsertProgram.run(
        prog.id,
        prog.code,
        prog.title,
        prog.researchQuestion,
        prog.motivation,
        prog.minimumContribution,
        prog.difficultyAssessment,
        prog.difficultyRationale,
        JSON.stringify(prog.evaluationRequirements),
        JSON.stringify(prog.potentialLimitations),
        prog.provenance,
      );
    }

    // 3. Research Gaps G01..G13
    const upsertGap = db.prepare(`
      INSERT INTO research_gaps (
        id, title, cluster, unresolved_question, summary,
        existing_approaches_json, existing_limitations_json, candidate_approaches_json,
        evaluation_criteria_json, falsification_conditions_json,
        problem_evidence_confidence, feasibility_assessment, novelty_assessment,
        qualitative_note, provenance
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title=excluded.title, cluster=excluded.cluster, unresolved_question=excluded.unresolved_question,
        summary=excluded.summary, existing_approaches_json=excluded.existing_approaches_json,
        existing_limitations_json=excluded.existing_limitations_json,
        candidate_approaches_json=excluded.candidate_approaches_json,
        evaluation_criteria_json=excluded.evaluation_criteria_json,
        falsification_conditions_json=excluded.falsification_conditions_json,
        problem_evidence_confidence=excluded.problem_evidence_confidence,
        feasibility_assessment=excluded.feasibility_assessment,
        novelty_assessment=excluded.novelty_assessment,
        qualitative_note=excluded.qualitative_note, provenance=excluded.provenance
    `);

    for (const gap of RESEARCH_GAPS) {
      upsertGap.run(
        gap.id,
        gap.title,
        gap.cluster,
        gap.unresolvedQuestion,
        gap.summary,
        JSON.stringify(gap.existingApproaches),
        JSON.stringify(gap.existingLimitations),
        JSON.stringify(gap.candidateApproaches),
        JSON.stringify(gap.evaluationCriteria),
        JSON.stringify(gap.falsificationConditions),
        gap.problemEvidenceConfidence,
        gap.feasibilityAssessment,
        gap.noveltyAssessment,
        gap.qualitativeNote,
        gap.provenance,
      );
    }

    // Refresh program_gaps and gap_relationships
    db.exec('DELETE FROM program_gaps; DELETE FROM gap_relationships;');
    const insertProgGap = db.prepare('INSERT OR IGNORE INTO program_gaps (program_id, gap_id) VALUES (?, ?)');
    for (const prog of RESEARCH_PROGRAMS) {
      for (const gid of prog.primaryGapIds) {
        insertProgGap.run(prog.id, gid);
      }
    }
    const insertGapRel = db.prepare(
      'INSERT INTO gap_relationships (source_gap_id, target_gap_id, relationship_type, justification) VALUES (?, ?, ?, ?)',
    );
    for (const gap of RESEARCH_GAPS) {
      for (const rel of gap.relatedGaps) {
        insertGapRel.run(gap.id, rel.targetGapId, rel.relationshipType, rel.justification);
      }
    }

    // 4. Verified Publications
    const upsertPub = db.prepare(`
      INSERT INTO publications (
        id, title, authors_json, year, venue, doi, url, abstract_summary, topic,
        methodology, evaluation_environment, key_findings_json, known_limitations_json,
        evidence_classification, provenance, metadata_status, missing_fields_note
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title=excluded.title, authors_json=excluded.authors_json, year=excluded.year,
        venue=excluded.venue, doi=excluded.doi, url=excluded.url,
        abstract_summary=excluded.abstract_summary, topic=excluded.topic,
        methodology=excluded.methodology, evaluation_environment=excluded.evaluation_environment,
        key_findings_json=excluded.key_findings_json, known_limitations_json=excluded.known_limitations_json,
        evidence_classification=excluded.evidence_classification, provenance=excluded.provenance,
        metadata_status=excluded.metadata_status, missing_fields_note=excluded.missing_fields_note
    `);

    db.exec('DELETE FROM publication_gaps; DELETE FROM program_publications;');
    const insertPubGap = db.prepare('INSERT OR IGNORE INTO publication_gaps (publication_id, gap_id) VALUES (?, ?)');
    for (const pub of VERIFIED_PUBLICATIONS) {
      upsertPub.run(
        pub.id,
        pub.title,
        JSON.stringify(pub.authors),
        pub.year,
        pub.venue,
        pub.doi,
        pub.url,
        pub.abstractSummary,
        pub.topic,
        pub.methodology,
        pub.evaluationEnvironment,
        JSON.stringify(pub.keyFindings),
        JSON.stringify(pub.knownLimitations),
        pub.evidenceClassification,
        pub.provenance,
        pub.metadataStatus,
        pub.missingFieldsNote ?? null,
      );
      for (const gid of pub.relevantGapIds) {
        insertPubGap.run(pub.id, gid);
      }
    }

    const insertProgPub = db.prepare(
      'INSERT OR IGNORE INTO program_publications (program_id, publication_id) VALUES (?, ?)',
    );
    for (const prog of RESEARCH_PROGRAMS) {
      for (const pid of prog.relatedPublicationIds) {
        insertProgPub.run(prog.id, pid);
      }
    }

    // 5. Routing Strategies
    const upsertStrat = db.prepare(`
      INSERT INTO routing_strategies (
        id, engine_strategy_id, name, family, is_runnable, operating_principle,
        relevant_metrics_json, strengths_json, limitations_json, suitable_scenarios_json,
        energy_implications, reliability_implications, complexity_json, provenance
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        engine_strategy_id=excluded.engine_strategy_id, name=excluded.name, family=excluded.family,
        is_runnable=excluded.is_runnable, operating_principle=excluded.operating_principle,
        relevant_metrics_json=excluded.relevant_metrics_json, strengths_json=excluded.strengths_json,
        limitations_json=excluded.limitations_json, suitable_scenarios_json=excluded.suitable_scenarios_json,
        energy_implications=excluded.energy_implications,
        reliability_implications=excluded.reliability_implications,
        complexity_json=excluded.complexity_json, provenance=excluded.provenance
    `);

    db.exec('DELETE FROM strategy_gaps; DELETE FROM strategy_publications;');
    const insertStratGap = db.prepare('INSERT OR IGNORE INTO strategy_gaps (strategy_id, gap_id) VALUES (?, ?)');
    const insertStratPub = db.prepare(
      'INSERT OR IGNORE INTO strategy_publications (strategy_id, publication_id) VALUES (?, ?)',
    );
    for (const s of ROUTING_STRATEGIES) {
      upsertStrat.run(
        s.id,
        s.engineStrategyId,
        s.name,
        s.family,
        s.isRunnableInSimulator ? 1 : 0,
        s.operatingPrinciple,
        JSON.stringify(s.relevantMetrics),
        JSON.stringify(s.strengths),
        JSON.stringify(s.limitations),
        JSON.stringify(s.suitableScenarios),
        s.energyImplications,
        s.reliabilityImplications,
        JSON.stringify(s.complexity),
        s.provenance,
      );
      for (const gid of s.relevantGapIds) insertStratGap.run(s.id, gid);
      for (const pid of s.precedentPublicationIds) insertStratPub.run(s.id, pid);
    }

    // 6. Preset Network Topologies
    const presets = buildPresetTopologies();
    const upsertTopo = db.prepare(`
      INSERT INTO network_topologies (
        id, name, preset_type, description, area_width_m, area_height_m,
        nodes_json, links_json, correlation_zones_json, is_preset, provenance,
        owner_user_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name=excluded.name, preset_type=excluded.preset_type, description=excluded.description,
        nodes_json=excluded.nodes_json, links_json=excluded.links_json,
        correlation_zones_json=excluded.correlation_zones_json, updated_at=excluded.updated_at
    `);
    for (const topo of presets) {
      upsertTopo.run(
        topo.id,
        topo.name,
        topo.presetType,
        topo.description,
        topo.areaWidthM,
        topo.areaHeightM,
        JSON.stringify(topo.nodes),
        JSON.stringify(topo.links),
        JSON.stringify(topo.correlationZones),
        1,
        topo.provenance,
        null,
        now,
        now,
      );
    }

    // 7. Seed one baseline SimulationRun + one multi-seed Benchmark Comparison from the real engine
    const simCount = db.prepare('SELECT COUNT(*) AS cnt FROM simulation_runs').get() as { cnt: number };
    if (simCount.cnt === 0) {
      const gridTopo = presets.find((p) => p.id === 'preset-grid')!;
      const simCfg = {
        topologyId: gridTopo.id,
        strategyId: 'multipath-braided-correlated' as const,
        seed: 101,
        durationTicks: 80,
        tickDurationSec: 2,
        packetSizeBytes: 128,
        offeredLoadMultiplier: 1.0,
        reliabilityTarget: 0.9,
        deadlineTicks: 10,
        telemetryProbeInterval: 10,
        multipathCopies: 2,
        harvestUncertaintyStd: 0.2,
        brownoutThresholdFrac: 0.15,
        restartEnergyCostJ: 0.35,
        recoveryDurationTicks: 4,
        correlatedFailureSeverity: 0.75,
        distributionShiftTick: 45,
        aiInferenceEnergyMj: 2.5,
        aiRetrainIntervalTicks: 25,
        lifetimeDefinition: 'first_node_death' as const,
      };
      const engine = new WsnSimulationEngine(gridTopo, simCfg);
      const snap = engine.runToCompletion();

      db.prepare(
        `INSERT INTO simulation_configurations (
          id, topology_id, strategy_id, seed, duration_ticks, tick_duration_sec, packet_size_bytes,
          offered_load_multiplier, reliability_target, deadline_ticks, telemetry_probe_interval,
          multipath_copies, harvest_uncertainty_std, brownout_threshold_frac, restart_energy_cost_j,
          recovery_duration_ticks, correlated_failure_severity, distribution_shift_tick,
          ai_inference_energy_mj, ai_retrain_interval_ticks, lifetime_definition, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        'cfg-seed-baseline-1',
        simCfg.topologyId,
        simCfg.strategyId,
        simCfg.seed,
        simCfg.durationTicks,
        simCfg.tickDurationSec,
        simCfg.packetSizeBytes,
        simCfg.offeredLoadMultiplier,
        simCfg.reliabilityTarget,
        simCfg.deadlineTicks,
        simCfg.telemetryProbeInterval,
        simCfg.multipathCopies,
        simCfg.harvestUncertaintyStd,
        simCfg.brownoutThresholdFrac,
        simCfg.restartEnergyCostJ,
        simCfg.recoveryDurationTicks,
        simCfg.correlatedFailureSeverity,
        simCfg.distributionShiftTick,
        simCfg.aiInferenceEnergyMj,
        simCfg.aiRetrainIntervalTicks,
        simCfg.lifetimeDefinition,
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
        'sim-seed-baseline-1',
        'cfg-seed-baseline-1',
        simCfg.topologyId,
        simCfg.strategyId,
        null,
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
    }

    const compCount = db.prepare('SELECT COUNT(*) AS cnt FROM saved_comparisons').get() as { cnt: number };
    if (compCount.cnt === 0) {
      const bottle = presets.find((p) => p.id === 'preset-bottleneck')!;
      const baseCfg = {
        durationTicks: 70,
        tickDurationSec: 2,
        packetSizeBytes: 128,
        offeredLoadMultiplier: 1.4,
        reliabilityTarget: 0.9,
        deadlineTicks: 10,
        telemetryProbeInterval: 8,
        multipathCopies: 2,
        harvestUncertaintyStd: 0.2,
        brownoutThresholdFrac: 0.15,
        restartEnergyCostJ: 0.35,
        recoveryDurationTicks: 4,
        correlatedFailureSeverity: 0.65,
        distributionShiftTick: 35,
        aiInferenceEnergyMj: 2.5,
        aiRetrainIntervalTicks: 25,
        lifetimeDefinition: 'first_node_death' as const,
      };
      const strategies = [
        'single-path-min-hop',
        'multipath-disjoint-aomdv',
        'congestion-admission-backpressure',
        'threshold-feasibility-mpc',
        'q-learning-adaptive',
      ] as const;
      const results = runMultiSeedBenchmark(bottle, [...strategies], baseCfg, 101, 5);
      db.prepare(
        `INSERT INTO saved_comparisons (
          id, title, topology_id, owner_user_id, seed_count, base_seed,
          strategy_ids_json, base_config_json, results_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        'bench-seed-bottleneck-5',
        'Bottleneck Load & AI Overhead Baseline (5 Seeds)',
        bottle.id,
        null,
        5,
        101,
        JSON.stringify(strategies),
        JSON.stringify(baseCfg),
        JSON.stringify(results),
        now,
      );
    }

    // 8. Seed initial Public Research Project + Hypotheses + Notes
    const projCount = db.prepare('SELECT COUNT(*) AS cnt FROM research_projects').get() as { cnt: number };
    if (projCount.cnt === 0) {
      db.prepare(
        `INSERT INTO research_projects (id, title, description, program_id, status, owner_user_id, is_public, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        'proj-program-a-benchmark',
        'Full-Cost Service-Equivalent Break-Even Study',
        'Empirical simulation study investigating when multipath telemetry probing (G01) and AI inference/retraining (G08) fail to break even against equally informed non-AI feasibility heuristics under service-equivalent denominators (G05).',
        'A',
        'analyzing',
        'user-lead-researcher',
        1,
        now,
        now,
      );

      for (const gid of ['G01', 'G05', 'G08', 'G12']) {
        db.prepare('INSERT OR IGNORE INTO project_gaps (project_id, gap_id) VALUES (?, ?)').run(
          'proj-program-a-benchmark',
          gid,
        );
      }

      db.prepare(
        `INSERT INTO research_hypotheses (id, project_id, title, statement, program_id, falsification_criteria, status, gap_ids_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        'hyp-g01-breakeven',
        'proj-program-a-benchmark',
        'H1: Telemetry Break-Even Threshold Under Low Loss',
        'When baseline link PRR exceeds 0.88 and probe interval <= 8 ticks, AOMDV-style proactive multipath consumes more total energy per unique on-time observation than single-path ARQ once E_control and E_rx_listen are included.',
        'A',
        'Falsified if 5-seed mean energyPerUsefulObservationJ of multipath-disjoint-aomdv is lower than single-path-min-hop with non-overlapping 95% CIs at PRR >= 0.88.',
        'testing',
        JSON.stringify(['G01', 'G05']),
        now,
        now,
      );

      db.prepare(
        `INSERT INTO research_hypotheses (id, project_id, title, statement, program_id, falsification_criteria, status, gap_ids_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        'hyp-g08-mpc-vs-rl',
        'proj-program-a-benchmark',
        'H2: Iso-Information MPC Dominance Under Shift',
        'Under an abrupt distribution shift at tick 35, threshold-feasibility-mpc achieves equal or higher unique on-time delivery and lower total energy per useful observation than tabular Q-learning once E_learning and exploration regret are counted.',
        'D',
        'Falsified if q-learning-adaptive achieves statistically superior on-time delivery and lower total energy per useful observation over 5 seeds.',
        'testing',
        JSON.stringify(['G08', 'G09']),
        now,
        now,
      );

      db.prepare(
        `INSERT INTO research_notes (id, project_id, title, content, linked_gap_id, linked_simulation_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        'note-initial-protocol',
        'proj-program-a-benchmark',
        'Experimental Protocol: Energy Boundary & Replication Unit',
        'Treat each independent PRNG seed run (N >= 5) as a statistical experimental unit. Never compute confidence intervals over autocorrelated packet arrivals inside a single simulation trace. Ensure suppressed demand in admission-control runs stays visible in denominator calculations.',
        'G12',
        'sim-seed-baseline-1',
        now,
        now,
      );
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const db = openDatabase();
  seedDatabase(db);
  console.log('Database seeded successfully with research gaps, programs, verified literature, topologies, and baseline runs.');
  db.close();
}
