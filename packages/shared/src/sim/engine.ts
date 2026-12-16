import type {
  ActivePacketTrace,
  EnergyBreakdown,
  LifetimeDefinition,
  MetricDistribution,
  RoutingStrategyId,
  SimulationConfig,
  SimulationEvent,
  SimulationMetrics,
  SimulationSnapshot,
  StrategyBenchmarkSummary,
  TickTelemetryPoint,
  TopologyConfig,
  WsnLink,
  WsnNode,
} from '../types.js';

interface QueuedPacket {
  id: string;
  sourceId: string;
  seqNo: number;
  currentNodeId: string;
  prevNodeId: string | null;
  visited: string[];
  pathType: 'primary' | 'backup' | 'duplicate';
  createdTick: number;
  ageTicks: number;
  deadlineTicks: number;
  hopsTaken: number;
}

function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cloneNodes(nodes: WsnNode[]): WsnNode[] {
  return nodes.map((n) => ({
    ...n,
    energyBreakdown: { ...n.energyBreakdown },
  }));
}

function cloneLinks(links: WsnLink[]): WsnLink[] {
  return links.map((l) => ({ ...l }));
}

function zeroBreakdown(): EnergyBreakdown {
  return {
    senseJ: 0,
    cpuJ: 0,
    txJ: 0,
    rxListenJ: 0,
    controlJ: 0,
    recoveryJ: 0,
    learningJ: 0,
  };
}

function sumBreakdown(b: EnergyBreakdown): number {
  return b.senseJ + b.cpuJ + b.txJ + b.rxListenJ + b.controlJ + b.recoveryJ + b.learningJ;
}

function round4(v: number): number {
  return Math.round(v * 10000) / 10000;
}

// First-order radio model constants (scaled for realistic mJ-to-J WSN tick horizons)
const E_ELEC_PER_BIT_J = 50e-9; // 50 nJ/bit
const E_AMP_PER_BIT_M2_J = 100e-12; // 100 pJ/bit/m^2

export class WsnSimulationEngine {
  private topology: TopologyConfig;
  private config: SimulationConfig;
  private rng: () => number;

  private tick = 0;
  private nodes: WsnNode[] = [];
  private links: WsnLink[] = [];
  private nodeMap = new Map<string, WsnNode>();
  private adjMap = new Map<string, Array<{ peerId: string; link: WsnLink }>>();

  private queues = new Map<string, QueuedPacket[]>();
  private packetCounter = 0;
  private sourceSeqMap = new Map<string, number>();

  private deliveredUniqueKeys = new Set<string>();
  private sourceLastArrivalTick = new Map<string, number>();
  private deliveryDelays: number[] = [];
  private aoiSamples: number[] = [];

  private sensingOpportunitiesRequired = 0;
  private packetsGenerated = 0;
  private packetsSuppressedByAdmission = 0;
  private uniquePacketsDelivered = 0;
  private onTimeDeliveries = 0;
  private duplicateDeliveries = 0;
  private missedDeadlines = 0;
  private droppedQueueOverflow = 0;
  private droppedLinkFailure = 0;

  private brownoutEvents = 0;
  private activeRecoveryTicksSum = 0;
  private completedRecoveries = 0;
  private serviceAvailableTicks = 0;

  private firstNodeDeathTick: number | null = null;
  private criticalNodeDeathTick: number | null = null;
  private networkPartitionTick: number | null = null;
  private serviceFailureTick: number | null = null;

  private activePrimaryPaths: string[][] = [];
  private activeBackupPaths: string[][] = [];
  private activePacketTraces: ActivePacketTrace[] = [];
  private telemetryHistory: TickTelemetryPoint[] = [];
  private recentEvents: SimulationEvent[] = [];

  // Routing state: Q-learning table & trust Beta priors
  private qTable = new Map<string, number>(); // key: `${nodeId}->${neighborId}`
  private trustAlpha = new Map<string, number>(); // successful forwards
  private trustBeta = new Map<string, number>(); // suspicious drops
  private sinkDistances = new Map<string, number>();

  constructor(topology: TopologyConfig, config: SimulationConfig) {
    this.topology = topology;
    this.config = { ...config };
    this.rng = makeRng(config.seed);
    this.reset();
  }

  public reset(): void {
    this.tick = 0;
    this.rng = makeRng(this.config.seed);
    this.nodes = cloneNodes(this.topology.nodes);
    this.links = cloneLinks(this.topology.links);
    this.rebuildLookups();

    this.queues.clear();
    this.nodes.forEach((n) => this.queues.set(n.id, []));

    this.packetCounter = 0;
    this.sourceSeqMap.clear();
    this.deliveredUniqueKeys.clear();
    this.sourceLastArrivalTick.clear();
    this.deliveryDelays = [];
    this.aoiSamples = [];

    this.sensingOpportunitiesRequired = 0;
    this.packetsGenerated = 0;
    this.packetsSuppressedByAdmission = 0;
    this.uniquePacketsDelivered = 0;
    this.onTimeDeliveries = 0;
    this.duplicateDeliveries = 0;
    this.missedDeadlines = 0;
    this.droppedQueueOverflow = 0;
    this.droppedLinkFailure = 0;

    this.brownoutEvents = 0;
    this.activeRecoveryTicksSum = 0;
    this.completedRecoveries = 0;
    this.serviceAvailableTicks = 0;

    this.firstNodeDeathTick = null;
    this.criticalNodeDeathTick = null;
    this.networkPartitionTick = null;
    this.serviceFailureTick = null;

    this.activePrimaryPaths = [];
    this.activeBackupPaths = [];
    this.activePacketTraces = [];
    this.telemetryHistory = [];
    this.recentEvents = [];

    this.qTable.clear();
    this.trustAlpha.clear();
    this.trustBeta.clear();

    this.computeHopDistancesToSink();
    this.initQTableAndTrust();
    this.updateRouteOverlays();
  }

  private rebuildLookups(): void {
    this.nodeMap.clear();
    this.adjMap.clear();
    for (const n of this.nodes) {
      this.nodeMap.set(n.id, n);
      this.adjMap.set(n.id, []);
    }
    for (const l of this.links) {
      this.adjMap.get(l.source)?.push({ peerId: l.target, link: l });
      this.adjMap.get(l.target)?.push({ peerId: l.source, link: l });
    }
  }

  private computeHopDistancesToSink(): void {
    this.sinkDistances.clear();
    const sink = this.nodes.find((n) => n.role === 'sink');
    if (!sink) return;
    const queue: string[] = [sink.id];
    this.sinkDistances.set(sink.id, 0);
    while (queue.length > 0) {
      const curr = queue.shift()!;
      const dist = this.sinkDistances.get(curr)!;
      for (const { peerId } of this.adjMap.get(curr) ?? []) {
        if (!this.sinkDistances.has(peerId)) {
          this.sinkDistances.set(peerId, dist + 1);
          queue.push(peerId);
        }
      }
    }
  }

  private initQTableAndTrust(): void {
    for (const node of this.nodes) {
      const myHop = this.sinkDistances.get(node.id) ?? 99;
      for (const { peerId, link } of this.adjMap.get(node.id) ?? []) {
        const peerHop = this.sinkDistances.get(peerId) ?? 99;
        const progressBonus = peerHop < myHop ? 1.2 : peerHop === myHop ? 0.2 : -0.8;
        this.qTable.set(`${node.id}->${peerId}`, progressBonus + link.baseReliability * 0.5);
        this.trustAlpha.set(`${node.id}->${peerId}`, 6);
        this.trustBeta.set(`${node.id}->${peerId}`, 1);
      }
    }
  }

  private chargeEnergy(node: WsnNode, category: keyof EnergyBreakdown, joules: number): void {
    if (joules <= 0 || node.role === 'sink') return;
    const actual = Math.min(node.residualEnergyJ, joules);
    node.energyBreakdown[category] += actual;
    node.residualEnergyJ = Math.max(0, node.residualEnergyJ - actual);

    // Subtle State-of-Health cycle wear proportional to fractional discharge
    const cycleWear = (actual / Math.max(0.5, node.initialEnergyJ)) * 0.012;
    node.batterySoh = Math.max(0.5, node.batterySoh - cycleWear);
  }

  private pushEvent(ev: SimulationEvent): void {
    this.recentEvents.unshift(ev);
    if (this.recentEvents.length > 60) {
      this.recentEvents.pop();
    }
  }

  public isComplete(): boolean {
    return this.tick >= this.config.durationTicks;
  }

  public step(): SimulationSnapshot {
    if (this.tick >= this.config.durationTicks) {
      return this.getSnapshot();
    }
    this.tick += 1;
    this.activePacketTraces = [];

    const shiftActive =
      this.config.distributionShiftTick !== null && this.tick >= this.config.distributionShiftTick;

    if (this.config.distributionShiftTick !== null && this.tick === this.config.distributionShiftTick) {
      this.pushEvent({
        tick: this.tick,
        severity: 'warning',
        category: 'shift',
        message: `Distribution shift triggered at tick ${this.tick}: corridor interference & traffic surge shifted.`,
      });
    }

    // 1. Update harvesting & brownout recovery state transitions
    this.updateEnergyHarvestingAndStates();

    // 2. Update correlated zone outages & dynamic link reliabilities
    this.updateLinkStates(shiftActive);

    // 3. Apply control-plane telemetry & learning overhead (non-double-counted)
    this.applyControlAndListeningEnergy();

    // 4. Generate required sensing opportunities & handle admission control
    this.generateSensingPackets(shiftActive);

    // 5. Forward queued packets up to link/node slot capacities
    this.forwardQueuedPackets(shiftActive);

    // 6. Track AoI, lifetime definitions, and tick telemetry
    this.recordTickMetrics();
    this.updateRouteOverlays();

    return this.getSnapshot();
  }

  public runToCompletion(): SimulationSnapshot {
    while (this.tick < this.config.durationTicks) {
      this.step();
    }
    return this.getSnapshot();
  }

  private updateEnergyHarvestingAndStates(): void {
    for (const node of this.nodes) {
      if (node.role === 'sink') continue;

      // Energy harvesting addition (harvester_sensor nodes or nodes with harvestRateMw > 0)
      if (node.harvestRateMw > 0 && node.state !== 'depleted') {
        const diurnal = Math.max(0.1, 0.55 + 0.45 * Math.sin((this.tick / 35) * Math.PI));
        const inShade = this.topology.correlationZones.some(
          (z) => z.id.includes('SHADE') && Math.hypot(node.x - z.x, node.y - z.y) <= z.radius,
        );
        const shadeFactor = inShade ? 0.45 : 1.0;
        const noise = Math.max(0.15, 1 + (this.rng() - 0.5) * 2 * this.config.harvestUncertaintyStd);
        const harvestedJ = Math.max(
          0,
          (node.harvestRateMw * 1e-3) * this.config.tickDurationSec * diurnal * shadeFactor * noise,
        );
        node.residualEnergyJ = Math.min(node.storageCapacityJ, node.residualEnergyJ + harvestedJ);
      }

      const brownoutFloor = node.storageCapacityJ * this.config.brownoutThresholdFrac;
      const resumeWatermark = Math.min(
        node.storageCapacityJ * 0.85,
        brownoutFloor * 1.45 + this.config.restartEnergyCostJ * 0.35,
      );

      if (node.state === 'active') {
        if (node.residualEnergyJ <= 0.001 && node.harvestRateMw <= 0) {
          node.state = 'depleted';
          node.residualEnergyJ = 0;
          this.pushEvent({
            tick: this.tick,
            severity: 'failure',
            category: 'energy',
            nodeId: node.id,
            message: `${node.label} battery depleted at tick ${this.tick}.`,
          });
        } else if (node.residualEnergyJ <= brownoutFloor && node.harvestRateMw > 0) {
          node.state = 'brownout';
          node.recoveryTicksRemaining = this.config.recoveryDurationTicks;
          this.brownoutEvents += 1;
          // Drop volatile in-flight queue during brownout unless strategy checkpoints
          const q = this.queues.get(node.id) ?? [];
          if (this.config.strategyId !== 'harvesting-recovery-aware' && q.length > 0) {
            this.droppedLinkFailure += q.length;
            node.packetsDropped += q.length;
            this.queues.set(node.id, []);
          }
          this.pushEvent({
            tick: this.tick,
            severity: 'failure',
            category: 'brownout',
            nodeId: node.id,
            message: `${node.label} entered brownout (E=${node.residualEnergyJ.toFixed(2)} J).`,
          });
        }
      } else if (node.state === 'brownout') {
        this.activeRecoveryTicksSum += 1;
        if (node.recoveryTicksRemaining > 0) {
          node.recoveryTicksRemaining -= 1;
        }
        if (node.recoveryTicksRemaining === 0 && node.residualEnergyJ >= resumeWatermark) {
          node.state = 'recovering';
          this.chargeEnergy(node, 'recoveryJ', this.config.restartEnergyCostJ);
          this.pushEvent({
            tick: this.tick,
            severity: 'recovery',
            category: 'brownout',
            nodeId: node.id,
            message: `${node.label} paid ${this.config.restartEnergyCostJ.toFixed(2)} J restart/rejoin cost.`,
          });
        }
      } else if (node.state === 'recovering') {
        node.state = 'active';
        this.completedRecoveries += 1;
      }

      if (node.compromised && node.state === 'active') {
        node.trustScore = Math.max(0.15, node.trustScore);
      }
    }
  }

  private updateLinkStates(shiftActive: boolean): void {
    const activeFaultZones = new Set<string>();
    for (const zone of this.topology.correlationZones) {
      const pFault = Math.min(
        0.95,
        zone.failureProbPerTick * this.config.correlatedFailureSeverity * (shiftActive ? 1.35 : 1),
      );
      if (this.rng() < pFault) {
        activeFaultZones.add(zone.id);
      }
    }

    if (activeFaultZones.size > 0 && this.tick % 5 === 1) {
      this.pushEvent({
        tick: this.tick,
        severity: 'warning',
        category: 'correlation_fault',
        message: `Correlated interference active in ${Array.from(activeFaultZones).join(', ')}.`,
      });
    }

    for (const link of this.links) {
      link.utilization = 0;
      const srcNode = this.nodeMap.get(link.source)!;
      const dstNode = this.nodeMap.get(link.target)!;

      const endpointsDown =
        srcNode.state === 'depleted' ||
        srcNode.state === 'brownout' ||
        dstNode.state === 'depleted' ||
        dstNode.state === 'brownout';

      const inFaultZone = link.correlationZone !== null && activeFaultZones.has(link.correlationZone);
      const shiftPenalty = shiftActive && srcNode.y < 180 ? 0.16 : 0;

      if (endpointsDown || inFaultZone) {
        link.failed = true;
        link.currentReliability = inFaultZone ? 0.12 : 0;
      } else {
        link.failed = false;
        const jitter = (this.rng() - 0.5) * 0.06;
        link.currentReliability = Math.max(0.2, Math.min(0.99, link.baseReliability - shiftPenalty + jitter));
      }
    }
  }

  private applyControlAndListeningEnergy(): void {
    const strategy = this.config.strategyId;
    const isProbeTick = this.tick % this.config.telemetryProbeInterval === 0;
    const isRetrainTick = this.tick % this.config.aiRetrainIntervalTicks === 0;

    for (const node of this.nodes) {
      if (node.role === 'sink' || node.state !== 'active') continue;

      const deg = (this.adjMap.get(node.id) ?? []).length;
      // Duty-cycled baseline idle listening (scales slightly with neighbor overhearing)
      const listenBaseJ = 0.0065 * this.config.tickDurationSec * (1 + deg * 0.05);
      this.chargeEnergy(node, 'rxListenJ', listenBaseJ);

      // Strategy-specific control-plane probing & telemetry overhead
      if (strategy === 'multipath-disjoint-aomdv' && isProbeTick) {
        this.chargeEnergy(node, 'controlJ', 0.018 * deg);
      } else if (strategy === 'multipath-braided-correlated' && isProbeTick) {
        this.chargeEnergy(node, 'controlJ', 0.015 * deg);
      } else if (strategy === 'energy-aware-probabilistic' && isProbeTick) {
        this.chargeEnergy(node, 'controlJ', 0.01 * deg);
      } else if (strategy === 'single-path-min-hop' && this.tick % Math.max(10, this.config.telemetryProbeInterval * 2) === 0) {
        this.chargeEnergy(node, 'controlJ', 0.005 * deg);
      } else if (
        (strategy === 'congestion-admission-backpressure' ||
          strategy === 'threshold-feasibility-mpc' ||
          strategy === 'harvesting-recovery-aware') &&
        isProbeTick
      ) {
        this.chargeEnergy(node, 'controlJ', 0.008 * deg);
      } else if (strategy === 'trust-energy-bounded') {
        // Bounded sampled trust audit instead of continuous promiscuous snooping
        if (this.tick % 4 === 0) {
          this.chargeEnergy(node, 'controlJ', 0.006 * deg);
        }
      } else if (strategy === 'q-learning-adaptive') {
        // AI state synchronization + periodic model/Q-table retraining overhead
        if (isProbeTick) {
          this.chargeEnergy(node, 'learningJ', 0.022 * deg);
        }
        if (isRetrainTick) {
          this.chargeEnergy(node, 'learningJ', 0.08 + this.config.aiInferenceEnergyMj * 0.005);
        }
      }
    }
  }

  private generateSensingPackets(shiftActive: boolean): void {
    const strategy = this.config.strategyId;
    for (const node of this.nodes) {
      if (!node.isTrafficSource || node.role === 'sink') continue;
      const shiftBoost = shiftActive && node.y >= 180 ? 1.4 : 1.0;
      const effectiveRate = node.trafficRatePerTick * this.config.offeredLoadMultiplier * shiftBoost;
      const count = Math.floor(effectiveRate) + (this.rng() < effectiveRate % 1 ? 1 : 0);

      for (let i = 0; i < count; i++) {
        // Every required sensing opportunity is ALWAYS counted regardless of node outage or suppression!
        this.sensingOpportunitiesRequired += 1;

        if (node.state !== 'active') {
          this.packetsSuppressedByAdmission += 1;
          continue;
        }

        // Charge explicit sensing energy
        this.chargeEnergy(node, 'senseJ', 0.0035);

        const q = this.queues.get(node.id)!;
        // Admission control for congestion-admission-backpressure
        if (strategy === 'congestion-admission-backpressure') {
          const avgNbrLoad = this.getNeighborQueueLoad(node.id);
          if (q.length >= node.queueCapacity - 1 || avgNbrLoad > 0.82) {
            this.packetsSuppressedByAdmission += 1;
            continue;
          }
        }

        if (q.length >= node.queueCapacity) {
          this.droppedQueueOverflow += 1;
          node.packetsDropped += 1;
          continue;
        }

        const seqNo = (this.sourceSeqMap.get(node.id) ?? 0) + 1;
        this.sourceSeqMap.set(node.id, seqNo);
        this.packetsGenerated += 1;

        const basePacket: QueuedPacket = {
          id: `pkt-${++this.packetCounter}`,
          sourceId: node.id,
          seqNo,
          currentNodeId: node.id,
          prevNodeId: null,
          visited: [node.id],
          pathType: 'primary',
          createdTick: this.tick,
          ageTicks: 0,
          deadlineTicks: this.config.deadlineTicks,
          hopsTaken: 0,
        };
        q.push(basePacket);

        // Multi-copy multipath injection if configured
        const shouldDuplicate =
          (strategy === 'multipath-disjoint-aomdv' || strategy === 'multipath-braided-correlated') &&
          this.config.multipathCopies > 1 &&
          q.length < node.queueCapacity;

        if (shouldDuplicate) {
          const maxCopies =
            strategy === 'multipath-braided-correlated' && this.getNeighborQueueLoad(node.id) > 0.65
              ? 1
              : this.config.multipathCopies - 1;
          for (let c = 0; c < maxCopies; c++) {
            if (q.length < node.queueCapacity) {
              q.push({
                ...basePacket,
                id: `pkt-${++this.packetCounter}-dup`,
                visited: [node.id],
                pathType: 'duplicate',
              });
            }
          }
        }
      }
    }
  }

  private getNeighborQueueLoad(nodeId: string): number {
    const nbrs = this.adjMap.get(nodeId) ?? [];
    if (nbrs.length === 0) return 0;
    let sum = 0;
    let count = 0;
    for (const { peerId } of nbrs) {
      const peer = this.nodeMap.get(peerId)!;
      if (peer.state === 'active') {
        sum += (this.queues.get(peerId)?.length ?? 0) / Math.max(1, peer.queueCapacity);
        count += 1;
      }
    }
    return count > 0 ? sum / count : 1;
  }

  private selectNextHop(
    node: WsnNode,
    packet: QueuedPacket,
    shiftActive: boolean,
  ): { peer: WsnNode; link: WsnLink; pathType: 'primary' | 'backup' | 'duplicate' } | null {
    const strategy = this.config.strategyId;
    const myDist = this.sinkDistances.get(node.id) ?? 99;
    const candidates = (this.adjMap.get(node.id) ?? []).filter(({ peerId, link }) => {
      const peer = this.nodeMap.get(peerId)!;
      if (peer.id !== 'SINK' && peer.state !== 'active') return false;
      if (link.failed || link.utilization >= link.bandwidthCapacity) return false;
      if (packet.visited.includes(peerId)) return false;
      // Allow equal-hop sideways braiding only for backup/diverse multipath
      const peerDist = this.sinkDistances.get(peerId) ?? 99;
      if (peer.role === 'sink') return true;
      return peerDist <= myDist;
    });

    if (candidates.length === 0) return null;

    // Immediate sink shortcut
    const sinkCand = candidates.find((c) => this.nodeMap.get(c.peerId)!.role === 'sink');
    if (sinkCand) {
      return {
        peer: this.nodeMap.get(sinkCand.peerId)!,
        link: sinkCand.link,
        pathType: packet.pathType,
      };
    }

    if (strategy === 'single-path-min-hop') {
      candidates.sort((a, b) => {
        const da = (this.sinkDistances.get(a.peerId) ?? 99) / Math.max(0.2, a.link.currentReliability);
        const db = (this.sinkDistances.get(b.peerId) ?? 99) / Math.max(0.2, b.link.currentReliability);
        return da - db;
      });
      const chosen = candidates[0]!;
      return { peer: this.nodeMap.get(chosen.peerId)!, link: chosen.link, pathType: 'primary' };
    }

    if (strategy === 'energy-aware-probabilistic') {
      const weights = candidates.map(({ peerId, link }) => {
        const peer = this.nodeMap.get(peerId)!;
        const hop = this.sinkDistances.get(peerId) ?? 99;
        const eRatio = peer.residualEnergyJ / Math.max(0.1, peer.initialEnergyJ);
        return Math.max(0.01, (Math.pow(eRatio, 1.8) * link.currentReliability) / (hop + 0.5));
      });
      const total = weights.reduce((s, w) => s + w, 0);
      let r = this.rng() * total;
      for (let i = 0; i < candidates.length; i++) {
        r -= weights[i]!;
        if (r <= 0) {
          const c = candidates[i]!;
          return { peer: this.nodeMap.get(c.peerId)!, link: c.link, pathType: 'primary' };
        }
      }
      const last = candidates[candidates.length - 1]!;
      return { peer: this.nodeMap.get(last.peerId)!, link: last.link, pathType: 'primary' };
    }

    if (strategy === 'multipath-disjoint-aomdv' || strategy === 'multipath-braided-correlated') {
      candidates.sort((a, b) => {
        const score = (c: { peerId: string; link: WsnLink }) => {
          const hop = this.sinkDistances.get(c.peerId) ?? 99;
          const etx = 1 / Math.max(0.2, c.link.currentReliability);
          const corrPenalty =
            strategy === 'multipath-braided-correlated' && c.link.correlationZone !== null
              ? 0.9 * this.config.correlatedFailureSeverity
              : 0;
          return hop * 1.1 + etx + corrPenalty;
        };
        return score(a) - score(b);
      });
      // Duplicates prefer secondary corridor
      const idx = packet.pathType === 'duplicate' && candidates.length > 1 ? 1 : 0;
      const chosen = candidates[idx]!;
      return {
        peer: this.nodeMap.get(chosen.peerId)!,
        link: chosen.link,
        pathType: idx === 0 ? packet.pathType : 'backup',
      };
    }

    if (strategy === 'congestion-admission-backpressure') {
      candidates.sort((a, b) => {
        const qa = (this.queues.get(a.peerId)?.length ?? 0) / Math.max(1, this.nodeMap.get(a.peerId)!.queueCapacity);
        const qb = (this.queues.get(b.peerId)?.length ?? 0) / Math.max(1, this.nodeMap.get(b.peerId)!.queueCapacity);
        const costA = (this.sinkDistances.get(a.peerId) ?? 99) + qa * 4.5 + (1 - a.link.currentReliability) * 2;
        const costB = (this.sinkDistances.get(b.peerId) ?? 99) + qb * 4.5 + (1 - b.link.currentReliability) * 2;
        return costA - costB;
      });
      const chosen = candidates[0]!;
      return { peer: this.nodeMap.get(chosen.peerId)!, link: chosen.link, pathType: 'primary' };
    }

    if (strategy === 'harvesting-recovery-aware') {
      const reserveFloor = this.config.brownoutThresholdFrac * 1.45;
      candidates.sort((a, b) => {
        const pa = this.nodeMap.get(a.peerId)!;
        const pb = this.nodeMap.get(b.peerId)!;
        const fracA = pa.residualEnergyJ / Math.max(0.1, pa.storageCapacityJ);
        const fracB = pb.residualEnergyJ / Math.max(0.1, pb.storageCapacityJ);
        const penA = fracA < reserveFloor ? 8.0 : 0;
        const penB = fracB < reserveFloor ? 8.0 : 0;
        const costA = (this.sinkDistances.get(a.peerId) ?? 99) + penA - Math.min(0.6, fracA * 0.8) + (1 - a.link.currentReliability) * 2;
        const costB = (this.sinkDistances.get(b.peerId) ?? 99) + penB - Math.min(0.6, fracB * 0.8) + (1 - b.link.currentReliability) * 2;
        return costA - costB;
      });
      const chosen = candidates[0]!;
      return { peer: this.nodeMap.get(chosen.peerId)!, link: chosen.link, pathType: 'primary' };
    }

    if (strategy === 'aoi-deadline-service') {
      candidates.sort((a, b) => {
        const qa = this.queues.get(a.peerId)?.length ?? 0;
        const qb = this.queues.get(b.peerId)?.length ?? 0;
        const scoreA = (this.sinkDistances.get(a.peerId) ?? 99) / Math.max(0.25, a.link.currentReliability) + qa * 0.45;
        const scoreB = (this.sinkDistances.get(b.peerId) ?? 99) / Math.max(0.25, b.link.currentReliability) + qb * 0.45;
        return scoreA - scoreB;
      });
      const chosen = candidates[0]!;
      return { peer: this.nodeMap.get(chosen.peerId)!, link: chosen.link, pathType: 'primary' };
    }

    if (strategy === 'threshold-feasibility-mpc') {
      // Non-AI equally informed MPC + runtime feasibility filter
      const safe = candidates.filter(({ peerId }) => {
        const p = this.nodeMap.get(peerId)!;
        const qLoad = (this.queues.get(peerId)?.length ?? 0) / Math.max(1, p.queueCapacity);
        const eFrac = p.residualEnergyJ / Math.max(0.1, p.storageCapacityJ);
        const trustEst = this.getEstimatedTrust(node.id, peerId);
        return qLoad < 0.85 && eFrac > this.config.brownoutThresholdFrac * 1.25 && trustEst > 0.55;
      });
      const pool = safe.length > 0 ? safe : candidates;
      pool.sort((a, b) => {
        const pa = this.nodeMap.get(a.peerId)!;
        const pb = this.nodeMap.get(b.peerId)!;
        const qa = (this.queues.get(a.peerId)?.length ?? 0) / Math.max(1, pa.queueCapacity);
        const qb = (this.queues.get(b.peerId)?.length ?? 0) / Math.max(1, pb.queueCapacity);
        const ea = pa.residualEnergyJ / Math.max(0.1, pa.initialEnergyJ);
        const eb = pb.residualEnergyJ / Math.max(0.1, pb.initialEnergyJ);
        const scoreA = (this.sinkDistances.get(a.peerId) ?? 99) + qa * 2.4 + (1 - ea) * 1.8 + (1 - a.link.currentReliability) * 2.2;
        const scoreB = (this.sinkDistances.get(b.peerId) ?? 99) + qb * 2.4 + (1 - eb) * 1.8 + (1 - b.link.currentReliability) * 2.2;
        return scoreA - scoreB;
      });
      const chosen = pool[0]!;
      return { peer: this.nodeMap.get(chosen.peerId)!, link: chosen.link, pathType: 'primary' };
    }

    if (strategy === 'q-learning-adaptive') {
      // Charge per-decision AI inference energy
      this.chargeEnergy(node, 'learningJ', this.config.aiInferenceEnergyMj * 1e-3);
      const ticksSinceShift =
        this.config.distributionShiftTick !== null && shiftActive
          ? Math.max(0, this.tick - this.config.distributionShiftTick)
          : 999;
      const eps = ticksSinceShift < 22 ? 0.24 : 0.06;
      let chosen = candidates[0]!;
      if (this.rng() < eps) {
        chosen = candidates[Math.floor(this.rng() * candidates.length)]!;
      } else {
        candidates.sort((a, b) => {
          const qa = this.qTable.get(`${node.id}->${a.peerId}`) ?? 0;
          const qb = this.qTable.get(`${node.id}->${b.peerId}`) ?? 0;
          return qb - qa;
        });
        chosen = candidates[0]!;
      }
      return { peer: this.nodeMap.get(chosen.peerId)!, link: chosen.link, pathType: 'primary' };
    }

    if (strategy === 'trust-energy-bounded') {
      candidates.sort((a, b) => {
        const ta = this.getEstimatedTrust(node.id, a.peerId);
        const tb = this.getEstimatedTrust(node.id, b.peerId);
        const pa = this.nodeMap.get(a.peerId)!;
        const pb = this.nodeMap.get(b.peerId)!;
        const ea = pa.residualEnergyJ / Math.max(0.1, pa.initialEnergyJ);
        const eb = pb.residualEnergyJ / Math.max(0.1, pb.initialEnergyJ);
        const scoreA = (this.sinkDistances.get(a.peerId) ?? 99) + (1 - ta) * 7.5 + (1 - ea) * 1.2 + (1 - a.link.currentReliability) * 1.5;
        const scoreB = (this.sinkDistances.get(b.peerId) ?? 99) + (1 - tb) * 7.5 + (1 - eb) * 1.2 + (1 - b.link.currentReliability) * 1.5;
        return scoreA - scoreB;
      });
      const chosen = candidates[0]!;
      return { peer: this.nodeMap.get(chosen.peerId)!, link: chosen.link, pathType: 'primary' };
    }

    const fallback = candidates[0]!;
    return { peer: this.nodeMap.get(fallback.peerId)!, link: fallback.link, pathType: 'primary' };
  }

  private getEstimatedTrust(fromId: string, toId: string): number {
    const a = this.trustAlpha.get(`${fromId}->${toId}`) ?? 6;
    const b = this.trustBeta.get(`${fromId}->${toId}`) ?? 1;
    return a / (a + b);
  }

  private forwardQueuedPackets(shiftActive: boolean): void {
    const bits = this.config.packetSizeBytes * 8;
    const strategy = this.config.strategyId;

    // Age queued packets & prune expired if AoI-deadline strategy
    for (const [nodeId, queue] of this.queues.entries()) {
      const surviving: QueuedPacket[] = [];
      for (const pkt of queue) {
        pkt.ageTicks += 1;
        if (strategy === 'aoi-deadline-service' && pkt.ageTicks >= pkt.deadlineTicks) {
          this.missedDeadlines += 1;
          continue;
        }
        surviving.push(pkt);
      }
      if (strategy === 'aoi-deadline-service') {
        surviving.sort((a, b) => b.ageTicks - a.ageTicks);
      }
      this.queues.set(nodeId, surviving);
    }

    // Process each active non-sink node's outgoing queue up to a per-tick radio slot budget
    const order = [...this.nodes].filter((n) => n.role !== 'sink' && n.state === 'active');
    for (const node of order) {
      const queue = this.queues.get(node.id)!;
      const maxSendsThisTick = 3;
      let sent = 0;

      while (queue.length > 0 && sent < maxSendsThisTick) {
        const pkt = queue.shift()!;
        sent += 1;

        const choice = this.selectNextHop(node, pkt, shiftActive);
        if (!choice) {
          // Hold in queue briefly if room, else drop
          if (pkt.ageTicks < pkt.deadlineTicks && queue.length < node.queueCapacity - 1) {
            queue.push(pkt);
          } else {
            this.droppedLinkFailure += 1;
            node.packetsDropped += 1;
          }
          break;
        }

        const { peer, link, pathType } = choice;
        link.utilization += 1;
        this.chargeEnergy(node, 'cpuJ', 0.0012);

        // First-order TX energy + optional single ARQ retry
        const txEnergyJ = bits * (E_ELEC_PER_BIT_J + E_AMP_PER_BIT_M2_J * link.distanceM * link.distanceM);
        this.chargeEnergy(node, 'txJ', txEnergyJ);

        let deliveredHop = this.rng() < link.currentReliability;
        if (!deliveredHop && (strategy === 'single-path-min-hop' || strategy === 'aoi-deadline-service')) {
          // 1-hop ARQ retry
          this.chargeEnergy(node, 'txJ', txEnergyJ * 0.9);
          deliveredHop = this.rng() < link.currentReliability;
        }

        if (!deliveredHop) {
          this.droppedLinkFailure += 1;
          node.packetsDropped += 1;
          if (strategy === 'q-learning-adaptive') {
            this.updateQValue(node.id, peer.id, -1.2, peer);
          }
          continue;
        }

        // Receiver energy cost on peer
        this.chargeEnergy(peer, 'rxListenJ', bits * E_ELEC_PER_BIT_J);

        // Adversarial selective forwarding check (compromised relay drops ~65% of transit packets)
        if (peer.compromised && this.rng() < 0.65) {
          this.droppedLinkFailure += 1;
          peer.packetsDropped += 1;
          // Update trust score if sampled
          if (this.rng() < (strategy === 'trust-energy-bounded' ? 0.5 : 0.15)) {
            const key = `${node.id}->${peer.id}`;
            this.trustBeta.set(key, (this.trustBeta.get(key) ?? 1) + 1.5);
            peer.trustScore = this.getEstimatedTrust(node.id, peer.id);
          }
          if (strategy === 'q-learning-adaptive') {
            this.updateQValue(node.id, peer.id, -1.6, peer);
          }
          continue;
        }

        if (strategy === 'trust-energy-bounded' && this.rng() < 0.35) {
          const key = `${node.id}->${peer.id}`;
          this.trustAlpha.set(key, (this.trustAlpha.get(key) ?? 6) + 1.0);
          peer.trustScore = this.getEstimatedTrust(node.id, peer.id);
        }

        node.packetsForwarded += 1;
        this.activePacketTraces.push({
          id: pkt.id,
          sourceId: pkt.sourceId,
          fromNodeId: node.id,
          toNodeId: peer.id,
          pathType,
          hopIndex: pkt.hopsTaken + 1,
          totalHops: Math.max(1, (this.sinkDistances.get(pkt.sourceId) ?? 3)),
          ageTicks: pkt.ageTicks,
          deadlineTicks: pkt.deadlineTicks,
        });

        if (strategy === 'q-learning-adaptive') {
          const eReward = (peer.residualEnergyJ / Math.max(0.1, peer.initialEnergyJ)) * 0.6;
          this.updateQValue(node.id, peer.id, (peer.role === 'sink' ? 3.0 : 0.4) + eReward, peer);
        }

        if (peer.role === 'sink') {
          const uniqueKey = `${pkt.sourceId}:${pkt.seqNo}`;
          if (!this.deliveredUniqueKeys.has(uniqueKey)) {
            this.deliveredUniqueKeys.add(uniqueKey);
            this.uniquePacketsDelivered += 1;
            const totalDelay = pkt.ageTicks + 1;
            this.deliveryDelays.push(totalDelay);
            this.sourceLastArrivalTick.set(pkt.sourceId, this.tick);
            if (totalDelay <= pkt.deadlineTicks) {
              this.onTimeDeliveries += 1;
            } else {
              this.missedDeadlines += 1;
            }
          } else {
            this.duplicateDeliveries += 1;
          }
        } else {
          const peerQueue = this.queues.get(peer.id)!;
          if (peerQueue.length >= peer.queueCapacity) {
            this.droppedQueueOverflow += 1;
            peer.packetsDropped += 1;
          } else {
            peerQueue.push({
              ...pkt,
              prevNodeId: node.id,
              currentNodeId: peer.id,
              visited: [...pkt.visited, peer.id],
              hopsTaken: pkt.hopsTaken + 1,
              pathType,
            });
          }
        }
      }
    }
  }

  private updateQValue(fromId: string, toId: string, reward: number, nextNode: WsnNode): void {
    const key = `${fromId}->${toId}`;
    const oldQ = this.qTable.get(key) ?? 0;
    let maxNext = 0;
    if (nextNode.role !== 'sink') {
      const nextNbrs = this.adjMap.get(nextNode.id) ?? [];
      for (const { peerId } of nextNbrs) {
        const val = this.qTable.get(`${nextNode.id}->${peerId}`) ?? 0;
        if (val > maxNext) maxNext = val;
      }
    }
    const alpha = 0.25;
    const gamma = 0.85;
    this.qTable.set(key, oldQ + alpha * (reward + gamma * maxNext - oldQ));
  }

  private recordTickMetrics(): void {
    const nonSink = this.nodes.filter((n) => n.role !== 'sink');
    const activeCount = nonSink.filter((n) => n.state === 'active').length;
    const brownoutCount = nonSink.filter((n) => n.state === 'brownout' || n.state === 'recovering').length;
    const depletedCount = nonSink.filter((n) => n.state === 'depleted').length;

    if (this.firstNodeDeathTick === null && depletedCount > 0) {
      this.firstNodeDeathTick = this.tick;
    }

    // Critical node death: any relay with >=2 neighbors or >=30% of non-sink nodes depleted
    if (this.criticalNodeDeathTick === null) {
      const deadCritical = nonSink.some(
        (n) => n.state === 'depleted' && (n.role === 'relay' || n.id.includes('GATE') || n.id.includes('ANCHOR')),
      );
      if (deadCritical || depletedCount >= Math.ceil(nonSink.length * 0.3)) {
        this.criticalNodeDeathTick = this.tick;
      }
    }

    // Check sink reachability for network partition
    const sink = this.nodes.find((n) => n.role === 'sink');
    const reachableSources = new Set<string>();
    if (sink) {
      const bfs: string[] = [sink.id];
      const visited = new Set<string>([sink.id]);
      while (bfs.length > 0) {
        const cur = bfs.shift()!;
        for (const { peerId, link } of this.adjMap.get(cur) ?? []) {
          const peer = this.nodeMap.get(peerId)!;
          if (!visited.has(peerId) && peer.state !== 'depleted' && !link.failed) {
            visited.add(peerId);
            bfs.push(peerId);
            if (peer.isTrafficSource) reachableSources.add(peerId);
          }
        }
      }
    }

    const totalSources = nonSink.filter((n) => n.isTrafficSource).length;
    if (this.networkPartitionTick === null && totalSources > 0 && reachableSources.size < totalSources * 0.5) {
      this.networkPartitionTick = this.tick;
    }

    // AoI calculation per traffic source
    let aoiTickSum = 0;
    let sourceCount = 0;
    for (const n of nonSink) {
      if (!n.isTrafficSource) continue;
      sourceCount += 1;
      const last = this.sourceLastArrivalTick.get(n.id) ?? 0;
      aoiTickSum += this.tick - last;
    }
    const tickMeanAoI = sourceCount > 0 ? aoiTickSum / sourceCount : 0;
    this.aoiSamples.push(tickMeanAoI);

    const pdrCum =
      this.packetsGenerated > 0 ? this.uniquePacketsDelivered / this.packetsGenerated : 1;
    const serviceRatio =
      this.sensingOpportunitiesRequired > 0
        ? this.onTimeDeliveries / this.sensingOpportunitiesRequired
        : 1;

    if (reachableSources.size >= Math.ceil(totalSources * 0.7) && serviceRatio >= this.config.reliabilityTarget * 0.7) {
      this.serviceAvailableTicks += 1;
    } else if (this.serviceFailureTick === null && this.tick > 15 && reachableSources.size < Math.ceil(totalSources * 0.7)) {
      this.serviceFailureTick = this.tick;
    }

    let totalResidual = 0;
    let cumulativeSpent = 0;
    let totalQueueRatio = 0;
    for (const n of nonSink) {
      totalResidual += n.residualEnergyJ;
      cumulativeSpent += sumBreakdown(n.energyBreakdown);
      totalQueueRatio += (this.queues.get(n.id)?.length ?? 0) / Math.max(1, n.queueCapacity);
    }

    this.telemetryHistory.push({
      tick: this.tick,
      activeNodes: activeCount,
      brownoutNodes: brownoutCount,
      depletedNodes: depletedCount,
      totalResidualEnergyJ: round4(totalResidual),
      cumulativeEnergyJ: round4(cumulativeSpent),
      pdrCumulative: round4(pdrCum),
      uniqueOnTimeRatio: round4(serviceRatio),
      meanAoITicks: round4(tickMeanAoI),
      meanQueueOccupancy: round4(nonSink.length > 0 ? totalQueueRatio / nonSink.length : 0),
      queueOverflowCount: this.droppedQueueOverflow,
      suppressedDemandCount: this.packetsSuppressedByAdmission,
    });
  }

  private updateRouteOverlays(): void {
    for (const l of this.links) {
      l.activeRole = l.failed ? 'idle' : 'idle';
    }
    this.activePrimaryPaths = [];
    this.activeBackupPaths = [];

    const sink = this.nodes.find((n) => n.role === 'sink');
    if (!sink) return;

    const sources = this.nodes.filter((n) => n.isTrafficSource && n.state === 'active').slice(0, 6);
    for (const src of sources) {
      const primary = this.findShortestActivePath(src.id, sink.id, new Set<string>());
      if (primary.length >= 2) {
        this.activePrimaryPaths.push(primary);
        for (let i = 0; i < primary.length - 1; i++) {
          const link = this.findLink(primary[i]!, primary[i + 1]!);
          if (link && !link.failed) link.activeRole = 'primary';
        }
        // Compute backup excluding intermediate nodes of primary
        if (this.config.strategyId !== 'single-path-min-hop') {
          const excluded = new Set<string>(primary.slice(1, -1));
          const backup = this.findShortestActivePath(src.id, sink.id, excluded);
          if (backup.length >= 2) {
            this.activeBackupPaths.push(backup);
            for (let i = 0; i < backup.length - 1; i++) {
              const link = this.findLink(backup[i]!, backup[i + 1]!);
              if (link && !link.failed && link.activeRole === 'idle') link.activeRole = 'backup';
            }
          }
        }
      }
    }
  }

  private findLink(a: string, b: string): WsnLink | undefined {
    return this.links.find(
      (l) => (l.source === a && l.target === b) || (l.source === b && l.target === a),
    );
  }

  private findShortestActivePath(startId: string, goalId: string, excludedNodes: Set<string>): string[] {
    const dist = new Map<string, number>([[startId, 0]]);
    const prev = new Map<string, string>();
    const unvisited = new Set<string>(this.nodes.map((n) => n.id));

    while (unvisited.size > 0) {
      let u: string | null = null;
      let best = Infinity;
      for (const id of unvisited) {
        const d = dist.get(id) ?? Infinity;
        if (d < best) {
          best = d;
          u = id;
        }
      }
      if (u === null || best === Infinity || u === goalId) break;
      unvisited.delete(u);

      for (const { peerId, link } of this.adjMap.get(u) ?? []) {
        if (!unvisited.has(peerId) || link.failed) continue;
        const peer = this.nodeMap.get(peerId)!;
        if (peerId !== goalId && (peer.state !== 'active' || excludedNodes.has(peerId))) continue;
        const zonePen =
          this.config.strategyId === 'multipath-braided-correlated' && link.correlationZone
            ? 0.9 * this.config.correlatedFailureSeverity
            : 0;
        const weight = 1 / Math.max(0.2, link.currentReliability) + zonePen;
        const alt = best + weight;
        if (alt < (dist.get(peerId) ?? Infinity)) {
          dist.set(peerId, alt);
          prev.set(peerId, u);
        }
      }
    }

    if (!prev.has(goalId)) return [];
    const path: string[] = [goalId];
    let cur = goalId;
    while (prev.has(cur)) {
      cur = prev.get(cur)!;
      path.unshift(cur);
    }
    return path;
  }

  public getMetrics(): SimulationMetrics {
    const nonSink = this.nodes.filter((n) => n.role !== 'sink');
    const breakdown = zeroBreakdown();
    let sohSum = 0;
    for (const n of nonSink) {
      breakdown.senseJ += n.energyBreakdown.senseJ;
      breakdown.cpuJ += n.energyBreakdown.cpuJ;
      breakdown.txJ += n.energyBreakdown.txJ;
      breakdown.rxListenJ += n.energyBreakdown.rxListenJ;
      breakdown.controlJ += n.energyBreakdown.controlJ;
      breakdown.recoveryJ += n.energyBreakdown.recoveryJ;
      breakdown.learningJ += n.energyBreakdown.learningJ;
      sohSum += n.batterySoh;
    }

    const totalEnergyJ = sumBreakdown(breakdown);
    const sortedDelays = [...this.deliveryDelays].sort((a, b) => a - b);
    const meanDelay =
      sortedDelays.length > 0
        ? sortedDelays.reduce((s, v) => s + v, 0) / sortedDelays.length
        : 0;
    const p95Delay =
      sortedDelays.length > 0
        ? sortedDelays[Math.min(sortedDelays.length - 1, Math.floor(sortedDelays.length * 0.95))]!
        : 0;
    const meanAoI =
      this.aoiSamples.length > 0
        ? this.aoiSamples.reduce((s, v) => s + v, 0) / this.aoiSamples.length
        : 0;
    const maxAoI = this.aoiSamples.length > 0 ? Math.max(...this.aoiSamples) : 0;

    const lifetimeTicks = this.resolveLifetimeTicks(this.config.lifetimeDefinition);

    return {
      totalEnergyJ: round4(totalEnergyJ),
      energyBreakdown: {
        senseJ: round4(breakdown.senseJ),
        cpuJ: round4(breakdown.cpuJ),
        txJ: round4(breakdown.txJ),
        rxListenJ: round4(breakdown.rxListenJ),
        controlJ: round4(breakdown.controlJ),
        recoveryJ: round4(breakdown.recoveryJ),
        learningJ: round4(breakdown.learningJ),
      },
      energyPerUsefulObservationJ:
        this.onTimeDeliveries > 0 ? round4(totalEnergyJ / this.onTimeDeliveries) : null,
      energyPerDeliveredPacketJ:
        this.uniquePacketsDelivered > 0 ? round4(totalEnergyJ / this.uniquePacketsDelivered) : null,
      sensingOpportunitiesRequired: this.sensingOpportunitiesRequired,
      packetsGenerated: this.packetsGenerated,
      packetsSuppressedByAdmission: this.packetsSuppressedByAdmission,
      uniquePacketsDelivered: this.uniquePacketsDelivered,
      onTimeDeliveries: this.onTimeDeliveries,
      duplicateDeliveries: this.duplicateDeliveries,
      missedDeadlines: this.missedDeadlines,
      droppedQueueOverflow: this.droppedQueueOverflow,
      droppedLinkFailure: this.droppedLinkFailure,
      packetDeliveryRatio:
        this.packetsGenerated > 0 ? round4(this.uniquePacketsDelivered / this.packetsGenerated) : 0,
      serviceEquivalentOnTimeRatio:
        this.sensingOpportunitiesRequired > 0
          ? round4(this.onTimeDeliveries / this.sensingOpportunitiesRequired)
          : 0,
      meanDelayTicks: round4(meanDelay),
      p95DelayTicks: round4(p95Delay),
      meanAoITicks: round4(meanAoI),
      maxAoITicks: round4(maxAoI),
      controlOverheadRatio:
        totalEnergyJ > 0
          ? round4((breakdown.controlJ + breakdown.learningJ + breakdown.recoveryJ) / totalEnergyJ)
          : 0,
      meanRecoveryTimeTicks:
        this.completedRecoveries > 0
          ? round4(this.activeRecoveryTicksSum / this.completedRecoveries)
          : 0,
      brownoutEvents: this.brownoutEvents,
      serviceUptimeRatio: this.tick > 0 ? round4(this.serviceAvailableTicks / this.tick) : 1,
      lifetimeTicks,
      lifetimeDefinitionUsed: this.config.lifetimeDefinition,
      firstNodeDeathTick: this.firstNodeDeathTick,
      criticalNodeDeathTick: this.criticalNodeDeathTick,
      networkPartitionTick: this.networkPartitionTick,
      serviceFailureTick: this.serviceFailureTick,
      meanBatterySohRemaining: nonSink.length > 0 ? round4(sohSum / nonSink.length) : 1,
      modelAssumptions: [
        'Slotted discrete-time radio energy model: E_elec = 50 nJ/bit, E_amp = 100 pJ/bit/m^2 with per-tick neighbor listening floor.',
        'Mutually exclusive energy states prevent double counting across sense, CPU, TX, RX/listen, control, recovery, and AI learning.',
        'Correlated link faults sample per spatial correlation zone per tick rather than assuming independent link failures.',
      ],
      modelLimitations: [
        'Abstracts sub-slot CSMA/TSCH preamble timing and multipath RF capture effects into per-tick link capacity & PRR.',
        'Battery State-of-Health fade uses linear cycle-wear approximation rather than non-linear electrochemical impedance spectra.',
        'Q-learning tabular policy uses local hop state and does not model deep neural backprop hardware acceleration.',
      ],
    };
  }

  private resolveLifetimeTicks(def: LifetimeDefinition): number {
    switch (def) {
      case 'first_node_death':
        return this.firstNodeDeathTick ?? this.tick;
      case 'critical_node_death':
        return this.criticalNodeDeathTick ?? this.tick;
      case 'network_partition':
        return this.networkPartitionTick ?? this.tick;
      case 'service_reliability_failure':
        return this.serviceFailureTick ?? this.tick;
    }
  }

  public getSnapshot(): SimulationSnapshot {
    // Sync live queue lengths onto node objects
    const nodesSnapshot = this.nodes.map((n) => ({
      ...n,
      queueLength: this.queues.get(n.id)?.length ?? 0,
      energyBreakdown: { ...n.energyBreakdown },
    }));

    return {
      tick: this.tick,
      isComplete: this.isComplete(),
      config: { ...this.config },
      nodes: nodesSnapshot,
      links: this.links.map((l) => ({ ...l })),
      activePackets: [...this.activePacketTraces],
      activePrimaryPaths: this.activePrimaryPaths,
      activeBackupPaths: this.activeBackupPaths,
      metrics: this.getMetrics(),
      telemetryHistory: [...this.telemetryHistory],
      recentEvents: [...this.recentEvents],
    };
  }
}

function tCritical95(df: number): number {
  const table: Record<number, number> = {
    1: 12.706, 2: 4.303, 3: 3.182, 4: 2.776, 5: 2.571,
    6: 2.447, 7: 2.365, 8: 2.306, 9: 2.262, 10: 2.228,
    11: 2.201, 12: 2.179, 13: 2.160, 14: 2.145, 15: 2.131,
    16: 2.120, 17: 2.110, 18: 2.101, 19: 2.093,
  };
  return table[df] ?? 1.96;
}

export function computeMetricDistribution(values: number[]): MetricDistribution {
  if (values.length === 0) {
    return { mean: 0, stdDev: 0, ci95Low: 0, ci95High: 0, min: 0, max: 0 };
  }
  const n = values.length;
  const mean = values.reduce((s, v) => s + v, 0) / n;
  const variance =
    n > 1 ? values.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1) : 0;
  const stdDev = Math.sqrt(variance);
  const margin = n > 1 ? tCritical95(n - 1) * (stdDev / Math.sqrt(n)) : 0;
  return {
    mean: round4(mean),
    stdDev: round4(stdDev),
    ci95Low: round4(mean - margin),
    ci95High: round4(mean + margin),
    min: round4(Math.min(...values)),
    max: round4(Math.max(...values)),
  };
}

function cohensD(sampleA: number[], sampleB: number[]): number {
  if (sampleA.length < 2 || sampleB.length < 2) return 0;
  const meanA = sampleA.reduce((s, v) => s + v, 0) / sampleA.length;
  const meanB = sampleB.reduce((s, v) => s + v, 0) / sampleB.length;
  const varA = sampleA.reduce((s, v) => s + (v - meanA) ** 2, 0) / (sampleA.length - 1);
  const varB = sampleB.reduce((s, v) => s + (v - meanB) ** 2, 0) / (sampleB.length - 1);
  const pooled = Math.sqrt(((sampleA.length - 1) * varA + (sampleB.length - 1) * varB) / (sampleA.length + sampleB.length - 2));
  if (pooled === 0) return 0;
  return round4((meanA - meanB) / pooled);
}

const STRATEGY_LABELS: Record<RoutingStrategyId, string> = {
  'single-path-min-hop': 'Single-Path Min-Hop (CTP Baseline)',
  'energy-aware-probabilistic': 'Energy-Aware Probabilistic (EAR)',
  'multipath-disjoint-aomdv': 'Disjoint Multipath (AOMDV / Multi-Copy)',
  'multipath-braided-correlated': 'Correlation-Aware Braided Multipath',
  'congestion-admission-backpressure': 'Joint Admission & Backpressure',
  'harvesting-recovery-aware': 'Harvesting Reserve & Recovery-Aware',
  'aoi-deadline-service': 'AoI & Deadline Service Scheduler',
  'q-learning-adaptive': 'Tabular Q-Learning (Full-Cost Accounted)',
  'threshold-feasibility-mpc': 'Non-AI Threshold Feasibility MPC',
  'trust-energy-bounded': 'Energy-Bounded Bayesian Trust Multipath',
};

export function runMultiSeedBenchmark(
  topology: TopologyConfig,
  strategyIds: RoutingStrategyId[],
  baseConfig: Omit<SimulationConfig, 'topologyId' | 'strategyId' | 'seed'>,
  baseSeed: number,
  seedCount: number,
): StrategyBenchmarkSummary[] {
  const seeds = Array.from({ length: seedCount }, (_, idx) => baseSeed + idx * 37);
  const rawByStrategy = new Map<RoutingStrategyId, SimulationMetrics[]>();

  for (const strategyId of strategyIds) {
    const runs: SimulationMetrics[] = [];
    for (const seed of seeds) {
      const engine = new WsnSimulationEngine(topology, {
        ...baseConfig,
        topologyId: topology.id,
        strategyId,
        seed,
      });
      const snap = engine.runToCompletion();
      runs.push(snap.metrics);
    }
    rawByStrategy.set(strategyId, runs);
  }

  const baselineId = strategyIds[0]!;
  const baselineRuns = rawByStrategy.get(baselineId)!;
  const baseOnTime = baselineRuns.map((r) => r.serviceEquivalentOnTimeRatio);
  const baseEnergyObs = baselineRuns.map((r) => r.energyPerUsefulObservationJ ?? 0);
  const baseLifetime = baselineRuns.map((r) => r.lifetimeTicks);

  return strategyIds.map((strategyId) => {
    const runs = rawByStrategy.get(strategyId)!;
    const meanBreakdown = zeroBreakdown();
    for (const r of runs) {
      meanBreakdown.senseJ += r.energyBreakdown.senseJ / runs.length;
      meanBreakdown.cpuJ += r.energyBreakdown.cpuJ / runs.length;
      meanBreakdown.txJ += r.energyBreakdown.txJ / runs.length;
      meanBreakdown.rxListenJ += r.energyBreakdown.rxListenJ / runs.length;
      meanBreakdown.controlJ += r.energyBreakdown.controlJ / runs.length;
      meanBreakdown.recoveryJ += r.energyBreakdown.recoveryJ / runs.length;
      meanBreakdown.learningJ += r.energyBreakdown.learningJ / runs.length;
    }

    const curOnTime = runs.map((r) => r.serviceEquivalentOnTimeRatio);
    const curEnergyObs = runs.map((r) => r.energyPerUsefulObservationJ ?? 0);
    const curLifetime = runs.map((r) => r.lifetimeTicks);

    return {
      strategyId,
      strategyName: STRATEGY_LABELS[strategyId],
      seedCount,
      seeds,
      metrics: {
        totalEnergyJ: computeMetricDistribution(runs.map((r) => r.totalEnergyJ)),
        serviceEquivalentOnTimeRatio: computeMetricDistribution(curOnTime),
        packetDeliveryRatio: computeMetricDistribution(runs.map((r) => r.packetDeliveryRatio)),
        energyPerUsefulObservationJ: computeMetricDistribution(curEnergyObs),
        p95DelayTicks: computeMetricDistribution(runs.map((r) => r.p95DelayTicks)),
        meanAoITicks: computeMetricDistribution(runs.map((r) => r.meanAoITicks)),
        controlOverheadRatio: computeMetricDistribution(runs.map((r) => r.controlOverheadRatio)),
        lifetimeTicks: computeMetricDistribution(curLifetime),
        serviceUptimeRatio: computeMetricDistribution(runs.map((r) => r.serviceUptimeRatio)),
        droppedQueueOverflow: computeMetricDistribution(runs.map((r) => r.droppedQueueOverflow)),
        packetsSuppressedByAdmission: computeMetricDistribution(runs.map((r) => r.packetsSuppressedByAdmission)),
      },
      energyBreakdownMean: {
        senseJ: round4(meanBreakdown.senseJ),
        cpuJ: round4(meanBreakdown.cpuJ),
        txJ: round4(meanBreakdown.txJ),
        rxListenJ: round4(meanBreakdown.rxListenJ),
        controlJ: round4(meanBreakdown.controlJ),
        recoveryJ: round4(meanBreakdown.recoveryJ),
        learningJ: round4(meanBreakdown.learningJ),
      },
      effectSizeVsBaseline: {
        baselineStrategyId: baselineId,
        onTimeDeliveryCohensD: cohensD(curOnTime, baseOnTime),
        energyPerObsCohensD: cohensD(curEnergyObs, baseEnergyObs),
        lifetimeCohensD: cohensD(curLifetime, baseLifetime),
      },
    };
  });
}
