import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RESEARCH_GAPS, RESEARCH_PROGRAMS, ROUTING_STRATEGIES, VERIFIED_PUBLICATIONS } from '@wsn-lab/shared';
import { Search, ArrowRight, X, Zap } from 'lucide-react';
import { usePreferences } from '../context/PreferencesContext';

interface JumpTarget {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  route?: string;
  action?: () => void;
}

const MODULE_TARGETS: JumpTarget[] = [
  { id: 'nav-overview', category: 'Module', title: 'Research Overview', subtitle: 'Interactive coverage matrix, energy ledger, and programs', route: '/' },
  { id: 'nav-topology', category: 'Module', title: 'Interactive WSN Topology Lab', subtitle: 'Real-time network editor, time scrubber, and Web Worker engine', route: '/topology' },
  { id: 'nav-strategies', category: 'Module', title: 'Routing Strategy Explorer', subtitle: '12 routing families, trade-off scatter, and complexity', route: '/strategies' },
  { id: 'nav-gaps', category: 'Module', title: 'Research Gap Explorer (G01–G13)', subtitle: 'Multi-filter taxonomy, comparison matrix, and D3 graph', route: '/gaps' },
  { id: 'nav-programs', category: 'Module', title: 'Research Program Explorer (A–D)', subtitle: 'Four research programs & falsifiable hypothesis authoring', route: '/programs' },
  { id: 'nav-literature', category: 'Module', title: 'Literature & Evidence Library', subtitle: 'Timeline distribution, verified DOIs, and provenance', route: '/literature' },
  { id: 'nav-sustainability', category: 'Module', title: 'Sustainability & LCA Lab', subtitle: 'Energy accounting vs counterfactual LCA carbon boundaries', route: '/sustainability' },
  { id: 'nav-benchmark', category: 'Module', title: 'Evaluation & Benchmarking Lab', subtitle: 'Multi-seed 95% CIs, Pareto frontier, and scenario comparison', route: '/benchmark' },
  { id: 'nav-ai', category: 'Module', title: 'AI Routing Analysis Lab', subtitle: 'RL vs equally informed non-AI MPC parameter sweeps', route: '/ai-lab' },
  { id: 'nav-workspace', category: 'Module', title: 'Research Workspace', subtitle: 'Database-persisted projects, hypotheses, and experiment notes', route: '/workspace' },
  { id: 'nav-exports', category: 'Module', title: 'Report & Export Center', subtitle: 'Live preview and PDF/CSV/JSON/Markdown downloads', route: '/exports' },
  { id: 'nav-settings', category: 'Module', title: 'Workbench Settings & API Docs', subtitle: 'Display precision, units, simulation defaults, and OpenAPI', route: '/settings' },
];

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { prefs, updatePrefs } = usePreferences();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);

  const actionTargets: JumpTarget[] = useMemo(
    () => [
      {
        id: 'act-toggle-unit',
        category: 'Action',
        title: `Switch Telemetry Energy Unit (${prefs.telemetryEnergyUnit === 'J' ? 'J → mJ' : 'mJ → J'})`,
        subtitle: 'Updates numeric readouts across Topology & Overview labs',
        action: () => updatePrefs({ telemetryEnergyUnit: prefs.telemetryEnergyUnit === 'J' ? 'mJ' : 'J' }),
      },
      {
        id: 'act-toggle-grid',
        category: 'Action',
        title: `${prefs.highContrastGrid ? 'Disable' : 'Enable'} High-Contrast Instrumentation Grid`,
        subtitle: 'Improves coordinate grid visibility in Topology Lab',
        action: () => updatePrefs({ highContrastGrid: !prefs.highContrastGrid }),
      },
      {
        id: 'act-run-eh',
        category: 'Action',
        title: 'Launch Energy-Harvesting Brownout Preset in Topology Lab',
        subtitle: 'Opens Topology Lab pre-selected on harvesting-recovery-aware',
        route: '/topology?strategy=harvesting-recovery-aware&preset=preset-energy-harvesting',
      },
    ],
    [prefs.telemetryEnergyUnit, prefs.highContrastGrid],
  );

  const allTargets = useMemo<JumpTarget[]>(() => {
    const gapTargets = RESEARCH_GAPS.map((g) => ({
      id: g.id,
      category: 'Gap',
      title: `${g.id} — ${g.title}`,
      subtitle: `${g.cluster} · ${g.relatedPrograms.map((p) => `P-${p}`).join(', ')}`,
      route: `/gaps?focus=${g.id}`,
    }));
    const progTargets = RESEARCH_PROGRAMS.map((p) => ({
      id: p.id,
      category: 'Program',
      title: `${p.code}: ${p.title}`,
      subtitle: `Primary gaps: ${p.primaryGapIds.join(', ')}`,
      route: `/programs?program=${p.id}`,
    }));
    const stratTargets = ROUTING_STRATEGIES.map((s) => ({
      id: s.id,
      category: 'Strategy',
      title: s.name,
      subtitle: s.family,
      route: `/strategies?focus=${s.id}`,
    }));
    const pubTargets = VERIFIED_PUBLICATIONS.map((p) => ({
      id: p.id,
      category: 'Paper',
      title: p.title,
      subtitle: `${p.authors[0] ?? 'Unknown'} (${p.year ?? 'n.d.'})`,
      route: `/literature?search=${encodeURIComponent(p.title.slice(0, 28))}`,
    }));
    return [...actionTargets, ...MODULE_TARGETS, ...gapTargets, ...progTargets, ...stratTargets, ...pubTargets];
  }, [actionTargets]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [...actionTargets, ...MODULE_TARGETS].slice(0, 12);
    return allTargets
      .filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.subtitle.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q),
      )
      .slice(0, 14);
  }, [query, allTargets, actionTargets]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIdx(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  if (!open) return null;

  const choose = (target: JumpTarget) => {
    if (target.action) target.action();
    if (target.route) navigate(target.route);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 px-4 pt-16 sm:pt-20"
      role="dialog"
      aria-modal="true"
      aria-label="Quick research command palette"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded border border-white/20 bg-[#10161F]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-white/10 px-3.5 py-2.5">
          <Search className="h-4 w-4 text-[#9FB0C3]" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIdx((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && filtered[selectedIdx]) {
                e.preventDefault();
                choose(filtered[selectedIdx]!);
              }
            }}
            placeholder="Jump to module, gap (G01–G13), paper, or trigger action…"
            aria-label="Search modules, gaps, programs, strategies, papers, or actions"
            className="w-full bg-transparent text-sm text-[#EDF2F7] placeholder:text-[#74879E] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick command palette"
            className="rounded p-1 text-[#9FB0C3] hover:bg-white/10"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <ul className="max-h-96 overflow-y-auto divide-y divide-white/5" role="listbox">
          {filtered.length === 0 ? (
            <li className="px-4 py-6 text-center text-xs text-[#9FB0C3]">
              No matching module, gap, action, or publication found.
            </li>
          ) : (
            filtered.map((item, idx) => (
              <li key={item.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={idx === selectedIdx}
                  onClick={() => choose(item)}
                  className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm ${
                    idx === selectedIdx ? 'bg-teal-400/15 text-[#EDF2F7]' : 'text-[#EDF2F7] hover:bg-white/5'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono-data text-[10px] ${
                          item.category === 'Action'
                            ? 'border-amber-400/35 bg-amber-400/10 text-amber-200'
                            : 'border-white/15 bg-[#161E2B] text-teal-300'
                        }`}
                      >
                        {item.category === 'Action' && <Zap className="h-2.5 w-2.5" aria-hidden="true" />}
                        {item.category}
                      </span>
                      <span className="truncate font-medium">{item.title}</span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[#9FB0C3]">{item.subtitle}</p>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#74879E]" aria-hidden="true" />
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
