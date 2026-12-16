import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  buildPresetTopologies,
  type LifetimeDefinition,
  type NodeRole,
  type RoutingStrategyId,
  type SimulationConfig,
  type SimulationSnapshot,
  type TopologyConfig,
  type WsnLink,
  type WsnNode,
} from '@wsn-lab/shared';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Download,
  FastForward,
  Grid,
  Link2,
  Maximize2,
  MousePointer,
  Pause,
  Play,
  PlusCircle,
  RotateCcw,
  Save,
  SkipForward,
  Square,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { ProvenanceBadge } from '../components/ProvenanceBadge';
import { EnergyBreakdownBarChart, MultiLineTelemetryChart } from '../components/ScientificCharts';
import { usePreferences } from '../context/PreferencesContext';

type EditorMode = 'inspect' | 'add_node' | 'add_link' | 'delete';
type DockTab = 'inspector' | 'params' | 'events' | 'energy';

const STRATEGY_OPTIONS: Array<{ id: RoutingStrategyId; label: string }> = [
  { id: 'single-path-min-hop', label: 'Single-Path Min-Hop (CTP Baseline)' },
  { id: 'multipath-disjoint-aomdv', label: 'Disjoint Multipath (AOMDV / Multi-Copy)' },
  { id: 'multipath-braided-correlated', label: 'Correlation-Aware Braided Multipath' },
  { id: 'energy-aware-probabilistic', label: 'Energy-Aware Probabilistic (EAR)' },
  { id: 'congestion-admission-backpressure', label: 'Joint Admission & Backpressure' },
  { id: 'harvesting-recovery-aware', label: 'Harvesting Reserve & Recovery-Aware' },
  { id: 'aoi-deadline-service', label: 'AoI & Deadline Service Scheduler' },
  { id: 'threshold-feasibility-mpc', label: 'Non-AI Threshold Feasibility MPC' },
  { id: 'q-learning-adaptive', label: 'Tabular Q-Learning (Full-Cost Accounted)' },
  { id: 'trust-energy-bounded', label: 'Energy-Bounded Bayesian Trust Multipath' },
];

const SPEED_OPTIONS: Array<{ label: string; ms: number }> = [
  { label: '0.25×', ms: 900 },
  { label: '0.5×', ms: 460 },
  { label: '1×', ms: 240 },
  { label: '2×', ms: 120 },
  { label: '4×', ms: 60 },
];

export function TopologyLabPage() {
  const [searchParams] = useSearchParams();
  const { prefs, formatEnergy } = usePreferences();
  const initialPresets = useMemo(() => buildPresetTopologies(), []);

  const initialPresetParam = searchParams.get('preset');
  const startTopo = initialPresets.find((t) => t.id === initialPresetParam) ?? initialPresets[0]!;

  const [topologies, setTopologies] = useState<TopologyConfig[]>(initialPresets);
  const [editableTopo, setEditableTopo] = useState<TopologyConfig>(startTopo);
  const [simConfig, setSimConfig] = useState<SimulationConfig>(() => ({
    topologyId: startTopo.id,
    strategyId: (searchParams.get('strategy') as RoutingStrategyId | null) ?? 'multipath-braided-correlated',
    seed: prefs.defaultSeed,
    durationTicks: prefs.defaultDurationTicks,
    tickDurationSec: 2,
    packetSizeBytes: 128,
    offeredLoadMultiplier: 1.0,
    reliabilityTarget: 0.9,
    deadlineTicks: 10,
    telemetryProbeInterval: 8,
    multipathCopies: 2,
    harvestUncertaintyStd: 0.25,
    brownoutThresholdFrac: 0.15,
    restartEnergyCostJ: 0.35,
    recoveryDurationTicks: 4,
    correlatedFailureSeverity: 0.75,
    distributionShiftTick: 50,
    aiInferenceEnergyMj: 2.5,
    aiRetrainIntervalTicks: 25,
    lifetimeDefinition: 'first_node_death',
  }));

  const workerRef = useRef<Worker | null>(null);
  const historyMapRef = useRef<Map<number, SimulationSnapshot>>(new Map());
  const [snapshot, setSnapshot] = useState<SimulationSnapshot | null>(null);
  const [scrubTick, setScrubTick] = useState<number | null>(null);
  const [maxRecordedTick, setMaxRecordedTick] = useState(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [playIntervalMs, setPlayIntervalMs] = useState(240);
  const [syncedChartTick, setSyncedChartTick] = useState<number | null>(null);

  // Editor & Overlays
  const [editorMode, setEditorMode] = useState<EditorMode>('inspect');
  const [dockTab, setDockTab] = useState<DockTab>('params');
  const [addNodeRole, setAddNodeRole] = useState<NodeRole>('sensor');
  const [pendingLinkSrc, setPendingLinkSrc] = useState<string | null>(null);
  const [selectedNodeIds, setSelectedNodeIds] = useState<Set<string>>(new Set());
  const [selectedLinkId, setSelectedLinkId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [contextMenuNodeId, setContextMenuNodeId] = useState<string | null>(null);

  const [snapToGrid, setSnapToGrid] = useState(true);
  const [showRanges, setShowRanges] = useState(false);
  const [showEnergyHalos, setShowEnergyHalos] = useState(true);
  const [showTableInspector, setShowTableInspector] = useState(false);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragNodeRef = useRef<{ id: string; startX: number; startY: number } | null>(null);
  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const [saveTopoName, setSaveTopoName] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .getTopologies()
      .then((res) => {
        if (res.items.length > 0) setTopologies(res.items);
      })
      .catch(() => null);
  }, []);

  useEffect(() => {
    const worker = new Worker(new URL('../workers/simWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (ev: MessageEvent<{ type: 'snapshot'; snapshot: SimulationSnapshot }>) => {
      if (ev.data.type === 'snapshot') {
        const snap = ev.data.snapshot;
        historyMapRef.current.set(snap.tick, snap);
        setSnapshot(snap);
        setMaxRecordedTick(snap.tick);
        setScrubTick(null);
        if (snap.isComplete) setIsPlaying(false);
      }
    };
    workerRef.current = worker;
    worker.postMessage({ type: 'init', topology: editableTopo, config: simConfig });
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const reinitWorker = useCallback((topo: TopologyConfig, cfg: SimulationConfig) => {
    setIsPlaying(false);
    historyMapRef.current.clear();
    setMaxRecordedTick(0);
    setScrubTick(null);
    workerRef.current?.postMessage({ type: 'init', topology: topo, config: cfg });
  }, []);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      workerRef.current?.postMessage({ type: 'step', count: 1 });
    }, playIntervalMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, playIntervalMs]);

  const displayedSnapshot =
    scrubTick !== null ? (historyMapRef.current.get(scrubTick) ?? snapshot) : snapshot;

  const primarySelectedId = selectedNodeIds.size === 1 ? Array.from(selectedNodeIds)[0]! : null;

  const handleSelectTopology = (topoId: string) => {
    const found = topologies.find((t) => t.id === topoId);
    if (!found) return;
    const cloned: TopologyConfig = JSON.parse(JSON.stringify(found));
    const nextCfg = { ...simConfig, topologyId: cloned.id };
    setEditableTopo(cloned);
    setSimConfig(nextCfg);
    setSelectedNodeIds(new Set());
    setSelectedLinkId(null);
    setContextMenuNodeId(null);
    setPendingLinkSrc(null);
    reinitWorker(cloned, nextCfg);
  };

  const updateConfigField = <K extends keyof SimulationConfig>(key: K, val: SimulationConfig[K]) => {
    const nextCfg = { ...simConfig, [key]: val };
    setSimConfig(nextCfg);
    reinitWorker(editableTopo, nextCfg);
  };

  const snapCoord = (val: number) => (snapToGrid ? Math.round(val / 25) * 25 : Math.round(val));

  const toCanvasCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 250, y: 180 };
    const rect = svg.getBoundingClientRect();
    const viewX = ((clientX - rect.left) / rect.width) * editableTopo.areaWidthM;
    const viewY = ((clientY - rect.top) / rect.height) * editableTopo.areaHeightM;
    const cx = (viewX - pan.x - (editableTopo.areaWidthM * (1 - zoom)) / 2) / zoom;
    const cy = (viewY - pan.y - (editableTopo.areaHeightM * (1 - zoom)) / 2) / zoom;
    return {
      x: Math.max(20, Math.min(editableTopo.areaWidthM - 20, snapCoord(cx))),
      y: Math.max(20, Math.min(editableTopo.areaHeightM - 20, snapCoord(cy))),
    };
  };

  const handleCanvasClick = (e: React.MouseEvent<SVGSVGElement>) => {
    setContextMenuNodeId(null);
    if (editorMode !== 'add_node') return;
    if ((e.target as Element).closest('[data-node-id], [data-link-id]')) return;
    const pt = toCanvasCoords(e.clientX, e.clientY);
    const id = `N${editableTopo.nodes.length + 1}-${Math.floor(Math.random() * 90 + 10)}`;
    const newNode: WsnNode = {
      id,
      label: id,
      role: addNodeRole,
      x: pt.x,
      y: pt.y,
      txRange: 140,
      initialEnergyJ: addNodeRole === 'sink' ? 500 : addNodeRole === 'harvester_sensor' ? 0.5 : 3.2,
      residualEnergyJ: addNodeRole === 'sink' ? 500 : addNodeRole === 'harvester_sensor' ? 0.5 : 3.2,
      storageCapacityJ: addNodeRole === 'harvester_sensor' ? 0.95 : 3.2,
      harvestRateMw: addNodeRole === 'harvester_sensor' ? 6.5 : 0,
      queueCapacity: addNodeRole === 'sink' ? 120 : 14,
      queueLength: 0,
      batterySoh: 1,
      trustScore: 1,
      state: 'active',
      recoveryTicksRemaining: 0,
      isTrafficSource: addNodeRole === 'sensor' || addNodeRole === 'harvester_sensor',
      trafficRatePerTick: 0.35,
      compromised: false,
      energyBreakdown: { senseJ: 0, cpuJ: 0, txJ: 0, rxListenJ: 0, controlJ: 0, recoveryJ: 0, learningJ: 0 },
      packetsForwarded: 0,
      packetsDropped: 0,
    };

    const autoLinks: WsnLink[] = [];
    for (const peer of editableTopo.nodes) {
      const dist = Math.hypot(peer.x - newNode.x, peer.y - newNode.y);
      if (dist <= Math.min(peer.txRange, newNode.txRange)) {
        autoLinks.push({
          id: `${newNode.id}-${peer.id}`,
          source: newNode.id,
          target: peer.id,
          distanceM: Math.round(dist * 10) / 10,
          baseReliability: 0.88,
          currentReliability: 0.88,
          bandwidthCapacity: 6,
          utilization: 0,
          correlationZone: null,
          failed: false,
          activeRole: 'idle',
        });
      }
    }

    const updated: TopologyConfig = {
      ...editableTopo,
      nodes: [...editableTopo.nodes, newNode],
      links: [...editableTopo.links, ...autoLinks],
    };
    setEditableTopo(updated);
    setSelectedNodeIds(new Set([newNode.id]));
    setSelectedLinkId(null);
    setDockTab('inspector');
    reinitWorker(updated, simConfig);
  };

  const handleNodeClick = (node: WsnNode, shiftKey = false) => {
    setContextMenuNodeId(null);
    if (editorMode === 'delete') {
      if (node.role === 'sink') {
        setStatusMessage('Cannot delete the primary Sink node.');
        return;
      }
      const updated: TopologyConfig = {
        ...editableTopo,
        nodes: editableTopo.nodes.filter((n) => n.id !== node.id),
        links: editableTopo.links.filter((l) => l.source !== node.id && l.target !== node.id),
      };
      setEditableTopo(updated);
      setSelectedNodeIds((prev) => {
        const next = new Set(prev);
        next.delete(node.id);
        return next;
      });
      reinitWorker(updated, simConfig);
      return;
    }

    if (editorMode === 'add_link') {
      if (!pendingLinkSrc) {
        setPendingLinkSrc(node.id);
        return;
      }
      if (pendingLinkSrc === node.id) {
        setPendingLinkSrc(null);
        return;
      }
      const exists = editableTopo.links.some(
        (l) =>
          (l.source === pendingLinkSrc && l.target === node.id) ||
          (l.source === node.id && l.target === pendingLinkSrc),
      );
      if (!exists) {
        const srcNode = editableTopo.nodes.find((n) => n.id === pendingLinkSrc)!;
        const dist = Math.hypot(srcNode.x - node.x, srcNode.y - node.y);
        const newLink: WsnLink = {
          id: `${srcNode.id}-${node.id}`,
          source: srcNode.id,
          target: node.id,
          distanceM: Math.round(dist * 10) / 10,
          baseReliability: 0.88,
          currentReliability: 0.88,
          bandwidthCapacity: 6,
          utilization: 0,
          correlationZone: null,
          failed: false,
          activeRole: 'idle',
        };
        const updated = { ...editableTopo, links: [...editableTopo.links, newLink] };
        setEditableTopo(updated);
        setSelectedLinkId(newLink.id);
        setDockTab('inspector');
        reinitWorker(updated, simConfig);
      }
      setPendingLinkSrc(null);
      return;
    }

    setSelectedLinkId(null);
    setDockTab('inspector');
    if (shiftKey) {
      setSelectedNodeIds((prev) => {
        const next = new Set(prev);
        if (next.has(node.id)) next.delete(node.id);
        else next.add(node.id);
        return next;
      });
    } else {
      setSelectedNodeIds(new Set([node.id]));
    }
  };

  const handleLinkClick = (link: WsnLink) => {
    setContextMenuNodeId(null);
    if (editorMode === 'delete') {
      const updated = { ...editableTopo, links: editableTopo.links.filter((l) => l.id !== link.id) };
      setEditableTopo(updated);
      if (selectedLinkId === link.id) setSelectedLinkId(null);
      reinitWorker(updated, simConfig);
      return;
    }
    setSelectedLinkId(link.id);
    setSelectedNodeIds(new Set());
    setDockTab('inspector');
  };

  const updateNodeById = (nodeId: string, patch: Partial<WsnNode>) => {
    const updatedNodes = editableTopo.nodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n));
    const updatedLinks = editableTopo.links.map((l) => {
      if (l.source === nodeId || l.target === nodeId) {
        const s = updatedNodes.find((n) => n.id === l.source)!;
        const t = updatedNodes.find((n) => n.id === l.target)!;
        return { ...l, distanceM: Math.round(Math.hypot(s.x - t.x, s.y - t.y) * 10) / 10 };
      }
      return l;
    });
    const updated = { ...editableTopo, nodes: updatedNodes, links: updatedLinks };
    setEditableTopo(updated);
    reinitWorker(updated, simConfig);
  };

  const applyBatchToSelected = (action: 'boost' | 'toggle_traffic' | 'delete') => {
    const ids = selectedNodeIds;
    if (ids.size === 0) return;
    let updated: TopologyConfig = editableTopo;
    if (action === 'delete') {
      updated = {
        ...editableTopo,
        nodes: editableTopo.nodes.filter((n) => n.role === 'sink' || !ids.has(n.id)),
        links: editableTopo.links.filter(
          (l) => (l.source === 'SINK' || !ids.has(l.source)) && (l.target === 'SINK' || !ids.has(l.target)),
        ),
      };
      setSelectedNodeIds(new Set());
    } else if (action === 'boost') {
      updated = {
        ...editableTopo,
        nodes: editableTopo.nodes.map((n) =>
          ids.has(n.id) && n.role !== 'sink'
            ? { ...n, initialEnergyJ: +(n.initialEnergyJ + 2).toFixed(2), residualEnergyJ: +(n.residualEnergyJ + 2).toFixed(2) }
            : n,
        ),
      };
    } else if (action === 'toggle_traffic') {
      updated = {
        ...editableTopo,
        nodes: editableTopo.nodes.map((n) =>
          ids.has(n.id) && n.role !== 'sink' ? { ...n, isTrafficSource: !n.isTrafficSource } : n,
        ),
      };
    }
    setEditableTopo(updated);
    reinitWorker(updated, simConfig);
  };

  const promoteNodeToSink = (nodeId: string) => {
    const updatedNodes = editableTopo.nodes.map((n) => {
      if (n.id === nodeId) {
        return { ...n, role: 'sink' as const, initialEnergyJ: 500, residualEnergyJ: 500, isTrafficSource: false };
      }
      if (n.role === 'sink') {
        return { ...n, role: 'relay' as const, initialEnergyJ: 10, residualEnergyJ: 10 };
      }
      return n;
    });
    const updated = { ...editableTopo, nodes: updatedNodes };
    setEditableTopo(updated);
    setContextMenuNodeId(null);
    reinitWorker(updated, simConfig);
  };

  const updateSelectedLink = (patch: Partial<WsnLink>) => {
    if (!selectedLinkId) return;
    const updated = {
      ...editableTopo,
      links: editableTopo.links.map((l) => (l.id === selectedLinkId ? { ...l, ...patch } : l)),
    };
    setEditableTopo(updated);
    reinitWorker(updated, simConfig);
  };

  const handleSaveTopologyToDb = async () => {
    const name = saveTopoName.trim() || `${editableTopo.name} (Edited)`;
    try {
      const saved = await apiClient.createTopology({
        name,
        presetType: 'custom',
        description: editableTopo.description,
        areaWidthM: editableTopo.areaWidthM,
        areaHeightM: editableTopo.areaHeightM,
        nodes: editableTopo.nodes,
        links: editableTopo.links,
        correlationZones: editableTopo.correlationZones,
      });
      setTopologies((prev) => [saved, ...prev]);
      setEditableTopo(saved);
      const nextCfg = { ...simConfig, topologyId: saved.id };
      setSimConfig(nextCfg);
      setSaveTopoName('');
      setStatusMessage(`Saved custom topology "${saved.name}" to database.`);
      reinitWorker(saved, nextCfg);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to save topology.');
    }
  };

  const handleDeleteCustomTopology = async () => {
    if (editableTopo.isPreset) return;
    try {
      await apiClient.deleteTopology(editableTopo.id);
      const remaining = topologies.filter((t) => t.id !== editableTopo.id);
      setTopologies(remaining);
      if (remaining[0]) handleSelectTopology(remaining[0].id);
      setStatusMessage('Deleted custom topology from database.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to delete topology.');
    }
  };

  const handlePersistRunToDb = async () => {
    try {
      let targetTopoId = editableTopo.id;
      const presetRef = topologies.find((t) => t.id === editableTopo.id);
      if (presetRef && JSON.stringify(presetRef.nodes) !== JSON.stringify(editableTopo.nodes)) {
        const savedTopo = await apiClient.createTopology({
          name: `${editableTopo.name} (Snapshot)`,
          presetType: 'custom',
          description: editableTopo.description,
          areaWidthM: editableTopo.areaWidthM,
          areaHeightM: editableTopo.areaHeightM,
          nodes: editableTopo.nodes,
          links: editableTopo.links,
          correlationZones: editableTopo.correlationZones,
        });
        setTopologies((prev) => [savedTopo, ...prev]);
        targetTopoId = savedTopo.id;
      }

      const res = await apiClient.runSimulation({ ...simConfig, topologyId: targetTopoId });
      historyMapRef.current.set(res.snapshot.tick, res.snapshot);
      setSnapshot(res.snapshot);
      setMaxRecordedTick(res.snapshot.tick);
      setScrubTick(null);
      setStatusMessage(`Persisted simulation run ${res.id} to database (linked to Sustainability LCA & Exports).`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to persist simulation run.');
    }
  };

  const handleExportTopologyJson = () => {
    const blob = new Blob([JSON.stringify(editableTopo, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${editableTopo.id}-topology.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const liveNodes = displayedSnapshot?.nodes ?? editableTopo.nodes;
  const liveLinks = displayedSnapshot?.links ?? editableTopo.links;
  const nodeById = useMemo(() => new Map(liveNodes.map((n) => [n.id, n])), [liveNodes]);
  const selectedNode = primarySelectedId ? (liveNodes.find((n) => n.id === primarySelectedId) ?? null) : null;
  const selectedLink = selectedLinkId ? (liveLinks.find((l) => l.id === selectedLinkId) ?? null) : null;
  const contextNode = contextMenuNodeId ? (liveNodes.find((n) => n.id === contextMenuNodeId) ?? null) : null;

  // Highlight routes belonging to hovered or single-selected source node
  const focusRouteNodeId = hoveredNodeId ?? primarySelectedId;
  const highlightedLinkIds = useMemo(() => {
    if (!focusRouteNodeId || !displayedSnapshot) return null;
    const set = new Set<string>();
    const paths = [
      ...displayedSnapshot.activePrimaryPaths.filter((p) => p.includes(focusRouteNodeId)),
      ...displayedSnapshot.activeBackupPaths.filter((p) => p.includes(focusRouteNodeId)),
    ];
    for (const p of paths) {
      for (let i = 0; i < p.length - 1; i++) {
        const l = liveLinks.find(
          (lk) => (lk.source === p[i] && lk.target === p[i + 1]) || (lk.source === p[i + 1] && lk.target === p[i]),
        );
        if (l) set.add(l.id);
      }
    }
    return set.size > 0 ? set : null;
  }, [focusRouteNodeId, displayedSnapshot, liveLinks]);

  return (
    <div className="space-y-4">
      {/* Top Instrument Strip */}
      <div className="instrument-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold text-[#EDF2F7]">Interactive WSN Topology &amp; Simulation Lab</h1>
              <ProvenanceBadge provenance="simulated" compact />
            </div>
            <p className="text-xs text-[#9FB0C3]">
              Web Worker discrete-time network simulator with grid snap, multi-selection, route isolation, and timeline scrubbing.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePersistRunToDb}
              className="btn-press inline-flex min-h-9 items-center gap-1.5 rounded bg-teal-500 px-3 py-1.5 text-xs font-semibold text-[#081217] hover:bg-teal-400"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Run &amp; Save to Database</span>
            </button>
            <button
              type="button"
              onClick={handleExportTopologyJson}
              className="btn-press inline-flex min-h-9 items-center gap-1.5 rounded border border-white/15 bg-[#161E2B] px-3 py-1.5 text-xs font-medium text-[#EDF2F7]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export Topology JSON</span>
            </button>
          </div>
        </div>

        {/* Scenario & Transport Row */}
        <div className="mt-3 grid gap-3 border-t border-white/10 pt-3 md:grid-cols-12">
          <div className="min-w-0 md:col-span-4">
            <label htmlFor="topo-select" className="mb-1 block text-[11px] font-medium text-[#9FB0C3]">
              Topology Preset / Saved Mesh
            </label>
            <div className="flex gap-1.5">
              <select
                id="topo-select"
                value={editableTopo.id}
                onChange={(e) => handleSelectTopology(e.target.value)}
                className="w-full min-w-0 truncate rounded border border-white/15 bg-[#161E2B] px-2.5 py-2 text-xs text-[#EDF2F7]"
              >
                {topologies.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.isPreset ? `[Preset] ${t.name}` : `[Custom] ${t.name}`}
                  </option>
                ))}
              </select>
              {!editableTopo.isPreset && (
                <button
                  type="button"
                  onClick={handleDeleteCustomTopology}
                  aria-label="Delete selected custom topology"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded border border-rose-400/35 bg-rose-500/10 text-rose-200"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className="min-w-0 md:col-span-4">
            <label htmlFor="strat-select" className="mb-1 block text-[11px] font-medium text-[#9FB0C3]">
              Routing Strategy
            </label>
            <select
              id="strat-select"
              value={simConfig.strategyId}
              onChange={(e) => updateConfigField('strategyId', e.target.value as RoutingStrategyId)}
              className="w-full min-w-0 truncate rounded border border-white/15 bg-[#161E2B] px-2.5 py-2 text-xs text-[#EDF2F7]"
            >
              {STRATEGY_OPTIONS.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-end gap-1.5 md:col-span-4">
            <button
              type="button"
              onClick={() => {
                setScrubTick(null);
                setIsPlaying((p) => !p);
              }}
              className="btn-press inline-flex min-h-9 items-center gap-1.5 rounded border border-teal-400/50 bg-teal-400/15 px-3 py-1.5 text-xs font-semibold text-teal-200"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
              <span>{isPlaying ? 'Pause' : (displayedSnapshot?.tick ?? 0) > 0 ? 'Resume' : 'Start'}</span>
            </button>
            <button
              type="button"
              onClick={() => setIsPlaying(false)}
              aria-label="Stop playback"
              className="btn-press inline-flex min-h-9 items-center gap-1 rounded border border-white/15 bg-[#161E2B] px-2.5 py-1.5 text-xs text-[#EDF2F7]"
            >
              <Square className="h-3 w-3" aria-hidden="true" />
              <span>Stop</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                workerRef.current?.postMessage({ type: 'step', count: 1 });
              }}
              aria-label="Step forward 1 tick"
              className="btn-press inline-flex min-h-9 items-center gap-1 rounded border border-white/15 bg-[#161E2B] px-2 py-1.5 text-xs text-[#EDF2F7]"
            >
              <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
              <span>+1</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                workerRef.current?.postMessage({ type: 'run_to_end' });
              }}
              aria-label="Run simulation to completion"
              className="btn-press inline-flex min-h-9 items-center gap-1 rounded border border-white/15 bg-[#161E2B] px-2 py-1.5 text-xs text-[#EDF2F7]"
            >
              <FastForward className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Finish</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                historyMapRef.current.clear();
                setMaxRecordedTick(0);
                setScrubTick(null);
                workerRef.current?.postMessage({ type: 'reset' });
              }}
              aria-label="Reset simulation"
              className="btn-press inline-flex min-h-9 items-center gap-1 rounded border border-white/15 bg-[#161E2B] px-2 py-1.5 text-xs text-[#9FB0C3]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <select
              aria-label="Playback speed"
              value={playIntervalMs}
              onChange={(e) => setPlayIntervalMs(Number(e.target.value))}
              className="min-h-9 rounded border border-white/15 bg-[#161E2B] px-2 text-xs font-mono-data text-[#9FB0C3]"
            >
              {SPEED_OPTIONS.map((sp) => (
                <option key={sp.label} value={sp.ms}>{sp.label}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Interactive History Timeline Scrubber */}
        {maxRecordedTick > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-white/10 pt-2.5 text-xs">
            <label htmlFor="sim-time-scrubber" className="font-mono-data text-[11px] text-[#9FB0C3]">
              Timeline Replay:
            </label>
            <input
              id="sim-time-scrubber"
              type="range"
              min={0}
              max={maxRecordedTick}
              value={scrubTick ?? maxRecordedTick}
              onChange={(e) => {
                setIsPlaying(false);
                const t = Number(e.target.value);
                if (historyMapRef.current.has(t)) setScrubTick(t);
                else setScrubTick(maxRecordedTick);
              }}
              className="min-w-40 flex-1 accent-teal-400"
            />
            <span className="font-mono-data text-[11px] text-teal-300">
              t = {displayedSnapshot?.tick ?? 0} / {simConfig.durationTicks}
              {scrubTick !== null && scrubTick < maxRecordedTick ? ' (Replay)' : ''}
            </span>
          </div>
        )}

        {statusMessage && (
          <div role="status" className="mt-3 rounded border border-teal-400/30 bg-teal-400/10 px-3 py-2 text-xs text-teal-200">
            {statusMessage}
          </div>
        )}
      </div>

      {/* Main Split Workbench: Network Canvas + Tabbed Right Inspector */}
      <div className="grid gap-4 xl:grid-cols-12">
        <div className="instrument-panel flex flex-col overflow-hidden xl:col-span-8">
          {/* Canvas Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#161E2B] px-3 py-2">
            <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label="Topology editing tools">
              {[
                { mode: 'inspect' as const, label: 'Inspect / Drag', icon: MousePointer },
                { mode: 'add_node' as const, label: 'Add Node', icon: PlusCircle },
                { mode: 'add_link' as const, label: 'Add Link', icon: Link2 },
                { mode: 'delete' as const, label: 'Delete', icon: Trash2 },
              ].map((t) => {
                const Icon = t.icon;
                const active = editorMode === t.mode;
                return (
                  <button
                    key={t.mode}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setEditorMode(t.mode);
                      setPendingLinkSrc(null);
                    }}
                    className={`inline-flex min-h-8 items-center gap-1.5 rounded border px-2.5 py-1 text-xs ${
                      active
                        ? 'border-teal-400/50 bg-teal-400/15 text-teal-200'
                        : 'border-white/10 bg-[#10161F] text-[#9FB0C3] hover:text-[#EDF2F7]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.label}</span>
                  </button>
                );
              })}

              {editorMode === 'add_node' && (
                <select
                  aria-label="New node role"
                  value={addNodeRole}
                  onChange={(e) => setAddNodeRole(e.target.value as NodeRole)}
                  className="ml-1 min-h-8 rounded border border-white/15 bg-[#10161F] px-2 text-xs text-[#EDF2F7]"
                >
                  <option value="sensor">Sensor</option>
                  <option value="relay">Relay</option>
                  <option value="harvester_sensor">Harvester</option>
                  <option value="sink">Sink</option>
                </select>
              )}
              {editorMode === 'add_link' && (
                <span className="ml-2 text-[11px] text-amber-200">
                  {pendingLinkSrc ? `Select target from ${pendingLinkSrc}…` : 'Click source node'}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setSnapToGrid((s) => !s)}
                aria-pressed={snapToGrid}
                title="Snap node coordinates to 25m grid"
                className={`inline-flex min-h-8 items-center gap-1 rounded border px-2 text-[11px] ${
                  snapToGrid ? 'border-teal-400/40 text-teal-200' : 'border-white/10 text-[#9FB0C3]'
                }`}
              >
                <Grid className="h-3 w-3" aria-hidden="true" />
                <span>Snap</span>
              </button>
              <button
                type="button"
                onClick={() => setShowEnergyHalos((v) => !v)}
                aria-pressed={showEnergyHalos}
                className={`min-h-8 rounded border px-2 text-[11px] ${
                  showEnergyHalos ? 'border-teal-400/40 text-teal-200' : 'border-white/10 text-[#9FB0C3]'
                }`}
              >
                Energy Arcs
              </button>
              <button
                type="button"
                onClick={() => setShowRanges((r) => !r)}
                aria-pressed={showRanges}
                className={`min-h-8 rounded border px-2 text-[11px] ${
                  showRanges ? 'border-teal-400/40 text-teal-200' : 'border-white/10 text-[#9FB0C3]'
                }`}
              >
                RF Rings
              </button>
              <button
                type="button"
                onClick={() => setShowTableInspector((v) => !v)}
                aria-pressed={showTableInspector}
                className="min-h-8 rounded border border-white/10 px-2 text-[11px] text-[#EDF2F7]"
              >
                {showTableInspector ? 'Canvas' : 'Node Table'}
              </button>
              <button
                type="button"
                aria-label="Zoom in topology canvas"
                onClick={() => setZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2)))}
                className="inline-flex h-8 w-8 items-center justify-center rounded border border-white/10 bg-[#10161F]"
              >
                <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Zoom out topology canvas"
                onClick={() => setZoom((z) => Math.max(0.65, +(z - 0.15).toFixed(2)))}
                className="inline-flex h-8 w-8 items-center justify-center rounded border border-white/10 bg-[#10161F]"
              >
                <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Fit topology to screen"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                className="inline-flex h-8 items-center gap-1 rounded border border-white/10 bg-[#10161F] px-2 text-[11px]"
              >
                <Maximize2 className="h-3 w-3" aria-hidden="true" />
                <span>Fit</span>
              </button>
            </div>
          </div>

          {/* Multi-selection Batch Toolbar */}
          {selectedNodeIds.size > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-teal-400/30 bg-teal-400/10 px-3 py-1.5 text-xs">
              <span className="font-mono-data text-teal-200">{selectedNodeIds.size} nodes selected (Shift+Click)</span>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => applyBatchToSelected('boost')}
                  className="rounded border border-teal-400/40 bg-[#10161F] px-2 py-0.5 text-[11px] text-teal-200"
                >
                  +2 J Battery
                </button>
                <button
                  type="button"
                  onClick={() => applyBatchToSelected('toggle_traffic')}
                  className="rounded border border-white/20 bg-[#10161F] px-2 py-0.5 text-[11px] text-[#EDF2F7]"
                >
                  Toggle Traffic
                </button>
                <button
                  type="button"
                  onClick={() => applyBatchToSelected('delete')}
                  className="rounded border border-rose-400/40 bg-rose-500/10 px-2 py-0.5 text-[11px] text-rose-200"
                >
                  Delete Selected
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedNodeIds(new Set())}
                  className="text-[11px] text-[#9FB0C3] underline"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          {/* Live Ticker Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0D121A] px-3 py-2 font-mono-data text-xs">
            <span>
              Tick: <strong className="text-teal-300">{displayedSnapshot?.tick ?? 0}</strong> / {simConfig.durationTicks}
            </span>
            <span>
              On-Time Service:{' '}
              <strong className="text-teal-300">
                {((displayedSnapshot?.metrics.serviceEquivalentOnTimeRatio ?? 0) * 100).toFixed(1)}%
              </strong>
            </span>
            <span>
              Total Energy:{' '}
              <strong className="text-[#EDF2F7]">
                {formatEnergy(displayedSnapshot?.metrics.totalEnergyJ ?? 0)}
              </strong>
            </span>
            <span>
              Mean AoI: <strong className="text-amber-200">{(displayedSnapshot?.metrics.meanAoITicks ?? 0).toFixed(2)}t</strong>
            </span>
            <span>
              Brownouts: <strong className="text-rose-300">{displayedSnapshot?.metrics.brownoutEvents ?? 0}</strong>
            </span>
          </div>

          {showTableInspector ? (
            <div className="max-h-[460px] overflow-auto p-3">
              <table className="w-full border-collapse text-left text-xs font-mono-data">
                <thead>
                  <tr className="border-b border-white/10 text-[#9FB0C3]">
                    <th className="py-2 pr-2">Node</th>
                    <th className="px-2 py-2">Role</th>
                    <th className="px-2 py-2">State</th>
                    <th className="px-2 py-2 text-right">Residual</th>
                    <th className="px-2 py-2 text-right">Queue</th>
                    <th className="px-2 py-2 text-right">SoH</th>
                    <th className="pl-2 py-2 text-right">Coords (m)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {liveNodes.map((n) => (
                    <tr
                      key={n.id}
                      onClick={() => setSelectedNodeIds(new Set([n.id]))}
                      className={`cursor-pointer ${selectedNodeIds.has(n.id) ? 'bg-teal-400/10' : 'hover-row'}`}
                    >
                      <td className="py-1.5 pr-2 font-semibold text-teal-300">{n.label}</td>
                      <td className="px-2 py-1.5 font-sans text-[#9FB0C3]">{n.role}</td>
                      <td className="px-2 py-1.5">{n.state}</td>
                      <td className="px-2 py-1.5 text-right">{formatEnergy(n.residualEnergyJ)}</td>
                      <td className="px-2 py-1.5 text-right">{n.queueLength}/{n.queueCapacity}</td>
                      <td className="px-2 py-1.5 text-right">{(n.batterySoh * 100).toFixed(1)}%</td>
                      <td className="pl-2 py-1.5 text-right">({n.x}, {n.y})</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="relative bg-[#090D12]">
              <svg
                ref={svgRef}
                viewBox={`0 0 ${editableTopo.areaWidthM} ${editableTopo.areaHeightM}`}
                className="w-full h-auto select-none touch-none"
                role="img"
                aria-label={`Interactive WSN topology canvas for ${editableTopo.name}`}
                onClick={handleCanvasClick}
                onContextMenu={(e) => e.preventDefault()}
                onPointerDown={(e) => {
                  if (editorMode === 'inspect' && !(e.target as Element).closest('[data-node-id], [data-link-id]')) {
                    panDragRef.current = { startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y };
                  }
                }}
                onPointerMove={(e) => {
                  if (dragNodeRef.current) {
                    const pt = toCanvasCoords(e.clientX, e.clientY);
                    const id = dragNodeRef.current.id;
                    setEditableTopo((prev) => ({
                      ...prev,
                      nodes: prev.nodes.map((n) => (n.id === id ? { ...n, x: pt.x, y: pt.y } : n)),
                      links: prev.links.map((l) => {
                        if (l.source === id || l.target === id) {
                          const s = l.source === id ? pt : prev.nodes.find((n) => n.id === l.source)!;
                          const t = l.target === id ? pt : prev.nodes.find((n) => n.id === l.target)!;
                          return { ...l, distanceM: Math.round(Math.hypot(s.x - t.x, s.y - t.y) * 10) / 10 };
                        }
                        return l;
                      }),
                    }));
                  } else if (panDragRef.current) {
                    setPan({
                      x: panDragRef.current.origX + (e.clientX - panDragRef.current.startX) * 0.5,
                      y: panDragRef.current.origY + (e.clientY - panDragRef.current.startY) * 0.5,
                    });
                  }
                }}
                onPointerUp={() => {
                  if (dragNodeRef.current) {
                    dragNodeRef.current = null;
                    reinitWorker(editableTopo, simConfig);
                  }
                  panDragRef.current = null;
                }}
              >
                <defs>
                  <pattern id="wsn-grid" width="25" height="25" patternUnits="userSpaceOnUse">
                    <path
                      d="M 25 0 L 0 0 0 25"
                      fill="none"
                      stroke={prefs.highContrastGrid ? 'rgba(216,226,240,0.14)' : 'rgba(216,226,240,0.05)'}
                      strokeWidth="0.7"
                    />
                  </pattern>
                </defs>

                <g
                  transform={`translate(${pan.x + (editableTopo.areaWidthM * (1 - zoom)) / 2}, ${
                    pan.y + (editableTopo.areaHeightM * (1 - zoom)) / 2
                  }) scale(${zoom})`}
                >
                  <rect width={editableTopo.areaWidthM} height={editableTopo.areaHeightM} fill="url(#wsn-grid)" />

                  {/* Correlated Failure / Shading Zones */}
                  {editableTopo.correlationZones.map((zone) => (
                    <g key={zone.id}>
                      <circle
                        cx={zone.x}
                        cy={zone.y}
                        r={zone.radius}
                        fill="rgba(248, 113, 113, 0.055)"
                        stroke="rgba(251, 191, 36, 0.42)"
                        strokeDasharray="4 4"
                        strokeWidth={1.1}
                      />
                      <text
                        x={zone.x}
                        y={Math.max(12, zone.y - zone.radius + 12)}
                        textAnchor="middle"
                        fill="#FBBF24"
                        opacity={0.88}
                        fontSize={7.5}
                        fontFamily="var(--font-mono)"
                      >
                        {zone.label}
                      </text>
                    </g>
                  ))}

                  {/* Links */}
                  {liveLinks.map((link) => {
                    const s = nodeById.get(link.source);
                    const t = nodeById.get(link.target);
                    if (!s || !t) return null;
                    const isSelected = selectedLinkId === link.id;
                    const dimmedByRouteFocus = highlightedLinkIds !== null && !highlightedLinkIds.has(link.id);
                    const stroke = link.failed
                      ? '#F87171'
                      : link.activeRole === 'primary'
                        ? '#2DD4BF'
                        : link.activeRole === 'backup'
                          ? '#FBBF24'
                          : 'rgba(159, 176, 195, 0.28)';
                    const dash = link.failed ? '2 3' : link.activeRole === 'backup' ? '5 3' : undefined;
                    const width =
                      isSelected
                        ? 3
                        : link.activeRole === 'primary'
                          ? 2.2
                          : link.activeRole === 'backup'
                            ? 1.7
                            : 1.1;

                    return (
                      <g key={link.id} data-link-id={link.id} opacity={dimmedByRouteFocus ? 0.22 : 1}>
                        <line
                          x1={s.x}
                          y1={s.y}
                          x2={t.x}
                          y2={t.y}
                          stroke={stroke}
                          strokeWidth={width}
                          strokeDasharray={dash}
                        />
                        {link.failed && (
                          <text
                            x={(s.x + t.x) / 2}
                            y={(s.y + t.y) / 2 + 3}
                            textAnchor="middle"
                            fill="#F87171"
                            fontSize={10}
                            fontWeight={700}
                          >
                            ×
                          </text>
                        )}
                        <line
                          x1={s.x}
                          y1={s.y}
                          x2={t.x}
                          y2={t.y}
                          stroke="transparent"
                          strokeWidth={11}
                          className="cursor-pointer"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            handleLinkClick(link);
                          }}
                        />
                      </g>
                    );
                  })}

                  {/* Active Hop Packet Traces driven directly by Engine */}
                  {(displayedSnapshot?.activePackets ?? []).map((pkt) => {
                    const from = nodeById.get(pkt.fromNodeId);
                    const to = nodeById.get(pkt.toNodeId);
                    if (!from || !to) return null;
                    const mx = from.x + (to.x - from.x) * 0.62;
                    const my = from.y + (to.y - from.y) * 0.62;
                    const fill =
                      pkt.pathType === 'primary'
                        ? '#2DD4BF'
                        : pkt.pathType === 'backup'
                          ? '#FBBF24'
                          : '#60A5FA';
                    return (
                      <circle key={pkt.id} cx={mx} cy={my} r={3.2} fill={fill} stroke="#090D12" strokeWidth={0.8} />
                    );
                  })}

                  {/* Nodes */}
                  {liveNodes.map((node) => {
                    const isSelected = selectedNodeIds.has(node.id) || pendingLinkSrc === node.id;
                    const energyRatio = Math.max(0, Math.min(1, node.residualEnergyJ / Math.max(0.01, node.storageCapacityJ)));
                    const isLow = node.role !== 'sink' && energyRatio < 0.28 && node.state === 'active';
                    const isDown = node.state === 'depleted' || node.state === 'brownout';
                    const congested = node.queueLength / Math.max(1, node.queueCapacity) > 0.7;

                    const fill =
                      node.role === 'sink'
                        ? '#0D9488'
                        : node.state === 'depleted'
                          ? '#451A1A'
                          : node.state === 'brownout' || node.state === 'recovering'
                            ? '#78350F'
                            : node.role === 'harvester_sensor'
                              ? '#065F46'
                              : '#161E2B';

                    const stroke = isSelected
                      ? '#FFFFFF'
                      : isDown
                        ? '#F87171'
                        : isLow || congested
                          ? '#FBBF24'
                          : node.role === 'harvester_sensor'
                            ? '#34D399'
                            : '#2DD4BF';

                    // Circular battery halo arc (radius 15)
                    const circ = 2 * Math.PI * 15;
                    const arcLen = circ * energyRatio;

                    return (
                      <g
                        key={node.id}
                        data-node-id={node.id}
                        transform={`translate(${node.x}, ${node.y})`}
                        className="cursor-pointer"
                        tabIndex={0}
                        role="button"
                        aria-label={`${node.label} (${node.role}), state ${node.state}, residual ${node.residualEnergyJ.toFixed(2)} Joules`}
                        onMouseEnter={() => setHoveredNodeId(node.id)}
                        onMouseLeave={() => setHoveredNodeId(null)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setSelectedNodeIds(new Set([node.id]));
                          setContextMenuNodeId(node.id);
                        }}
                        onPointerDown={(e) => {
                          if (editorMode === 'inspect' && e.button === 0) {
                            e.stopPropagation();
                            dragNodeRef.current = { id: node.id, startX: e.clientX, startY: e.clientY };
                          }
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleNodeClick(node, e.shiftKey);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleNodeClick(node, e.shiftKey);
                          }
                        }}
                      >
                        {showRanges && (
                          <circle r={node.txRange} fill="none" stroke="rgba(45, 212, 191, 0.14)" strokeDasharray="3 3" />
                        )}

                        {showEnergyHalos && node.role !== 'sink' && (
                          <>
                            <circle r={15} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={2} />
                            <circle
                              r={15}
                              fill="none"
                              stroke={isDown ? '#F87171' : isLow ? '#FBBF24' : '#34D399'}
                              strokeWidth={2}
                              strokeDasharray={`${arcLen} ${circ}`}
                              transform="rotate(-90)"
                            />
                          </>
                        )}

                        {node.role === 'sink' ? (
                          <polygon
                            points="0,-15 13,-7.5 13,7.5 0,15 -13,7.5 -13,-7.5"
                            fill={fill}
                            stroke={stroke}
                            strokeWidth={2}
                          />
                        ) : node.role === 'harvester_sensor' ? (
                          <polygon
                            points="0,-11 11,0 0,11 -11,0"
                            fill={fill}
                            stroke={stroke}
                            strokeWidth={isSelected ? 2.2 : 1.5}
                          />
                        ) : node.role === 'relay' ? (
                          <rect
                            x={-9.5}
                            y={-9.5}
                            width={19}
                            height={19}
                            rx={3}
                            fill={fill}
                            stroke={stroke}
                            strokeWidth={isSelected ? 2.2 : 1.5}
                          />
                        ) : (
                          <circle r={9.5} fill={fill} stroke={stroke} strokeWidth={isSelected ? 2.2 : 1.5} />
                        )}

                        {node.compromised && (
                          <text x={11} y={-8} fill="#F87171" fontSize={10} fontWeight={700}>
                            !
                          </text>
                        )}

                        {node.queueLength > 0 && (
                          <g transform="translate(9, -12)">
                            <rect x={0} y={0} width={14} height={11} rx={2} fill={congested ? '#DC2626' : '#1E293B'} />
                            <text x={7} y={8} textAnchor="middle" fill="#EDF2F7" fontSize={7.5} fontFamily="var(--font-mono)">
                              {node.queueLength}
                            </text>
                          </g>
                        )}

                        <text y={23} textAnchor="middle" fill="#EDF2F7" fontSize={8.5} fontFamily="var(--font-mono)">
                          {node.label}
                        </text>
                      </g>
                    );
                  })}
                </g>
              </svg>

              {/* Floating Context Menu on Right-Click */}
              {contextNode && (
                <div
                  role="menu"
                  aria-label={`Context actions for ${contextNode.label}`}
                  className="absolute top-3 right-3 z-20 w-52 rounded border border-white/20 bg-[#10161F] p-1.5 text-xs shadow-lg"
                >
                  <div className="border-b border-white/10 px-2 py-1 font-mono-data text-[11px] text-teal-300">
                    Node {contextNode.label} Actions
                  </div>
                  {contextNode.role !== 'sink' && (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => promoteNodeToSink(contextNode.id)}
                        className="block w-full rounded px-2 py-1.5 text-left hover:bg-white/10"
                      >
                        Promote to Primary Sink
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          updateNodeById(contextNode.id, { isTrafficSource: !contextNode.isTrafficSource });
                          setContextMenuNodeId(null);
                        }}
                        className="block w-full rounded px-2 py-1.5 text-left hover:bg-white/10"
                      >
                        {contextNode.isTrafficSource ? 'Disable Traffic Source' : 'Enable Traffic Source'}
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          updateNodeById(contextNode.id, { compromised: !contextNode.compromised });
                          setContextMenuNodeId(null);
                        }}
                        className="block w-full rounded px-2 py-1.5 text-left text-rose-200 hover:bg-rose-500/15"
                      >
                        {contextNode.compromised ? 'Clear Rogue Flag' : 'Flag Rogue Selective Drop'}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setEditorMode('add_link');
                      setPendingLinkSrc(contextNode.id);
                      setContextMenuNodeId(null);
                    }}
                    className="block w-full rounded px-2 py-1.5 text-left hover:bg-white/10"
                  >
                    Connect Link From Here…
                  </button>
                  <button
                    type="button"
                    onClick={() => setContextMenuNodeId(null)}
                    className="mt-1 block w-full border-t border-white/10 px-2 py-1 text-left text-[#74879E] hover:text-[#EDF2F7]"
                  >
                    Close Menu
                  </button>
                </div>
              )}

              {/* Compact Visual Legend */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#10161F] px-3 py-2 text-[11px] text-[#9FB0C3]">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rotate-45 border border-emerald-400 bg-emerald-900" /> Harvester</span>
                  <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-xs border border-teal-400 bg-[#161E2B]" /> Relay</span>
                  <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full border border-teal-400 bg-[#161E2B]" /> Sensor</span>
                  <span className="inline-flex items-center gap-1.5"><span className="inline-block h-0.5 w-4 bg-[#2DD4BF]" /> Primary</span>
                  <span className="inline-flex items-center gap-1.5"><span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-[#FBBF24]" /> Backup</span>
                  <span className="inline-flex items-center gap-1.5"><span className="inline-block h-0.5 w-4 border-t-2 border-dotted border-[#F87171]" /> Failed</span>
                </div>
                <span className="hidden text-[#74879E] sm:inline">Right-click node for menu · Shift+Click for multi-select</span>
              </div>
            </div>
          )}
        </div>

        {/* Right Docked Inspector Workbench */}
        <div className="instrument-panel flex flex-col overflow-hidden xl:col-span-4">
          <div className="grid grid-cols-4 border-b border-white/10 bg-[#161E2B] text-[11px] font-medium" role="tablist">
            {[
              { id: 'params' as const, label: 'Sim Config' },
              { id: 'inspector' as const, label: 'Node/Link' },
              { id: 'energy' as const, label: 'Node E' },
              { id: 'events' as const, label: `Events (${displayedSnapshot?.recentEvents.length ?? 0})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={dockTab === tab.id}
                onClick={() => setDockTab(tab.id)}
                className={`min-h-10 border-b-2 px-2 py-2 text-center transition-colors ${
                  dockTab === tab.id
                    ? 'border-teal-400 bg-[#10161F] text-teal-200'
                    : 'border-transparent text-[#9FB0C3] hover:text-[#EDF2F7]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-4 text-xs">
            {dockTab === 'inspector' && (
              selectedNode ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between border-b border-white/10 pb-2">
                    <span className="font-mono-data text-sm font-semibold text-teal-300">{selectedNode.label}</span>
                    <span className="font-mono-data text-[11px] text-[#9FB0C3]">{selectedNode.state.toUpperCase()}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-[#9FB0C3]">Role</label>
                      <select
                        value={selectedNode.role}
                        disabled={selectedNode.role === 'sink'}
                        onChange={(e) => updateNodeById(selectedNode.id, { role: e.target.value as NodeRole })}
                        className="mt-0.5 w-full rounded border border-white/15 bg-[#161E2B] px-2 py-1.5"
                      >
                        <option value="sensor">Sensor</option>
                        <option value="relay">Relay</option>
                        <option value="harvester_sensor">Harvester</option>
                        <option value="sink">Sink</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#9FB0C3]">Initial Energy (J)</label>
                      <input
                        type="number"
                        step="0.2"
                        min="0.2"
                        max="500"
                        value={selectedNode.initialEnergyJ}
                        onChange={(e) =>
                          updateNodeById(selectedNode.id, {
                            initialEnergyJ: Number(e.target.value),
                            residualEnergyJ: Number(e.target.value),
                          })
                        }
                        className="mt-0.5 w-full rounded border border-white/15 bg-[#161E2B] px-2 py-1.5 font-mono-data"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#9FB0C3]">Harvest Rate (mW)</label>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="100"
                        value={selectedNode.harvestRateMw}
                        onChange={(e) => updateNodeById(selectedNode.id, { harvestRateMw: Number(e.target.value) })}
                        className="mt-0.5 w-full rounded border border-white/15 bg-[#161E2B] px-2 py-1.5 font-mono-data"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#9FB0C3]">TX Range (m)</label>
                      <input
                        type="number"
                        step="5"
                        min="40"
                        max="400"
                        value={selectedNode.txRange}
                        onChange={(e) => updateNodeById(selectedNode.id, { txRange: Number(e.target.value) })}
                        className="mt-0.5 w-full rounded border border-white/15 bg-[#161E2B] px-2 py-1.5 font-mono-data"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#9FB0C3]">Queue Capacity</label>
                      <input
                        type="number"
                        min="2"
                        max="120"
                        value={selectedNode.queueCapacity}
                        onChange={(e) => updateNodeById(selectedNode.id, { queueCapacity: Number(e.target.value) })}
                        className="mt-0.5 w-full rounded border border-white/15 bg-[#161E2B] px-2 py-1.5 font-mono-data"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#9FB0C3]">Traffic Rate / Tick</label>
                      <input
                        type="number"
                        step="0.05"
                        min="0"
                        max="3"
                        value={selectedNode.trafficRatePerTick}
                        onChange={(e) => updateNodeById(selectedNode.id, { trafficRatePerTick: Number(e.target.value) })}
                        className="mt-0.5 w-full rounded border border-white/15 bg-[#161E2B] px-2 py-1.5 font-mono-data"
                      />
                    </div>
                  </div>

                  {/* Single-pointer / keyboard position alternative */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-white/10 bg-[#161E2B] px-2.5 py-2">
                    <span className="font-mono-data text-[11px] text-[#9FB0C3]">
                      Pos: ({selectedNode.x}, {selectedNode.y}) m
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Move node left 12m"
                        onClick={() => updateNodeById(selectedNode.id, { x: Math.max(20, selectedNode.x - 12) })}
                        className="rounded border border-white/15 p-1 hover:bg-white/10"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label="Move node up 12m"
                        onClick={() => updateNodeById(selectedNode.id, { y: Math.max(20, selectedNode.y - 12) })}
                        className="rounded border border-white/15 p-1 hover:bg-white/10"
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label="Move node down 12m"
                        onClick={() => updateNodeById(selectedNode.id, { y: Math.min(editableTopo.areaHeightM - 20, selectedNode.y + 12) })}
                        className="rounded border border-white/15 p-1 hover:bg-white/10"
                      >
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label="Move node right 12m"
                        onClick={() => updateNodeById(selectedNode.id, { x: Math.min(editableTopo.areaWidthM - 20, selectedNode.x + 12) })}
                        className="rounded border border-white/15 p-1 hover:bg-white/10"
                      >
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={selectedNode.isTrafficSource}
                        onChange={(e) => updateNodeById(selectedNode.id, { isTrafficSource: e.target.checked })}
                        className="accent-teal-400"
                      />
                      <span>Traffic Source</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-rose-200">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedNode.compromised)}
                        onChange={(e) => updateNodeById(selectedNode.id, { compromised: e.target.checked })}
                        className="accent-rose-400"
                      />
                      <span>Rogue Selective Drop</span>
                    </label>
                  </div>

                  <div className="rounded border border-white/10 bg-[#090D12] p-2.5 font-mono-data text-[11px] text-[#9FB0C3]">
                    <div>Residual: {formatEnergy(selectedNode.residualEnergyJ)} / {formatEnergy(selectedNode.storageCapacityJ)}</div>
                    <div>SoH: {(selectedNode.batterySoh * 100).toFixed(1)}% · Trust: {selectedNode.trustScore.toFixed(2)}</div>
                    <div>Forwarded: {selectedNode.packetsForwarded} · Dropped: {selectedNode.packetsDropped}</div>
                  </div>
                </div>
              ) : selectedLink ? (
                <div className="space-y-3">
                  <div className="font-mono-data text-sm font-semibold text-teal-300">{selectedLink.id}</div>
                  <div className="font-mono-data text-[#9FB0C3]">
                    Distance: {selectedLink.distanceM} m · Current PRR: {(selectedLink.currentReliability * 100).toFixed(1)}%
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#9FB0C3]">
                      Baseline Link Reliability ({(selectedLink.baseReliability * 100).toFixed(0)}%)
                    </label>
                    <input
                      type="range"
                      min="0.2"
                      max="0.99"
                      step="0.01"
                      value={selectedLink.baseReliability}
                      onChange={(e) =>
                        updateSelectedLink({
                          baseReliability: Number(e.target.value),
                          currentReliability: Number(e.target.value),
                        })
                      }
                      className="mt-1 w-full accent-teal-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#9FB0C3]">Bandwidth Capacity (pkts/tick)</label>
                    <input
                      type="number"
                      min="1"
                      max="40"
                      value={selectedLink.bandwidthCapacity}
                      onChange={(e) => updateSelectedLink({ bandwidthCapacity: Number(e.target.value) })}
                      className="mt-0.5 w-full rounded border border-white/15 bg-[#161E2B] px-2 py-1.5 font-mono-data"
                    />
                  </div>
                </div>
              ) : (
                <p className="py-8 text-center text-[#9FB0C3]">
                  Select any node or link in the canvas to inspect or modify its hardware, energy, and RF parameters.
                </p>
              )
            )}

            {dockTab === 'params' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="cfg-seed" className="block text-[11px] text-[#9FB0C3]">Random Seed</label>
                    <input
                      id="cfg-seed"
                      type="number"
                      min="1"
                      max="99999"
                      value={simConfig.seed}
                      onChange={(e) => updateConfigField('seed', Number(e.target.value))}
                      className="mt-0.5 w-full rounded border border-white/15 bg-[#161E2B] px-2 py-1.5 font-mono-data"
                    />
                  </div>
                  <div>
                    <label htmlFor="cfg-load" className="block text-[11px] text-[#9FB0C3]">Load Multiplier</label>
                    <input
                      id="cfg-load"
                      type="number"
                      step="0.05"
                      min="0.2"
                      max="4.0"
                      value={simConfig.offeredLoadMultiplier}
                      onChange={(e) => updateConfigField('offeredLoadMultiplier', Number(e.target.value))}
                      className="mt-0.5 w-full rounded border border-white/15 bg-[#161E2B] px-2 py-1.5 font-mono-data"
                    />
                  </div>
                  <div>
                    <label htmlFor="cfg-probe" className="block text-[11px] text-[#9FB0C3]">Probe Interval (t)</label>
                    <input
                      id="cfg-probe"
                      type="number"
                      min="1"
                      max="50"
                      value={simConfig.telemetryProbeInterval}
                      onChange={(e) => updateConfigField('telemetryProbeInterval', Number(e.target.value))}
                      className="mt-0.5 w-full rounded border border-white/15 bg-[#161E2B] px-2 py-1.5 font-mono-data"
                    />
                  </div>
                  <div>
                    <label htmlFor="cfg-copies" className="block text-[11px] text-[#9FB0C3]">Multipath Copies</label>
                    <input
                      id="cfg-copies"
                      type="number"
                      min="1"
                      max="4"
                      value={simConfig.multipathCopies}
                      onChange={(e) => updateConfigField('multipathCopies', Number(e.target.value))}
                      className="mt-0.5 w-full rounded border border-white/15 bg-[#161E2B] px-2 py-1.5 font-mono-data"
                    />
                  </div>
                  <div>
                    <label htmlFor="cfg-corr" className="block text-[11px] text-[#9FB0C3]">Fault Correlation</label>
                    <input
                      id="cfg-corr"
                      type="number"
                      step="0.05"
                      min="0"
                      max="1"
                      value={simConfig.correlatedFailureSeverity}
                      onChange={(e) => updateConfigField('correlatedFailureSeverity', Number(e.target.value))}
                      className="mt-0.5 w-full rounded border border-white/15 bg-[#161E2B] px-2 py-1.5 font-mono-data"
                    />
                  </div>
                  <div>
                    <label htmlFor="cfg-lifetime" className="block text-[11px] text-[#9FB0C3]">Lifetime Metric</label>
                    <select
                      id="cfg-lifetime"
                      value={simConfig.lifetimeDefinition}
                      onChange={(e) => updateConfigField('lifetimeDefinition', e.target.value as LifetimeDefinition)}
                      className="mt-0.5 w-full rounded border border-white/15 bg-[#161E2B] px-2 py-1.5"
                    >
                      <option value="first_node_death">First-Node Death</option>
                      <option value="critical_node_death">Critical-Node Death</option>
                      <option value="network_partition">Network Partition</option>
                      <option value="service_reliability_failure">Service Failure</option>
                    </select>
                  </div>
                </div>

                <div className="border-t border-white/10 pt-3">
                  <div className="font-semibold text-[#EDF2F7]">Save Topology Configuration</div>
                  <div className="mt-2 flex gap-2">
                    <input
                      type="text"
                      value={saveTopoName}
                      onChange={(e) => setSaveTopoName(e.target.value)}
                      placeholder="Custom topology name…"
                      aria-label="Custom topology name"
                      className="min-w-0 flex-1 rounded border border-white/15 bg-[#161E2B] px-2.5 py-1.5 text-xs text-[#EDF2F7]"
                    />
                    <button
                      type="button"
                      onClick={handleSaveTopologyToDb}
                      className="btn-press rounded border border-teal-400/40 bg-teal-400/15 px-3 py-1.5 font-medium text-teal-200"
                    >
                      Save Mesh
                    </button>
                  </div>
                </div>
              </div>
            )}

            {dockTab === 'energy' && (
              <div className="space-y-2">
                <div className="text-[11px] text-[#9FB0C3]">Per-node residual energy ratio &amp; queue occupancy:</div>
                {liveNodes
                  .filter((n) => n.role !== 'sink')
                  .map((n) => {
                    const frac = Math.max(0, Math.min(1, n.residualEnergyJ / Math.max(0.01, n.storageCapacityJ)));
                    return (
                      <div key={n.id} className="space-y-0.5">
                        <div className="flex justify-between font-mono-data text-[11px]">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedNodeIds(new Set([n.id]));
                              setDockTab('inspector');
                            }}
                            className="text-teal-300 hover:underline"
                          >
                            {n.label} ({n.state})
                          </button>
                          <span className="text-[#9FB0C3]">
                            {formatEnergy(n.residualEnergyJ)} · Q={n.queueLength}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded bg-[#090D12]">
                          <div
                            className="h-full"
                            style={{
                              width: `${frac * 100}%`,
                              backgroundColor: frac < 0.25 ? '#F87171' : frac < 0.5 ? '#FBBF24' : '#34D399',
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}

            {dockTab === 'events' && (
              <ul className="space-y-1.5 text-[11px]">
                {(displayedSnapshot?.recentEvents ?? []).length === 0 ? (
                  <li className="py-6 text-center text-[#74879E]">
                    No fault, brownout, or shift events recorded yet.
                  </li>
                ) : (
                  displayedSnapshot!.recentEvents.map((ev, idx) => (
                    <li
                      key={`${ev.tick}-${idx}`}
                      className={`rounded border px-2.5 py-1.5 ${
                        ev.severity === 'failure'
                          ? 'border-rose-400/35 bg-rose-500/10 text-rose-200'
                          : ev.severity === 'warning'
                            ? 'border-amber-400/35 bg-amber-500/10 text-amber-200'
                            : 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200'
                      }`}
                    >
                      <span className="font-mono-data font-semibold">[t={ev.tick}]</span> {ev.message}
                    </li>
                  ))
                )}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Synchronized Scientific Telemetry Charts */}
      {displayedSnapshot && (
        <div className="grid gap-4 lg:grid-cols-2">
          <MultiLineTelemetryChart
            title="Service-Equivalent On-Time Ratio vs Raw Packet Delivery"
            subtitle="Crosshair synchronized with AoI & Queue chart (G05)"
            xValues={displayedSnapshot.telemetryHistory.map((p) => p.tick)}
            yUnit="ratio"
            yDomain={[0, 1.05]}
            eventTickMarker={simConfig.distributionShiftTick}
            syncedTick={syncedChartTick}
            onHoverTick={setSyncedChartTick}
            series={[
              {
                id: 'service',
                label: 'Service On-Time Ratio',
                color: '#2DD4BF',
                values: displayedSnapshot.telemetryHistory.map((p) => p.uniqueOnTimeRatio),
              },
              {
                id: 'pdr',
                label: 'Generated PDR',
                color: '#60A5FA',
                dash: '4 3',
                values: displayedSnapshot.telemetryHistory.map((p) => p.pdrCumulative),
              },
            ]}
          />

          <MultiLineTelemetryChart
            title="Mean Age of Information (AoI) &amp; Queue Pressure"
            subtitle="Freshness degradation & relay buffer occupancy (G03, G05)"
            xValues={displayedSnapshot.telemetryHistory.map((p) => p.tick)}
            yUnit="ticks / ratio"
            eventTickMarker={simConfig.distributionShiftTick}
            syncedTick={syncedChartTick}
            onHoverTick={setSyncedChartTick}
            series={[
              {
                id: 'aoi',
                label: 'Mean AoI (ticks)',
                color: '#FBBF24',
                values: displayedSnapshot.telemetryHistory.map((p) => p.meanAoITicks),
              },
              {
                id: 'queue',
                label: 'Mean Queue Occupancy (×10)',
                color: '#F87171',
                dash: '5 3',
                values: displayedSnapshot.telemetryHistory.map((p) => p.meanQueueOccupancy * 10),
              },
            ]}
          />

          <div className="lg:col-span-2">
            <EnergyBreakdownBarChart
              title={`Full-Cost Energy Decomposition — ${simConfig.strategyId}`}
              rows={[
                {
                  label: simConfig.strategyId,
                  breakdown: displayedSnapshot.metrics.energyBreakdown,
                  totalJ: displayedSnapshot.metrics.totalEnergyJ,
                },
              ]}
            />
          </div>
        </div>
      )}
    </div>
  );
}
