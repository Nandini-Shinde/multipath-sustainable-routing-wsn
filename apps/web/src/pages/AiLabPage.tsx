import { useEffect, useMemo, useState } from 'react';
import {
  buildPresetTopologies,
  WsnSimulationEngine,
  type SimulationSnapshot,
  type TopologyConfig,
} from '@wsn-lab/shared';
import { Cpu, Play, ShieldCheck } from 'lucide-react';
import { ProvenanceBadge } from '../components/ProvenanceBadge';
import { EnergyBreakdownBarChart, MultiLineTelemetryChart } from '../components/ScientificCharts';
import { usePreferences } from '../context/PreferencesContext';

const MCU_PROFILES = [
  {
    name: 'MSP430 / TelosB (16-bit, 10 KB RAM, 48 KB Flash)',
    tabularQ: 'Feasible (neighbor table <= 16 entries)',
    deepRl: 'Infeasible on-node (requires gateway offload)',
    mpcHeuristic: 'Native (< 1.5 KB RAM, sub-ms)',
  },
  {
    name: 'ARM Cortex-M0+ / Sub-GHz (32 KB RAM, 256 KB Flash)',
    tabularQ: 'Feasible with state discretization',
    deepRl: 'TinyML inference only; training offloaded',
    mpcHeuristic: 'Native (< 3 KB RAM, deterministic)',
  },
  {
    name: 'Cortex-M4F / Gateway Proxy (256 KB RAM)',
    tabularQ: 'Feasible',
    deepRl: 'Feasible quantized inference; gateway training energy applies',
    mpcHeuristic: 'Native',
  },
];

const SWEEP_MJ_VALUES = [0, 2, 4, 6, 8, 10, 12];

export function AiLabPage() {
  const { prefs, formatEnergy } = usePreferences();
  const presets = useMemo(() => buildPresetTopologies(), []);
  const [topologyId, setTopologyId] = useState('preset-grid');
  const [aiInferenceMj, setAiInferenceMj] = useState(4.5);
  const [retrainInterval, setRetrainInterval] = useState(20);
  const [shiftTick, setShiftTick] = useState(45);
  const [loadMult, setLoadMult] = useState(1.2);
  const [seed, setSeed] = useState(prefs.defaultSeed);
  const [hoverTick, setHoverTick] = useState<number | null>(null);

  const [results, setResults] = useState<{
    mpc: SimulationSnapshot;
    rl: SimulationSnapshot;
    baseline: SimulationSnapshot;
  } | null>(null);

  const runHeadToHead = () => {
    const topo: TopologyConfig = presets.find((p) => p.id === topologyId) ?? presets[0]!;
    const shared = {
      topologyId: topo.id,
      seed,
      durationTicks: 100,
      tickDurationSec: 2,
      packetSizeBytes: 128,
      offeredLoadMultiplier: loadMult,
      reliabilityTarget: 0.9,
      deadlineTicks: 10,
      telemetryProbeInterval: 8,
      multipathCopies: 1,
      harvestUncertaintyStd: 0.2,
      brownoutThresholdFrac: 0.15,
      restartEnergyCostJ: 0.35,
      recoveryDurationTicks: 4,
      correlatedFailureSeverity: 0.7,
      distributionShiftTick: shiftTick,
      aiInferenceEnergyMj: aiInferenceMj,
      aiRetrainIntervalTicks: retrainInterval,
      lifetimeDefinition: 'first_node_death' as const,
    };

    const mpc = new WsnSimulationEngine(topo, { ...shared, strategyId: 'threshold-feasibility-mpc' }).runToCompletion();
    const rl = new WsnSimulationEngine(topo, { ...shared, strategyId: 'q-learning-adaptive' }).runToCompletion();
    const baseline = new WsnSimulationEngine(topo, { ...shared, strategyId: 'single-path-min-hop' }).runToCompletion();
    setResults({ mpc, rl, baseline });
  };

  useEffect(() => {
    runHeadToHead();
  }, []);

  // Deterministic AI Inference Cost Break-Even Sweep (G08)
  const breakEvenSweep = useMemo(() => {
    const topo: TopologyConfig = presets.find((p) => p.id === topologyId) ?? presets[0]!;
    const sharedBase = {
      topologyId: topo.id,
      seed,
      durationTicks: 60,
      tickDurationSec: 2,
      packetSizeBytes: 128,
      offeredLoadMultiplier: loadMult,
      reliabilityTarget: 0.9,
      deadlineTicks: 10,
      telemetryProbeInterval: 8,
      multipathCopies: 1,
      harvestUncertaintyStd: 0.2,
      brownoutThresholdFrac: 0.15,
      restartEnergyCostJ: 0.35,
      recoveryDurationTicks: 4,
      correlatedFailureSeverity: 0.7,
      distributionShiftTick: Math.min(40, shiftTick),
      aiRetrainIntervalTicks: retrainInterval,
      lifetimeDefinition: 'first_node_death' as const,
    };

    const mpcFixed = new WsnSimulationEngine(topo, {
      ...sharedBase,
      aiInferenceEnergyMj: 0,
      strategyId: 'threshold-feasibility-mpc',
    }).runToCompletion();
    const mpcE = mpcFixed.metrics.energyPerUsefulObservationJ ?? 0;

    const rlVals = SWEEP_MJ_VALUES.map((mj) => {
      const snap = new WsnSimulationEngine(topo, {
        ...sharedBase,
        aiInferenceEnergyMj: mj,
        strategyId: 'q-learning-adaptive',
      }).runToCompletion();
      return +(snap.metrics.energyPerUsefulObservationJ ?? 0).toFixed(4);
    });

    return {
      xValues: SWEEP_MJ_VALUES,
      mpcValues: SWEEP_MJ_VALUES.map(() => +mpcE.toFixed(4)),
      rlValues: rlVals,
    };
  }, [presets, topologyId, seed, loadMult, shiftTick, retrainInterval]);

  const mpcWinsEnergy =
    results &&
    (results.mpc.metrics.energyPerUsefulObservationJ ?? Infinity) <=
      (results.rl.metrics.energyPerUsefulObservationJ ?? Infinity);

  return (
    <div className="space-y-5">
      <section className="instrument-panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold text-[#F1F5F9]">AI Routing Net-Value &amp; Safety Analysis Lab</h1>
              <ProvenanceBadge provenance="simulated" compact />
            </div>
            <p className="mt-1 text-xs text-[#94A3B8]">
              Iso-information comparison between Tabular Q-Learning (explicitly charged for E_learning inference, state sync, and retraining) and an equally informed deterministic Threshold Feasibility MPC controller under distribution shift (G08, G09).
            </p>
          </div>
          <button
            type="button"
            onClick={runHeadToHead}
            className="btn-press inline-flex min-h-9 items-center gap-1.5 rounded bg-[#14B8A6] px-4 py-1.5 text-xs font-semibold text-[#061214]"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Run Controlled Comparison</span>
          </button>
        </div>

        {/* Parameter Controls */}
        <div className="mt-4 grid gap-3 border-t border-[#1E2936] pt-4 text-xs sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label htmlFor="ai-topo" className="block text-[11px] text-[#94A3B8]">Topology</label>
            <select
              id="ai-topo"
              value={topologyId}
              onChange={(e) => setTopologyId(e.target.value)}
              className="mt-0.5 w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-2.5 py-2"
            >
              {presets.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="ai-inf" className="block text-[11px] text-[#94A3B8]">AI Inference Cost (mJ/hop)</label>
            <input
              id="ai-inf"
              type="number"
              step="0.5"
              min="0"
              max="20"
              value={aiInferenceMj}
              onChange={(e) => setAiInferenceMj(Number(e.target.value))}
              className="mt-0.5 w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-2.5 py-2 font-mono-data"
            />
          </div>
          <div>
            <label htmlFor="ai-retrain" className="block text-[11px] text-[#94A3B8]">Retrain Cadence (ticks)</label>
            <input
              id="ai-retrain"
              type="number"
              min="5"
              max="100"
              value={retrainInterval}
              onChange={(e) => setRetrainInterval(Number(e.target.value))}
              className="mt-0.5 w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-2.5 py-2 font-mono-data"
            />
          </div>
          <div>
            <label htmlFor="ai-shift" className="block text-[11px] text-[#94A3B8]">Distribution Shift Tick</label>
            <input
              id="ai-shift"
              type="number"
              min="15"
              max="90"
              value={shiftTick}
              onChange={(e) => setShiftTick(Number(e.target.value))}
              className="mt-0.5 w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-2.5 py-2 font-mono-data"
            />
          </div>
          <div>
            <label htmlFor="ai-load" className="block text-[11px] text-[#94A3B8]">Offered Load / Seed</label>
            <div className="mt-0.5 flex gap-1.5">
              <input
                aria-label="Offered load multiplier"
                type="number"
                step="0.2"
                min="0.4"
                max="3"
                value={loadMult}
                onChange={(e) => setLoadMult(Number(e.target.value))}
                className="w-1/2 rounded border border-[#2C3A4E] bg-[#0B1017] px-2 py-2 font-mono-data"
              />
              <input
                aria-label="Random seed"
                type="number"
                min="1"
                max="99999"
                value={seed}
                onChange={(e) => setSeed(Number(e.target.value))}
                className="w-1/2 rounded border border-[#2C3A4E] bg-[#0B1017] px-2 py-2 font-mono-data"
              />
            </div>
          </div>
        </div>
      </section>

      {results && (
        <>
          {/* Honest Break-Even Verdict */}
          <div
            className={`instrument-panel flex items-start gap-3 border-l-2 p-4 text-xs ${
              mpcWinsEnergy ? 'border-l-[#14B8A6]' : 'border-l-[#38BDF8]'
            }`}
          >
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#2DD4BF]" aria-hidden="true" />
            <div>
              <div className="font-semibold text-[#F1F5F9]">
                {mpcWinsEnergy
                  ? 'Non-AI Threshold MPC achieves superior or equal energy efficiency per useful observation under current overhead parameters.'
                  : 'Q-Learning achieved lower energy per useful observation in this specific configuration; verify over >=5 seeds in Benchmarking Lab.'}
              </div>
              <p className="mt-1 text-[#94A3B8]">
                Equally informed Non-AI MPC uses{' '}
                {results.mpc.metrics.energyPerUsefulObservationJ !== null
                  ? formatEnergy(results.mpc.metrics.energyPerUsefulObservationJ)
                  : '—'}
                /obs (On-time {(results.mpc.metrics.serviceEquivalentOnTimeRatio * 100).toFixed(1)}%, E_learning = 0 J),
                whereas Tabular Q-Learning uses{' '}
                {results.rl.metrics.energyPerUsefulObservationJ !== null
                  ? formatEnergy(results.rl.metrics.energyPerUsefulObservationJ)
                  : '—'}
                /obs (On-time {(results.rl.metrics.serviceEquivalentOnTimeRatio * 100).toFixed(1)}%, E_learning ={' '}
                {formatEnergy(results.rl.metrics.energyBreakdown.learningJ)}).
              </p>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <MultiLineTelemetryChart
              title="Post-Shift Service Stability: Non-AI MPC vs Q-Learning"
              subtitle={`Vertical marker shows abrupt distribution shift at tick ${shiftTick} (G09) — synchronized crosshair`}
              xValues={results.mpc.telemetryHistory.map((p) => p.tick)}
              yUnit="on-time ratio"
              yDomain={[0, 1.05]}
              eventTickMarker={shiftTick}
              eventMarkerLabel={`Dist. Shift t=${shiftTick}`}
              syncedTick={hoverTick}
              onHoverTick={setHoverTick}
              series={[
                {
                  id: 'mpc',
                  label: 'Threshold Feasibility MPC (Non-AI)',
                  color: '#14B8A6',
                  values: results.mpc.telemetryHistory.map((p) => p.uniqueOnTimeRatio),
                },
                {
                  id: 'rl',
                  label: 'Tabular Q-Learning (RL)',
                  color: '#38BDF8',
                  dash: '5 3',
                  values: results.rl.telemetryHistory.map((p) => p.uniqueOnTimeRatio),
                },
                {
                  id: 'base',
                  label: 'Single-Path Min-Hop',
                  color: '#94A3B8',
                  dash: '2 3',
                  values: results.baseline.telemetryHistory.map((p) => p.uniqueOnTimeRatio),
                },
              ]}
            />

            <MultiLineTelemetryChart
              title="Mean Age of Information Trajectory Under Distribution Shift"
              subtitle="Freshness degradation when retrain cadence or Q-table lag encounters link corridor failure"
              xValues={results.mpc.telemetryHistory.map((p) => p.tick)}
              yUnit="ticks"
              eventTickMarker={shiftTick}
              eventMarkerLabel={`Shift t=${shiftTick}`}
              syncedTick={hoverTick}
              onHoverTick={setHoverTick}
              series={[
                {
                  id: 'mpc-aoi',
                  label: 'Threshold MPC AoI',
                  color: '#14B8A6',
                  values: results.mpc.telemetryHistory.map((p) => p.meanAoITicks),
                },
                {
                  id: 'rl-aoi',
                  label: 'Q-Learning AoI',
                  color: '#F59E0B',
                  dash: '5 3',
                  values: results.rl.telemetryHistory.map((p) => p.meanAoITicks),
                },
                {
                  id: 'base-aoi',
                  label: 'Single-Path AoI',
                  color: '#94A3B8',
                  dash: '2 3',
                  values: results.baseline.telemetryHistory.map((p) => p.meanAoITicks),
                },
              ]}
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <MultiLineTelemetryChart
              title="AI Inference Cost Break-Even Sweep (G08)"
              subtitle="X-axis: AI Inference Energy per Hop (0..12 mJ) | Y-axis: Energy / Useful Observation (J)"
              xValues={breakEvenSweep.xValues}
              xPrefix=""
              xUnit=" mJ"
              yUnit="J/obs"
              series={[
                {
                  id: 'mpc-sweep',
                  label: 'Non-AI Threshold MPC (Constant E_learn = 0)',
                  color: '#14B8A6',
                  values: breakEvenSweep.mpcValues,
                },
                {
                  id: 'rl-sweep',
                  label: 'Q-Learning (Includes Inference + Retrain Cost)',
                  color: '#F43F5E',
                  values: breakEvenSweep.rlValues,
                },
              ]}
            />

            <EnergyBreakdownBarChart
              title="Full-Cost Energy Comparison (Including E_learning)"
              rows={[
                {
                  label: 'Threshold MPC (Non-AI)',
                  breakdown: results.mpc.metrics.energyBreakdown,
                  totalJ: results.mpc.metrics.totalEnergyJ,
                },
                {
                  label: 'Tabular Q-Learning (RL)',
                  breakdown: results.rl.metrics.energyBreakdown,
                  totalJ: results.rl.metrics.totalEnergyJ,
                },
                {
                  label: 'Single-Path Min-Hop',
                  breakdown: results.baseline.metrics.energyBreakdown,
                  totalJ: results.baseline.metrics.totalEnergyJ,
                },
              ]}
            />
          </div>
        </>
      )}

      {/* Hardware & Deployment Footprint Reference */}
      <section className="instrument-panel overflow-hidden">
        <div className="flex items-center gap-2 border-b border-[#1E2936] px-5 py-3">
          <Cpu className="h-4 w-4 text-[#14B8A6]" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-[#F1F5F9]">Hardware Memory &amp; Compute Feasibility Matrix</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E2936] bg-[#0B1017] text-[#94A3B8]">
                <th className="px-5 py-2.5 font-medium">Mote MCU Class</th>
                <th className="px-3 py-2.5 font-medium">Tabular Q-Learning</th>
                <th className="px-3 py-2.5 font-medium">Deep RL / GNN Routing</th>
                <th className="px-5 py-2.5 font-medium">Threshold / Feasibility MPC</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2936]">
              {MCU_PROFILES.map((row) => (
                <tr key={row.name} className="hover-row">
                  <td className="px-5 py-2.5 font-mono-data text-[#F1F5F9]">{row.name}</td>
                  <td className="px-3 py-2.5 text-[#CBD5E1]">{row.tabularQ}</td>
                  <td className="px-3 py-2.5 text-[#FBBF24]">{row.deepRl}</td>
                  <td className="px-5 py-2.5 text-[#2DD4BF]">{row.mpcHeuristic}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
