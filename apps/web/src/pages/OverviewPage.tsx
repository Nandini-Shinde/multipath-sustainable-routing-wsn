import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  buildPresetTopologies,
  RESEARCH_GAPS,
  RESEARCH_PROGRAMS,
  ROUTING_STRATEGIES,
  VERIFIED_PUBLICATIONS,
  WsnSimulationEngine,
  type SimulationConfig,
  type SimulationMetrics,
} from '@wsn-lab/shared';
import { ArrowUpRight, ChevronDown, ChevronRight, Compass, Play, ShieldAlert, Sliders } from 'lucide-react';
import { apiClient, type SimulationListItem } from '../api/client';
import { ProvenanceBadge } from '../components/ProvenanceBadge';
import { usePreferences } from '../context/PreferencesContext';

const METHODOLOGICAL_PRINCIPLES = [
  {
    code: 'M-01',
    title: 'Full-Cost Non-Double-Counting Energy Ledger',
    formula: 'E_total = E_sense + E_cpu + E_tx + E_rx/listen + E_control + E_recovery + E_learning',
    detail:
      'Control-plane telemetry, idle RX listening, capacitor brownout restart/rejoin overhead, and AI training/inference costs are attributed explicitly without overlapping state double-counting.',
  },
  {
    code: 'M-02',
    title: 'Service-Equivalent Denominators',
    formula: 'Utility = Unique On-Time Delivered Observations / Required Sensing Opportunities',
    detail:
      'Algorithms cannot inflate packet delivery ratios by silently suppressing sensing schedules or buffering stale packets past operational deadlines.',
  },
  {
    code: 'M-03',
    title: 'Correlated Fault & Brownout Realism',
    formula: 'P(Joint Outage) != P(Path A) * P(Path B)',
    detail:
      'Graph-disjoint paths remain vulnerable to spatially correlated interference and solar cloud shadows; finite energy buffers experience brownout restart taxes.',
  },
  {
    code: 'M-04',
    title: 'Independent Replication & Separated LCA',
    formula: 'Replicate over N Independent Seeds; Separate Joules from kgCO2e',
    detail:
      'Correlated packets inside one run are never treated as independent trials, and electrical Joules are never equated with carbon impact without counterfactual maintenance boundaries.',
  },
];

const SANDBOX_STRATEGIES = [
  { id: 'single-path-min-hop' as const, label: 'Single-Path Min-Hop' },
  { id: 'multipath-disjoint-aomdv' as const, label: 'Multipath Disjoint (AOMDV)' },
  { id: 'congestion-admission-backpressure' as const, label: 'Admission Backpressure' },
];

const SANDBOX_TOPOLOGIES = ['preset-grid', 'preset-failure-prone', 'preset-bottleneck', 'preset-energy-harvesting'];

export function OverviewPage() {
  const { prefs, formatEnergy } = usePreferences();
  const [recentSims, setRecentSims] = useState<SimulationListItem[]>([]);
  const [dbStats, setDbStats] = useState<{ researchGaps: number; publications: number; topologies: number } | null>(null);

  // Interactive Matrix State
  const [hoveredGapId, setHoveredGapId] = useState<string | null>(null);
  const [hoveredProgId, setHoveredProgId] = useState<string | null>(null);

  // Program Accordion vs Guardrail Mode
  const [rightTab, setRightTab] = useState<'programs' | 'guardrails'>('programs');
  const [expandedProgId, setExpandedProgId] = useState<string>('A');

  // Interactive Engine Sandbox State (real WsnSimulationEngine)
  const [sandboxTopologyId, setSandboxTopologyId] = useState<string>('preset-failure-prone');
  const [probeInterval, setProbeInterval] = useState<number>(8);
  const [multipathCopies, setMultipathCopies] = useState<number>(2);

  const presetTopologies = useMemo(() => buildPresetTopologies(), []);

  useEffect(() => {
    apiClient.getHealth().then((h) => setDbStats(h.counts)).catch(() => null);
    apiClient.getSimulations().then((s) => setRecentSims(s.items.slice(0, 5))).catch(() => null);
  }, []);

  const sandboxResults = useMemo(() => {
    const topo = presetTopologies.find((t) => t.id === sandboxTopologyId) ?? presetTopologies[0]!;
    return SANDBOX_STRATEGIES.map((s) => {
      const cfg: SimulationConfig = {
        topologyId: topo.id,
        strategyId: s.id,
        seed: prefs.defaultSeed,
        durationTicks: 60,
        tickDurationSec: 2,
        packetSizeBytes: 96,
        offeredLoadMultiplier: 1.0,
        reliabilityTarget: 0.9,
        deadlineTicks: 8,
        telemetryProbeInterval: probeInterval,
        multipathCopies,
        harvestUncertaintyStd: 0.25,
        brownoutThresholdFrac: 0.14,
        restartEnergyCostJ: 0.18,
        recoveryDurationTicks: 4,
        correlatedFailureSeverity: 0.65,
        distributionShiftTick: 35,
        aiInferenceEnergyMj: 0,
        aiRetrainIntervalTicks: 25,
        lifetimeDefinition: 'service_reliability_failure',
      };
      const engine = new WsnSimulationEngine(topo, cfg);
      const snap = engine.runToCompletion();
      return {
        ...s,
        metrics: snap.metrics as SimulationMetrics,
      };
    });
  }, [presetTopologies, sandboxTopologyId, probeInterval, multipathCopies, prefs.defaultSeed]);

  const activeHoveredGap = useMemo(
    () => RESEARCH_GAPS.find((g) => g.id === hoveredGapId) ?? null,
    [hoveredGapId],
  );
  const activeHoveredProg = useMemo(
    () => RESEARCH_PROGRAMS.find((p) => p.id === hoveredProgId) ?? null,
    [hoveredProgId],
  );

  const maxSandboxEnergy = Math.max(0.01, ...sandboxResults.map((r) => r.metrics.totalEnergyJ));

  return (
    <div className="space-y-5">
      {/* Architectural Research Briefing Header + Hairline Inventory */}
      <section className="instrument-panel overflow-hidden">
        <div className="p-5 lg:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-3xl space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <ProvenanceBadge provenance="source_document" />
                <ProvenanceBadge provenance="verified_literature" />
                <ProvenanceBadge provenance="simulated" />
              </div>
              <h1 className="text-2xl font-semibold tracking-tight text-[#F1F5F9] lg:text-[28px]">
                Multipath Sustainable Routing for Wireless Sensor Networks
              </h1>
              <p className="max-measure text-sm leading-relaxed text-[#94A3B8]">
                Research workstation uniting full-cost energy accounting, correlated failure resilience,
                harvesting-aware recovery, iso-information AI benchmarking, and counterfactual Life Cycle Assessment
                across 13 unresolved gaps and 4 structured programs.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Link
                to="/topology"
                className="btn-press inline-flex min-h-10 items-center gap-2 rounded bg-[#14B8A6] px-4 py-2 text-xs font-semibold text-[#061214] hover:bg-[#2DD4BF]"
              >
                <span>Open Topology Lab</span>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to="/benchmark"
                className="btn-press inline-flex min-h-10 items-center gap-2 rounded border border-[#2C3A4E] bg-[#161E2B] px-4 py-2 text-xs font-medium text-[#F1F5F9] hover:border-[#14B8A6]/60"
              >
                <span>Multi-Seed Benchmark</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Hairline 4-Cell Grounded Corpus Ledger */}
        <div className="grid grid-cols-2 border-t border-[#1E2936] sm:grid-cols-4 sm:divide-x sm:divide-[#1E2936]">
          <Link to="/gaps" className="group block bg-[#0B1017] px-4 py-3 transition-colors hover:bg-[#121A24]">
            <div className="text-[11px] font-medium text-[#94A3B8]">Open Research Gaps</div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="font-mono-data text-xl font-semibold text-[#F1F5F9]">
                {dbStats?.researchGaps ?? RESEARCH_GAPS.length}
              </span>
              <span className="text-[11px] text-[#2DD4BF] group-hover:underline">G01–G13 (Source)</span>
            </div>
          </Link>
          <Link to="/programs" className="group block border-l border-[#1E2936] bg-[#0B1017] px-4 py-3 transition-colors hover:bg-[#121A24] sm:border-l-0">
            <div className="text-[11px] font-medium text-[#94A3B8]">Research Programs</div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="font-mono-data text-xl font-semibold text-[#F1F5F9]">
                {RESEARCH_PROGRAMS.length}
              </span>
              <span className="text-[11px] text-[#2DD4BF] group-hover:underline">Programs A–D (Source)</span>
            </div>
          </Link>
          <Link to="/literature" className="group block border-t border-[#1E2936] bg-[#0B1017] px-4 py-3 transition-colors hover:bg-[#121A24] sm:border-t-0">
            <div className="text-[11px] font-medium text-[#94A3B8]">Verified Literature</div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="font-mono-data text-xl font-semibold text-[#F1F5F9]">
                {dbStats?.publications ?? VERIFIED_PUBLICATIONS.length}
              </span>
              <span className="text-[11px] text-[#34D399] group-hover:underline">DOI-Audited</span>
            </div>
          </Link>
          <Link to="/strategies" className="group block border-l border-t border-[#1E2936] bg-[#0B1017] px-4 py-3 transition-colors hover:bg-[#121A24] sm:border-l-0 sm:border-t-0">
            <div className="text-[11px] font-medium text-[#94A3B8]">Routing Strategies</div>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="font-mono-data text-xl font-semibold text-[#F1F5F9]">
                {ROUTING_STRATEGIES.length}
              </span>
              <span className="text-[11px] text-[#38BDF8] group-hover:underline">
                {ROUTING_STRATEGIES.filter((s) => s.isRunnableInSimulator).length} Engine-Runnable
              </span>
            </div>
          </Link>
        </div>
      </section>

      {/* Interactive Gap × Program Coverage Matrix */}
      <section className="instrument-panel p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#F1F5F9]">
              Interactive Gap × Program Architecture Matrix (G01–G13)
            </h2>
            <p className="text-xs text-[#94A3B8]">
              Hover any cell for source-grounded question &amp; confidence assessment; click to open full gap monograph or program specification.
            </p>
          </div>
          <Link to="/gaps" className="text-xs font-medium text-[#2DD4BF] hover:underline">
            Open Full Gap Explorer &amp; Graph &rarr;
          </Link>
        </div>

        <div className="overflow-x-auto rounded border border-[#1E2936] bg-[#090D12]">
          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E2936] bg-[#10161F] text-[#94A3B8]">
                <th className="w-44 px-3 py-2 font-medium">Program / Metric</th>
                {RESEARCH_GAPS.map((g) => (
                  <th
                    key={g.id}
                    className={`px-1.5 py-2 text-center font-mono-data ${
                      hoveredGapId === g.id ? 'bg-[#14B8A6]/15 text-[#2DD4BF]' : 'text-[#CBD5E1]'
                    }`}
                  >
                    <Link
                      to={`/gaps?focus=${g.id}`}
                      onMouseEnter={() => setHoveredGapId(g.id)}
                      onFocus={() => setHoveredGapId(g.id)}
                      className="inline-block rounded px-1 py-0.5 hover:text-[#2DD4BF]"
                    >
                      {g.id}
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2936]">
              {RESEARCH_PROGRAMS.map((prog) => (
                <tr
                  key={prog.id}
                  className={hoveredProgId === prog.id ? 'bg-[#14B8A6]/5' : ''}
                  onMouseEnter={() => setHoveredProgId(prog.id)}
                  onMouseLeave={() => setHoveredProgId(null)}
                >
                  <td className="px-3 py-2 font-medium text-[#F1F5F9]">
                    <Link to={`/programs?program=${prog.id}`} className="flex items-center gap-2 hover:text-[#2DD4BF]">
                      <span className="font-mono-data text-[#2DD4BF]">{prog.code}</span>
                      <span className="truncate text-[11px] text-[#94A3B8]">{prog.difficultyAssessment}</span>
                    </Link>
                  </td>
                  {RESEARCH_GAPS.map((g) => {
                    const isMember = prog.primaryGapIds.includes(g.id);
                    const isCrossHighlighted = hoveredGapId === g.id || hoveredProgId === prog.id;
                    return (
                      <td
                        key={`${prog.id}-${g.id}`}
                        className={`px-1 py-1.5 text-center ${
                          isCrossHighlighted ? 'bg-[#161E2B]' : ''
                        }`}
                      >
                        {isMember ? (
                          <Link
                            to={`/gaps?focus=${g.id}`}
                            onMouseEnter={() => {
                              setHoveredGapId(g.id);
                              setHoveredProgId(prog.id);
                            }}
                            aria-label={`${g.id} primary to ${prog.code}: ${g.title}`}
                            className="inline-flex h-6 w-8 items-center justify-center rounded border border-[#14B8A6]/60 bg-[#14B8A6]/20 font-mono-data text-[10px] font-semibold text-[#2DD4BF] transition-transform hover:scale-105"
                          >
                            {prog.id}
                          </Link>
                        ) : (
                          <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#1E2936]" aria-hidden="true" />
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
              <tr className="bg-[#0B1017] text-[10px] text-[#94A3B8]">
                <td className="px-3 py-2 font-medium">Confidence (Qual.)</td>
                {RESEARCH_GAPS.map((g) => (
                  <td key={`conf-${g.id}`} className="px-1 py-2 text-center font-mono-data text-[#34D399]">
                    {g.problemEvidenceConfidence === 'Very High' ? 'VH' : g.problemEvidenceConfidence === 'High' ? 'HI' : 'MD'}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>

        {/* Live Matrix Hover Readout */}
        <div className="mt-2.5 flex min-h-10 items-center justify-between gap-3 rounded border border-[#1E2936] bg-[#0B1017] px-3 py-2 text-xs">
          {activeHoveredGap ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-data font-semibold text-[#2DD4BF]">{activeHoveredGap.id}</span>
              <span className="font-medium text-[#F1F5F9]">{activeHoveredGap.title}</span>
              <span className="text-[#64748B]">—</span>
              <span className="text-[#94A3B8]">{activeHoveredGap.unresolvedQuestion}</span>
            </div>
          ) : activeHoveredProg ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-data font-semibold text-[#2DD4BF]">{activeHoveredProg.code}</span>
              <span className="font-medium text-[#F1F5F9]">{activeHoveredProg.title}:</span>
              <span className="text-[#94A3B8]">{activeHoveredProg.researchQuestion}</span>
            </div>
          ) : (
            <span className="text-[#64748B]">
              Hover any G01–G13 cell in the coverage matrix above to inspect its unresolved research question and cross-program linkage.
            </span>
          )}
        </div>
      </section>

      {/* Asymmetric Split: Live Interactive Energy Break-Even Sandbox (left) + Program/Guardrail Inspector (right) */}
      <div className="grid gap-5 xl:grid-cols-12">
        <section className="instrument-panel p-5 xl:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#1E2936] pb-3">
            <div>
              <div className="flex items-center gap-2">
                <Sliders className="h-4 w-4 text-[#14B8A6]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-[#F1F5F9]">
                  Interactive Telemetry Break-Even Sandbox (G01 / G08)
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-[#94A3B8]">
                Execute live 60-tick engine sweeps in-browser to observe when control-plane probing and multipath duplication exceed single-path delivery savings.
              </p>
            </div>
            <ProvenanceBadge provenance="simulated" compact />
          </div>

          {/* Sandbox Real Engine Sliders */}
          <div className="mt-4 grid gap-4 rounded border border-[#1E2936] bg-[#0B1017] p-3.5 sm:grid-cols-3">
            <label className="block text-xs">
              <span className="text-[#94A3B8]">Topology Regime</span>
              <select
                value={sandboxTopologyId}
                onChange={(e) => setSandboxTopologyId(e.target.value)}
                aria-label="Sandbox topology regime"
                className="mt-1.5 w-full rounded border border-[#2C3A4E] bg-[#161E2B] px-2.5 py-1.5 text-xs text-[#F1F5F9]"
              >
                {SANDBOX_TOPOLOGIES.map((tid) => {
                  const t = presetTopologies.find((x) => x.id === tid);
                  return (
                    <option key={tid} value={tid}>
                      {t?.name ?? tid}
                    </option>
                  );
                })}
              </select>
            </label>

            <label className="block text-xs">
              <div className="flex items-center justify-between text-[#94A3B8]">
                <span>Probe Interval</span>
                <span className="font-mono-data text-[#2DD4BF]">{probeInterval} ticks</span>
              </div>
              <input
                type="range"
                min={2}
                max={24}
                step={2}
                value={probeInterval}
                onChange={(e) => setProbeInterval(Number(e.target.value))}
                aria-label="Telemetry probe interval in ticks"
                className="mt-2.5 w-full accent-[#14B8A6]"
              />
            </label>

            <label className="block text-xs">
              <div className="flex items-center justify-between text-[#94A3B8]">
                <span>Multipath Copies</span>
                <span className="font-mono-data text-[#2DD4BF]">{multipathCopies}×</span>
              </div>
              <input
                type="range"
                min={1}
                max={3}
                step={1}
                value={multipathCopies}
                onChange={(e) => setMultipathCopies(Number(e.target.value))}
                aria-label="Multipath packet copy factor"
                className="mt-2.5 w-full accent-[#14B8A6]"
              />
            </label>
          </div>

          {/* Real Engine Output Comparison Bars */}
          <div className="mt-4 space-y-3">
            {sandboxResults.map((res) => {
              const b = res.metrics.energyBreakdown;
              const tot = Math.max(0.0001, res.metrics.totalEnergyJ);
              const barScale = (tot / maxSandboxEnergy) * 100;
              const segs = [
                { key: 'TX', val: b.txJ, color: '#14B8A6' },
                { key: 'RX/Listen', val: b.rxListenJ, color: '#38BDF8' },
                { key: 'Control', val: b.controlJ, color: '#F59E0B' },
                { key: 'Recovery', val: b.recoveryJ, color: '#F43F5E' },
                { key: 'Sense+CPU', val: b.senseJ + b.cpuJ + b.learningJ, color: '#64748B' },
              ];
              return (
                <div key={res.id} className="rounded border border-[#1E2936] bg-[#0B1017] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[#F1F5F9]">{res.label}</span>
                    <div className="flex flex-wrap items-center gap-3 font-mono-data text-[11px]">
                      <span className="text-[#CBD5E1]">E_total: {formatEnergy(res.metrics.totalEnergyJ)}</span>
                      <span className="text-[#2DD4BF]">
                        On-Time: {(res.metrics.serviceEquivalentOnTimeRatio * 100).toFixed(1)}%
                      </span>
                      <span className="text-[#FBBF24]">
                        E/Obs:{' '}
                        {res.metrics.energyPerUsefulObservationJ !== null
                          ? formatEnergy(res.metrics.energyPerUsefulObservationJ)
                          : '—'}
                      </span>
                    </div>
                  </div>
                  <div className="mt-2 h-3.5 w-full overflow-hidden rounded bg-[#161E2B]">
                    <div className="flex h-full transition-all duration-150" style={{ width: `${barScale}%` }}>
                      {segs.map((s) => (
                        <div
                          key={s.key}
                          style={{ width: `${(s.val / tot) * 100}%`, backgroundColor: s.color }}
                          title={`${s.key}: ${formatEnergy(s.val)}`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#94A3B8]">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-xs bg-[#14B8A6]" /> TX</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-xs bg-[#38BDF8]" /> RX/Listen</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-xs bg-[#F59E0B]" /> Control</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-xs bg-[#F43F5E]" /> Recovery</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-xs bg-[#64748B]" /> Sense+CPU</span>
              </div>
              <Link
                to="/topology"
                className="inline-flex items-center gap-1 font-medium text-[#2DD4BF] hover:underline"
              >
                <Play className="h-3 w-3" aria-hidden="true" />
                <span>Inspect Full Topology &amp; Packet Trace &rarr;</span>
              </Link>
            </div>
          </div>
        </section>

        {/* Right Column: Expandable Programs A-D & Methodological Guardrails */}
        <section className="instrument-panel flex flex-col justify-between p-5 xl:col-span-5">
          <div>
            <div className="flex items-center justify-between gap-2 border-b border-[#1E2936] pb-3">
              <div className="flex items-center gap-2">
                <Compass className="h-4 w-4 text-[#14B8A6]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-[#F1F5F9]">Research Architecture</h2>
              </div>
              <div className="inline-flex rounded border border-[#2C3A4E] bg-[#0B1017] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setRightTab('programs')}
                  className={`rounded px-2.5 py-1 font-medium ${
                    rightTab === 'programs' ? 'bg-[#161E2B] text-[#2DD4BF]' : 'text-[#94A3B8]'
                  }`}
                >
                  Programs A–D
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab('guardrails')}
                  className={`rounded px-2.5 py-1 font-medium ${
                    rightTab === 'guardrails' ? 'bg-[#161E2B] text-[#2DD4BF]' : 'text-[#94A3B8]'
                  }`}
                >
                  Guardrails
                </button>
              </div>
            </div>

            {rightTab === 'programs' ? (
              <div className="mt-2 divide-y divide-[#1E2936]">
                {RESEARCH_PROGRAMS.map((prog) => {
                  const open = expandedProgId === prog.id;
                  return (
                    <div key={prog.id} className="py-2.5">
                      <button
                        type="button"
                        onClick={() => setExpandedProgId(open ? '' : prog.id)}
                        aria-expanded={open}
                        className="flex w-full items-center justify-between gap-2 text-left"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono-data text-xs font-semibold text-[#2DD4BF]">{prog.code}</span>
                          <span className="text-xs font-medium text-[#F1F5F9]">{prog.title}</span>
                        </div>
                        {open ? (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#94A3B8]" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#94A3B8]" />
                        )}
                      </button>

                      {open && (
                        <div className="mt-2 space-y-2 border-l-2 border-[#14B8A6]/40 pl-3 text-xs">
                          <p className="leading-relaxed text-[#CBD5E1]">{prog.researchQuestion}</p>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap gap-1">
                              {prog.primaryGapIds.map((gid) => (
                                <Link
                                  key={gid}
                                  to={`/gaps?focus=${gid}`}
                                  className="rounded border border-[#2C3A4E] bg-[#0B1017] px-1.5 py-0.5 font-mono-data text-[10px] text-[#2DD4BF] hover:border-[#14B8A6]"
                                >
                                  {gid}
                                </Link>
                              ))}
                            </div>
                            <Link to={`/programs?program=${prog.id}`} className="text-[11px] font-medium text-[#2DD4BF] hover:underline">
                              Draft Hypothesis &rarr;
                            </Link>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="mt-2 divide-y divide-[#1E2936]">
                {METHODOLOGICAL_PRINCIPLES.map((m) => (
                  <div key={m.code} className="py-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#F1F5F9]">
                      <span className="font-mono-data text-[#2DD4BF]">{m.code}</span>
                      <span>{m.title}</span>
                    </div>
                    <div className="mt-1 rounded bg-[#090D12] px-2 py-1 font-mono-data text-[11px] text-[#2DD4BF]">
                      {m.formula}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">{m.detail}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mt-4 flex items-start gap-2 rounded border border-[#F59E0B]/30 bg-[#F59E0B]/5 p-2.5 text-[11px] text-[#CBD5E1]">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FBBF24]" aria-hidden="true" />
            <span>
              Simulator metrics use slotted discrete-time radio physics (50 nJ/bit electronics) and cannot substitute for physical testbed validation (G12).
            </span>
          </div>
        </section>
      </div>

      {/* Persisted Backend Simulation Runs Hairline Table */}
      <section className="instrument-panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E2936] px-5 py-3">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-[#F1F5F9]">Recent Persisted Engine Runs</h2>
            <ProvenanceBadge provenance="simulated" compact />
          </div>
          <Link to="/benchmark" className="text-xs font-medium text-[#2DD4BF] hover:underline">
            Run Multi-Seed Statistical Comparison &rarr;
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E2936] bg-[#0B1017] text-[#94A3B8]">
                <th className="px-4 py-2 font-medium">Topology</th>
                <th className="px-4 py-2 font-medium">Strategy</th>
                <th className="px-4 py-2 font-medium">Seed / Ticks</th>
                <th className="px-4 py-2 font-medium">Total Energy</th>
                <th className="px-4 py-2 font-medium">On-Time Service</th>
                <th className="px-4 py-2 font-medium">E / Useful Obs</th>
                <th className="px-4 py-2 font-medium">Mean AoI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2936]">
              {recentSims.map((sim) => (
                <tr key={sim.id} className="hover-row">
                  <td className="px-4 py-2 font-medium text-[#F1F5F9]">{sim.topology_name}</td>
                  <td className="px-4 py-2 font-mono-data text-[#2DD4BF]">{sim.strategy_id}</td>
                  <td className="px-4 py-2 font-mono-data text-[#94A3B8]">
                    s{sim.seed} · {sim.duration_ticks}t
                  </td>
                  <td className="px-4 py-2 font-mono-data text-[#F1F5F9]">{formatEnergy(sim.total_energy_j)}</td>
                  <td className="px-4 py-2 font-mono-data text-[#34D399]">
                    {(sim.service_on_time_ratio * 100).toFixed(1)}%
                  </td>
                  <td className="px-4 py-2 font-mono-data text-[#CBD5E1]">
                    {sim.energy_per_useful_obs_j !== null ? formatEnergy(sim.energy_per_useful_obs_j) : '—'}
                  </td>
                  <td className="px-4 py-2 font-mono-data text-[#FBBF24]">
                    {sim.mean_aoi_ticks.toFixed(2)} ticks
                  </td>
                </tr>
              ))}
              {recentSims.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-4 text-center text-[#94A3B8]">
                    Loading persisted simulation runs...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
