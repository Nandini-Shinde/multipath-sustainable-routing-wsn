import { useEffect, useMemo, useState } from 'react';
import {
  buildPresetTopologies,
  type LifetimeDefinition,
  type RoutingStrategyId,
  type TopologyConfig,
} from '@wsn-lab/shared';
import { BarChart2, Download, Play } from 'lucide-react';
import { apiClient, type BenchmarkRecord } from '../api/client';
import { ProvenanceBadge } from '../components/ProvenanceBadge';
import {
  ConfidenceIntervalPlot,
  EnergyBreakdownBarChart,
  ParetoScatterPlot,
} from '../components/ScientificCharts';
import { usePreferences } from '../context/PreferencesContext';

const BENCH_STRATEGIES: Array<{ id: RoutingStrategyId; label: string }> = [
  { id: 'single-path-min-hop', label: 'Single-Path Min-Hop (CTP)' },
  { id: 'multipath-disjoint-aomdv', label: 'Disjoint Multipath (AOMDV)' },
  { id: 'multipath-braided-correlated', label: 'Correlation-Aware Braided' },
  { id: 'energy-aware-probabilistic', label: 'Energy-Aware Prob. (EAR)' },
  { id: 'congestion-admission-backpressure', label: 'Joint Admission & Backpressure' },
  { id: 'harvesting-recovery-aware', label: 'Harvesting Reserve & Recovery' },
  { id: 'aoi-deadline-service', label: 'AoI & Deadline Scheduler' },
  { id: 'threshold-feasibility-mpc', label: 'Non-AI Threshold MPC' },
  { id: 'q-learning-adaptive', label: 'Tabular Q-Learning (Full-Cost)' },
  { id: 'trust-energy-bounded', label: 'Energy-Bounded Trust Multipath' },
];

const STRATEGY_COLORS = ['#94A3B8', '#F59E0B', '#14B8A6', '#10B981', '#38BDF8', '#F43F5E', '#A78BFA', '#FB923C'];
const PARETO_SHAPES = ['circle', 'diamond', 'square', 'triangle'] as const;

export function BenchmarkPage() {
  const { prefs, formatEnergy } = usePreferences();
  const [topologies, setTopologies] = useState<TopologyConfig[]>(() => buildPresetTopologies());
  const [benchmarks, setBenchmarks] = useState<BenchmarkRecord[]>([]);
  const [activeBench, setActiveBench] = useState<BenchmarkRecord | null>(null);
  const [compareBenchId, setCompareBenchId] = useState<string>('');
  const [highlightedStrategyId, setHighlightedStrategyId] = useState<string | null>(null);
  const [paretoMode, setParetoMode] = useState<'energy-ontime' | 'delay-control'>('energy-ontime');

  const [title, setTitle] = useState('Multi-Seed Strategy Comparison');
  const [topologyId, setTopologyId] = useState('preset-bottleneck');
  const [selectedStrategies, setSelectedStrategies] = useState<RoutingStrategyId[]>([
    'single-path-min-hop',
    'multipath-disjoint-aomdv',
    'congestion-admission-backpressure',
    'threshold-feasibility-mpc',
    'q-learning-adaptive',
  ]);
  const [seedCount, setSeedCount] = useState(5);
  const [baseSeed, setBaseSeed] = useState(prefs.defaultSeed);
  const [durationTicks, setDurationTicks] = useState(70);
  const [loadMult, setLoadMult] = useState(1.4);
  const [deadlineTicks, setDeadlineTicks] = useState(10);
  const [corrSeverity, setCorrSeverity] = useState(0.65);
  const [shiftTick, setShiftTick] = useState<string>('35');
  const [lifetimeDef, setLifetimeDef] = useState<LifetimeDefinition>('first_node_death');

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient.getTopologies().then((r) => setTopologies(r.items)).catch(() => null);
    apiClient
      .getBenchmarks()
      .then((r) => {
        setBenchmarks(r.items);
        if (r.items[0]) setActiveBench(r.items[0]);
      })
      .catch(() => null);
  }, []);

  const compareBench = useMemo(
    () => benchmarks.find((b) => b.id === compareBenchId && b.id !== activeBench?.id) ?? null,
    [benchmarks, compareBenchId, activeBench?.id],
  );

  const toggleStrategy = (id: RoutingStrategyId) => {
    setSelectedStrategies((prev) => {
      if (prev.includes(id)) {
        return prev.length > 2 ? prev.filter((s) => s !== id) : prev;
      }
      return prev.length < 8 ? [...prev, id] : prev;
    });
  };

  const handleRunBenchmark = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setRunning(true);
    try {
      const created = await apiClient.runBenchmark({
        title: title.trim() || 'Multi-Seed Benchmark',
        topologyId,
        strategyIds: selectedStrategies,
        baseSeed,
        seedCount,
        baseConfig: {
          durationTicks,
          tickDurationSec: 2,
          packetSizeBytes: 128,
          offeredLoadMultiplier: loadMult,
          reliabilityTarget: 0.9,
          deadlineTicks,
          telemetryProbeInterval: 8,
          multipathCopies: 2,
          harvestUncertaintyStd: 0.2,
          brownoutThresholdFrac: 0.15,
          restartEnergyCostJ: 0.35,
          recoveryDurationTicks: 4,
          correlatedFailureSeverity: corrSeverity,
          distributionShiftTick: shiftTick.trim() ? Number(shiftTick) : null,
          aiInferenceEnergyMj: 2.5,
          aiRetrainIntervalTicks: 25,
          lifetimeDefinition: lifetimeDef,
        },
      });
      setBenchmarks((prev) => [created, ...prev]);
      setActiveBench(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Benchmark execution failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleExportBench = async (format: 'csv' | 'pdf') => {
    if (!activeBench) return;
    const { blob, filename } = await apiClient.downloadExport({
      title: activeBench.title,
      format,
      scope: 'benchmark',
      targetId: activeBench.id,
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const paretoPoints = useMemo(() => {
    if (!activeBench) return [];
    return activeBench.results.map((r, i) => {
      const onTimePct = +(r.metrics.serviceEquivalentOnTimeRatio.mean * 100).toFixed(1);
      const eObs = +r.metrics.energyPerUsefulObservationJ.mean.toFixed(4);
      const p95 = +r.metrics.p95DelayTicks.mean.toFixed(2);
      const ctrlPct = +(r.metrics.controlOverheadRatio.mean * 100).toFixed(1);
      if (paretoMode === 'energy-ontime') {
        return {
          id: r.strategyId,
          label: r.strategyName,
          x: eObs,
          y: onTimePct,
          color: STRATEGY_COLORS[i % STRATEGY_COLORS.length]!,
          shape: PARETO_SHAPES[i % PARETO_SHAPES.length]!,
          detail: `E/Obs: ${eObs} J | On-Time: ${onTimePct}% | Cohen d: ${r.effectSizeVsBaseline.onTimeDeliveryCohensD.toFixed(2)}`,
        };
      }
      return {
        id: r.strategyId,
        label: r.strategyName,
        x: ctrlPct,
        y: p95,
        color: STRATEGY_COLORS[i % STRATEGY_COLORS.length]!,
        shape: PARETO_SHAPES[i % PARETO_SHAPES.length]!,
        detail: `Control Overhead: ${ctrlPct}% | P95 Delay: ${p95} ticks | Suppressed: ${r.metrics.packetsSuppressedByAdmission.mean.toFixed(1)}`,
      };
    });
  }, [activeBench, paretoMode]);

  return (
    <div className="space-y-5">
      <section className="instrument-panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold text-[#F1F5F9]">Evaluation &amp; Multi-Seed Benchmarking Lab</h1>
              <ProvenanceBadge provenance="simulated" compact />
            </div>
            <p className="mt-1 text-xs text-[#94A3B8]">
              Executes N independent random-seed replications per strategy on the server, reporting 95% Student-t confidence intervals, Pareto trade-off coordinates, scenario deltas, and Cohen’s d effect sizes (G12).
            </p>
          </div>
          {activeBench && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handleExportBench('csv')}
                className="btn-press inline-flex min-h-9 items-center gap-1.5 rounded border border-[#2C3A4E] bg-[#161E2B] px-3 py-1.5 text-xs text-[#F1F5F9]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportBench('pdf')}
                className="btn-press inline-flex min-h-9 items-center gap-1.5 rounded bg-[#14B8A6] px-3 py-1.5 text-xs font-semibold text-[#061214]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>PDF Report</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Configuration Form & Saved Runs + Scenario Diff */}
      <div className="grid gap-5 xl:grid-cols-12">
        <form onSubmit={handleRunBenchmark} className="instrument-panel min-w-0 space-y-4 p-5 xl:col-span-5">
          <h2 className="border-b border-[#1E2936] pb-2.5 text-sm font-semibold text-[#F1F5F9]">
            Configure Benchmark Experiment
          </h2>

          <div className="min-w-0 space-y-3 text-xs">
            <div>
              <label htmlFor="bench-title" className="mb-1 block text-[#94A3B8]">Benchmark Title</label>
              <input
                id="bench-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full min-w-0 rounded border border-[#2C3A4E] bg-[#0B1017] px-3 py-2 text-[#F1F5F9]"
              />
            </div>

            <div>
              <label htmlFor="bench-topo" className="mb-1 block text-[#94A3B8]">Target Topology</label>
              <select
                id="bench-topo"
                value={topologyId}
                onChange={(e) => setTopologyId(e.target.value)}
                className="w-full min-w-0 max-w-full truncate rounded border border-[#2C3A4E] bg-[#0B1017] px-3 py-2 text-[#F1F5F9]"
              >
                {topologies.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div>
                <label htmlFor="bench-seeds" className="block text-[11px] text-[#94A3B8]">Seeds (N)</label>
                <input
                  id="bench-seeds"
                  type="number"
                  min="3"
                  max="15"
                  value={seedCount}
                  onChange={(e) => setSeedCount(Number(e.target.value))}
                  className="mt-0.5 w-full min-w-0 rounded border border-[#2C3A4E] bg-[#0B1017] px-2 py-1.5 font-mono-data"
                />
              </div>
              <div>
                <label htmlFor="bench-base-seed" className="block text-[11px] text-[#94A3B8]">Base Seed</label>
                <input
                  id="bench-base-seed"
                  type="number"
                  min="1"
                  max="99999"
                  value={baseSeed}
                  onChange={(e) => setBaseSeed(Number(e.target.value))}
                  className="mt-0.5 w-full min-w-0 rounded border border-[#2C3A4E] bg-[#0B1017] px-2 py-1.5 font-mono-data"
                />
              </div>
              <div>
                <label htmlFor="bench-ticks" className="block text-[11px] text-[#94A3B8]">Ticks</label>
                <input
                  id="bench-ticks"
                  type="number"
                  min="30"
                  max="300"
                  value={durationTicks}
                  onChange={(e) => setDurationTicks(Number(e.target.value))}
                  className="mt-0.5 w-full min-w-0 rounded border border-[#2C3A4E] bg-[#0B1017] px-2 py-1.5 font-mono-data"
                />
              </div>
              <div>
                <label htmlFor="bench-load" className="block text-[11px] text-[#94A3B8]">Load Mult</label>
                <input
                  id="bench-load"
                  type="number"
                  step="0.05"
                  min="0.4"
                  max="3.0"
                  value={loadMult}
                  onChange={(e) => setLoadMult(Number(e.target.value))}
                  className="mt-0.5 w-full min-w-0 rounded border border-[#2C3A4E] bg-[#0B1017] px-2 py-1.5 font-mono-data"
                />
              </div>
              <div>
                <label htmlFor="bench-deadline" className="block text-[11px] text-[#94A3B8]">Deadline (t)</label>
                <input
                  id="bench-deadline"
                  type="number"
                  min="3"
                  max="30"
                  value={deadlineTicks}
                  onChange={(e) => setDeadlineTicks(Number(e.target.value))}
                  className="mt-0.5 w-full min-w-0 rounded border border-[#2C3A4E] bg-[#0B1017] px-2 py-1.5 font-mono-data"
                />
              </div>
              <div>
                <label htmlFor="bench-corr" className="block text-[11px] text-[#94A3B8]">Fault Corr.</label>
                <input
                  id="bench-corr"
                  type="number"
                  step="0.05"
                  min="0"
                  max="1"
                  value={corrSeverity}
                  onChange={(e) => setCorrSeverity(Number(e.target.value))}
                  className="mt-0.5 w-full min-w-0 rounded border border-[#2C3A4E] bg-[#0B1017] px-2 py-1.5 font-mono-data"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label htmlFor="bench-shift" className="block text-[11px] text-[#94A3B8]">Shift Tick (optional)</label>
                <input
                  id="bench-shift"
                  type="text"
                  value={shiftTick}
                  onChange={(e) => setShiftTick(e.target.value)}
                  placeholder="e.g. 35 or blank"
                  className="mt-0.5 w-full min-w-0 rounded border border-[#2C3A4E] bg-[#0B1017] px-2 py-1.5 font-mono-data"
                />
              </div>
              <div>
                <label htmlFor="bench-life" className="block text-[11px] text-[#94A3B8]">Lifetime Definition</label>
                <select
                  id="bench-life"
                  value={lifetimeDef}
                  onChange={(e) => setLifetimeDef(e.target.value as LifetimeDefinition)}
                  className="mt-0.5 w-full min-w-0 rounded border border-[#2C3A4E] bg-[#0B1017] px-2 py-1.5"
                >
                  <option value="first_node_death">First-Node Death</option>
                  <option value="critical_node_death">Critical-Node Death</option>
                  <option value="network_partition">Network Partition</option>
                  <option value="service_reliability_failure">Service Failure</option>
                </select>
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-[#94A3B8]">Select Strategies to Compare (2–8)</div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {BENCH_STRATEGIES.map((s) => {
                  const checked = selectedStrategies.includes(s.id);
                  return (
                    <label
                      key={s.id}
                      className={`flex cursor-pointer items-center gap-2 rounded border px-2 py-1.5 text-[11px] ${
                        checked ? 'border-[#14B8A6]/60 bg-[#14B8A6]/12 text-[#F1F5F9]' : 'border-[#1E2936] bg-[#0B1017] text-[#94A3B8]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleStrategy(s.id)}
                        className="accent-[#14B8A6]"
                      />
                      <span className="truncate">{s.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {error && (
              <div role="alert" className="rounded border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-3 py-2 text-[#FDA4AF]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={running}
              className="btn-press inline-flex min-h-10 w-full items-center justify-center gap-2 rounded bg-[#14B8A6] px-4 py-2 text-xs font-semibold text-[#061214] hover:bg-[#2DD4BF] disabled:opacity-50"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              <span>{running ? `Running ${seedCount * selectedStrategies.length} Simulations…` : 'Execute & Persist Benchmark'}</span>
            </button>
          </div>
        </form>

        {/* Saved Historical Benchmarks + Scenario Diff + Pareto + CI Plots */}
        <div className="min-w-0 space-y-5 xl:col-span-7">
          <div className="instrument-panel min-w-0 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E2936] bg-[#0B1017] p-4">
              <div className="flex items-center gap-2">
                <BarChart2 className="h-4 w-4 text-[#14B8A6]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-[#F1F5F9]">Persisted Benchmark Studies</h2>
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Select benchmark comparison"
                  value={activeBench?.id ?? ''}
                  onChange={(e) => {
                    const found = benchmarks.find((b) => b.id === e.target.value);
                    if (found) setActiveBench(found);
                  }}
                  className="w-full min-w-0 max-w-xs truncate rounded border border-[#2C3A4E] bg-[#161E2B] px-2.5 py-1.5 text-xs text-[#F1F5F9] sm:w-auto"
                >
                  {benchmarks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title} ({b.seedCount} seeds · {b.topologyName})
                    </option>
                  ))}
                </select>

                {benchmarks.length > 1 && (
                  <select
                    aria-label="Compare against second benchmark scenario"
                    value={compareBenchId}
                    onChange={(e) => setCompareBenchId(e.target.value)}
                    className="w-full min-w-0 max-w-xs truncate rounded border border-[#2C3A4E] bg-[#10161F] px-2.5 py-1.5 text-xs text-[#94A3B8] sm:w-auto"
                  >
                    <option value="">Diff against scenario…</option>
                    {benchmarks
                      .filter((b) => b.id !== activeBench?.id)
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          vs {b.title} ({b.topologyName})
                        </option>
                      ))}
                  </select>
                )}
              </div>
            </div>

            {activeBench && (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs font-mono-data">
                  <thead>
                    <tr className="border-b border-[#1E2936] bg-[#10161F] whitespace-nowrap text-[#94A3B8]">
                      <th className="px-4 py-2 font-sans">Strategy</th>
                      <th className="px-2 py-2 text-right">On-Time (%)</th>
                      {compareBench && <th className="px-2 py-2 text-right text-[#38BDF8]">Delta On-Time</th>}
                      <th className="px-2 py-2 text-right">E / Obs</th>
                      {compareBench && <th className="px-2 py-2 text-right text-[#38BDF8]">Delta E/Obs</th>}
                      <th className="px-2 py-2 text-right">P95 Delay</th>
                      <th className="px-2 py-2 text-right">Suppr.</th>
                      <th className="px-2 py-2 text-right">Ovf.</th>
                      <th className="px-4 py-2 text-right">Cohen d</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E2936]">
                    {activeBench.results.map((r) => {
                      const peer = compareBench?.results.find((p) => p.strategyId === r.strategyId);
                      const dOnTime = peer
                        ? (r.metrics.serviceEquivalentOnTimeRatio.mean - peer.metrics.serviceEquivalentOnTimeRatio.mean) * 100
                        : null;
                      const dEObs = peer
                        ? r.metrics.energyPerUsefulObservationJ.mean - peer.metrics.energyPerUsefulObservationJ.mean
                        : null;
                      const selected = highlightedStrategyId === r.strategyId;
                      return (
                        <tr
                          key={r.strategyId}
                          onClick={() => setHighlightedStrategyId(selected ? null : r.strategyId)}
                          className={`cursor-pointer ${selected ? 'bg-[#14B8A6]/12' : 'hover-row'}`}
                        >
                          <td className="px-4 py-2 font-sans text-[#F1F5F9]">{r.strategyName}</td>
                          <td className="px-2 py-2 text-right text-[#2DD4BF]">
                            {(r.metrics.serviceEquivalentOnTimeRatio.mean * 100).toFixed(1)}%
                          </td>
                          {compareBench && (
                            <td className={`px-2 py-2 text-right ${dOnTime !== null && dOnTime >= 0 ? 'text-[#34D399]' : 'text-[#F43F5E]'}`}>
                              {dOnTime !== null ? `${dOnTime >= 0 ? '+' : ''}${dOnTime.toFixed(1)}%` : '—'}
                            </td>
                          )}
                          <td className="px-2 py-2 text-right text-[#CBD5E1]">
                            {formatEnergy(r.metrics.energyPerUsefulObservationJ.mean)}
                          </td>
                          {compareBench && (
                            <td className={`px-2 py-2 text-right ${dEObs !== null && dEObs <= 0 ? 'text-[#34D399]' : 'text-[#F59E0B]'}`}>
                              {dEObs !== null ? `${dEObs >= 0 ? '+' : ''}${dEObs.toFixed(3)} J` : '—'}
                            </td>
                          )}
                          <td className="px-2 py-2 text-right text-[#CBD5E1]">{r.metrics.p95DelayTicks.mean.toFixed(1)}t</td>
                          <td className="px-2 py-2 text-right text-[#FBBF24]">{r.metrics.packetsSuppressedByAdmission.mean.toFixed(1)}</td>
                          <td className="px-2 py-2 text-right text-[#FDA4AF]">{r.metrics.droppedQueueOverflow.mean.toFixed(1)}</td>
                          <td className="px-4 py-2 text-right text-[#94A3B8]">{r.effectSizeVsBaseline.onTimeDeliveryCohensD.toFixed(2)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {activeBench && (
            <>
              {/* Pareto Frontier Scatter Explorer */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#94A3B8]">Pareto Frontier Trade-Off Axes</span>
                  <div className="inline-flex rounded border border-[#2C3A4E] bg-[#0B1017] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setParetoMode('energy-ontime')}
                      className={`rounded px-2.5 py-1 ${paretoMode === 'energy-ontime' ? 'bg-[#161E2B] text-[#2DD4BF]' : 'text-[#94A3B8]'}`}
                    >
                      Energy/Obs vs On-Time %
                    </button>
                    <button
                      type="button"
                      onClick={() => setParetoMode('delay-control')}
                      className={`rounded px-2.5 py-1 ${paretoMode === 'delay-control' ? 'bg-[#161E2B] text-[#2DD4BF]' : 'text-[#94A3B8]'}`}
                    >
                      Control Overhead vs P95 Delay
                    </button>
                  </div>
                </div>
                <ParetoScatterPlot
                  title={
                    paretoMode === 'energy-ontime'
                      ? 'Pareto Frontier: Energy Cost vs Service-Equivalent On-Time Ratio'
                      : 'Trade-Off Plane: Control Overhead vs P95 Tail Latency'
                  }
                  subtitle={
                    paretoMode === 'energy-ontime'
                      ? 'Top-left quadrant minimizes energy per useful observation while maximizing timely delivery.'
                      : 'Bottom-left quadrant minimizes both control-plane overhead and tail latency.'
                  }
                  points={paretoPoints}
                  xLabel={paretoMode === 'energy-ontime' ? 'Energy / Useful Obs (J)' : 'Control Overhead Ratio (%)'}
                  yLabel={paretoMode === 'energy-ontime' ? 'On-Time Delivery (%)' : 'P95 Latency (ticks)'}
                  onSelectPoint={(id) => setHighlightedStrategyId(id)}
                />
              </div>

              <ConfidenceIntervalPlot
                title="Service-Equivalent On-Time Observation Delivery (95% CI)"
                unit="%"
                percent
                higherIsBetter
                items={activeBench.results.map((r, i) => ({
                  label: r.strategyName,
                  dist: r.metrics.serviceEquivalentOnTimeRatio,
                  color: STRATEGY_COLORS[i % STRATEGY_COLORS.length]!,
                }))}
              />

              <ConfidenceIntervalPlot
                title="Total Energy per Useful Delivered Observation (95% CI)"
                unit="J/obs"
                higherIsBetter={false}
                items={activeBench.results.map((r, i) => ({
                  label: r.strategyName,
                  dist: r.metrics.energyPerUsefulObservationJ,
                  color: STRATEGY_COLORS[i % STRATEGY_COLORS.length]!,
                }))}
              />

              <EnergyBreakdownBarChart
                title="Mean Energy Accounting Breakdown Across Independent Seeds"
                rows={activeBench.results.map((r) => ({
                  label: r.strategyName,
                  breakdown: r.energyBreakdownMean,
                  totalJ: r.metrics.totalEnergyJ.mean,
                }))}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
