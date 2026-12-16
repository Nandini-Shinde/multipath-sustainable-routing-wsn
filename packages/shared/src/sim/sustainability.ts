import type { SimulationMetrics, SustainabilityAssumptions } from '../types.js';

export interface LifeCycleAssessmentResult {
  assumptionsUsed: SustainabilityAssumptions;
  nodeCount: number;
  estimatedReplacementsOverHorizon: number;
  maintenanceTripsRequired: number;
  operationalMoteKwh: number;
  operationalMoteCarbonKgCo2: number;
  gatewayOperationalKwh: number;
  gatewayCarbonKgCo2: number;
  embodiedNodesCarbonKgCo2: number;
  replacementBatteriesCarbonKgCo2: number;
  maintenanceTransportCarbonKgCo2: number;
  totalLifecycleCarbonKgCo2: number;
  carbonPerServiceYearKgCo2: number;
  carbonPerMillionUsefulObservationsKgCo2: number;
  dominantPhase: 'Embodied Hardware' | 'Battery Replacements' | 'Maintenance Transport' | 'Gateway Power' | 'Mote Radio Operation';
  boundaryNotes: string[];
}

export const DEFAULT_SUSTAINABILITY_ASSUMPTIONS: SustainabilityAssumptions = {
  gridCarbonKgCo2PerKwh: 0.42,
  gatewayPowerW: 4.5,
  gatewayActiveHoursPerDay: 24,
  nodeEmbodiedCarbonKgCo2: 3.2,
  batteryCellCarbonKgCo2: 0.85,
  fieldBatteryCapacityJ: 25000,
  fieldActivityDutyFactor: 0.015,
  maintenanceTruckKgCo2PerTrip: 6.4,
  maintenanceTripDistanceKm: 28,
  nodesServicedPerMaintenanceTrip: 12,
  batteryReplacementThresholdSoh: 0.8,
  evaluationHorizonDays: 1095,
};

export function computeLifecycleSustainability(
  metrics: SimulationMetrics,
  nodeCount: number,
  initialEnergyTotalJ: number,
  tickDurationSec: number,
  ticksSimulated: number,
  assumptions: SustainabilityAssumptions,
): LifeCycleAssessmentResult {
  const nonSinkCount = Math.max(1, nodeCount - 1);
  const simulatedSeconds = Math.max(1, ticksSimulated * tickDurationSec);
  const horizonSeconds = assumptions.evaluationHorizonDays * 86400;
  const scaleFactor = (horizonSeconds / simulatedSeconds) * assumptions.fieldActivityDutyFactor;

  // Mote electrical energy scaled carefully (3.6e6 J = 1 kWh)
  const moteHorizonEnergyJ = metrics.totalEnergyJ * scaleFactor;
  const operationalMoteKwh = moteHorizonEnergyJ / 3_600_000;
  const operationalMoteCarbonKgCo2 = operationalMoteKwh * assumptions.gridCarbonKgCo2PerKwh;

  // Gateway continuous/duty-cycled grid power
  const gatewayOperationalKwh =
    (assumptions.gatewayPowerW / 1000) *
    assumptions.gatewayActiveHoursPerDay *
    assumptions.evaluationHorizonDays;
  const gatewayCarbonKgCo2 = gatewayOperationalKwh * assumptions.gridCarbonKgCo2PerKwh;

  // Battery depletion & SoH wear against field-grade battery capacity -> counterfactual battery replacement count
  const sohDropSimulated = Math.max(0.0001, 1 - metrics.meanBatterySohRemaining);
  const sohAllowance = Math.max(0.05, 1 - assumptions.batteryReplacementThresholdSoh);
  const perNodeEnergyJ = moteHorizonEnergyJ / nonSinkCount;
  const effectiveFieldCapacityJ = Math.max(500, assumptions.fieldBatteryCapacityJ);
  const capacityRatio = Math.max(1, effectiveFieldCapacityJ / Math.max(1, initialEnergyTotalJ / nonSinkCount));
  const energyDrivenCycles = perNodeEnergyJ / effectiveFieldCapacityJ;
  const sohDrivenCycles = ((sohDropSimulated * scaleFactor) / capacityRatio) / sohAllowance;
  const replacementsPerNode = Math.max(energyDrivenCycles, sohDrivenCycles);
  const estimatedReplacementsOverHorizon = Math.max(0, Math.round(nonSinkCount * replacementsPerNode));

  const maintenanceTripsRequired = Math.ceil(
    estimatedReplacementsOverHorizon / Math.max(1, assumptions.nodesServicedPerMaintenanceTrip),
  );

  const embodiedNodesCarbonKgCo2 = nodeCount * assumptions.nodeEmbodiedCarbonKgCo2;
  const replacementBatteriesCarbonKgCo2 =
    estimatedReplacementsOverHorizon * assumptions.batteryCellCarbonKgCo2;
  const maintenanceTransportCarbonKgCo2 =
    maintenanceTripsRequired *
    assumptions.maintenanceTruckKgCo2PerTrip *
    (assumptions.maintenanceTripDistanceKm / 25);

  const totalLifecycleCarbonKgCo2 =
    embodiedNodesCarbonKgCo2 +
    replacementBatteriesCarbonKgCo2 +
    maintenanceTransportCarbonKgCo2 +
    gatewayCarbonKgCo2 +
    operationalMoteCarbonKgCo2;

  const serviceYears = (assumptions.evaluationHorizonDays / 365) * Math.max(0.01, metrics.serviceUptimeRatio);
  const carbonPerServiceYearKgCo2 = totalLifecycleCarbonKgCo2 / serviceYears;

  const projectedUsefulObservations = Math.max(1, metrics.onTimeDeliveries * scaleFactor);
  const carbonPerMillionUsefulObservationsKgCo2 =
    (totalLifecycleCarbonKgCo2 / projectedUsefulObservations) * 1_000_000;

  const phaseEntries: Array<[LifeCycleAssessmentResult['dominantPhase'], number]> = [
    ['Embodied Hardware', embodiedNodesCarbonKgCo2],
    ['Battery Replacements', replacementBatteriesCarbonKgCo2],
    ['Maintenance Transport', maintenanceTransportCarbonKgCo2],
    ['Gateway Power', gatewayCarbonKgCo2],
    ['Mote Radio Operation', operationalMoteCarbonKgCo2],
  ];
  phaseEntries.sort((a, b) => b[1] - a[1]);

  return {
    assumptionsUsed: assumptions,
    nodeCount,
    estimatedReplacementsOverHorizon,
    maintenanceTripsRequired,
    operationalMoteKwh: round4(operationalMoteKwh),
    operationalMoteCarbonKgCo2: round4(operationalMoteCarbonKgCo2),
    gatewayOperationalKwh: round4(gatewayOperationalKwh),
    gatewayCarbonKgCo2: round4(gatewayCarbonKgCo2),
    embodiedNodesCarbonKgCo2: round4(embodiedNodesCarbonKgCo2),
    replacementBatteriesCarbonKgCo2: round4(replacementBatteriesCarbonKgCo2),
    maintenanceTransportCarbonKgCo2: round4(maintenanceTransportCarbonKgCo2),
    totalLifecycleCarbonKgCo2: round4(totalLifecycleCarbonKgCo2),
    carbonPerServiceYearKgCo2: round4(carbonPerServiceYearKgCo2),
    carbonPerMillionUsefulObservationsKgCo2: round4(carbonPerMillionUsefulObservationsKgCo2),
    dominantPhase: phaseEntries[0]![0],
    boundaryNotes: [
      'System boundary includes mote PCB/enclosure embodied carbon, battery cell manufacturing, gateway grid electricity, field maintenance trips, and operational radio energy.',
      'Radio energy (Joules) is NOT equated directly with carbon savings: gateway power, embodied hardware, and counterfactual maintenance cadence govern kgCO2e outcomes.',
      'All LCA values are modeled estimates conditioned on explicit boundary parameters above rather than direct empirical life-cycle inventory measurements.',
    ],
  };
}

function round4(v: number): number {
  return Math.round(v * 10000) / 10000;
}
