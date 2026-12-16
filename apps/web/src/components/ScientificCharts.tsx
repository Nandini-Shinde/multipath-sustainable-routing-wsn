import { useRef, useState } from 'react';
import * as d3 from 'd3';
import type { EnergyBreakdown, MetricDistribution } from '@wsn-lab/shared';
import { BarChart3, Download, FileSpreadsheet, RotateCcw, Table2, ZoomIn, ZoomOut } from 'lucide-react';

export const ENERGY_SERIES_META: Array<{
  key: keyof EnergyBreakdown;
  label: string;
  color: string;
  pattern: string;
}> = [
  { key: 'senseJ', label: 'Sensing', color: '#38BDF8', pattern: 'solid' },
  { key: 'cpuJ', label: 'CPU', color: '#94A3B8', pattern: 'solid' },
  { key: 'txJ', label: 'Radio TX', color: '#2DD4BF', pattern: 'solid' },
  { key: 'rxListenJ', label: 'RX / Listen', color: '#818CF8', pattern: 'hatch' },
  { key: 'controlJ', label: 'Control Plane', color: '#FBBF24', pattern: 'stripe' },
  { key: 'recoveryJ', label: 'Recovery / Rejoin', color: '#F87171', pattern: 'dots' },
  { key: 'learningJ', label: 'AI Learning', color: '#60A5FA', pattern: 'cross' },
];

function triggerDownload(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function downloadSvgElement(svgEl: SVGSVGElement | null, filename: string) {
  if (!svgEl) return;
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  bg.setAttribute('width', '100%');
  bg.setAttribute('height', '100%');
  bg.setAttribute('fill', '#0B0F14');
  clone.insertBefore(bg, clone.firstChild);
  triggerDownload(clone.outerHTML, filename, 'image/svg+xml;charset=utf-8');
}

export function EnergyBreakdownBarChart({
  rows,
  title,
  provenanceLabel = 'Simulated',
}: {
  rows: Array<{ label: string; breakdown: EnergyBreakdown; totalJ: number }>;
  title: string;
  provenanceLabel?: string;
}) {
  const [tableView, setTableView] = useState(false);
  const [hovered, setHovered] = useState<{ row: string; part: string; val: number; pct: number } | null>(null);
  const [hiddenParts, setHiddenParts] = useState<Set<keyof EnergyBreakdown>>(new Set());
  const svgRef = useRef<SVGSVGElement | null>(null);

  const width = 660;
  const rowH = 38;
  const margin = { top: 20, right: 92, bottom: 28, left: 196 };
  const height = Math.max(145, margin.top + margin.bottom + rows.length * rowH);
  const innerW = width - margin.left - margin.right;

  const visibleMeta = ENERGY_SERIES_META.filter((m) => !hiddenParts.has(m.key));
  const rowVisibleTotals = rows.map((r) =>
    visibleMeta.reduce((acc, m) => acc + r.breakdown[m.key], 0),
  );
  const maxTotal = Math.max(0.05, d3.max(rowVisibleTotals) ?? 1);
  const xScale = d3.scaleLinear().domain([0, maxTotal * 1.06]).range([0, innerW]);

  const togglePart = (key: keyof EnergyBreakdown) => {
    setHiddenParts((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else if (next.size < ENERGY_SERIES_META.length - 1) next.add(key);
      return next;
    });
  };

  const exportCsv = () => {
    const header = ['Strategy', ...ENERGY_SERIES_META.map((m) => `${m.label}(J)`), 'Total(J)'].join(',');
    const lines = rows.map((r) =>
      [
        `"${r.label.replaceAll('"', '""')}"`,
        ...ENERGY_SERIES_META.map((m) => r.breakdown[m.key].toFixed(4)),
        r.totalJ.toFixed(4),
      ].join(','),
    );
    triggerDownload([header, ...lines].join('\n'), 'energy-breakdown.csv', 'text/csv;charset=utf-8');
  };

  return (
    <div className="instrument-panel p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-[#EDF2F7]">{title}</h3>
            <span className="rounded border border-sky-400/30 bg-sky-400/10 px-1.5 py-0.5 font-mono-data text-[10px] text-sky-200">
              {provenanceLabel}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[#9FB0C3]">
            Click legend states to isolate components · E_total = E_sense + E_cpu + E_tx + E_rx/listen + E_control + E_recovery + E_learning
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={exportCsv}
            title="Download series CSV"
            className="btn-press inline-flex min-h-8 items-center gap-1 rounded border border-white/15 bg-[#161E2B] px-2 py-1 text-[11px] text-[#9FB0C3] hover:text-[#EDF2F7]"
          >
            <FileSpreadsheet className="h-3 w-3" aria-hidden="true" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => downloadSvgElement(svgRef.current, 'energy-breakdown.svg')}
            title="Download SVG figure"
            className="btn-press inline-flex min-h-8 items-center gap-1 rounded border border-white/15 bg-[#161E2B] px-2 py-1 text-[11px] text-[#9FB0C3] hover:text-[#EDF2F7]"
          >
            <Download className="h-3 w-3" aria-hidden="true" />
            <span>SVG</span>
          </button>
          <button
            type="button"
            onClick={() => setTableView((v) => !v)}
            className="btn-press inline-flex min-h-8 items-center gap-1.5 rounded border border-white/15 bg-[#161E2B] px-2.5 py-1 text-[11px] font-medium text-[#EDF2F7] hover:border-teal-400/50"
          >
            {tableView ? <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" /> : <Table2 className="h-3.5 w-3.5" aria-hidden="true" />}
            <span>{tableView ? 'Chart' : 'Table'}</span>
          </button>
        </div>
      </div>

      {/* Interactive Toggle Legend */}
      <div className="mb-3 flex flex-wrap gap-1.5">
        {ENERGY_SERIES_META.map((m) => {
          const hidden = hiddenParts.has(m.key);
          return (
            <button
              key={m.key}
              type="button"
              onClick={() => togglePart(m.key)}
              aria-pressed={!hidden}
              className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] transition-opacity ${
                hidden ? 'border-white/5 opacity-40 text-[#74879E]' : 'border-white/15 bg-[#161E2B] text-[#EDF2F7]'
              }`}
            >
              <span className="inline-block h-2.5 w-2.5 rounded-xs" style={{ backgroundColor: m.color }} aria-hidden="true" />
              <span>{m.label}</span>
            </button>
          );
        })}
      </div>

      {tableView ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-[#9FB0C3]">
                <th className="py-2 pr-3 font-medium">Strategy / Run</th>
                {visibleMeta.map((m) => (
                  <th key={m.key} className="px-2 py-2 text-right font-medium">{m.label} (J)</th>
                ))}
                <th className="py-2 pl-2 text-right font-semibold text-[#EDF2F7]">Visible (J)</th>
              </tr>
            </thead>
            <tbody className="font-mono-data">
              {rows.map((r, rIdx) => (
                <tr key={r.label} className="border-b border-white/5 hover-row">
                  <td className="py-2 pr-3 font-sans text-[#EDF2F7]">{r.label}</td>
                  {visibleMeta.map((m) => (
                    <td key={m.key} className="px-2 py-2 text-right text-[#9FB0C3]">
                      {r.breakdown[m.key].toFixed(3)}
                    </td>
                  ))}
                  <td className="py-2 pl-2 text-right font-semibold text-teal-300">
                    {rowVisibleTotals[rIdx]!.toFixed(3)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto"
            role="img"
            aria-label={`${title}. Total energy spans ${rows.map((r) => `${r.label}: ${r.totalJ.toFixed(2)} J`).join('; ')}`}
          >
            <g transform={`translate(${margin.left}, ${margin.top})`}>
              {xScale.ticks(5).map((t) => (
                <g key={t} transform={`translate(${xScale(t)}, 0)`}>
                  <line y1={0} y2={rows.length * rowH - 6} stroke="rgba(216,226,240,0.08)" strokeDasharray="2 3" />
                  <text
                    y={rows.length * rowH + 12}
                    textAnchor="middle"
                    fill="#74879E"
                    fontSize={10}
                    fontFamily="var(--font-mono)"
                  >
                    {t.toFixed(1)} J
                  </text>
                </g>
              ))}

              {rows.map((row, rIdx) => {
                let acc = 0;
                const y = rIdx * rowH + 4;
                const barH = 22;
                const visibleSum = rowVisibleTotals[rIdx] ?? 0;
                return (
                  <g key={row.label} transform={`translate(0, ${y})`}>
                    <text
                      x={-10}
                      y={barH / 2 + 4}
                      textAnchor="end"
                      fill="#EDF2F7"
                      fontSize={11}
                      fontFamily="var(--font-body)"
                    >
                      {row.label.length > 28 ? `${row.label.slice(0, 26)}…` : row.label}
                    </text>

                    {visibleMeta.map((meta) => {
                      const val = row.breakdown[meta.key];
                      const x0 = xScale(acc);
                      const w = Math.max(0, xScale(acc + val) - x0);
                      acc += val;
                      if (w <= 0.3) return null;
                      const pct = row.totalJ > 0 ? (val / row.totalJ) * 100 : 0;
                      const isActive = hovered?.row === row.label && hovered?.part === meta.label;
                      return (
                        <rect
                          key={meta.key}
                          x={x0}
                          y={0}
                          width={w}
                          height={barH}
                          fill={meta.color}
                          opacity={hovered && !isActive ? 0.55 : 0.92}
                          stroke={isActive ? '#FFFFFF' : 'none'}
                          strokeWidth={1}
                          rx={1}
                          tabIndex={0}
                          aria-label={`${row.label} ${meta.label}: ${val.toFixed(3)} J (${pct.toFixed(1)}%)`}
                          onMouseEnter={() => setHovered({ row: row.label, part: meta.label, val, pct })}
                          onFocus={() => setHovered({ row: row.label, part: meta.label, val, pct })}
                          onMouseLeave={() => setHovered(null)}
                          onBlur={() => setHovered(null)}
                        />
                      );
                    })}

                    <text
                      x={xScale(visibleSum) + 8}
                      y={barH / 2 + 4}
                      fill="#EDF2F7"
                      fontSize={11}
                      fontFamily="var(--font-mono)"
                    >
                      {visibleSum.toFixed(2)} J
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>
          <div className="mt-1.5 flex min-h-5 items-center text-xs font-mono-data text-[#9FB0C3]" aria-live="polite">
            {hovered ? (
              <span>
                <strong className="text-[#EDF2F7]">{hovered.row}</strong> · {hovered.part}:{' '}
                <span className="text-teal-300">{hovered.val.toFixed(4)} J</span> ({hovered.pct.toFixed(1)}%)
              </span>
            ) : (
              <span className="text-[11px] text-[#74879E]">Hover or focus any segment to inspect exact Joule allocation and share.</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function MultiLineTelemetryChart({
  title,
  subtitle,
  xValues,
  xPrefix = 't=',
  xUnit = '',
  series,
  yUnit,
  yDomain,
  eventTickMarker,
  eventMarkerLabel,
  syncedTick,
  onHoverTick,
  provenanceLabel = 'Simulated',
}: {
  title: string;
  subtitle?: string;
  xValues: number[];
  xPrefix?: string;
  xUnit?: string;
  series: Array<{
    id: string;
    label: string;
    color: string;
    dash?: string;
    values: number[];
  }>;
  yUnit: string;
  yDomain?: [number, number];
  eventTickMarker?: number | null;
  eventMarkerLabel?: string;
  syncedTick?: number | null;
  onHoverTick?: (tick: number | null) => void;
  provenanceLabel?: string;
}) {
  const [tableView, setTableView] = useState(false);
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set());
  const [zoomWindow, setZoomWindow] = useState<[number, number] | null>(null);
  const [localHoverTick, setLocalHoverTick] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const width = 640;
  const height = 236;
  const margin = { top: 20, right: 24, bottom: 32, left: 54 };
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;

  const fullMin = xValues.length > 0 ? xValues[0]! : 0;
  const fullMax = xValues.length > 1 ? xValues[xValues.length - 1]! : 1;
  const [xMin, xMax] = zoomWindow ?? [fullMin, fullMax];

  const slicedIndices: number[] = [];
  for (let i = 0; i < xValues.length; i++) {
    if (xValues[i]! >= xMin && xValues[i]! <= xMax) {
      slicedIndices.push(i);
    }
  }

  const visibleSeries = series.filter((s) => !hiddenIds.has(s.id));
  const allY = visibleSeries.flatMap((s) => slicedIndices.map((i) => s.values[i] ?? 0));
  const computedMax = allY.length > 0 ? Math.max(...allY) * 1.12 : 1;
  const computedMin = allY.length > 0 ? Math.min(0, Math.min(...allY)) : 0;
  const [yLo, yHi] = yDomain ?? [computedMin, Math.max(0.01, computedMax)];

  const xScale = d3.scaleLinear().domain([xMin, Math.max(xMin + 1, xMax)]).range([0, innerW]);
  const yScale = d3.scaleLinear().domain([yLo, yHi]).nice().range([innerH, 0]);

  const activeTick = syncedTick ?? localHoverTick;
  const activeIdx =
    activeTick !== null && xValues.length > 0
      ? xValues.reduce(
          (best, cur, idx) => (Math.abs(cur - activeTick) < Math.abs(xValues[best]! - activeTick) ? idx : best),
          0,
        )
      : null;

  const toggleSeries = (id: string) => {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (next.size < series.length - 1) next.add(id);
      return next;
    });
  };

  const handleZoomIn = () => {
    if (xValues.length < 6) return;
    const span = xMax - xMin;
    if (span <= 6) return;
    const pad = Math.round(span * 0.2);
    setZoomWindow([xMin + pad, xMax - pad]);
  };

  const handleZoomOut = () => {
    if (!zoomWindow) return;
    const span = xMax - xMin;
    const nextLo = Math.max(fullMin, xMin - Math.round(span * 0.3));
    const nextHi = Math.min(fullMax, xMax + Math.round(span * 0.3));
    if (nextLo <= fullMin && nextHi >= fullMax) setZoomWindow(null);
    else setZoomWindow([nextLo, nextHi]);
  };

  const exportCsv = () => {
    const header = ['Tick', ...visibleSeries.map((s) => `${s.label}(${yUnit})`)].join(',');
    const rowsCsv = slicedIndices.map((idx) =>
      [xValues[idx], ...visibleSeries.map((s) => (s.values[idx] ?? 0).toFixed(4))].join(','),
    );
    triggerDownload([header, ...rowsCsv].join('\n'), 'telemetry-series.csv', 'text/csv;charset=utf-8');
  };

  return (
    <div className="instrument-panel p-4">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-[#EDF2F7]">{title}</h3>
            <span className="rounded border border-sky-400/30 bg-sky-400/10 px-1.5 py-0.5 font-mono-data text-[10px] text-sky-200">
              {provenanceLabel}
            </span>
          </div>
          {subtitle && <p className="text-xs text-[#9FB0C3]">{subtitle}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={handleZoomIn}
            aria-label={`Zoom in ${title}`}
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-white/15 bg-[#161E2B] text-[#9FB0C3] hover:text-[#EDF2F7]"
          >
            <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            aria-label={`Zoom out ${title}`}
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-white/15 bg-[#161E2B] text-[#9FB0C3] hover:text-[#EDF2F7]"
          >
            <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          {zoomWindow && (
            <button
              type="button"
              onClick={() => setZoomWindow(null)}
              aria-label="Reset chart zoom"
              className="inline-flex h-7 items-center gap-1 rounded border border-white/15 bg-[#161E2B] px-1.5 text-[10px] text-[#9FB0C3] hover:text-[#EDF2F7]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex h-7 items-center gap-1 rounded border border-white/15 bg-[#161E2B] px-2 text-[10px] text-[#9FB0C3] hover:text-[#EDF2F7]"
          >
            CSV
          </button>
          <button
            type="button"
            onClick={() => downloadSvgElement(svgRef.current, 'telemetry-chart.svg')}
            className="inline-flex h-7 items-center gap-1 rounded border border-white/15 bg-[#161E2B] px-2 text-[10px] text-[#9FB0C3] hover:text-[#EDF2F7]"
          >
            SVG
          </button>
          <button
            type="button"
            onClick={() => setTableView((v) => !v)}
            className="btn-press inline-flex h-7 items-center gap-1 rounded border border-white/15 bg-[#161E2B] px-2 text-[10px] font-medium text-[#EDF2F7]"
          >
            {tableView ? <BarChart3 className="h-3 w-3" aria-hidden="true" /> : <Table2 className="h-3 w-3" aria-hidden="true" />}
            <span>{tableView ? 'Chart' : 'Table'}</span>
          </button>
        </div>
      </div>

      {/* Interactive legend */}
      <div className="mb-2 flex flex-wrap gap-1.5">
        {series.map((s) => {
          const isHidden = hiddenIds.has(s.id);
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => toggleSeries(s.id)}
              aria-pressed={!isHidden}
              className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] transition-opacity ${
                isHidden ? 'border-white/5 opacity-45' : 'border-white/15 bg-[#161E2B]'
              }`}
            >
              <svg width="16" height="4" aria-hidden="true">
                <line x1="0" y1="2" x2="16" y2="2" stroke={s.color} strokeWidth="2.5" strokeDasharray={s.dash} />
              </svg>
              <span className="text-[#EDF2F7]">{s.label}</span>
            </button>
          );
        })}
      </div>

      {tableView ? (
        <div className="max-h-52 overflow-auto">
          <table className="w-full border-collapse text-left text-xs font-mono-data">
            <thead>
              <tr className="border-b border-white/10 text-[#9FB0C3]">
                <th className="py-1.5 pr-3">Tick</th>
                {visibleSeries.map((s) => (
                  <th key={s.id} className="px-2 py-1.5 text-right">{s.label} ({yUnit})</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {slicedIndices
                .filter((_, pos) => pos % Math.max(1, Math.floor(slicedIndices.length / 18)) === 0 || pos === slicedIndices.length - 1)
                .map((idx) => (
                  <tr key={xValues[idx]} className="border-b border-white/5">
                    <td className="py-1 pr-3 text-[#EDF2F7]">{xValues[idx]}</td>
                    {visibleSeries.map((s) => (
                      <td key={s.id} className="px-2 py-1 text-right text-[#9FB0C3]">
                        {(s.values[idx] ?? 0).toFixed(3)}
                      </td>
                    ))}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ) : xValues.length === 0 ? (
        <div className="flex h-44 items-center justify-center rounded border border-dashed border-white/10 text-xs text-[#9FB0C3]">
          Step or run the simulation to record telemetry samples.
        </div>
      ) : (
        <>
          <svg
            ref={svgRef}
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto cursor-crosshair select-none"
            role="img"
            aria-label={title}
            onPointerMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const relX = ((e.clientX - rect.left) / rect.width) * width - margin.left;
              const tGuess = xScale.invert(Math.max(0, Math.min(innerW, relX)));
              const rounded = Math.round(tGuess);
              setLocalHoverTick(rounded);
              onHoverTick?.(rounded);
            }}
            onPointerLeave={() => {
              setLocalHoverTick(null);
              onHoverTick?.(null);
            }}
          >
            <g transform={`translate(${margin.left}, ${margin.top})`}>
              {yScale.ticks(4).map((t) => (
                <g key={t} transform={`translate(0, ${yScale(t)})`}>
                  <line x1={0} x2={innerW} stroke="rgba(216,226,240,0.08)" />
                  <text x={-8} y={3} textAnchor="end" fill="#74879E" fontSize={10} fontFamily="var(--font-mono)">
                    {t % 1 === 0 ? t : t.toFixed(2)}
                  </text>
                </g>
              ))}

              {xScale.ticks(6).map((t) => (
                <g key={t} transform={`translate(${xScale(t)}, ${innerH})`}>
                  <line y1={0} y2={4} stroke="rgba(216,226,240,0.2)" />
                  <text y={16} textAnchor="middle" fill="#74879E" fontSize={10} fontFamily="var(--font-mono)">
                    {xPrefix}{Math.round(t)}{xUnit}
                  </text>
                </g>
              ))}

              {eventTickMarker !== null &&
                eventTickMarker !== undefined &&
                eventTickMarker >= xMin &&
                eventTickMarker <= xMax && (
                  <g transform={`translate(${xScale(eventTickMarker)}, 0)`}>
                    <line y1={0} y2={innerH} stroke="#FBBF24" strokeDasharray="4 3" strokeWidth={1.5} />
                    <text x={4} y={10} fill="#FBBF24" fontSize={9.5} fontFamily="var(--font-mono)">
                      {eventMarkerLabel ?? `Shift t=${eventTickMarker}`}
                    </text>
                  </g>
                )}

              {visibleSeries.map((s) => {
                const subData = slicedIndices.map((idx) => ({ x: xValues[idx]!, y: s.values[idx] ?? 0 }));
                const lineGen = d3
                  .line<{ x: number; y: number }>()
                  .x((d) => xScale(d.x))
                  .y((d) => yScale(d.y));
                return (
                  <path
                    key={s.id}
                    d={lineGen(subData) ?? ''}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={2}
                    strokeDasharray={s.dash}
                  />
                );
              })}

              {/* Synchronized Crosshair Vertical Line + Dots */}
              {activeIdx !== null && xValues[activeIdx] !== undefined && xValues[activeIdx]! >= xMin && xValues[activeIdx]! <= xMax && (
                <g transform={`translate(${xScale(xValues[activeIdx]!)}, 0)`}>
                  <line y1={0} y2={innerH} stroke="rgba(237, 242, 247, 0.45)" strokeWidth={1} strokeDasharray="2 2" />
                  {visibleSeries.map((s) => (
                    <circle
                      key={s.id}
                      cx={0}
                      cy={yScale(s.values[activeIdx] ?? 0)}
                      r={3.5}
                      fill={s.color}
                      stroke="#0B0F14"
                      strokeWidth={1.2}
                    />
                  ))}
                </g>
              )}

              <text x={-margin.left + 6} y={-6} fill="#9FB0C3" fontSize={10} fontFamily="var(--font-mono)">
                {yUnit}
              </text>
            </g>
          </svg>

          {/* Interactive Readout Bar */}
          <div className="mt-1 flex min-h-5 flex-wrap items-center gap-x-4 gap-y-1 font-mono-data text-[11px] text-[#9FB0C3]" aria-live="polite">
            {activeIdx !== null && xValues[activeIdx] !== undefined ? (
              <>
                <span className="font-semibold text-[#EDF2F7]">t={xValues[activeIdx]}</span>
                {visibleSeries.map((s) => (
                  <span key={s.id} style={{ color: s.color }}>
                    {s.label}: {(s.values[activeIdx] ?? 0).toFixed(3)}
                  </span>
                ))}
              </>
            ) : (
              <span className="text-[#74879E]">Move pointer over plot to scrub synchronized tick telemetry.</span>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function ConfidenceIntervalPlot({
  title,
  subtitle,
  items,
  unit,
  percent = false,
  higherIsBetter = true,
}: {
  title: string;
  subtitle?: string;
  items: Array<{ label: string; dist: MetricDistribution; color: string }>;
  unit: string;
  percent?: boolean;
  higherIsBetter?: boolean;
}) {
  const [tableView, setTableView] = useState(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const width = 620;
  const rowH = 34;
  const margin = { top: 18, right: 44, bottom: 30, left: 215 };
  const height = Math.max(150, margin.top + margin.bottom + items.length * rowH);
  const innerW = width - margin.left - margin.right;

  const mult = percent ? 100 : 1;
  const maxVal = Math.max(0.01, d3.max(items, (d) => d.dist.ci95High * mult) ?? 1);
  const minVal = Math.min(0, d3.min(items, (d) => d.dist.ci95Low * mult) ?? 0);
  const xScale = d3.scaleLinear().domain([minVal, maxVal * 1.12]).nice().range([0, innerW]);

  return (
    <div className="instrument-panel p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[#EDF2F7]">{title}</h3>
          <p className="text-xs text-[#9FB0C3]">
            {subtitle ?? `Mean ± 95% Student-t CI across independent seeds (${higherIsBetter ? 'higher is better' : 'lower is better'})`}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => downloadSvgElement(svgRef.current, 'confidence-intervals.svg')}
            className="inline-flex min-h-8 items-center gap-1 rounded border border-white/15 bg-[#161E2B] px-2 py-1 text-[11px] text-[#9FB0C3] hover:text-[#EDF2F7]"
          >
            <Download className="h-3 w-3" aria-hidden="true" />
            <span>SVG</span>
          </button>
          <button
            type="button"
            onClick={() => setTableView((v) => !v)}
            className="btn-press inline-flex min-h-8 items-center gap-1 rounded border border-white/15 bg-[#161E2B] px-2 py-1 text-[11px] font-medium text-[#EDF2F7]"
          >
            {tableView ? <BarChart3 className="h-3 w-3" aria-hidden="true" /> : <Table2 className="h-3 w-3" aria-hidden="true" />}
            <span>{tableView ? 'CI Plot' : 'Table'}</span>
          </button>
        </div>
      </div>

      {tableView ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs font-mono-data">
            <thead>
              <tr className="border-b border-white/10 text-[#9FB0C3]">
                <th className="py-1.5 pr-3 font-sans">Strategy</th>
                <th className="px-2 py-1.5 text-right">Mean ({unit})</th>
                <th className="px-2 py-1.5 text-right">SD</th>
                <th className="px-2 py-1.5 text-right">95% CI Low</th>
                <th className="pl-2 py-1.5 text-right">95% CI High</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.label} className="border-b border-white/5">
                  <td className="py-1.5 pr-3 font-sans text-[#EDF2F7]">{it.label}</td>
                  <td className="px-2 py-1.5 text-right text-teal-300">{(it.dist.mean * mult).toFixed(2)}</td>
                  <td className="px-2 py-1.5 text-right text-[#9FB0C3]">{(it.dist.stdDev * mult).toFixed(2)}</td>
                  <td className="px-2 py-1.5 text-right text-[#9FB0C3]">{(it.dist.ci95Low * mult).toFixed(2)}</td>
                  <td className="pl-2 py-1.5 text-right text-[#9FB0C3]">{(it.dist.ci95High * mult).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} className="w-full h-auto" role="img" aria-label={title}>
          <g transform={`translate(${margin.left}, ${margin.top})`}>
            {xScale.ticks(5).map((t) => (
              <g key={t} transform={`translate(${xScale(t)}, 0)`}>
                <line y1={0} y2={items.length * rowH - 6} stroke="rgba(216,226,240,0.08)" strokeDasharray="2 3" />
                <text y={items.length * rowH + 12} textAnchor="middle" fill="#74879E" fontSize={10} fontFamily="var(--font-mono)">
                  {t} {unit}
                </text>
              </g>
            ))}

            {items.map((it, idx) => {
              const cy = idx * rowH + 14;
              const xLo = xScale(Math.max(minVal, it.dist.ci95Low * mult));
              const xHi = xScale(it.dist.ci95High * mult);
              const xMean = xScale(it.dist.mean * mult);
              return (
                <g key={it.label}>
                  <text x={-10} y={cy + 4} textAnchor="end" fill="#EDF2F7" fontSize={11}>
                    {it.label.length > 30 ? `${it.label.slice(0, 28)}…` : it.label}
                  </text>
                  <line x1={xLo} x2={xHi} y1={cy} y2={cy} stroke={it.color} strokeWidth={2} />
                  <line x1={xLo} x2={xLo} y1={cy - 5} y2={cy + 5} stroke={it.color} strokeWidth={2} />
                  <line x1={xHi} x2={xHi} y1={cy - 5} y2={cy + 5} stroke={it.color} strokeWidth={2} />
                  <circle cx={xMean} cy={cy} r={4.5} fill={it.color} stroke="#0B0F14" strokeWidth={1.5} />
                  <text x={xHi + 8} y={cy + 3.5} fill="#9FB0C3" fontSize={10} fontFamily="var(--font-mono)">
                    {(it.dist.mean * mult).toFixed(2)}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      )}
    </div>
  );
}

export function ParetoScatterPlot({
  title,
  subtitle,
  points,
  xLabel,
  yLabel,
  onSelectPoint,
}: {
  title: string;
  subtitle?: string;
  points: Array<{
    id: string;
    label: string;
    x: number;
    y: number;
    color: string;
    shape: 'circle' | 'diamond' | 'square' | 'triangle';
    detail: string;
  }>;
  xLabel: string;
  yLabel: string;
  onSelectPoint?: (id: string) => void;
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const width = 620;
  const height = 260;
  const margin = { top: 20, right: 28, bottom: 38, left: 56 };
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;

  const xMax = Math.max(0.05, (d3.max(points, (p) => p.x) ?? 1) * 1.15);
  const yMax = Math.max(10, Math.min(100, (d3.max(points, (p) => p.y) ?? 100) * 1.12));
  const xScale = d3.scaleLinear().domain([0, xMax]).nice().range([0, innerW]);
  const yScale = d3.scaleLinear().domain([0, yMax]).nice().range([innerH, 0]);

  const placedLabels: Array<{ x: number; y: number }> = [];
  const layoutPoints = points.map((pt) => {
    const cx = xScale(pt.x);
    const cy = yScale(pt.y);
    const flipLeft = cx > innerW - 130;
    let labelDy = 3.5;
    const offsets = [3.5, -10, 15, -22, 27];
    for (const candDy of offsets) {
      const ly = cy + candDy;
      const collides = placedLabels.some((p) => Math.abs(p.x - cx) < 125 && Math.abs(p.y - ly) < 13);
      if (!collides) {
        labelDy = candDy;
        break;
      }
    }
    placedLabels.push({ x: cx, y: cy + labelDy });
    return { ...pt, cx, cy, flipLeft, labelDy };
  });

  const hovered = points.find((p) => p.id === hoveredId) ?? null;

  return (
    <div className="instrument-panel p-4">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[#EDF2F7]">{title}</h3>
          {subtitle && <p className="text-xs text-[#9FB0C3]">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={() => downloadSvgElement(svgRef.current, 'pareto-tradeoff.svg')}
          className="inline-flex min-h-8 items-center gap-1 rounded border border-white/15 bg-[#161E2B] px-2 py-1 text-[11px] text-[#9FB0C3] hover:text-[#EDF2F7]"
        >
          <Download className="h-3 w-3" aria-hidden="true" />
          <span>SVG</span>
        </button>
      </div>

      <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} className="w-full h-auto" role="img" aria-label={title}>
        <g transform={`translate(${margin.left}, ${margin.top})`}>
          {yScale.ticks(5).map((t) => (
            <g key={t} transform={`translate(0, ${yScale(t)})`}>
              <line x1={0} x2={innerW} stroke="rgba(216,226,240,0.08)" />
              <text x={-8} y={3} textAnchor="end" fill="#74879E" fontSize={10} fontFamily="var(--font-mono)">
                {t}
              </text>
            </g>
          ))}
          {xScale.ticks(5).map((t) => (
            <g key={t} transform={`translate(${xScale(t)}, ${innerH})`}>
              <line y1={0} y2={-innerH} stroke="rgba(216,226,240,0.05)" strokeDasharray="2 3" />
              <text y={15} textAnchor="middle" fill="#74879E" fontSize={10} fontFamily="var(--font-mono)">
                {t.toFixed(2)}
              </text>
            </g>
          ))}

          {/* Ideal Corner Annotation (top-left = low energy/obs, high on-time delivery) */}
          <text x={8} y={12} fill="#34D399" fontSize={9.5} fontFamily="var(--font-mono)" opacity={0.85}>
            Optimal Frontier (Lower Energy, Higher Service)
          </text>

          {layoutPoints.map((pt) => {
            const active = hoveredId === pt.id;
            return (
              <g
                key={pt.id}
                transform={`translate(${pt.cx}, ${pt.cy})`}
                className="cursor-pointer"
                tabIndex={0}
                role="button"
                aria-label={`${pt.label}: ${pt.detail}`}
                onMouseEnter={() => setHoveredId(pt.id)}
                onFocus={() => setHoveredId(pt.id)}
                onMouseLeave={() => setHoveredId(null)}
                onBlur={() => setHoveredId(null)}
                onClick={() => onSelectPoint?.(pt.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectPoint?.(pt.id);
                  }
                }}
              >
                {pt.shape === 'diamond' ? (
                  <polygon points="0,-7 7,0 0,7 -7,0" fill={pt.color} stroke={active ? '#FFF' : '#0B0F14'} strokeWidth={1.5} />
                ) : pt.shape === 'square' ? (
                  <rect x={-5.5} y={-5.5} width={11} height={11} fill={pt.color} stroke={active ? '#FFF' : '#0B0F14'} strokeWidth={1.5} />
                ) : pt.shape === 'triangle' ? (
                  <polygon points="0,-7 6.5,5 -6.5,5" fill={pt.color} stroke={active ? '#FFF' : '#0B0F14'} strokeWidth={1.5} />
                ) : (
                  <circle r={active ? 7 : 5.5} fill={pt.color} stroke={active ? '#FFF' : '#0B0F14'} strokeWidth={1.5} />
                )}
                <text
                  x={pt.flipLeft ? -9 : 9}
                  y={pt.labelDy}
                  textAnchor={pt.flipLeft ? 'end' : 'start'}
                  fill="#EDF2F7"
                  fontSize={9.5}
                  fontFamily="var(--font-body)"
                >
                  {pt.label.length > 22 ? `${pt.label.slice(0, 20)}…` : pt.label}
                </text>
              </g>
            );
          })}

          <text x={innerW / 2} y={innerH + 30} textAnchor="middle" fill="#9FB0C3" fontSize={10} fontFamily="var(--font-mono)">
            {xLabel}
          </text>
          <text
            transform="rotate(-90)"
            x={-innerH / 2}
            y={-40}
            textAnchor="middle"
            fill="#9FB0C3"
            fontSize={10}
            fontFamily="var(--font-mono)"
          >
            {yLabel}
          </text>
        </g>
      </svg>

      <div className="mt-1 min-h-5 font-mono-data text-[11px] text-[#9FB0C3]" aria-live="polite">
        {hovered ? (
          <span className="text-teal-200">{hovered.label} — {hovered.detail}</span>
        ) : (
          <span className="text-[#74879E]">Hover or focus markers to inspect strategy Pareto position.</span>
        )}
      </div>
    </div>
  );
}
