import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  RESEARCH_GAPS,
  VERIFIED_PUBLICATIONS,
  type GapId,
  type ProgramId,
  type QualitativeLevel,
  type ResearchGap,
} from '@wsn-lab/shared';
import { GitCompareArrows, RotateCcw, Search, X } from 'lucide-react';
import { apiClient, type GapGraphData } from '../api/client';
import { GapRelationshipGraph } from '../components/GapRelationshipGraph';
import { ProvenanceBadge } from '../components/ProvenanceBadge';

const QUAL_LEVELS: QualitativeLevel[] = ['Very High', 'High', 'Moderate', 'Low'];
const QUAL_SCORE: Record<QualitativeLevel, number> = { Low: 1, Moderate: 2, High: 3, 'Very High': 4 };

function QualMeter({ label, level, tone }: { label: string; level: QualitativeLevel; tone: string }) {
  const score = QUAL_SCORE[level] ?? 2;
  return (
    <div className="px-3 py-2">
      <div className="text-[11px] text-[#94A3B8]">{label}</div>
      <div className="mt-1 flex items-center justify-between gap-2">
        <span className={`font-mono-data text-xs font-semibold ${tone}`}>{level}</span>
        <div className="flex gap-1" aria-hidden="true">
          {[1, 2, 3, 4].map((step) => (
            <span
              key={step}
              className={`h-1.5 w-3 rounded-xs ${step <= score ? 'bg-[#14B8A6]' : 'bg-[#1E2936]'}`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export function GapsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [gaps, setGaps] = useState<ResearchGap[]>(RESEARCH_GAPS);
  const [graphData, setGraphData] = useState<GapGraphData | null>(null);

  const [query, setQuery] = useState('');
  const [selectedPrograms, setSelectedPrograms] = useState<Set<ProgramId>>(() => new Set());
  const [selectedConfidences, setSelectedConfidences] = useState<Set<QualitativeLevel>>(() => new Set());
  const [selectedFeasibilities, setSelectedFeasibilities] = useState<Set<QualitativeLevel>>(() => new Set());
  const [clusterFilter, setClusterFilter] = useState('');
  const [sortBy, setSortBy] = useState<'id' | 'novelty' | 'feasibility'>('id');
  const [groupByCluster, setGroupByCluster] = useState(false);
  const [diffOnly, setDiffOnly] = useState(false);

  const focusedId = (searchParams.get('focus') as GapId | null) ?? 'G01';
  const [compareIds, setCompareIds] = useState<GapId[]>(['G01', 'G08']);

  useEffect(() => {
    apiClient
      .getGaps({
        q: query || undefined,
        sort: sortBy,
      })
      .then((res) => setGaps(res.items))
      .catch(() => null);
  }, [query, sortBy]);

  useEffect(() => {
    apiClient.getGapGraph().then(setGraphData).catch(() => null);
  }, []);

  const filteredGaps = useMemo(() => {
    return gaps.filter((g) => {
      if (selectedPrograms.size > 0 && !g.relatedPrograms.some((p) => selectedPrograms.has(p))) return false;
      if (selectedConfidences.size > 0 && !selectedConfidences.has(g.problemEvidenceConfidence)) return false;
      if (selectedFeasibilities.size > 0 && !selectedFeasibilities.has(g.feasibilityAssessment)) return false;
      if (clusterFilter && g.cluster !== clusterFilter) return false;
      return true;
    });
  }, [gaps, selectedPrograms, selectedConfidences, selectedFeasibilities, clusterFilter]);

  const selectedGap = useMemo(
    () => RESEARCH_GAPS.find((g) => g.id === focusedId) ?? RESEARCH_GAPS[0]!,
    [focusedId],
  );

  const comparedGaps = useMemo(
    () => compareIds.map((id) => RESEARCH_GAPS.find((g) => g.id === id)).filter(Boolean) as ResearchGap[],
    [compareIds],
  );

  const clusters = useMemo(() => Array.from(new Set(RESEARCH_GAPS.map((g) => g.cluster))), []);

  const toggleSet = <T,>(setter: React.Dispatch<React.SetStateAction<Set<T>>>, value: T) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
  };

  const toggleCompare = (id: GapId) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 4) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const selectGap = (id: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('focus', id);
      return next;
    });
  };

  const hasActiveFilters =
    query.length > 0 ||
    selectedPrograms.size > 0 ||
    selectedConfidences.size > 0 ||
    selectedFeasibilities.size > 0 ||
    clusterFilter !== '';

  const clearFilters = () => {
    setQuery('');
    setSelectedPrograms(new Set());
    setSelectedConfidences(new Set());
    setSelectedFeasibilities(new Set());
    setClusterFilter('');
  };

  const grouped = useMemo(() => {
    if (!groupByCluster) return [{ label: 'All Matching Gaps', items: filteredGaps }];
    const map = new Map<string, ResearchGap[]>();
    for (const g of filteredGaps) {
      const list = map.get(g.cluster) ?? [];
      list.push(g);
      map.set(g.cluster, list);
    }
    return Array.from(map.entries()).map(([label, items]) => ({ label, items }));
  }, [filteredGaps, groupByCluster]);

  const compareRows = useMemo(() => {
    const clustersDiffer = new Set(comparedGaps.map((g) => g.cluster)).size > 1;
    const qualsDiffer =
      new Set(
        comparedGaps.map(
          (g) => `${g.problemEvidenceConfidence}|${g.feasibilityAssessment}|${g.noveltyAssessment}`,
        ),
      ).size > 1;
    const progsDiffer = new Set(comparedGaps.map((g) => g.relatedPrograms.join(','))).size > 1;

    return [
      { key: 'Unresolved Question', differs: true, render: (g: ResearchGap) => g.unresolvedQuestion, tone: 'text-[#F1F5F9]' },
      { key: 'Thematic Cluster', differs: clustersDiffer, render: (g: ResearchGap) => g.cluster, tone: 'text-[#CBD5E1]' },
      {
        key: 'Programs',
        differs: progsDiffer,
        render: (g: ResearchGap) => g.relatedPrograms.map((p) => `Program ${p}`).join(', '),
        tone: 'font-mono-data text-[#2DD4BF]',
      },
      {
        key: 'Qualitative Rubric',
        differs: qualsDiffer,
        render: (g: ResearchGap) =>
          `Conf: ${g.problemEvidenceConfidence} · Feas: ${g.feasibilityAssessment} · Nov: ${g.noveltyAssessment}`,
        tone: 'font-mono-data text-[#94A3B8]',
      },
      { key: 'Key Evaluation Criterion', differs: true, render: (g: ResearchGap) => g.evaluationCriteria[0] ?? '—', tone: 'text-[#CBD5E1]' },
      { key: 'Primary Falsification Condition', differs: true, render: (g: ResearchGap) => g.falsificationConditions[0] ?? '—', tone: 'text-[#FBBF24]' },
    ];
  }, [comparedGaps]);

  return (
    <div className="space-y-5">
      {/* Header & Multi-Select Analytical Filter Workbench */}
      <section className="instrument-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E2936] pb-3">
          <div>
            <h1 className="text-xl font-semibold text-[#F1F5F9]">Research Gap Explorer (G01–G13)</h1>
            <p className="text-xs text-[#94A3B8]">
              Filter by research program, confidence, feasibility, or cluster; compare up to 4 gaps side-by-side and inspect causal graph linkages.
            </p>
          </div>
          <ProvenanceBadge provenance="source_document" />
        </div>

        {/* Search, Cluster, Sort, Group */}
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <label className="relative flex items-center lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search G01, brownout, AoI, correlation..."
              aria-label="Search research gaps"
              className="w-full rounded border border-[#2C3A4E] bg-[#0B1017] py-2 pr-3 pl-8 text-xs text-[#F1F5F9]"
            />
          </label>

          <select
            value={clusterFilter}
            onChange={(e) => setClusterFilter(e.target.value)}
            aria-label="Filter by thematic cluster"
            className="rounded border border-[#2C3A4E] bg-[#0B1017] px-3 py-2 text-xs text-[#F1F5F9]"
          >
            <option value="">All Thematic Clusters</option>
            {clusters.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'id' | 'novelty' | 'feasibility')}
            aria-label="Sort research gaps"
            className="rounded border border-[#2C3A4E] bg-[#0B1017] px-3 py-2 text-xs text-[#F1F5F9]"
          >
            <option value="id">Sort: Gap ID (G01–G13)</option>
            <option value="novelty">Sort: Novelty (Qualitative)</option>
            <option value="feasibility">Sort: Feasibility (Qualitative)</option>
          </select>

          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setGroupByCluster((v) => !v)}
              aria-pressed={groupByCluster}
              className={`btn-press flex-1 rounded border px-3 py-2 text-xs font-medium ${
                groupByCluster
                  ? 'border-[#14B8A6]/60 bg-[#14B8A6]/15 text-[#2DD4BF]'
                  : 'border-[#2C3A4E] bg-[#161E2B] text-[#CBD5E1]'
              }`}
            >
              {groupByCluster ? 'Grouped' : 'Group Cluster'}
            </button>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                aria-label="Clear gap filters"
                className="inline-flex items-center justify-center rounded border border-[#2C3A4E] bg-[#161E2B] px-2.5 text-xs text-[#94A3B8] hover:text-[#F1F5F9]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Multi-Select Facet Chips */}
        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[#1E2936] pt-3 text-[11px]">
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-1 font-medium text-[#94A3B8]">Programs:</span>
            {(['A', 'B', 'C', 'D'] as ProgramId[]).map((pid) => {
              const active = selectedPrograms.has(pid);
              return (
                <button
                  key={pid}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleSet(setSelectedPrograms, pid)}
                  className={`rounded border px-2 py-0.5 font-mono-data transition-colors ${
                    active
                      ? 'border-[#14B8A6] bg-[#14B8A6]/20 text-[#2DD4BF]'
                      : 'border-[#2C3A4E] bg-[#0B1017] text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  P-{pid}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-1 font-medium text-[#94A3B8]">Confidence:</span>
            {QUAL_LEVELS.slice(0, 3).map((lvl) => {
              const active = selectedConfidences.has(lvl);
              return (
                <button
                  key={`c-${lvl}`}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleSet(setSelectedConfidences, lvl)}
                  className={`rounded border px-2 py-0.5 transition-colors ${
                    active
                      ? 'border-[#34D399] bg-[#10B981]/20 text-[#34D399]'
                      : 'border-[#2C3A4E] bg-[#0B1017] text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {lvl}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-1 font-medium text-[#94A3B8]">Feasibility:</span>
            {QUAL_LEVELS.slice(1).map((lvl) => {
              const active = selectedFeasibilities.has(lvl);
              return (
                <button
                  key={`f-${lvl}`}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleSet(setSelectedFeasibilities, lvl)}
                  className={`rounded border px-2 py-0.5 transition-colors ${
                    active
                      ? 'border-[#38BDF8] bg-[#38BDF8]/20 text-[#38BDF8]'
                      : 'border-[#2C3A4E] bg-[#0B1017] text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {lvl}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Main Split: Gap Ledger (5 cols) + Gap Monograph Inspector (7 cols) */}
      <div className="grid gap-5 xl:grid-cols-12">
        <div className="instrument-panel overflow-hidden xl:col-span-5">
          <div className="flex items-center justify-between border-b border-[#1E2936] bg-[#0B1017] px-4 py-2.5 text-xs text-[#94A3B8]">
            <span>Showing {filteredGaps.length} of 13 research gaps</span>
            <span className="font-mono-data text-[11px] text-[#2DD4BF]">{compareIds.length}/4 compared</span>
          </div>
          <div className="max-h-[700px] divide-y divide-[#1E2936] overflow-y-auto">
            {filteredGaps.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#94A3B8]">
                No research gaps match the selected multi-facet filters.
              </div>
            ) : (
              grouped.map((grp) => (
                <div key={grp.label}>
                  {groupByCluster && (
                    <div className="border-b border-[#1E2936] bg-[#161E2B] px-4 py-1.5 text-[11px] font-semibold text-[#2DD4BF]">
                      {grp.label}
                    </div>
                  )}
                  {grp.items.map((g) => {
                    const isFocused = g.id === selectedGap.id;
                    const isCompared = compareIds.includes(g.id);
                    return (
                      <div
                        key={g.id}
                        className={`flex items-start gap-3 px-4 py-3 transition-colors ${
                          isFocused ? 'border-l-2 border-l-[#14B8A6] bg-[#14B8A6]/10' : 'hover-row'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isCompared}
                          onChange={() => toggleCompare(g.id)}
                          aria-label={`Include ${g.id} in side-by-side comparison`}
                          className="mt-1 h-4 w-4 accent-[#14B8A6]"
                        />
                        <button
                          type="button"
                          onClick={() => selectGap(g.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-data text-xs font-semibold text-[#2DD4BF]">{g.id}</span>
                            <span className="font-mono-data text-[10px] text-[#64748B]">
                              {g.relatedPrograms.map((p) => `P-${p}`).join(' · ')}
                            </span>
                          </div>
                          <div className="mt-0.5 text-sm font-medium text-[#F1F5F9]">{g.title}</div>
                          <div className="mt-1 flex flex-wrap gap-3 font-mono-data text-[10px] text-[#94A3B8]">
                            <span>Conf:{g.problemEvidenceConfidence}</span>
                            <span>Feas:{g.feasibilityAssessment}</span>
                            <span>Nov:{g.noveltyAssessment}</span>
                          </div>
                        </button>
                      </div>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Monograph Inspector */}
        <motion.article
          key={selectedGap.id}
          initial={{ opacity: 0, transform: 'translateY(4px)' }}
          animate={{ opacity: 1, transform: 'translateY(0px)' }}
          transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
          className="instrument-panel overflow-hidden xl:col-span-7"
        >
          <div className="border-b border-[#1E2936] p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded border border-[#14B8A6]/50 bg-[#14B8A6]/15 px-2 py-0.5 font-mono-data text-xs font-semibold text-[#2DD4BF]">
                    {selectedGap.id}
                  </span>
                  <span className="text-xs text-[#94A3B8]">{selectedGap.cluster}</span>
                </div>
                <h2 className="mt-2 text-lg font-semibold text-[#F1F5F9]">{selectedGap.title}</h2>
              </div>
              <ProvenanceBadge provenance={selectedGap.provenance} />
            </div>

            <div className="mt-4 border-l-2 border-[#14B8A6] bg-[#0B1017] px-3.5 py-2.5">
              <div className="text-[11px] font-medium text-[#2DD4BF]">Precise Unresolved Question</div>
              <p className="mt-0.5 text-sm leading-relaxed text-[#F1F5F9]">{selectedGap.unresolvedQuestion}</p>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[#94A3B8]">{selectedGap.summary}</p>
          </div>

          {/* 3-Cell Hairline Qualitative Meter Strip */}
          <div className="grid grid-cols-1 divide-y divide-[#1E2936] border-b border-[#1E2936] bg-[#0B1017] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <QualMeter label="Evidence Confidence (Qual.)" level={selectedGap.problemEvidenceConfidence} tone="text-[#34D399]" />
            <QualMeter label="Feasibility Assessment (Qual.)" level={selectedGap.feasibilityAssessment} tone="text-[#38BDF8]" />
            <QualMeter label="Novelty Assessment (Qual.)" level={selectedGap.noveltyAssessment} tone="text-[#FBBF24]" />
          </div>

          <div className="space-y-4 p-5 text-xs">
            <p className="text-[11px] text-[#64748B]">{selectedGap.qualitativeNote}</p>

            {/* Architectural 2x2 Comparative Grid (hairline cell separation, zero nested box noise) */}
            <div className="grid gap-px overflow-hidden rounded border border-[#1E2936] bg-[#1E2936] md:grid-cols-2">
              <div className="bg-[#10161F] p-3.5">
                <h3 className="font-semibold text-[#F1F5F9]">Existing Approaches</h3>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#CBD5E1]">
                  {selectedGap.existingApproaches.map((a) => <li key={a}>{a}</li>)}
                </ul>
              </div>
              <div className="bg-[#10161F] p-3.5">
                <h3 className="font-semibold text-[#FDA4AF]">Existing Limitations</h3>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#CBD5E1]">
                  {selectedGap.existingLimitations.map((l) => <li key={l}>{l}</li>)}
                </ul>
              </div>
              <div className="bg-[#10161F] p-3.5">
                <h3 className="font-semibold text-[#2DD4BF]">Candidate Research Approaches</h3>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#CBD5E1]">
                  {selectedGap.candidateApproaches.map((c) => <li key={c}>{c}</li>)}
                </ul>
              </div>
              <div className="bg-[#10161F] p-3.5">
                <h3 className="font-semibold text-[#FBBF24]">Falsification Conditions</h3>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#CBD5E1]">
                  {selectedGap.falsificationConditions.map((f) => <li key={f}>{f}</li>)}
                </ul>
              </div>
            </div>

            <div>
              <h3 className="font-semibold text-[#F1F5F9]">Evaluation Criteria</h3>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#CBD5E1]">
                {selectedGap.evaluationCriteria.map((ec) => <li key={ec}>{ec}</li>)}
              </ul>
            </div>

            <div className="grid gap-4 border-t border-[#1E2936] pt-4 md:grid-cols-2">
              <div>
                <h3 className="font-semibold text-[#F1F5F9]">Justified Gap Linkages</h3>
                <div className="mt-1.5 divide-y divide-[#1E2936] rounded border border-[#1E2936] bg-[#0B1017]">
                  {selectedGap.relatedGaps.map((rel) => (
                    <div key={rel.targetGapId} className="p-2.5">
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => selectGap(rel.targetGapId)}
                          className="font-mono-data font-semibold text-[#2DD4BF] hover:underline"
                        >
                          {rel.targetGapId}
                        </button>
                        <span className="font-mono-data text-[10px] text-[#64748B]">
                          {rel.relationshipType.replaceAll('_', ' ')}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#94A3B8]">{rel.justification}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="font-semibold text-[#F1F5F9]">Supporting Verified Publications</h3>
                <div className="mt-1.5 divide-y divide-[#1E2936] rounded border border-[#1E2936] bg-[#0B1017]">
                  {selectedGap.supportingPublicationIds.map((pid) => {
                    const pub = VERIFIED_PUBLICATIONS.find((p) => p.id === pid);
                    if (!pub) return null;
                    return (
                      <div key={pid} className="p-2.5">
                        <Link
                          to={`/literature?search=${encodeURIComponent(pub.title.slice(0, 24))}`}
                          className="font-medium text-[#F1F5F9] hover:text-[#2DD4BF]"
                        >
                          {pub.title}
                        </Link>
                        <div className="mt-0.5 font-mono-data text-[10px] text-[#94A3B8]">
                          {pub.authors[0]} ({pub.year ?? 'n.d.'}) · {pub.doi ? `DOI: ${pub.doi}` : 'Partial metadata'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </motion.article>
      </div>

      {/* Difference-Highlighted Side-by-Side Comparison */}
      <section className="instrument-panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E2936] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <GitCompareArrows className="h-4 w-4 text-[#14B8A6]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[#F1F5F9]">Side-by-Side Research Gap Comparison</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setDiffOnly((v) => !v)}
              aria-pressed={diffOnly}
              className={`rounded border px-2.5 py-1 text-[11px] font-medium ${
                diffOnly
                  ? 'border-[#14B8A6]/60 bg-[#14B8A6]/15 text-[#2DD4BF]'
                  : 'border-[#2C3A4E] bg-[#161E2B] text-[#94A3B8]'
              }`}
            >
              {diffOnly ? 'Differences Only: ON' : 'Highlight Differences'}
            </button>
            {comparedGaps.map((cg) => (
              <span
                key={cg.id}
                className="inline-flex items-center gap-1 rounded border border-[#14B8A6]/40 bg-[#14B8A6]/15 px-2 py-0.5 font-mono-data text-xs text-[#2DD4BF]"
              >
                {cg.id}
                {compareIds.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove ${cg.id} from comparison`}
                    onClick={() => toggleCompare(cg.id)}
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </span>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#1E2936] bg-[#0B1017] text-[#94A3B8]">
                <th className="w-44 px-4 py-2.5 font-medium">Dimension</th>
                {comparedGaps.map((cg) => (
                  <th key={cg.id} className="min-w-60 px-4 py-2.5 font-semibold text-[#F1F5F9]">
                    <span className="font-mono-data text-[#2DD4BF]">{cg.id}</span> — {cg.title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2936]">
              {compareRows
                .filter((row) => !diffOnly || row.differs)
                .map((row) => (
                  <tr key={row.key} className={row.differs ? '' : 'opacity-65'}>
                    <td className="px-4 py-2.5 font-medium text-[#94A3B8]">{row.key}</td>
                    {comparedGaps.map((cg) => (
                      <td key={cg.id} className={`px-4 py-2.5 align-top ${row.tone}`}>
                        {row.render(cg)}
                      </td>
                    ))}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Interactive D3 Force Relationship Graph */}
      {graphData && (
        <GapRelationshipGraph
          data={graphData}
          selectedGapId={selectedGap.id}
          onSelectGap={(id) => selectGap(id)}
          onSelectProgram={(progId) => {
            const p = progId.replace('PROG-', '') as ProgramId;
            toggleSet(setSelectedPrograms, p);
          }}
        />
      )}
    </div>
  );
}
