import { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import type { GapGraphData } from '../api/client';
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  Minimize2,
  ListTree,
  Crosshair,
  RotateCcw,
} from 'lucide-react';

interface SimNode extends d3.SimulationNodeDatum {
  id: string;
  kind: 'program' | 'gap';
  label: string;
  title: string;
  group: string;
  confidence?: string;
}

interface SimEdge extends d3.SimulationLinkDatum<SimNode> {
  type: string;
  justification: string;
}

const EDGE_META: Record<string, { label: string; color: string; dash: string }> = {
  program_membership: { label: 'Program Membership', color: '#14B8A6', dash: '' },
  enables: { label: 'Enables', color: '#10B981', dash: '' },
  coupled_tradeoff: { label: 'Coupled Trade-Off', color: '#F59E0B', dash: '5 3' },
  shared_eval_boundary: { label: 'Shared Eval Boundary', color: '#38BDF8', dash: '2 3' },
  mitigates: { label: 'Mitigates', color: '#F43F5E', dash: '7 3' },
};

export function GapRelationshipGraph({
  data,
  selectedGapId,
  onSelectGap,
  onSelectProgram,
}: {
  data: GapGraphData;
  selectedGapId: string | null;
  onSelectGap: (gapId: string) => void;
  onSelectProgram?: (progId: string) => void;
}) {
  const [activeTypes, setActiveTypes] = useState<Set<string>>(
    () => new Set(Object.keys(EDGE_META)),
  );
  const [selectedEdge, setSelectedEdge] = useState<{
    source: string;
    target: string;
    type: string;
    justification: string;
  } | null>(null);
  const [listMode, setListMode] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [isolateOneHop, setIsolateOneHop] = useState(false);
  const [focusedId, setFocusedId] = useState<string | null>(selectedGapId);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [zoomLevel, setZoomLevel] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const width = 760;
  const height = expanded ? 560 : 440;

  useEffect(() => {
    if (selectedGapId) setFocusedId(selectedGapId);
  }, [selectedGapId]);

  const { positionedNodes, positionedEdges, degreeMap } = useMemo(() => {
    const nodes: SimNode[] = data.nodes.map((n, idx) => {
      if (n.kind === 'program') {
        const pIdx = ['PROG-A', 'PROG-B', 'PROG-C', 'PROG-D'].indexOf(n.id);
        const angle = (pIdx / 4) * Math.PI * 2 - Math.PI / 4;
        return {
          ...n,
          x: width / 2 + Math.cos(angle) * 205,
          y: height / 2 + Math.sin(angle) * (height * 0.34),
          fx: width / 2 + Math.cos(angle) * 205,
          fy: height / 2 + Math.sin(angle) * (height * 0.34),
        };
      }
      const angle = (idx / Math.max(1, data.nodes.length)) * Math.PI * 2;
      return {
        ...n,
        x: width / 2 + Math.cos(angle) * 115,
        y: height / 2 + Math.sin(angle) * 90,
      };
    });

    const edges: SimEdge[] = data.edges.map((e) => ({
      source: e.source,
      target: e.target,
      type: e.type,
      justification: e.justification,
    }));

    const sim = d3
      .forceSimulation<SimNode>(nodes)
      .force(
        'link',
        d3
          .forceLink<SimNode, SimEdge>(edges)
          .id((d) => d.id)
          .distance((e) => (e.type === 'program_membership' ? 94 : 122))
          .strength(0.55),
      )
      .force('charge', d3.forceManyBody().strength(-270))
      .force('center', d3.forceCenter(width / 2, height / 2))
      .force('collide', d3.forceCollide<SimNode>().radius((d) => (d.kind === 'program' ? 38 : 26)))
      .stop();

    for (let i = 0; i < 180; i++) sim.tick();

    const deg = new Map<string, number>();
    for (const n of nodes) {
      n.x = Math.max(44, Math.min(width - 44, n.x ?? width / 2));
      n.y = Math.max(36, Math.min(height - 36, n.y ?? height / 2));
      deg.set(n.id, 0);
    }
    for (const e of edges) {
      const s = typeof e.source === 'object' ? e.source.id : String(e.source);
      const t = typeof e.target === 'object' ? e.target.id : String(e.target);
      deg.set(s, (deg.get(s) ?? 0) + 1);
      deg.set(t, (deg.get(t) ?? 0) + 1);
    }

    return { positionedNodes: nodes, positionedEdges: edges, degreeMap: deg };
  }, [data, height]);

  const activeAnchorId = hoveredId ?? focusedId ?? selectedGapId;

  const visibleEdges = useMemo(() => {
    const typeFiltered = positionedEdges.filter((e) => activeTypes.has(e.type));
    if (isolateOneHop && activeAnchorId) {
      return typeFiltered.filter((e) => {
        const s = typeof e.source === 'object' ? e.source.id : String(e.source);
        const t = typeof e.target === 'object' ? e.target.id : String(e.target);
        return s === activeAnchorId || t === activeAnchorId;
      });
    }
    return typeFiltered;
  }, [positionedEdges, activeTypes, isolateOneHop, activeAnchorId]);

  const oneHopNeighbors = useMemo(() => {
    const set = new Set<string>();
    if (!activeAnchorId) return set;
    set.add(activeAnchorId);
    for (const e of positionedEdges) {
      if (!activeTypes.has(e.type)) continue;
      const s = typeof e.source === 'object' ? e.source.id : String(e.source);
      const t = typeof e.target === 'object' ? e.target.id : String(e.target);
      if (s === activeAnchorId) set.add(t);
      if (t === activeAnchorId) set.add(s);
    }
    return set;
  }, [activeAnchorId, positionedEdges, activeTypes]);

  const matchedSearchNodes = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return new Set<string>();
    return new Set(
      positionedNodes
        .filter((n) => n.id.toLowerCase().includes(q) || n.title.toLowerCase().includes(q) || n.label.toLowerCase().includes(q))
        .map((n) => n.id),
    );
  }, [positionedNodes, searchTerm]);

  const hoveredNode = useMemo(
    () => positionedNodes.find((n) => n.id === hoveredId) ?? null,
    [positionedNodes, hoveredId],
  );

  const toggleType = (type: string) => {
    setActiveTypes((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  };

  const centerOnNode = (nodeId: string) => {
    setFocusedId(nodeId);
    const node = positionedNodes.find((n) => n.id === nodeId);
    if (node && node.x !== undefined && node.y !== undefined) {
      const targetZoom = 1.25;
      setZoomLevel(targetZoom);
      setPan({
        x: (width / 2 - node.x) * targetZoom,
        y: (height / 2 - node.y) * targetZoom,
      });
    }
    if (nodeId.startsWith('G')) onSelectGap(nodeId);
    else if (nodeId.startsWith('PROG-') && onSelectProgram) onSelectProgram(nodeId);
  };

  useEffect(() => {
    setSelectedEdge(null);
  }, [selectedGapId]);

  const tableRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return visibleEdges.filter((e) => {
      if (!q) return true;
      const s = typeof e.source === 'object' ? e.source.id : String(e.source);
      const t = typeof e.target === 'object' ? e.target.id : String(e.target);
      return s.toLowerCase().includes(q) || t.toLowerCase().includes(q) || e.justification.toLowerCase().includes(q);
    });
  }, [visibleEdges, searchTerm]);

  return (
    <div className="instrument-panel p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#1E2936] pb-3">
        <div>
          <h3 className="text-sm font-semibold text-[#F1F5F9]">
            Research Gap &amp; Program Relationship Graph
          </h3>
          <p className="text-xs text-[#94A3B8]">
            Verified causal/evaluation linkages connecting G01–G13 and Programs A–D. Hover to highlight 1-hop neighbors; click edges for rationale.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label="Focus graph node"
            value={focusedId ?? ''}
            onChange={(e) => {
              if (e.target.value) centerOnNode(e.target.value);
              else {
                setFocusedId(null);
                setZoomLevel(1);
                setPan({ x: 0, y: 0 });
              }
            }}
            className="h-8 rounded border border-[#2C3A4E] bg-[#0B1017] px-2 font-mono-data text-[11px] text-[#F1F5F9]"
          >
            <option value="">Focus node...</option>
            {positionedNodes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.id} — {n.title.slice(0, 32)}
              </option>
            ))}
          </select>

          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Highlight node/edge..."
            aria-label="Search relationship graph nodes"
            className="h-8 w-36 rounded border border-[#2C3A4E] bg-[#0B1017] px-2 text-[11px] text-[#F1F5F9] placeholder:text-[#64748B]"
          />

          <button
            type="button"
            onClick={() => setIsolateOneHop((v) => !v)}
            aria-pressed={isolateOneHop}
            disabled={!activeAnchorId}
            title="Show only 1-hop edges connected to focused or hovered node"
            className={`inline-flex h-8 items-center gap-1 rounded border px-2 text-[11px] transition-colors disabled:opacity-40 ${
              isolateOneHop
                ? 'border-[#14B8A6]/60 bg-[#14B8A6]/15 text-[#2DD4BF]'
                : 'border-[#2C3A4E] bg-[#161E2B] text-[#CBD5E1]'
            }`}
          >
            <Crosshair className="h-3 w-3" aria-hidden="true" />
            <span>1-Hop</span>
          </button>

          <button
            type="button"
            onClick={() => setZoomLevel((z) => Math.min(2, +(z + 0.2).toFixed(2)))}
            aria-label="Zoom in relationship graph"
            className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#2C3A4E] bg-[#161E2B] text-[#F1F5F9]"
          >
            <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setZoomLevel((z) => Math.max(0.65, +(z - 0.2).toFixed(2)))}
            aria-label="Zoom out relationship graph"
            className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#2C3A4E] bg-[#161E2B] text-[#F1F5F9]"
          >
            <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              setZoomLevel(1);
              setPan({ x: 0, y: 0 });
              setFocusedId(null);
              setIsolateOneHop(false);
            }}
            aria-label="Reset relationship graph view"
            className="inline-flex h-8 items-center gap-1 rounded border border-[#2C3A4E] bg-[#161E2B] px-2 text-[11px] text-[#F1F5F9]"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? 'Compact graph height' : 'Expand graph height'}
            className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#2C3A4E] bg-[#161E2B] text-[#F1F5F9]"
          >
            {expanded ? <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" /> : <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />}
          </button>
          <button
            type="button"
            onClick={() => setListMode((v) => !v)}
            className="inline-flex h-8 items-center gap-1 rounded border border-[#2C3A4E] bg-[#161E2B] px-2.5 text-[11px] text-[#F1F5F9]"
          >
            <ListTree className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{listMode ? 'Graph View' : 'Adjacency Table'}</span>
          </button>
        </div>
      </div>

      {/* Edge Type Filter Legend */}
      <div className="mb-3 flex flex-wrap gap-1.5">
        {Object.entries(EDGE_META).map(([type, meta]) => {
          const active = activeTypes.has(type);
          return (
            <button
              key={type}
              type="button"
              onClick={() => toggleType(type)}
              aria-pressed={active}
              className={`inline-flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] transition-opacity ${
                active ? 'border-[#2C3A4E] bg-[#161E2B] text-[#F1F5F9]' : 'border-[#1E2936] opacity-40 text-[#94A3B8]'
              }`}
            >
              <svg width="16" height="4" aria-hidden="true">
                <line x1="0" y1="2" x2="16" y2="2" stroke={meta.color} strokeWidth="2" strokeDasharray={meta.dash} />
              </svg>
              <span>{meta.label}</span>
            </button>
          );
        })}
      </div>

      {listMode ? (
        <div className="max-h-96 overflow-auto rounded border border-[#1E2936]">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E2936] bg-[#161E2B] text-[#94A3B8]">
                <th className="px-3 py-2">Source</th>
                <th className="px-3 py-2">Relationship</th>
                <th className="px-3 py-2">Target</th>
                <th className="px-3 py-2">Justification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2936]">
              {tableRows.map((e, i) => {
                const src = typeof e.source === 'object' ? e.source.id : String(e.source);
                const tgt = typeof e.target === 'object' ? e.target.id : String(e.target);
                return (
                  <tr key={`${src}-${tgt}-${i}`} className="hover-row">
                    <td className="px-3 py-2 font-mono-data text-[#2DD4BF]">
                      {src.startsWith('G') ? (
                        <button type="button" onClick={() => onSelectGap(src)} className="underline underline-offset-2">
                          {src}
                        </button>
                      ) : (
                        src
                      )}
                    </td>
                    <td className="px-3 py-2 text-[#94A3B8]">{EDGE_META[e.type]?.label ?? e.type}</td>
                    <td className="px-3 py-2 font-mono-data text-[#F1F5F9]">
                      <button type="button" onClick={() => onSelectGap(tgt)} className="underline underline-offset-2">
                        {tgt}
                      </button>
                    </td>
                    <td className="px-3 py-2 text-[#CBD5E1]">{e.justification}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative overflow-hidden rounded border border-[#1E2936] bg-[#070A0E]">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-auto w-full cursor-grab select-none active:cursor-grabbing"
            role="img"
            aria-label="Interactive force-directed graph of research programs A through D and gaps G01 through G13"
            onPointerDown={(e) => {
              const tgt = e.target as Element;
              if (tgt.tagName === 'svg' || tgt.getAttribute?.('data-bg') === 'true') {
                dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y };
              }
            }}
            onPointerMove={(e) => {
              if (!dragRef.current) return;
              setPan({
                x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
                y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
              });
            }}
            onPointerUp={() => {
              dragRef.current = null;
            }}
          >
            <defs>
              <pattern id="gap-graph-dots" width="24" height="24" patternUnits="userSpaceOnUse">
                <circle cx="1" cy="1" r="0.8" fill="#1E2936" />
              </pattern>
            </defs>
            <rect width={width} height={height} fill="url(#gap-graph-dots)" data-bg="true" />
            <g transform={`translate(${pan.x + (width * (1 - zoomLevel)) / 2}, ${pan.y + (height * (1 - zoomLevel)) / 2}) scale(${zoomLevel})`}>
              {visibleEdges.map((e, idx) => {
                const s = e.source as SimNode;
                const t = e.target as SimNode;
                const meta = EDGE_META[e.type] ?? { color: '#94A3B8', dash: '', label: e.type };
                const isRelatedToAnchor =
                  activeAnchorId !== null && (s.id === activeAnchorId || t.id === activeAnchorId);
                return (
                  <g key={`${s.id}-${t.id}-${idx}`}>
                    <line
                      x1={s.x ?? 0}
                      y1={s.y ?? 0}
                      x2={t.x ?? 0}
                      y2={t.y ?? 0}
                      stroke={meta.color}
                      strokeWidth={isRelatedToAnchor ? 2.4 : 1.15}
                      strokeDasharray={meta.dash}
                      opacity={activeAnchorId && !isRelatedToAnchor ? 0.14 : 0.78}
                    />
                    <line
                      x1={s.x ?? 0}
                      y1={s.y ?? 0}
                      x2={t.x ?? 0}
                      y2={t.y ?? 0}
                      stroke="transparent"
                      strokeWidth={12}
                      className="cursor-pointer"
                      onClick={() =>
                        setSelectedEdge({
                          source: s.id,
                          target: t.id,
                          type: e.type,
                          justification: e.justification,
                        })
                      }
                    />
                  </g>
                );
              })}

              {positionedNodes.map((n) => {
                const isProg = n.kind === 'program';
                const isSelected = selectedGapId === n.id || focusedId === n.id;
                const isSearchHit = matchedSearchNodes.has(n.id);
                const isInNeighborhood = !activeAnchorId || oneHopNeighbors.has(n.id);
                const dimmed =
                  (isolateOneHop && activeAnchorId && !isInNeighborhood) ||
                  (!isolateOneHop && activeAnchorId !== null && !isInNeighborhood) ||
                  (matchedSearchNodes.size > 0 && !isSearchHit);

                const x = n.x ?? 0;
                const y = n.y ?? 0;

                return (
                  <g
                    key={n.id}
                    transform={`translate(${x}, ${y})`}
                    className="cursor-pointer"
                    opacity={dimmed ? 0.25 : 1}
                    tabIndex={0}
                    role="button"
                    aria-label={`${n.label}: ${n.title}`}
                    onMouseEnter={() => setHoveredId(n.id)}
                    onMouseLeave={() => setHoveredId((prev) => (prev === n.id ? null : prev))}
                    onClick={() => {
                      setFocusedId(n.id);
                      if (n.kind === 'gap') onSelectGap(n.id);
                      else if (n.kind === 'program' && onSelectProgram) onSelectProgram(n.id);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setFocusedId(n.id);
                        if (n.kind === 'gap') onSelectGap(n.id);
                        else if (n.kind === 'program' && onSelectProgram) onSelectProgram(n.id);
                      }
                    }}
                  >
                    {isSearchHit && (
                      <circle r={isProg ? 27 : 22} fill="none" stroke="#F59E0B" strokeWidth={1.6} strokeDasharray="3 2" />
                    )}
                    {isProg ? (
                      <polygon
                        points="0,-22 20,-11 20,11 0,22 -20,11 -20,-11"
                        fill={isSelected ? '#134E4A' : '#10161F'}
                        stroke="#14B8A6"
                        strokeWidth={isSelected ? 2.4 : 1.8}
                      />
                    ) : (
                      <circle
                        r={isSelected ? 19 : 15.5}
                        fill={isSelected ? '#0D9488' : '#10161F'}
                        stroke={isSelected ? '#F1F5F9' : '#38BDF8'}
                        strokeWidth={isSelected ? 2.4 : 1.4}
                      />
                    )}
                    <text
                      y={4}
                      textAnchor="middle"
                      fill="#F1F5F9"
                      fontSize={isProg ? 10 : 10.5}
                      fontWeight={600}
                      fontFamily="var(--font-mono)"
                    >
                      {isProg ? n.id.replace('PROG-', 'P-') : n.label}
                    </text>
                    <title>{`${n.label} — ${n.title}`}</title>
                  </g>
                );
              })}
            </g>
          </svg>

          {hoveredNode && (
            <div className="pointer-events-none absolute bottom-2 left-2 max-w-sm rounded border border-[#2C3A4E] bg-[#0B1017]/95 px-2.5 py-1.5 text-[11px]">
              <div className="flex items-center gap-2 font-mono-data text-[#2DD4BF]">
                <span>{hoveredNode.id}</span>
                <span className="text-[#64748B]">•</span>
                <span>Degree {degreeMap.get(hoveredNode.id) ?? 0}</span>
              </div>
              <p className="mt-0.5 text-[#F1F5F9]">{hoveredNode.title}</p>
            </div>
          )}
        </div>
      )}

      {selectedEdge && (
        <div className="mt-3 rounded border border-[#F59E0B]/40 bg-[#161E2B] px-3 py-2 text-xs">
          <div className="flex items-center justify-between gap-2 font-mono-data text-[#FBBF24]">
            <span>
              {selectedEdge.source} &rarr; {selectedEdge.target} ({EDGE_META[selectedEdge.type]?.label ?? selectedEdge.type})
            </span>
            <button
              type="button"
              onClick={() => setSelectedEdge(null)}
              className="text-[11px] text-[#94A3B8] hover:text-[#F1F5F9]"
            >
              Dismiss
            </button>
          </div>
          <p className="mt-1 text-[#E2E8F0]">{selectedEdge.justification}</p>
        </div>
      )}
    </div>
  );
}
