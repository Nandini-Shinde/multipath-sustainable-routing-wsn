import { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_SUSTAINABILITY_ASSUMPTIONS,
  type LifeCycleAssessmentResult,
  type SimulationMetrics,
  type SustainabilityAssumptions,
} from '@wsn-lab/shared';
import { AlertTriangle, Calculator, Download } from 'lucide-react';
import { apiClient, type SimulationListItem } from '../api/client';
import { ProvenanceBadge } from '../components/ProvenanceBadge';
import { EnergyBreakdownBarChart } from '../components/ScientificCharts';
import { usePreferences } from '../context/PreferencesContext';

export function SustainabilityPage() {
  const { formatEnergy } = usePreferences();
  const [runs, setRuns] = useState<SimulationListItem[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string>('');
  const [assumptions, setAssumptions] = useState<SustainabilityAssumptions>(DEFAULT_SUSTAINABILITY_ASSUMPTIONS);
  const [evalResult, setEvalResult] = useState<{
    simulationRunId: string;
    strategyId: string;
    simulationMetrics: SimulationMetrics;
    lcaResult: LifeCycleAssessmentResult;
  } | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiClient.getSimulations().then((res) => {
      setRuns(res.items);
      if (res.items[0]) {
        setSelectedRunId(res.items[0].id);
      }
    });
  }, []);

  const runEvaluation = async (runId?: string, nextAssumptions?: SustainabilityAssumptions) => {
    setLoading(true);
    try {
      const res = await apiClient.evaluateSustainability({
        simulationRunId: runId || selectedRunId || undefined,
        assumptions: nextAssumptions ?? assumptions,
      });
      setEvalResult(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedRunId) {
      runEvaluation(selectedRunId, assumptions);
    }
  }, [selectedRunId]);

  const updateAssumption = <K extends keyof SustainabilityAssumptions>(key: K, val: number) => {
    setAssumptions((prev) => ({ ...prev, [key]: val }));
  };

  const handleExportReport = async () => {
    const { blob, filename } = await apiClient.downloadExport({
      title: `Sustainability & LCA Assessment (${evalResult?.strategyId ?? 'WSN'})`,
      format: 'pdf',
      scope: 'sustainability',
      targetId: selectedRunId || undefined,
      sustainabilityAssumptions: assumptions,
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const lca = evalResult?.lcaResult;

  const carbonPhases = useMemo(() => {
    if (!lca) return [];
    const phases = [
      { key: 'Embodied Nodes', label: 'Embodied Node Hardware', val: lca.embodiedNodesCarbonKgCo2, color: '#38BDF8' },
      { key: 'Truck Maintenance', label: 'Maintenance Field Transport', val: lca.maintenanceTransportCarbonKgCo2, color: '#F43F5E' },
      { key: 'Replacement Cells', label: 'Replacement Battery Cells', val: lca.replacementBatteriesCarbonKgCo2, color: '#F59E0B' },
      { key: 'Gateway Grid', label: 'Gateway Grid Power', val: lca.gatewayCarbonKgCo2, color: '#10B981' },
      { key: 'Mote Radio', label: 'Mote Radio Operation', val: lca.operationalMoteCarbonKgCo2, color: '#14B8A6' },
    ];
    let acc = 0;
    return phases.map((p) => {
      const start = acc;
      acc += p.val;
      return { ...p, start, end: acc };
    });
  }, [lca]);

  // Counterfactual batch maintenance sensitivity (exact trips = ceil(replacements / batch))
  const batchSensitivity = useMemo(() => {
    if (!lca) return [];
    const totalNonTransport =
      lca.embodiedNodesCarbonKgCo2 +
      lca.replacementBatteriesCarbonKgCo2 +
      lca.gatewayCarbonKgCo2 +
      lca.operationalMoteCarbonKgCo2;
    const batches = [1, 3, 6, 12, 24];
    return batches.map((batch) => {
      const trips =
        lca.estimatedReplacementsOverHorizon > 0
          ? Math.ceil(lca.estimatedReplacementsOverHorizon / Math.max(1, batch))
          : 0;
      const transportCarbon = trips * assumptions.maintenanceTruckKgCo2PerTrip;
      return {
        batch,
        trips,
        totalCarbon: totalNonTransport + transportCarbon,
      };
    });
  }, [lca, assumptions.maintenanceTruckKgCo2PerTrip]);

  const maxBatchCarbon = Math.max(0.1, ...batchSensitivity.map((b) => b.totalCarbon));

  return (
    <div className="space-y-5">
      <section className="instrument-panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold text-[#F1F5F9]">Sustainability Metrics &amp; LCA Laboratory</h1>
              <ProvenanceBadge provenance="simulated" compact />
              <ProvenanceBadge provenance="modeled_estimate" compact />
            </div>
            <p className="mt-1 text-xs text-[#94A3B8]">
              Separates simulated radio electricity (Joules) from modeled cradle-to-grave Life Cycle Assessment (kgCO2e) and counterfactual field maintenance dispatches (G07, G10).
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportReport}
            disabled={!evalResult}
            className="btn-press inline-flex min-h-9 items-center gap-1.5 rounded bg-[#14B8A6] px-3 py-1.5 text-xs font-semibold text-[#061214] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export PDF Report</span>
          </button>
        </div>

        {/* Scientific Boundary Warning */}
        <div className="mt-4 flex items-start gap-2.5 border-l-2 border-[#F59E0B] bg-[#F59E0B]/8 p-3 text-xs text-[#E2E8F0]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FBBF24]" aria-hidden="true" />
          <div>
            <strong>Boundary Discipline:</strong> Electrical energy saved on sensor batteries (Joules) is never equated with carbon savings (kgCO2e). Embodied hardware, gateway draw, and field truck-roll intervals frequently dominate life-cycle emissions.
          </div>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-12">
        {/* Boundary Assumptions Form */}
        <section className="instrument-panel min-w-0 p-5 xl:col-span-5">
          <h2 className="border-b border-[#1E2936] pb-2.5 text-sm font-semibold text-[#F1F5F9]">
            Simulation Source &amp; LCA Boundary Parameters
          </h2>

          <div className="mt-3 min-w-0 space-y-3 text-xs">
            <div>
              <label htmlFor="lca-sim-select" className="mb-1 block font-medium text-[#94A3B8]">
                Persisted Simulation Run (Simulated Energy Input)
              </label>
              <select
                id="lca-sim-select"
                value={selectedRunId}
                onChange={(e) => setSelectedRunId(e.target.value)}
                className="w-full min-w-0 max-w-full truncate rounded border border-[#2C3A4E] bg-[#0B1017] px-3 py-2 text-xs text-[#F1F5F9]"
              >
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.topology_name} · {r.strategy_id} (E={formatEnergy(r.total_energy_j)})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="lca-horizon" className="block text-[11px] text-[#94A3B8]">Horizon (days)</label>
                <input
                  id="lca-horizon"
                  type="number"
                  min="30"
                  max="3650"
                  value={assumptions.evaluationHorizonDays}
                  onChange={(e) => updateAssumption('evaluationHorizonDays', Number(e.target.value))}
                  className="mt-0.5 w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-2 py-1.5 font-mono-data"
                />
              </div>
              <div>
                <label htmlFor="lca-grid" className="block text-[11px] text-[#94A3B8]">Grid kgCO2e/kWh</label>
                <input
                  id="lca-grid"
                  type="number"
                  step="0.02"
                  min="0.02"
                  max="1.5"
                  value={assumptions.gridCarbonKgCo2PerKwh}
                  onChange={(e) => updateAssumption('gridCarbonKgCo2PerKwh', Number(e.target.value))}
                  className="mt-0.5 w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-2 py-1.5 font-mono-data"
                />
              </div>
              <div>
                <label htmlFor="lca-gw" className="block text-[11px] text-[#94A3B8]">Gateway Power (W)</label>
                <input
                  id="lca-gw"
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="50"
                  value={assumptions.gatewayPowerW}
                  onChange={(e) => updateAssumption('gatewayPowerW', Number(e.target.value))}
                  className="mt-0.5 w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-2 py-1.5 font-mono-data"
                />
              </div>
              <div>
                <label htmlFor="lca-emb" className="block text-[11px] text-[#94A3B8]">Node Embodied (kgCO2e)</label>
                <input
                  id="lca-emb"
                  type="number"
                  step="0.2"
                  min="0.2"
                  max="40"
                  value={assumptions.nodeEmbodiedCarbonKgCo2}
                  onChange={(e) => updateAssumption('nodeEmbodiedCarbonKgCo2', Number(e.target.value))}
                  className="mt-0.5 w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-2 py-1.5 font-mono-data"
                />
              </div>
              <div>
                <label htmlFor="lca-cell" className="block text-[11px] text-[#94A3B8]">Cell Embodied (kgCO2e)</label>
                <input
                  id="lca-cell"
                  type="number"
                  step="0.05"
                  min="0.05"
                  max="10"
                  value={assumptions.batteryCellCarbonKgCo2}
                  onChange={(e) => updateAssumption('batteryCellCarbonKgCo2', Number(e.target.value))}
                  className="mt-0.5 w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-2 py-1.5 font-mono-data"
                />
              </div>
              <div>
                <label htmlFor="lca-trip" className="block text-[11px] text-[#94A3B8]">Truck Trip (kgCO2e)</label>
                <input
                  id="lca-trip"
                  type="number"
                  step="0.5"
                  min="0"
                  max="100"
                  value={assumptions.maintenanceTruckKgCo2PerTrip}
                  onChange={(e) => updateAssumption('maintenanceTruckKgCo2PerTrip', Number(e.target.value))}
                  className="mt-0.5 w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-2 py-1.5 font-mono-data"
                />
              </div>
              <div>
                <label htmlFor="lca-batch" className="block text-[11px] text-[#94A3B8]">Nodes / Group Trip</label>
                <input
                  id="lca-batch"
                  type="number"
                  min="1"
                  max="100"
                  value={assumptions.nodesServicedPerMaintenanceTrip}
                  onChange={(e) => updateAssumption('nodesServicedPerMaintenanceTrip', Number(e.target.value))}
                  className="mt-0.5 w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-2 py-1.5 font-mono-data"
                />
              </div>
              <div>
                <label htmlFor="lca-soh" className="block text-[11px] text-[#94A3B8]">Replace Threshold SoH</label>
                <input
                  id="lca-soh"
                  type="number"
                  step="0.02"
                  min="0.55"
                  max="0.95"
                  value={assumptions.batteryReplacementThresholdSoh}
                  onChange={(e) => updateAssumption('batteryReplacementThresholdSoh', Number(e.target.value))}
                  className="mt-0.5 w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-2 py-1.5 font-mono-data"
                />
              </div>
              <div>
                <label htmlFor="lca-cell-cap" className="block text-[11px] text-[#94A3B8]">Field Cell Cap (J)</label>
                <input
                  id="lca-cell-cap"
                  type="number"
                  step="1000"
                  min="500"
                  max="150000"
                  value={assumptions.fieldBatteryCapacityJ}
                  onChange={(e) => updateAssumption('fieldBatteryCapacityJ', Number(e.target.value))}
                  className="mt-0.5 w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-2 py-1.5 font-mono-data"
                />
              </div>
              <div>
                <label htmlFor="lca-duty" className="block text-[11px] text-[#94A3B8]">Field Duty Factor</label>
                <input
                  id="lca-duty"
                  type="number"
                  step="0.005"
                  min="0.001"
                  max="1"
                  value={assumptions.fieldActivityDutyFactor}
                  onChange={(e) => updateAssumption('fieldActivityDutyFactor', Number(e.target.value))}
                  className="mt-0.5 w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-2 py-1.5 font-mono-data"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => runEvaluation(selectedRunId, assumptions)}
              disabled={loading}
              className="btn-press inline-flex min-h-10 w-full items-center justify-center gap-2 rounded border border-[#14B8A6]/60 bg-[#14B8A6]/15 px-4 py-2 text-xs font-semibold text-[#2DD4BF]"
            >
              <Calculator className="h-4 w-4" aria-hidden="true" />
              <span>{loading ? 'Recalculating LCA…' : 'Recalculate Counterfactual LCA'}</span>
            </button>
          </div>
        </section>

        {/* Separated Results Panel */}
        <section className="min-w-0 space-y-5 xl:col-span-7">
          {evalResult && lca && (
            <>
              <div className="instrument-panel overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E2936] px-5 py-3">
                  <h2 className="text-sm font-semibold text-[#F1F5F9]">Life-Cycle Impact Ledger (Modeled Estimate)</h2>
                  <span className="font-mono-data text-xs text-[#34D399]">
                    Dominant Phase: {lca.dominantPhase}
                  </span>
                </div>

                {/* Hairline 4-Cell Metric Bar */}
                <dl className="grid grid-cols-2 divide-y divide-[#1E2936] border-b border-[#1E2936] bg-[#0B1017] font-mono-data sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                  <div className="p-3.5">
                    <dt className="font-sans text-[11px] text-[#94A3B8]">Total Lifecycle Carbon</dt>
                    <dd className="mt-0.5 text-base font-semibold text-[#F1F5F9]">
                      {lca.totalLifecycleCarbonKgCo2.toFixed(2)} kgCO2e
                    </dd>
                  </div>
                  <div className="p-3.5">
                    <dt className="font-sans text-[11px] text-[#94A3B8]">Carbon / Service-Year</dt>
                    <dd className="mt-0.5 text-base font-semibold text-[#34D399]">
                      {lca.carbonPerServiceYearKgCo2.toFixed(2)} kg/yr
                    </dd>
                  </div>
                  <div className="p-3.5">
                    <dt className="font-sans text-[11px] text-[#94A3B8]">Est. Cell Swaps</dt>
                    <dd className="mt-0.5 text-base font-semibold text-[#FBBF24]">
                      {lca.estimatedReplacementsOverHorizon} cells
                    </dd>
                  </div>
                  <div className="p-3.5">
                    <dt className="font-sans text-[11px] text-[#94A3B8]">Maintenance Trips</dt>
                    <dd className="mt-0.5 text-base font-semibold text-[#FDA4AF]">
                      {lca.maintenanceTripsRequired} trips
                    </dd>
                  </div>
                </dl>

                {/* Cumulative Carbon Boundary Waterfall */}
                <div className="p-5">
                  <div className="mb-2 text-xs font-medium text-[#94A3B8]">
                    Cumulative Carbon Boundary Waterfall (kgCO2e)
                  </div>
                  <div className="space-y-2">
                    {carbonPhases.map((cp) => {
                      const total = Math.max(0.001, lca.totalLifecycleCarbonKgCo2);
                      const leftPct = (cp.start / total) * 100;
                      const widthPct = (cp.val / total) * 100;
                      return (
                        <div key={cp.label} className="text-xs">
                          <div className="flex justify-between">
                            <span className="text-[#CBD5E1]">{cp.label}</span>
                            <span className="font-mono-data text-[#F1F5F9]">
                              +{cp.val.toFixed(3)} kgCO2e ({widthPct.toFixed(1)}%)
                            </span>
                          </div>
                          <div className="relative mt-1 h-2.5 w-full overflow-hidden rounded bg-[#090D12]">
                            <div
                              className="absolute top-0 h-full"
                              style={{
                                left: `${Math.min(100, leftPct)}%`,
                                width: `${Math.max(0.8, Math.min(100 - leftPct, widthPct))}%`,
                                backgroundColor: cp.color,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Counterfactual Maintenance Dispatch Batch Sensitivity */}
                  <div className="mt-5 border-t border-[#1E2936] pt-4">
                    <div className="mb-2 flex items-center justify-between text-xs">
                      <span className="font-medium text-[#F1F5F9]">Counterfactual Maintenance Batching Sensitivity (G10)</span>
                      <span className="font-mono-data text-[11px] text-[#94A3B8]">
                        Nodes serviced per truck trip
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-2">
                      {batchSensitivity.map((b) => {
                        const isSelected = b.batch === assumptions.nodesServicedPerMaintenanceTrip;
                        const hPct = (b.totalCarbon / maxBatchCarbon) * 100;
                        return (
                          <button
                            key={b.batch}
                            type="button"
                            onClick={() => updateAssumption('nodesServicedPerMaintenanceTrip', b.batch)}
                            className={`rounded border p-2 text-left transition-colors ${
                              isSelected ? 'border-[#14B8A6] bg-[#14B8A6]/12' : 'border-[#1E2936] bg-[#0B1017] hover:border-[#2C3A4E]'
                            }`}
                          >
                            <div className="flex h-10 items-end">
                              <div
                                className="w-full rounded-t"
                                style={{
                                  height: `${Math.max(15, hPct)}%`,
                                  backgroundColor: isSelected ? '#14B8A6' : '#38BDF8',
                                }}
                              />
                            </div>
                            <div className="mt-1.5 font-mono-data text-[11px] text-[#F1F5F9]">
                              {b.batch}/trip
                            </div>
                            <div className="font-mono-data text-[10px] text-[#94A3B8]">
                              {b.totalCarbon.toFixed(1)} kg
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Transparent Formula Box */}
                  <div className="mt-4 rounded border border-[#1E2936] bg-[#090D12] p-3 font-mono-data text-[11px] text-[#94A3B8]">
                    <div>E_mote_kWh = (E_total_J * Horizon_sec / Sim_sec * Duty) / 3.6e6 = {lca.operationalMoteKwh.toFixed(5)} kWh</div>
                    <div>CO2e_total = CO2e_embodied + CO2e_cells + CO2e_transport + CO2e_gateway + CO2e_mote</div>
                  </div>
                </div>
              </div>

              <EnergyBreakdownBarChart
                title={`Simulated Radio & Compute Energy Boundary (${evalResult.strategyId})`}
                rows={[
                  {
                    label: evalResult.strategyId,
                    breakdown: evalResult.simulationMetrics.energyBreakdown,
                    totalJ: evalResult.simulationMetrics.totalEnergyJ,
                  },
                ]}
              />
            </>
          )}
        </section>
      </div>
    </div>
  );
}
