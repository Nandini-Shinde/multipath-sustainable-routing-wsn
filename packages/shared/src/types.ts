export type ProvenanceType =
  | 'source_document'
  | 'verified_literature'
  | 'simulated'
  | 'modeled_estimate'
  | 'user_hypothesis'
  | 'partial_reference';

export type QualitativeLevel = 'Low' | 'Moderate' | 'High' | 'Very High';

export type GapId =
  | 'G01'
  | 'G02'
  | 'G03'
  | 'G04'
  | 'G05'
  | 'G06'
  | 'G07'
  | 'G08'
  | 'G09'
  | 'G10'
  | 'G11'
  | 'G12'
  | 'G13';

export type ProgramId = 'A' | 'B' | 'C' | 'D';

export interface GapRelationship {
  targetGapId: GapId;
  relationshipType: 'enables' | 'coupled_tradeoff' | 'shared_eval_boundary' | 'mitigates';
  justification: string;
}

export interface ResearchGap {
  id: GapId;
  title: string;
  cluster: 'Overhead & Service' | 'Correlated Resilience & Recovery' | 'Congestion & Feasibility' | 'AI & Safety' | 'Lifecycle & Trust';
  unresolvedQuestion: string;
  summary: string;
  existingApproaches: string[];
  existingLimitations: string[];
  candidateApproaches: string[];
  evaluationCriteria: string[];
  falsificationConditions: string[];
  problemEvidenceConfidence: QualitativeLevel;
  feasibilityAssessment: QualitativeLevel;
  noveltyAssessment: QualitativeLevel;
  qualitativeNote: string;
  relatedPrograms: ProgramId[];
  relatedGaps: GapRelationship[];
  supportingPublicationIds: string[];
  provenance: ProvenanceType;
}

export interface ResearchProgram {
  id: ProgramId;
  code: string;
  title: string;
  researchQuestion: string;
  motivation: string;
  primaryGapIds: GapId[];
  minimumContribution: string;
  evaluationRequirements: string[];
  difficultyAssessment: QualitativeLevel;
  difficultyRationale: string;
  potentialLimitations: string[];
  relatedPublicationIds: string[];
  provenance: ProvenanceType;
}

export interface Publication {
  id: string;
  title: string;
  authors: string[];
  year: number | null;
  venue: string;
  doi: string | null;
  url: string | null;
  abstractSummary: string;
  topic: string;
  relevantGapIds: GapId[];
  methodology: string;
  evaluationEnvironment: string;
  keyFindings: string[];
  knownLimitations: string[];
  evidenceClassification: 'Survey' | 'Protocol / Empirical' | 'Testbed / Reproducibility' | 'LCA / Sustainability Model' | 'Analytical / Optimization';
  provenance: ProvenanceType;
  metadataStatus: 'complete' | 'partial';
  missingFieldsNote?: string;
  inReadingList?: boolean;
  userNotes?: string;
}

export type RoutingStrategyId =
  | 'single-path-min-hop'
  | 'energy-aware-probabilistic'
  | 'multipath-disjoint-aomdv'
  | 'multipath-braided-correlated'
  | 'congestion-admission-backpressure'
  | 'harvesting-recovery-aware'
  | 'aoi-deadline-service'
  | 'q-learning-adaptive'
  | 'threshold-feasibility-mpc'
  | 'trust-energy-bounded';

export type RoutingFamilyCategory =
  | 'Single-path routing'
  | 'Multipath routing'
  | 'Opportunistic routing'
  | 'Energy-aware routing'
  | 'Reliability-aware routing'
  | 'Congestion-aware routing'
  | 'Load-balancing routing'
  | 'Energy-harvesting-aware routing'
  | 'AI-based routing'
  | 'Age-of-Information-aware routing'
  | 'Trust-aware routing'
  | 'Recovery-aware routing';

export interface RoutingStrategyProfile {
  id: string;
  engineStrategyId: RoutingStrategyId | null;
  name: string;
  family: RoutingFamilyCategory;
  isRunnableInSimulator: boolean;
  operatingPrinciple: string;
  relevantMetrics: string[];
  strengths: string[];
  limitations: string[];
  suitableScenarios: string[];
  energyImplications: string;
  reliabilityImplications: string;
  complexity: {
    time: string;
    stateMemory: string;
    controlOverhead: string;
  };
  relevantGapIds: GapId[];
  precedentPublicationIds: string[];
  provenance: ProvenanceType;
}

export type NodeRole = 'sensor' | 'relay' | 'sink' | 'harvester_sensor';
export type NodeOperationalState = 'active' | 'brownout' | 'recovering' | 'depleted' | 'compromised';

export interface EnergyBreakdown {
  senseJ: number;
  cpuJ: number;
  txJ: number;
  rxListenJ: number;
  controlJ: number;
  recoveryJ: number;
  learningJ: number;
}

export interface WsnNode {
  id: string;
  label: string;
  role: NodeRole;
  x: number;
  y: number;
  txRange: number;
  initialEnergyJ: number;
  residualEnergyJ: number;
  storageCapacityJ: number;
  harvestRateMw: number;
  queueCapacity: number;
  queueLength: number;
  batterySoh: number;
  trustScore: number;
  state: NodeOperationalState;
  recoveryTicksRemaining: number;
  isTrafficSource: boolean;
  trafficRatePerTick: number;
  compromised?: boolean;
  energyBreakdown: EnergyBreakdown;
  packetsForwarded: number;
  packetsDropped: number;
}

export interface WsnLink {
  id: string;
  source: string;
  target: string;
  distanceM: number;
  baseReliability: number;
  currentReliability: number;
  bandwidthCapacity: number;
  utilization: number;
  correlationZone: string | null;
  failed: boolean;
  activeRole: 'idle' | 'primary' | 'backup';
}

export interface ActivePacketTrace {
  id: string;
  sourceId: string;
  fromNodeId: string;
  toNodeId: string;
  pathType: 'primary' | 'backup' | 'duplicate';
  hopIndex: number;
  totalHops: number;
  ageTicks: number;
  deadlineTicks: number;
}

export interface TopologyConfig {
  id: string;
  name: string;
  presetType:
    | 'random'
    | 'grid'
    | 'clustered'
    | 'sparse'
    | 'dense'
    | 'heterogeneous'
    | 'energy_harvesting'
    | 'bottleneck'
    | 'failure_prone'
    | 'custom';
  description: string;
  areaWidthM: number;
  areaHeightM: number;
  nodes: WsnNode[];
  links: WsnLink[];
  correlationZones: Array<{
    id: string;
    label: string;
    x: number;
    y: number;
    radius: number;
    failureProbPerTick: number;
  }>;
  isPreset: boolean;
  provenance: ProvenanceType;
}

export type LifetimeDefinition =
  | 'first_node_death'
  | 'critical_node_death'
  | 'network_partition'
  | 'service_reliability_failure';

export interface SimulationConfig {
  topologyId: string;
  strategyId: RoutingStrategyId;
  seed: number;
  durationTicks: number;
  tickDurationSec: number;
  packetSizeBytes: number;
  offeredLoadMultiplier: number;
  reliabilityTarget: number;
  deadlineTicks: number;
  telemetryProbeInterval: number;
  multipathCopies: number;
  harvestUncertaintyStd: number;
  brownoutThresholdFrac: number;
  restartEnergyCostJ: number;
  recoveryDurationTicks: number;
  correlatedFailureSeverity: number;
  distributionShiftTick: number | null;
  aiInferenceEnergyMj: number;
  aiRetrainIntervalTicks: number;
  lifetimeDefinition: LifetimeDefinition;
}

export interface TickTelemetryPoint {
  tick: number;
  activeNodes: number;
  brownoutNodes: number;
  depletedNodes: number;
  totalResidualEnergyJ: number;
  cumulativeEnergyJ: number;
  pdrCumulative: number;
  uniqueOnTimeRatio: number;
  meanAoITicks: number;
  meanQueueOccupancy: number;
  queueOverflowCount: number;
  suppressedDemandCount: number;
}

export interface SimulationMetrics {
  totalEnergyJ: number;
  energyBreakdown: EnergyBreakdown;
  energyPerUsefulObservationJ: number | null;
  energyPerDeliveredPacketJ: number | null;
  sensingOpportunitiesRequired: number;
  packetsGenerated: number;
  packetsSuppressedByAdmission: number;
  uniquePacketsDelivered: number;
  onTimeDeliveries: number;
  duplicateDeliveries: number;
  missedDeadlines: number;
  droppedQueueOverflow: number;
  droppedLinkFailure: number;
  packetDeliveryRatio: number;
  serviceEquivalentOnTimeRatio: number;
  meanDelayTicks: number;
  p95DelayTicks: number;
  meanAoITicks: number;
  maxAoITicks: number;
  controlOverheadRatio: number;
  meanRecoveryTimeTicks: number;
  brownoutEvents: number;
  serviceUptimeRatio: number;
  lifetimeTicks: number;
  lifetimeDefinitionUsed: LifetimeDefinition;
  firstNodeDeathTick: number | null;
  criticalNodeDeathTick: number | null;
  networkPartitionTick: number | null;
  serviceFailureTick: number | null;
  meanBatterySohRemaining: number;
  modelAssumptions: string[];
  modelLimitations: string[];
}

export interface SimulationEvent {
  tick: number;
  severity: 'info' | 'warning' | 'failure' | 'recovery';
  category: 'delivery' | 'route_change' | 'energy' | 'brownout' | 'congestion' | 'correlation_fault' | 'shift' | 'trust';
  nodeId?: string;
  linkId?: string;
  message: string;
}

export interface SimulationSnapshot {
  tick: number;
  isComplete: boolean;
  config: SimulationConfig;
  nodes: WsnNode[];
  links: WsnLink[];
  activePackets: ActivePacketTrace[];
  activePrimaryPaths: string[][];
  activeBackupPaths: string[][];
  metrics: SimulationMetrics;
  telemetryHistory: TickTelemetryPoint[];
  recentEvents: SimulationEvent[];
}

export interface StrategyBenchmarkSummary {
  strategyId: RoutingStrategyId;
  strategyName: string;
  seedCount: number;
  seeds: number[];
  metrics: {
    totalEnergyJ: MetricDistribution;
    serviceEquivalentOnTimeRatio: MetricDistribution;
    packetDeliveryRatio: MetricDistribution;
    energyPerUsefulObservationJ: MetricDistribution;
    p95DelayTicks: MetricDistribution;
    meanAoITicks: MetricDistribution;
    controlOverheadRatio: MetricDistribution;
    lifetimeTicks: MetricDistribution;
    serviceUptimeRatio: MetricDistribution;
    droppedQueueOverflow: MetricDistribution;
    packetsSuppressedByAdmission: MetricDistribution;
  };
  energyBreakdownMean: EnergyBreakdown;
  effectSizeVsBaseline: {
    baselineStrategyId: RoutingStrategyId;
    onTimeDeliveryCohensD: number;
    energyPerObsCohensD: number;
    lifetimeCohensD: number;
  };
}

export interface MetricDistribution {
  mean: number;
  stdDev: number;
  ci95Low: number;
  ci95High: number;
  min: number;
  max: number;
}

export interface SustainabilityAssumptions {
  gridCarbonKgCo2PerKwh: number;
  gatewayPowerW: number;
  gatewayActiveHoursPerDay: number;
  nodeEmbodiedCarbonKgCo2: number;
  batteryCellCarbonKgCo2: number;
  fieldBatteryCapacityJ: number;
  fieldActivityDutyFactor: number;
  maintenanceTruckKgCo2PerTrip: number;
  maintenanceTripDistanceKm: number;
  nodesServicedPerMaintenanceTrip: number;
  batteryReplacementThresholdSoh: number;
  evaluationHorizonDays: number;
}

export interface ExportRequestPayload {
  title: string;
  format: 'json' | 'csv' | 'markdown' | 'pdf';
  scope: 'gaps' | 'literature' | 'simulation' | 'benchmark' | 'sustainability' | 'project';
  targetId?: string;
  gapIds?: GapId[];
  publicationIds?: string[];
  sustainabilityAssumptions?: SustainabilityAssumptions;
}
