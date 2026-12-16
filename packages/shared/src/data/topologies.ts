import type { EnergyBreakdown, TopologyConfig, WsnLink, WsnNode } from '../types.js';

function emptyEnergy(): EnergyBreakdown {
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

function makePrng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildLinksFromRange(
  nodes: WsnNode[],
  correlationZones: TopologyConfig['correlationZones'],
  rng: () => number,
  baseReliabilityFloor = 0.84,
): WsnLink[] {
  const links: WsnLink[] = [];
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i]!;
      const b = nodes[j]!;
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const dist = Math.hypot(dx, dy);
      const maxRange = Math.min(a.txRange, b.txRange);
      if (dist <= maxRange) {
        const midX = (a.x + b.x) / 2;
        const midY = (a.y + b.y) / 2;
        let zoneId: string | null = null;
        for (const z of correlationZones) {
          if (Math.hypot(midX - z.x, midY - z.y) <= z.radius) {
            zoneId = z.id;
            break;
          }
        }
        const distFactor = Math.max(0, 1 - dist / (maxRange * 1.15));
        const baseRel = Math.min(
          0.99,
          Math.max(0.55, baseReliabilityFloor + distFactor * 0.14 - (rng() * 0.05)),
        );
        links.push({
          id: `${a.id}-${b.id}`,
          source: a.id,
          target: b.id,
          distanceM: Math.round(dist * 10) / 10,
          baseReliability: Math.round(baseRel * 1000) / 1000,
          currentReliability: Math.round(baseRel * 1000) / 1000,
          bandwidthCapacity: a.role === 'sink' || b.role === 'sink' ? 12 : 6,
          utilization: 0,
          correlationZone: zoneId,
          failed: false,
          activeRole: 'idle',
        });
      }
    }
  }
  return links;
}

function createNode(partial: Partial<WsnNode> & Pick<WsnNode, 'id' | 'label' | 'role' | 'x' | 'y'>): WsnNode {
  const isSink = partial.role === 'sink';
  const isHarvester = partial.role === 'harvester_sensor';
  const initialE = partial.initialEnergyJ ?? (isSink ? 500 : isHarvester ? 0.45 : 3.2);
  return {
    txRange: isSink ? 145 : 130,
    initialEnergyJ: initialE,
    residualEnergyJ: partial.residualEnergyJ ?? initialE,
    storageCapacityJ: partial.storageCapacityJ ?? (isHarvester ? 0.95 : initialE),
    harvestRateMw: partial.harvestRateMw ?? (isHarvester ? 6.5 : 0),
    queueCapacity: partial.queueCapacity ?? (isSink ? 120 : 14),
    queueLength: 0,
    batterySoh: partial.batterySoh ?? 1.0,
    trustScore: partial.trustScore ?? 1.0,
    state: 'active',
    recoveryTicksRemaining: 0,
    isTrafficSource: partial.isTrafficSource ?? (!isSink && partial.role !== 'relay'),
    trafficRatePerTick: partial.trafficRatePerTick ?? (isSink ? 0 : 0.35),
    compromised: partial.compromised ?? false,
    energyBreakdown: emptyEnergy(),
    packetsForwarded: 0,
    packetsDropped: 0,
    ...partial,
  };
}

function ensureSinkConnectivity(nodes: WsnNode[], links: WsnLink[]): WsnLink[] {
  const sink = nodes.find((n) => n.role === 'sink');
  if (!sink) return links;
  const connected = new Set<string>([sink.id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const l of links) {
      if (connected.has(l.source) && !connected.has(l.target)) {
        connected.add(l.target);
        changed = true;
      } else if (connected.has(l.target) && !connected.has(l.source)) {
        connected.add(l.source);
        changed = true;
      }
    }
  }
  const extraLinks = [...links];
  for (const node of nodes) {
    if (connected.has(node.id)) continue;
    let bestPeer: WsnNode | null = null;
    let bestDist = Infinity;
    for (const candidate of nodes) {
      if (!connected.has(candidate.id)) continue;
      const d = Math.hypot(node.x - candidate.x, node.y - candidate.y);
      if (d < bestDist) {
        bestDist = d;
        bestPeer = candidate;
      }
    }
    if (bestPeer) {
      extraLinks.push({
        id: `${node.id}-${bestPeer.id}`,
        source: node.id,
        target: bestPeer.id,
        distanceM: Math.round(bestDist * 10) / 10,
        baseReliability: 0.86,
        currentReliability: 0.86,
        bandwidthCapacity: 6,
        utilization: 0,
        correlationZone: null,
        failed: false,
        activeRole: 'idle',
      });
      connected.add(node.id);
    }
  }
  return extraLinks;
}

export function buildPresetTopologies(): TopologyConfig[] {
  // 1. Grid Topology (16 nodes, 4x4 mesh with sink at top-right corner)
  const gridNodes: WsnNode[] = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const idx = r * 4 + c + 1;
      const isSink = r === 0 && c === 3;
      gridNodes.push(
        createNode({
          id: isSink ? 'SINK' : `N${idx}`,
          label: isSink ? 'SINK' : `N${idx}`,
          role: isSink ? 'sink' : 'sensor',
          x: 75 + c * 115,
          y: 55 + r * 85,
          txRange: 145,
          isTrafficSource: !isSink && (c === 0 || r === 3 || (r === 2 && c === 1)),
          trafficRatePerTick: 0.4,
        }),
      );
    }
  }
  const gridZones = [
    { id: 'CZ-1', label: 'Mid-Corridor Interference', x: 245, y: 145, radius: 75, failureProbPerTick: 0.14 },
  ];
  const gridLinks = ensureSinkConnectivity(gridNodes, buildLinksFromRange(gridNodes, gridZones, makePrng(11), 0.88));

  // 2. Random Topology (18 nodes, deterministic seeded)
  const rngRand = makePrng(42);
  const randomNodes: WsnNode[] = [
    createNode({ id: 'SINK', label: 'SINK', role: 'sink', x: 430, y: 180, txRange: 140 }),
  ];
  for (let i = 1; i <= 17; i++) {
    randomNodes.push(
      createNode({
        id: `R${i}`,
        label: `R${i}`,
        role: i <= 4 ? 'relay' : 'sensor',
        x: 50 + Math.round(rngRand() * 360),
        y: 40 + Math.round(rngRand() * 280),
        txRange: 130,
        isTrafficSource: i > 4 && i % 2 === 1,
        trafficRatePerTick: 0.35,
      }),
    );
  }
  const randZones = [
    { id: 'CZ-R1', label: 'RF Burst Sector', x: 240, y: 170, radius: 68, failureProbPerTick: 0.16 },
  ];
  const randomLinks = ensureSinkConnectivity(randomNodes, buildLinksFromRange(randomNodes, randZones, rngRand, 0.85));

  // 3. Clustered Topology (3 clusters feeding cluster relays toward sink)
  const clusterNodes: WsnNode[] = [
    createNode({ id: 'SINK', label: 'SINK', role: 'sink', x: 445, y: 180, txRange: 150 }),
    createNode({ id: 'CH-A', label: 'CH-A', role: 'relay', x: 270, y: 85, txRange: 185, initialEnergyJ: 18, residualEnergyJ: 18, isTrafficSource: false }),
    createNode({ id: 'CH-B', label: 'CH-B', role: 'relay', x: 290, y: 265, txRange: 185, initialEnergyJ: 18, residualEnergyJ: 18, isTrafficSource: false }),
    createNode({ id: 'CH-C', label: 'CH-C', role: 'relay', x: 145, y: 180, txRange: 165, initialEnergyJ: 16, residualEnergyJ: 16, isTrafficSource: false }),
  ];
  const clusterCenters = [
    { cx: 225, cy: 70, prefix: 'CA' },
    { cx: 245, cy: 290, prefix: 'CB' },
    { cx: 80, cy: 180, prefix: 'CC' },
  ];
  clusterCenters.forEach((cl, ci) => {
    for (let k = 1; k <= 4; k++) {
      const ang = (k / 4) * Math.PI * 2 + ci * 0.4;
      clusterNodes.push(
        createNode({
          id: `${cl.prefix}-${k}`,
          label: `${cl.prefix}-${k}`,
          role: 'sensor',
          x: Math.round(cl.cx + Math.cos(ang) * 44),
          y: Math.round(cl.cy + Math.sin(ang) * 40),
          txRange: 110,
          isTrafficSource: true,
          trafficRatePerTick: 0.38,
        }),
      );
    }
  });
  const clusterLinks = ensureSinkConnectivity(clusterNodes, buildLinksFromRange(clusterNodes, [], makePrng(77), 0.89));

  // 4. Sparse Topology (long hops, marginal PRR, high path sensitivity)
  const sparseNodes: WsnNode[] = [
    createNode({ id: 'SINK', label: 'SINK', role: 'sink', x: 455, y: 180, txRange: 155 }),
    createNode({ id: 'SP1', label: 'SP1', role: 'sensor', x: 55, y: 95, txRange: 150, trafficRatePerTick: 0.35 }),
    createNode({ id: 'SP2', label: 'SP2', role: 'sensor', x: 60, y: 265, txRange: 150, trafficRatePerTick: 0.35 }),
    createNode({ id: 'SP3', label: 'SP3', role: 'relay', x: 185, y: 75, txRange: 155, isTrafficSource: false }),
    createNode({ id: 'SP4', label: 'SP4', role: 'relay', x: 195, y: 280, txRange: 155, isTrafficSource: false }),
    createNode({ id: 'SP5', label: 'SP5', role: 'relay', x: 205, y: 178, txRange: 155, isTrafficSource: false }),
    createNode({ id: 'SP6', label: 'SP6', role: 'relay', x: 330, y: 110, txRange: 155, isTrafficSource: false }),
    createNode({ id: 'SP7', label: 'SP7', role: 'relay', x: 335, y: 250, txRange: 155, isTrafficSource: false }),
    createNode({ id: 'SP8', label: 'SP8', role: 'sensor', x: 120, y: 180, txRange: 145, trafficRatePerTick: 0.3 }),
  ];
  const sparseLinks = ensureSinkConnectivity(sparseNodes, buildLinksFromRange(sparseNodes, [], makePrng(99), 0.78));

  // 5. Dense Topology (24 tightly packed nodes, high interference/overhearing)
  const rngDense = makePrng(123);
  const denseNodes: WsnNode[] = [
    createNode({ id: 'SINK', label: 'SINK', role: 'sink', x: 430, y: 180, txRange: 135 }),
  ];
  for (let i = 1; i <= 23; i++) {
    const col = (i - 1) % 5;
    const row = Math.floor((i - 1) / 5);
    denseNodes.push(
      createNode({
        id: `D${i}`,
        label: `D${i}`,
        role: i % 4 === 0 ? 'relay' : 'sensor',
        x: 65 + col * 78 + Math.round((rngDense() - 0.5) * 20),
        y: 50 + row * 64 + Math.round((rngDense() - 0.5) * 18),
        txRange: 118,
        isTrafficSource: col <= 1 || row === 4,
        trafficRatePerTick: 0.35,
      }),
    );
  }
  const denseZones = [
    { id: 'CZ-D1', label: 'High-Density Contention Core', x: 235, y: 180, radius: 82, failureProbPerTick: 0.12 },
  ];
  const denseLinks = ensureSinkConnectivity(denseNodes, buildLinksFromRange(denseNodes, denseZones, rngDense, 0.87));

  // 6. Heterogeneous Topology (line-powered anchors + small-battery sensors + bottleneck)
  const heteroNodes: WsnNode[] = [
    createNode({ id: 'SINK', label: 'SINK', role: 'sink', x: 450, y: 180, txRange: 150 }),
    createNode({ id: 'ANCHOR-1', label: 'ANCHOR-1', role: 'relay', x: 320, y: 95, txRange: 165, initialEnergyJ: 45, residualEnergyJ: 45, queueCapacity: 32, isTrafficSource: false }),
    createNode({ id: 'CONSTRAINED-2', label: 'WEAK-RELAY', role: 'relay', x: 315, y: 265, txRange: 165, initialEnergyJ: 1.4, residualEnergyJ: 1.4, queueCapacity: 8, isTrafficSource: false }),
    createNode({ id: 'H-M1', label: 'H-M1', role: 'relay', x: 195, y: 120, txRange: 150, initialEnergyJ: 4.5, residualEnergyJ: 4.5, isTrafficSource: false }),
    createNode({ id: 'H-M2', label: 'H-M2', role: 'relay', x: 195, y: 245, txRange: 150, initialEnergyJ: 2.2, residualEnergyJ: 2.2, isTrafficSource: false }),
    createNode({ id: 'HS1', label: 'HS1', role: 'sensor', x: 70, y: 75, txRange: 150, initialEnergyJ: 2.8, residualEnergyJ: 2.8, trafficRatePerTick: 0.45 }),
    createNode({ id: 'HS2', label: 'HS2', role: 'sensor', x: 65, y: 180, txRange: 155, initialEnergyJ: 2.8, residualEnergyJ: 2.8, trafficRatePerTick: 0.45 }),
    createNode({ id: 'HS3', label: 'HS3', role: 'sensor', x: 70, y: 285, txRange: 150, initialEnergyJ: 2.8, residualEnergyJ: 2.8, trafficRatePerTick: 0.45 }),
    createNode({ id: 'HS4', label: 'HS4', role: 'harvester_sensor', x: 145, y: 180, txRange: 145, initialEnergyJ: 0.65, residualEnergyJ: 0.65, storageCapacityJ: 1.1, harvestRateMw: 8.5, trafficRatePerTick: 0.4 }),
  ];
  const heteroLinks = ensureSinkConnectivity(heteroNodes, buildLinksFromRange(heteroNodes, [], makePrng(211), 0.89));

  // 7. Energy-Harvesting Topology (intermittent solar harvesters with finite supercapacitors)
  const ehNodes: WsnNode[] = [
    createNode({ id: 'SINK', label: 'SINK', role: 'sink', x: 450, y: 180, txRange: 145 }),
    createNode({ id: 'EH-S1', label: 'EH-S1', role: 'harvester_sensor', x: 65, y: 80, txRange: 145, initialEnergyJ: 0.48, residualEnergyJ: 0.48, storageCapacityJ: 0.95, harvestRateMw: 6.5, trafficRatePerTick: 0.42 }),
    createNode({ id: 'EH-S2', label: 'EH-S2', role: 'harvester_sensor', x: 65, y: 180, txRange: 145, initialEnergyJ: 0.42, residualEnergyJ: 0.42, storageCapacityJ: 0.95, harvestRateMw: 5.0, trafficRatePerTick: 0.42 }),
    createNode({ id: 'EH-S3', label: 'EH-S3', role: 'harvester_sensor', x: 65, y: 280, txRange: 145, initialEnergyJ: 0.52, residualEnergyJ: 0.52, storageCapacityJ: 0.95, harvestRateMw: 7.2, trafficRatePerTick: 0.42 }),
    createNode({ id: 'EH-R1', label: 'EH-R1', role: 'harvester_sensor', x: 195, y: 85, txRange: 150, initialEnergyJ: 0.44, residualEnergyJ: 0.44, storageCapacityJ: 1.0, harvestRateMw: 7.8, isTrafficSource: false }),
    createNode({ id: 'EH-R2', label: 'EH-R2', role: 'harvester_sensor', x: 195, y: 180, txRange: 150, initialEnergyJ: 0.34, residualEnergyJ: 0.34, storageCapacityJ: 0.85, harvestRateMw: 3.8, isTrafficSource: false }),
    createNode({ id: 'EH-R3', label: 'EH-R3', role: 'harvester_sensor', x: 195, y: 275, txRange: 150, initialEnergyJ: 0.48, residualEnergyJ: 0.48, storageCapacityJ: 1.0, harvestRateMw: 7.4, isTrafficSource: false }),
    createNode({ id: 'EH-G1', label: 'EH-G1', role: 'harvester_sensor', x: 325, y: 115, txRange: 155, initialEnergyJ: 0.54, residualEnergyJ: 0.54, storageCapacityJ: 1.1, harvestRateMw: 8.2, isTrafficSource: false }),
    createNode({ id: 'EH-G2', label: 'EH-G2', role: 'harvester_sensor', x: 325, y: 245, txRange: 155, initialEnergyJ: 0.36, residualEnergyJ: 0.36, storageCapacityJ: 0.9, harvestRateMw: 4.2, isTrafficSource: false }),
  ];
  const ehZones = [
    { id: 'CZ-SHADE', label: 'Cloud Shadow Sector', x: 195, y: 180, radius: 78, failureProbPerTick: 0.12 },
  ];
  const ehLinks = ensureSinkConnectivity(ehNodes, buildLinksFromRange(ehNodes, ehZones, makePrng(303), 0.88));

  // 8. Bottleneck Topology (dumbbell funnel exposing shared congestion under duplicate copies)
  const bottleNodes: WsnNode[] = [
    createNode({ id: 'SINK', label: 'SINK', role: 'sink', x: 455, y: 180, txRange: 140 }),
    createNode({ id: 'BN-GATE', label: 'BN-GATE', role: 'relay', x: 350, y: 180, txRange: 135, initialEnergyJ: 14, residualEnergyJ: 14, queueCapacity: 12, isTrafficSource: false }),
    createNode({ id: 'BN-TOP', label: 'BN-TOP', role: 'relay', x: 245, y: 95, txRange: 145, initialEnergyJ: 11, residualEnergyJ: 11, queueCapacity: 10, isTrafficSource: false }),
    createNode({ id: 'BN-MID', label: 'BN-MID', role: 'relay', x: 245, y: 180, txRange: 140, initialEnergyJ: 10, residualEnergyJ: 10, queueCapacity: 9, isTrafficSource: false }),
    createNode({ id: 'BN-BOT', label: 'BN-BOT', role: 'relay', x: 245, y: 265, txRange: 145, initialEnergyJ: 11, residualEnergyJ: 11, queueCapacity: 10, isTrafficSource: false }),
    createNode({ id: 'SRC-1', label: 'SRC-1', role: 'sensor', x: 80, y: 75, txRange: 180, trafficRatePerTick: 0.65 }),
    createNode({ id: 'SRC-2', label: 'SRC-2', role: 'sensor', x: 75, y: 145, txRange: 180, trafficRatePerTick: 0.65 }),
    createNode({ id: 'SRC-3', label: 'SRC-3', role: 'sensor', x: 75, y: 215, txRange: 180, trafficRatePerTick: 0.65 }),
    createNode({ id: 'SRC-4', label: 'SRC-4', role: 'sensor', x: 80, y: 285, txRange: 180, trafficRatePerTick: 0.65 }),
  ];
  const bottleLinks = ensureSinkConnectivity(bottleNodes, buildLinksFromRange(bottleNodes, [], makePrng(404), 0.9));

  // 9. Failure-Prone Topology (two correlated fault corridors + 1 compromised selective-drop relay)
  const failNodes: WsnNode[] = [
    createNode({ id: 'SINK', label: 'SINK', role: 'sink', x: 450, y: 180, txRange: 150 }),
    createNode({ id: 'F-S1', label: 'F-S1', role: 'sensor', x: 65, y: 95, txRange: 155, trafficRatePerTick: 0.45 }),
    createNode({ id: 'F-S2', label: 'F-S2', role: 'sensor', x: 65, y: 265, txRange: 155, trafficRatePerTick: 0.45 }),
    createNode({ id: 'F-S3', label: 'F-S3', role: 'sensor', x: 70, y: 180, txRange: 155, trafficRatePerTick: 0.45 }),
    createNode({ id: 'F-R1', label: 'F-R1 (Zone A)', role: 'relay', x: 195, y: 75, txRange: 155, isTrafficSource: false }),
    createNode({ id: 'F-R2', label: 'F-R2 (Zone A)', role: 'relay', x: 225, y: 140, txRange: 155, isTrafficSource: false }),
    createNode({ id: 'F-R3', label: 'F-R3 (Rogue)', role: 'relay', x: 215, y: 215, txRange: 155, isTrafficSource: false, compromised: true, trustScore: 0.85 }),
    createNode({ id: 'F-R4', label: 'F-R4 (Clean)', role: 'relay', x: 205, y: 295, txRange: 155, isTrafficSource: false }),
    createNode({ id: 'F-G1', label: 'F-G1', role: 'relay', x: 335, y: 110, txRange: 155, isTrafficSource: false }),
    createNode({ id: 'F-G2', label: 'F-G2', role: 'relay', x: 335, y: 250, txRange: 155, isTrafficSource: false }),
  ];
  const failZones = [
    { id: 'CZ-CORR-A', label: 'Correlated Interference Zone A', x: 210, y: 105, radius: 75, failureProbPerTick: 0.25 },
  ];
  const failLinks = ensureSinkConnectivity(failNodes, buildLinksFromRange(failNodes, failZones, makePrng(505), 0.82));

  return [
    {
      id: 'preset-grid',
      name: '4×4 Structured Mesh Grid',
      presetType: 'grid',
      description: 'Uniform 16-node grid with an upper-right sink and a mid-corridor correlated interference zone. Ideal for inspecting multipath break-even and path diversity.',
      areaWidthM: 500,
      areaHeightM: 360,
      nodes: gridNodes,
      links: gridLinks,
      correlationZones: gridZones,
      isPreset: true,
      provenance: 'simulated',
    },
    {
      id: 'preset-random',
      name: 'Random Planar Deployment (18 Nodes)',
      presetType: 'random',
      description: 'Deterministic pseudo-random planar sensor field with four dedicated relays and localized RF burst zone.',
      areaWidthM: 500,
      areaHeightM: 360,
      nodes: randomNodes,
      links: randomLinks,
      correlationZones: randZones,
      isPreset: true,
      provenance: 'simulated',
    },
    {
      id: 'preset-clustered',
      name: 'Three-Cluster Hierarchical Mesh',
      presetType: 'clustered',
      description: 'Twelve leaf sensors grouped around three cluster relays (CH-A/B/C) feeding the sink. Exposes relay hotspot depletion under single-path routing.',
      areaWidthM: 500,
      areaHeightM: 360,
      nodes: clusterNodes,
      links: clusterLinks,
      correlationZones: [],
      isPreset: true,
      provenance: 'simulated',
    },
    {
      id: 'preset-sparse',
      name: 'Sparse Long-Hop Corridor',
      presetType: 'sparse',
      description: 'Sparse 9-node topology with longer hop distances and lower baseline link PRR (0.78–0.90), amplifying ARQ vs multipath copy trade-offs.',
      areaWidthM: 500,
      areaHeightM: 360,
      nodes: sparseNodes,
      links: sparseLinks,
      correlationZones: [],
      isPreset: true,
      provenance: 'simulated',
    },
    {
      id: 'preset-dense',
      name: 'Dense 24-Node Contention Field',
      presetType: 'dense',
      description: 'Tightly packed 24-node array where overhearing/RX listening and inter-path interference dominate total energy consumption.',
      areaWidthM: 500,
      areaHeightM: 360,
      nodes: denseNodes,
      links: denseLinks,
      correlationZones: denseZones,
      isPreset: true,
      provenance: 'simulated',
    },
    {
      id: 'preset-heterogeneous',
      name: 'Heterogeneous Anchor & Weak-Relay Topology',
      presetType: 'heterogeneous',
      description: 'Combines high-capacity anchor relay (85 J) with an energy-constrained weak relay (5.2 J) and a solar harvester. Tests G04 feasibility-aware load balancing.',
      areaWidthM: 500,
      areaHeightM: 360,
      nodes: heteroNodes,
      links: heteroLinks,
      correlationZones: [],
      isPreset: true,
      provenance: 'simulated',
    },
    {
      id: 'preset-energy-harvesting',
      name: 'Intermittent Energy-Harvesting Mesh',
      presetType: 'energy_harvesting',
      description: 'Nine finite-capacitor harvesting nodes with heterogeneous solar irradiance and a shaded corridor. Tests G06 brownout reserves and recovery penalties.',
      areaWidthM: 500,
      areaHeightM: 360,
      nodes: ehNodes,
      links: ehLinks,
      correlationZones: ehZones,
      isPreset: true,
      provenance: 'simulated',
    },
    {
      id: 'preset-bottleneck',
      name: 'Sink-Funnel Bottleneck Topology',
      presetType: 'bottleneck',
      description: 'Four high-rate sources funneling through a 3-relay middle bridge and a single constrained BN-GATE relay. Tests G03 joint admission & congestion collapse.',
      areaWidthM: 500,
      areaHeightM: 360,
      nodes: bottleNodes,
      links: bottleLinks,
      correlationZones: [],
      isPreset: true,
      provenance: 'simulated',
    },
    {
      id: 'preset-failure-prone',
      name: 'Correlated Fault & Compromised Relay Mesh',
      presetType: 'failure_prone',
      description: 'Features co-located Zone-A relays failing jointly under RF interference plus a selective-forwarding rogue relay (F-R3). Tests G02 and G13 simultaneously.',
      areaWidthM: 500,
      areaHeightM: 360,
      nodes: failNodes,
      links: failLinks,
      correlationZones: failZones,
      isPreset: true,
      provenance: 'simulated',
    },
  ];
}
