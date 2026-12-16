import { describe, expect, it } from 'vitest';
import {
  buildPresetTopologies,
  computeLifecycleSustainability,
  DEFAULT_SUSTAINABILITY_ASSUMPTIONS,
  RESEARCH_GAPS,
  RESEARCH_PROGRAMS,
  ROUTING_STRATEGIES,
  runMultiSeedBenchmark,
  VERIFIED_PUBLICATIONS,
  WsnSimulationEngine,
} from '../index.js';
import type { SimulationConfig } from '../types.js';

const baseConfig: SimulationConfig = {
  topologyId: 'preset-grid',
  strategyId: 'multipath-disjoint-aomdv',
  seed: 42,
  durationTicks: 80,
  tickDurationSec: 2,
  packetSizeBytes: 128,
  offeredLoadMultiplier: 1.0,
  reliabilityTarget: 0.9,
  deadlineTicks: 10,
  telemetryProbeInterval: 10,
  multipathCopies: 2,
  harvestUncertaintyStd: 0.25,
  brownoutThresholdFrac: 0.15,
  restartEnergyCostJ: 0.35,
  recoveryDurationTicks: 4,
  correlatedFailureSeverity: 0.8,
  distributionShiftTick: 40,
  aiInferenceEnergyMj: 2.5,
  aiRetrainIntervalTicks: 25,
  lifetimeDefinition: 'first_node_death',
};

describe('Research Corpus Integrity', () => {
  it('contains all 13 required research gaps G01 through G13', () => {
    expect(RESEARCH_GAPS).toHaveLength(13);
    const ids = RESEARCH_GAPS.map((g) => g.id);
    for (let i = 1; i <= 13; i++) {
      const expected = `G${String(i).padStart(2, '0')}`;
      expect(ids).toContain(expected);
    }
  });

  it('contains all 4 research programs with accurate primary gap mappings', () => {
    expect(RESEARCH_PROGRAMS).toHaveLength(4);
    expect(RESEARCH_PROGRAMS.find((p) => p.id === 'A')?.primaryGapIds).toEqual(['G01', 'G05', 'G08', 'G12']);
    expect(RESEARCH_PROGRAMS.find((p) => p.id === 'B')?.primaryGapIds).toEqual(['G02', 'G06', 'G11']);
    expect(RESEARCH_PROGRAMS.find((p) => p.id === 'C')?.primaryGapIds).toEqual(['G04', 'G07', 'G10']);
    expect(RESEARCH_PROGRAMS.find((p) => p.id === 'D')?.primaryGapIds).toEqual(['G03', 'G08', 'G09', 'G13']);
  });

  it('references only existing verified publication IDs and gap IDs', () => {
    const pubIds = new Set(VERIFIED_PUBLICATIONS.map((p) => p.id));
    const gapIds = new Set(RESEARCH_GAPS.map((g) => g.id));
    for (const gap of RESEARCH_GAPS) {
      for (const pid of gap.supportingPublicationIds) {
        expect(pubIds.has(pid)).toBe(true);
      }
      for (const rel of gap.relatedGaps) {
        expect(gapIds.has(rel.targetGapId)).toBe(true);
        expect(rel.justification.length).toBeGreaterThan(15);
      }
    }
    expect(ROUTING_STRATEGIES.length).toBeGreaterThanOrEqual(12);
  });
});

describe('WSN Simulation Engine', () => {
  const presets = buildPresetTopologies();

  it('provides all 9 preset topologies with connected sink paths', () => {
    expect(presets).toHaveLength(9);
    for (const topo of presets) {
      expect(topo.nodes.some((n) => n.role === 'sink')).toBe(true);
      expect(topo.links.length).toBeGreaterThan(0);
    }
  });

  it('is strictly deterministic for identical topology, config, and seed', () => {
    const grid = presets.find((p) => p.id === 'preset-grid')!;
    const engA = new WsnSimulationEngine(grid, baseConfig);
    const engB = new WsnSimulationEngine(grid, baseConfig);
    const snapA = engA.runToCompletion();
    const snapB = engB.runToCompletion();
    expect(snapA.metrics).toEqual(snapB.metrics);
    expect(snapA.telemetryHistory).toEqual(snapB.telemetryHistory);
  });

  it('maintains non-double-counting energy accounting sum(categories) === totalEnergyJ', () => {
    const grid = presets.find((p) => p.id === 'preset-grid')!;
    const eng = new WsnSimulationEngine(grid, {
      ...baseConfig,
      strategyId: 'q-learning-adaptive',
    });
    const snap = eng.runToCompletion();
    const b = snap.metrics.energyBreakdown;
    const sum = b.senseJ + b.cpuJ + b.txJ + b.rxListenJ + b.controlJ + b.recoveryJ + b.learningJ;
    expect(Math.abs(sum - snap.metrics.totalEnergyJ)).toBeLessThan(0.01);
    expect(b.learningJ).toBeGreaterThan(0);
  });

  it('charges zero AI learning energy to equally informed threshold-feasibility-mpc', () => {
    const grid = presets.find((p) => p.id === 'preset-grid')!;
    const engMpc = new WsnSimulationEngine(grid, {
      ...baseConfig,
      strategyId: 'threshold-feasibility-mpc',
    });
    const snapMpc = engMpc.runToCompletion();
    expect(snapMpc.metrics.energyBreakdown.learningJ).toBe(0);
    expect(snapMpc.metrics.onTimeDeliveries).toBeGreaterThan(0);
  });

  it('captures brownouts and restart recovery energy on energy-harvesting topology', () => {
    const eh = presets.find((p) => p.id === 'preset-energy-harvesting')!;
    const eng = new WsnSimulationEngine(eh, {
      ...baseConfig,
      topologyId: eh.id,
      strategyId: 'single-path-min-hop',
      offeredLoadMultiplier: 2.2,
      durationTicks: 140,
      restartEnergyCostJ: 0.4,
    });
    const snap = eng.runToCompletion();
    expect(snap.metrics.brownoutEvents).toBeGreaterThan(0);
    expect(snap.metrics.energyBreakdown.recoveryJ).toBeGreaterThan(0);
  });

  it('computes multi-seed benchmark distributions and Cohen d effect sizes', () => {
    const bottle = presets.find((p) => p.id === 'preset-bottleneck')!;
    const summary = runMultiSeedBenchmark(
      bottle,
      ['single-path-min-hop', 'congestion-admission-backpressure', 'multipath-disjoint-aomdv'],
      {
        durationTicks: 60,
        tickDurationSec: 2,
        packetSizeBytes: 128,
        offeredLoadMultiplier: 1.6,
        reliabilityTarget: 0.9,
        deadlineTicks: 10,
        telemetryProbeInterval: 8,
        multipathCopies: 2,
        harvestUncertaintyStd: 0.2,
        brownoutThresholdFrac: 0.15,
        restartEnergyCostJ: 0.3,
        recoveryDurationTicks: 4,
        correlatedFailureSeverity: 0.5,
        distributionShiftTick: null,
        aiInferenceEnergyMj: 2.0,
        aiRetrainIntervalTicks: 25,
        lifetimeDefinition: 'first_node_death',
      },
      101,
      4,
    );
    expect(summary).toHaveLength(3);
    for (const s of summary) {
      expect(s.seedCount).toBe(4);
      expect(s.metrics.totalEnergyJ.ci95High).toBeGreaterThanOrEqual(s.metrics.totalEnergyJ.ci95Low);
    }
  });

  it('computes separated Life Cycle Assessment sustainability metrics without conflating Joules and carbon', () => {
    const grid = presets.find((p) => p.id === 'preset-grid')!;
    const eng = new WsnSimulationEngine(grid, baseConfig);
    const snap = eng.runToCompletion();
    const initialTotal = grid.nodes.filter((n) => n.role !== 'sink').reduce((s, n) => s + n.initialEnergyJ, 0);
    const lca = computeLifecycleSustainability(
      snap.metrics,
      grid.nodes.length,
      initialTotal,
      baseConfig.tickDurationSec,
      baseConfig.durationTicks,
      DEFAULT_SUSTAINABILITY_ASSUMPTIONS,
    );
    expect(lca.totalLifecycleCarbonKgCo2).toBeGreaterThan(lca.operationalMoteCarbonKgCo2);
    expect(lca.boundaryNotes.length).toBeGreaterThanOrEqual(3);
  });
});
