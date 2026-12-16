import { z } from 'zod';

export const gapIdSchema = z.enum([
  'G01', 'G02', 'G03', 'G04', 'G05', 'G06', 'G07', 'G08', 'G09', 'G10', 'G11', 'G12', 'G13',
]);

export const programIdSchema = z.enum(['A', 'B', 'C', 'D']);

export const routingStrategyIdSchema = z.enum([
  'single-path-min-hop',
  'energy-aware-probabilistic',
  'multipath-disjoint-aomdv',
  'multipath-braided-correlated',
  'congestion-admission-backpressure',
  'harvesting-recovery-aware',
  'aoi-deadline-service',
  'q-learning-adaptive',
  'threshold-feasibility-mpc',
  'trust-energy-bounded',
]);

export const lifetimeDefinitionSchema = z.enum([
  'first_node_death',
  'critical_node_death',
  'network_partition',
  'service_reliability_failure',
]);

export const simulationConfigSchema = z.object({
  topologyId: z.string().min(1),
  strategyId: routingStrategyIdSchema,
  seed: z.number().int().min(1).max(999999),
  durationTicks: z.number().int().min(20).max(1000),
  tickDurationSec: z.number().min(0.1).max(60),
  packetSizeBytes: z.number().int().min(16).max(2048),
  offeredLoadMultiplier: z.number().min(0.2).max(5.0),
  reliabilityTarget: z.number().min(0.5).max(0.999),
  deadlineTicks: z.number().int().min(1).max(50),
  telemetryProbeInterval: z.number().int().min(1).max(100),
  multipathCopies: z.number().int().min(1).max(4),
  harvestUncertaintyStd: z.number().min(0).max(1),
  brownoutThresholdFrac: z.number().min(0.02).max(0.4),
  restartEnergyCostJ: z.number().min(0).max(5),
  recoveryDurationTicks: z.number().int().min(1).max(30),
  correlatedFailureSeverity: z.number().min(0).max(1),
  distributionShiftTick: z.number().int().min(10).max(900).nullable(),
  aiInferenceEnergyMj: z.number().min(0).max(20),
  aiRetrainIntervalTicks: z.number().int().min(5).max(500),
  lifetimeDefinition: lifetimeDefinitionSchema,
});

export const wsnNodeInputSchema = z.object({
  id: z.string().min(1).max(64),
  label: z.string().min(1).max(64),
  role: z.enum(['sensor', 'relay', 'sink', 'harvester_sensor']),
  x: z.number().min(0).max(1000),
  y: z.number().min(0).max(1000),
  txRange: z.number().min(20).max(500),
  initialEnergyJ: z.number().min(0.1).max(500),
  residualEnergyJ: z.number().min(0).max(500),
  storageCapacityJ: z.number().min(0.1).max(500),
  harvestRateMw: z.number().min(0).max(250),
  queueCapacity: z.number().int().min(2).max(200),
  queueLength: z.number().int().min(0).max(200).default(0),
  batterySoh: z.number().min(0.1).max(1).default(1),
  trustScore: z.number().min(0).max(1).default(1),
  state: z.enum(['active', 'brownout', 'recovering', 'depleted', 'compromised']).default('active'),
  recoveryTicksRemaining: z.number().int().min(0).default(0),
  isTrafficSource: z.boolean().default(true),
  trafficRatePerTick: z.number().min(0).max(5).default(0.35),
  compromised: z.boolean().optional(),
  energyBreakdown: z
    .object({
      senseJ: z.number().default(0),
      cpuJ: z.number().default(0),
      txJ: z.number().default(0),
      rxListenJ: z.number().default(0),
      controlJ: z.number().default(0),
      recoveryJ: z.number().default(0),
      learningJ: z.number().default(0),
    })
    .default({ senseJ: 0, cpuJ: 0, txJ: 0, rxListenJ: 0, controlJ: 0, recoveryJ: 0, learningJ: 0 }),
  packetsForwarded: z.number().int().default(0),
  packetsDropped: z.number().int().default(0),
});

export const wsnLinkInputSchema = z.object({
  id: z.string().min(1).max(80),
  source: z.string().min(1).max(64),
  target: z.string().min(1).max(64),
  distanceM: z.number().min(1).max(1000),
  baseReliability: z.number().min(0.05).max(1),
  currentReliability: z.number().min(0).max(1),
  bandwidthCapacity: z.number().int().min(1).max(100).default(6),
  utilization: z.number().min(0).max(1).default(0),
  correlationZone: z.string().nullable().default(null),
  failed: z.boolean().default(false),
  activeRole: z.enum(['idle', 'primary', 'backup']).default('idle'),
});

const topologyBaseFields = {
  name: z.string().min(2).max(120),
  presetType: z.enum([
    'random', 'grid', 'clustered', 'sparse', 'dense', 'heterogeneous', 'energy_harvesting', 'bottleneck', 'failure_prone', 'custom',
  ]),
  description: z.string().min(4).max(800),
  areaWidthM: z.number().min(50).max(1000),
  areaHeightM: z.number().min(50).max(1000),
  nodes: z.array(wsnNodeInputSchema).min(2).max(120),
  links: z.array(wsnLinkInputSchema).min(1).max(600),
  correlationZones: z.array(z.object({
    id: z.string().min(1),
    label: z.string().min(1),
    x: z.number(),
    y: z.number(),
    radius: z.number().min(10).max(300),
    failureProbPerTick: z.number().min(0).max(1),
  })),
};

export const topologyCreateSchema = z.object({
  name: topologyBaseFields.name,
  presetType: topologyBaseFields.presetType.default('custom'),
  description: topologyBaseFields.description,
  areaWidthM: topologyBaseFields.areaWidthM.default(500),
  areaHeightM: topologyBaseFields.areaHeightM.default(360),
  nodes: topologyBaseFields.nodes,
  links: topologyBaseFields.links,
  correlationZones: topologyBaseFields.correlationZones.default([]),
});

export const topologyUpdateSchema = z.object(topologyBaseFields).partial();

export const benchmarkRunSchema = z.object({
  title: z.string().min(2).max(140),
  topologyId: z.string().min(1),
  strategyIds: z.array(routingStrategyIdSchema).min(2).max(8),
  baseSeed: z.number().int().min(1).max(999999).default(101),
  seedCount: z.number().int().min(3).max(20).default(5),
  baseConfig: simulationConfigSchema.omit({ topologyId: true, strategyId: true, seed: true }),
});

const projectBaseFields = {
  title: z.string().min(2).max(140),
  description: z.string().min(4).max(2000),
  programId: programIdSchema.nullable(),
  selectedGapIds: z.array(gapIdSchema),
  status: z.enum(['planning', 'simulating', 'analyzing', 'archived']),
};

export const projectCreateSchema = z.object({
  title: projectBaseFields.title,
  description: projectBaseFields.description,
  programId: projectBaseFields.programId.default(null),
  selectedGapIds: projectBaseFields.selectedGapIds.default([]),
  status: projectBaseFields.status.default('planning'),
});

export const projectUpdateSchema = z.object(projectBaseFields).partial();

const hypothesisBaseFields = {
  title: z.string().min(3).max(200),
  statement: z.string().min(10).max(3000),
  programId: programIdSchema.nullable(),
  gapIds: z.array(gapIdSchema),
  falsificationCriteria: z.string().min(5).max(1500),
  status: z.enum(['draft', 'testing', 'supported', 'falsified']),
};

export const hypothesisCreateSchema = z.object({
  title: hypothesisBaseFields.title,
  statement: hypothesisBaseFields.statement,
  programId: hypothesisBaseFields.programId.default(null),
  gapIds: hypothesisBaseFields.gapIds.default([]),
  falsificationCriteria: hypothesisBaseFields.falsificationCriteria,
  status: hypothesisBaseFields.status.default('draft'),
});

export const hypothesisUpdateSchema = z.object(hypothesisBaseFields).partial();

const noteBaseFields = {
  title: z.string().min(2).max(160),
  content: z.string().min(1).max(10000),
  linkedGapId: gapIdSchema.nullable(),
  linkedSimulationId: z.string().nullable(),
};

export const noteCreateSchema = z.object({
  title: noteBaseFields.title,
  content: noteBaseFields.content,
  linkedGapId: noteBaseFields.linkedGapId.default(null),
  linkedSimulationId: noteBaseFields.linkedSimulationId.default(null),
});

export const noteUpdateSchema = z.object(noteBaseFields).partial();

export const literatureCreateSchema = z.object({
  title: z.string().min(3).max(300),
  authors: z.array(z.string().min(1)).min(1),
  year: z.number().int().min(1980).max(2030).nullable(),
  venue: z.string().min(2).max(200),
  doi: z.string().max(120).nullable().default(null),
  url: z.string().url().nullable().default(null),
  abstractSummary: z.string().min(10).max(2500),
  topic: z.string().min(2).max(120),
  relevantGapIds: z.array(gapIdSchema).default([]),
  methodology: z.string().min(2).max(400),
  evaluationEnvironment: z.string().min(2).max(400),
  keyFindings: z.array(z.string()).default([]),
  knownLimitations: z.array(z.string()).default([]),
  evidenceClassification: z.enum([
    'Survey', 'Protocol / Empirical', 'Testbed / Reproducibility', 'LCA / Sustainability Model', 'Analytical / Optimization',
  ]),
  provenance: z.enum(['verified_literature', 'user_hypothesis', 'partial_reference']).default('user_hypothesis'),
});

export const literaturePatchSchema = z.object({
  inReadingList: z.boolean().optional(),
  userNotes: z.string().max(4000).optional(),
});

export const sustainabilityAssumptionsSchema = z.object({
  gridCarbonKgCo2PerKwh: z.number().min(0.01).max(2.0).default(0.42),
  gatewayPowerW: z.number().min(0.5).max(50).default(4.5),
  gatewayActiveHoursPerDay: z.number().min(0.5).max(24).default(24),
  nodeEmbodiedCarbonKgCo2: z.number().min(0.1).max(50).default(3.2),
  batteryCellCarbonKgCo2: z.number().min(0.05).max(20).default(0.85),
  fieldBatteryCapacityJ: z.number().min(500).max(150000).default(25000),
  fieldActivityDutyFactor: z.number().min(0.001).max(1).default(0.015),
  maintenanceTruckKgCo2PerTrip: z.number().min(0).max(200).default(6.4),
  maintenanceTripDistanceKm: z.number().min(0).max(500).default(28),
  nodesServicedPerMaintenanceTrip: z.number().int().min(1).max(200).default(12),
  batteryReplacementThresholdSoh: z.number().min(0.5).max(0.95).default(0.8),
  evaluationHorizonDays: z.number().int().min(30).max(3650).default(1095),
});

export const exportRequestSchema = z.object({
  title: z.string().min(2).max(180),
  format: z.enum(['json', 'csv', 'markdown', 'pdf']),
  scope: z.enum(['gaps', 'literature', 'simulation', 'benchmark', 'sustainability', 'project']),
  targetId: z.string().optional(),
  gapIds: z.array(gapIdSchema).optional(),
  publicationIds: z.array(z.string()).optional(),
  sustainabilityAssumptions: sustainabilityAssumptionsSchema.optional(),
});

export const authRegisterSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email().max(160),
  password: z.string().min(8).max(128),
  affiliation: z.string().max(140).optional(),
});

export const authLoginSchema = z.object({
  email: z.string().email().max(160),
  password: z.string().min(1).max(128),
});
