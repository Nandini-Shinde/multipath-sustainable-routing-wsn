import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  RESEARCH_GAPS,
  RESEARCH_PROGRAMS,
  VERIFIED_PUBLICATIONS,
  type ProgramId,
  type ResearchProgram,
} from '@wsn-lab/shared';
import { CheckCircle2, PlusCircle, Trash2 } from 'lucide-react';
import { apiClient, type WorkspaceHypothesis, type WorkspaceProject } from '../api/client';
import { ProvenanceBadge } from '../components/ProvenanceBadge';

const NEXT_STATUS: Record<WorkspaceHypothesis['status'], WorkspaceHypothesis['status']> = {
  draft: 'testing',
  testing: 'supported',
  supported: 'falsified',
  falsified: 'draft',
};

export function ProgramsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [programs, setPrograms] = useState<ResearchProgram[]>(RESEARCH_PROGRAMS);
  const [projects, setProjects] = useState<WorkspaceProject[]>([]);

  const activeId = ((searchParams.get('program') as ProgramId | null) ?? 'A') as ProgramId;
  const activeProg = programs.find((p) => p.id === activeId) ?? programs[0]!;

  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [hypTitle, setHypTitle] = useState('');
  const [hypStatement, setHypStatement] = useState('');
  const [hypFalsification, setHypFalsification] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadProjects = () => {
    apiClient
      .getProjects()
      .then((res) => {
        setProjects(res.items);
        if (!selectedProjectId && res.items[0]) setSelectedProjectId(res.items[0].id);
      })
      .catch(() => null);
  };

  useEffect(() => {
    apiClient.getPrograms().then((res) => setPrograms(res.items)).catch(() => null);
    loadProjects();
  }, []);

  const allHypotheses = useMemo(() => projects.flatMap((p) => p.hypotheses), [projects]);

  const handleSaveHypothesis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProjectId) return;
    setSaving(true);
    setFeedback(null);
    try {
      await apiClient.createHypothesis(selectedProjectId, {
        title: hypTitle,
        statement: hypStatement,
        programId: activeProg.id,
        gapIds: activeProg.primaryGapIds,
        falsificationCriteria: hypFalsification,
        status: 'draft',
      });
      const updated = await apiClient.getProjects();
      setProjects(updated.items);
      setHypTitle('');
      setHypStatement('');
      setHypFalsification('');
      setFeedback(`Hypothesis persisted to workspace project for ${activeProg.code}.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to save hypothesis.');
    } finally {
      setSaving(false);
    }
  };

  const handleCycleStatus = async (h: WorkspaceHypothesis) => {
    const next = NEXT_STATUS[h.status];
    try {
      await apiClient.updateHypothesis(h.id, { status: next });
      loadProjects();
    } catch {
      // ignore error silently
    }
  };

  const handleDeleteHypothesis = async (id: string) => {
    try {
      await apiClient.deleteHypothesis(id);
      loadProjects();
    } catch {
      // ignore error silently
    }
  };

  return (
    <div className="space-y-5">
      {/* Program Stepper & Gap Coverage Strip */}
      <section className="instrument-panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E2936] p-5">
          <div>
            <h1 className="text-xl font-semibold text-[#F1F5F9]">Research Program Explorer (Programs A–D)</h1>
            <p className="text-xs text-[#94A3B8]">
              Structured research programs combining complementary gaps, evaluation boundaries, qualitative difficulty labels, and persisted hypothesis tracking.
            </p>
          </div>
          <ProvenanceBadge provenance="source_document" />
        </div>

        {/* Connected Architectural 4-Column Stepper */}
        <div
          className="grid divide-y divide-[#1E2936] sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4"
          role="tablist"
          aria-label="Research programs"
        >
          {programs.map((p, idx) => {
            const active = p.id === activeProg.id;
            const hypCount = allHypotheses.filter((h) => h.programId === p.id).length;
            return (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSearchParams({ program: p.id })}
                className={`relative p-4 text-left transition-colors ${
                  active ? 'bg-[#14B8A6]/12 text-[#F1F5F9]' : 'bg-[#0B1017] text-[#94A3B8] hover:bg-[#121A24]'
                }`}
              >
                {active && <div className="absolute inset-x-0 top-0 h-0.5 bg-[#14B8A6]" aria-hidden="true" />}
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-data text-xs font-semibold text-[#2DD4BF]">
                    0{idx + 1} · {p.code}
                  </span>
                  <span className="font-mono-data text-[10px] text-[#FBBF24]">{p.difficultyAssessment}</span>
                </div>
                <div className="mt-1.5 text-xs font-semibold text-[#F1F5F9]">{p.title}</div>
                <div className="mt-2 flex items-center justify-between font-mono-data text-[10px] text-[#64748B]">
                  <span>{p.primaryGapIds.join(' · ')}</span>
                  <span className="text-[#94A3B8]">{hypCount} hyp</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Cross-Gap Allocation Strip */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[#1E2936] bg-[#090D12] px-5 py-2.5 text-[11px]">
          <span className="mr-2 text-[#94A3B8]">Gap Coverage ({activeProg.code}):</span>
          {RESEARCH_GAPS.map((g) => {
            const inActive = activeProg.primaryGapIds.includes(g.id);
            return (
              <Link
                key={g.id}
                to={`/gaps?focus=${g.id}`}
                title={g.title}
                className={`rounded border px-1.5 py-0.5 font-mono-data transition-colors ${
                  inActive
                    ? 'border-[#14B8A6] bg-[#14B8A6]/20 font-semibold text-[#2DD4BF]'
                    : 'border-[#1E2936] bg-[#0B1017] text-[#64748B] hover:text-[#CBD5E1]'
                }`}
              >
                {g.id}
              </Link>
            );
          })}
        </div>
      </section>

      {/* Monograph + Hypothesis Workbench */}
      <div className="grid gap-5 xl:grid-cols-12">
        <motion.article
          key={activeProg.id}
          initial={{ opacity: 0, transform: 'translateY(4px)' }}
          animate={{ opacity: 1, transform: 'translateY(0px)' }}
          transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
          className="instrument-panel space-y-4 p-5 xl:col-span-7"
        >
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#1E2936] pb-3">
            <div>
              <span className="font-mono-data text-xs font-semibold text-[#2DD4BF]">{activeProg.code}</span>
              <h2 className="mt-1 text-lg font-semibold text-[#F1F5F9]">{activeProg.title}</h2>
            </div>
            <span className="rounded border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-2.5 py-1 text-xs text-[#FBBF24]">
              Difficulty (Qualitative): {activeProg.difficultyAssessment}
            </span>
          </div>

          <div className="border-l-2 border-[#14B8A6] bg-[#0B1017] px-3.5 py-2.5">
            <div className="text-[11px] font-semibold text-[#2DD4BF]">Central Research Question</div>
            <p className="mt-1 text-sm leading-relaxed text-[#F1F5F9]">{activeProg.researchQuestion}</p>
          </div>

          <div className="grid gap-4 text-xs md:grid-cols-2">
            <div>
              <h3 className="font-semibold text-[#F1F5F9]">Scientific Motivation</h3>
              <p className="mt-1 leading-relaxed text-[#94A3B8]">{activeProg.motivation}</p>
            </div>
            <div>
              <h3 className="font-semibold text-[#F1F5F9]">Minimum Publishable Contribution</h3>
              <p className="mt-1 leading-relaxed text-[#94A3B8]">{activeProg.minimumContribution}</p>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-[#F1F5F9]">Mandatory Evaluation Requirements</h3>
            <ul className="mt-2 divide-y divide-[#1E2936] rounded border border-[#1E2936] bg-[#0B1017] text-xs text-[#CBD5E1]">
              {activeProg.evaluationRequirements.map((req) => (
                <li key={req} className="flex items-start gap-2.5 px-3 py-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#14B8A6]" aria-hidden="true" />
                  <span>{req}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="grid gap-4 border-t border-[#1E2936] pt-4 md:grid-cols-2">
            <div>
              <h3 className="text-xs font-semibold text-[#F1F5F9]">Primary Gaps</h3>
              <div className="mt-2 divide-y divide-[#1E2936] rounded border border-[#1E2936] bg-[#0B1017]">
                {activeProg.primaryGapIds.map((gid) => {
                  const g = RESEARCH_GAPS.find((x) => x.id === gid);
                  return (
                    <div key={gid} className="px-3 py-2 text-xs">
                      <Link to={`/gaps?focus=${gid}`} className="font-mono-data font-semibold text-[#2DD4BF] hover:underline">
                        {gid}
                      </Link>
                      <span className="ml-2 text-[#E2E8F0]">{g?.title}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-[#FDA4AF]">Limitations &amp; Difficulty Rationale</h3>
              <p className="mt-1.5 text-xs text-[#94A3B8]">{activeProg.difficultyRationale}</p>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-[#94A3B8]">
                {activeProg.potentialLimitations.map((lim) => <li key={lim}>{lim}</li>)}
              </ul>
            </div>
          </div>

          <div className="border-t border-[#1E2936] pt-3">
            <h3 className="text-xs font-semibold text-[#F1F5F9]">Verified Supporting Literature</h3>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {activeProg.relatedPublicationIds.map((pid) => {
                const pub = VERIFIED_PUBLICATIONS.find((p) => p.id === pid);
                if (!pub) return null;
                return (
                  <Link
                    key={pid}
                    to={`/literature?search=${encodeURIComponent(pub.title.slice(0, 24))}`}
                    className="rounded border border-[#2C3A4E] bg-[#0B1017] px-2.5 py-1 text-xs text-[#E2E8F0] hover:border-[#14B8A6]/60"
                  >
                    {pub.authors[0]?.split(' ').pop()} ({pub.year ?? 'n.d.'}) · {pub.title.slice(0, 32)}…
                  </Link>
                );
              })}
            </div>
          </div>
        </motion.article>

        {/* Persisted Hypothesis Workbench */}
        <section className="instrument-panel p-5 xl:col-span-5">
          <div className="flex items-center justify-between gap-2 border-b border-[#1E2936] pb-3">
            <h2 className="text-sm font-semibold text-[#F1F5F9]">Research Hypothesis Workbench</h2>
            <ProvenanceBadge provenance="user_hypothesis" compact />
          </div>
          <p className="mt-2 text-xs text-[#94A3B8]">
            Draft falsifiable hypotheses linked to {activeProg.code} and persist them in SQLite/PostgreSQL.
          </p>

          <form onSubmit={handleSaveHypothesis} className="mt-4 space-y-3">
            <div>
              <label htmlFor="prog-project-select" className="mb-1 block text-xs font-medium text-[#94A3B8]">
                Target Workspace Project
              </label>
              <select
                id="prog-project-select"
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-3 py-2 text-xs text-[#F1F5F9]"
              >
                {projects.map((proj) => (
                  <option key={proj.id} value={proj.id}>{proj.title}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="hyp-title" className="mb-1 block text-xs font-medium text-[#94A3B8]">
                Hypothesis Title
              </label>
              <input
                id="hyp-title"
                type="text"
                required
                minLength={3}
                value={hypTitle}
                onChange={(e) => setHypTitle(e.target.value)}
                placeholder={`e.g., ${activeProg.code} telemetry break-even threshold…`}
                className="w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-3 py-2 text-xs text-[#F1F5F9]"
              />
            </div>

            <div>
              <label htmlFor="hyp-statement" className="mb-1 block text-xs font-medium text-[#94A3B8]">
                Testable Claim / Mechanism
              </label>
              <textarea
                id="hyp-statement"
                required
                minLength={10}
                rows={3}
                value={hypStatement}
                onChange={(e) => setHypStatement(e.target.value)}
                placeholder="Specify topology regime, independent variables, and predicted service-equivalent outcome…"
                className="w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-3 py-2 text-xs text-[#F1F5F9]"
              />
            </div>

            <div>
              <label htmlFor="hyp-falsify" className="mb-1 block text-xs font-medium text-[#94A3B8]">
                Falsification Condition
              </label>
              <textarea
                id="hyp-falsify"
                required
                minLength={5}
                rows={2}
                value={hypFalsification}
                onChange={(e) => setHypFalsification(e.target.value)}
                placeholder="Condition under which multi-seed confidence intervals refute this hypothesis…"
                className="w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-3 py-2 text-xs text-[#F1F5F9]"
              />
            </div>

            {feedback && (
              <div role="status" className="rounded border border-[#14B8A6]/40 bg-[#14B8A6]/10 px-3 py-2 text-xs text-[#2DD4BF]">
                {feedback}
              </div>
            )}

            <button
              type="submit"
              disabled={saving || !selectedProjectId}
              className="btn-press inline-flex min-h-10 w-full items-center justify-center gap-2 rounded bg-[#14B8A6] px-4 py-2 text-xs font-semibold text-[#061214] hover:bg-[#2DD4BF] disabled:opacity-50"
            >
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              <span>{saving ? 'Saving Hypothesis…' : 'Save Hypothesis to Workspace'}</span>
            </button>
          </form>

          {/* Existing Hypotheses with status toggle */}
          <div className="mt-5 border-t border-[#1E2936] pt-4">
            <h3 className="text-xs font-semibold text-[#F1F5F9]">Saved Hypotheses for {activeProg.code}</h3>
            <div className="mt-2 divide-y divide-[#1E2936] rounded border border-[#1E2936] bg-[#0B1017]">
              {allHypotheses
                .filter((h) => h.programId === activeProg.id)
                .map((h) => (
                  <div key={h.id} className="p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#F1F5F9]">{h.title}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCycleStatus(h)}
                          title="Click to cycle hypothesis validation status"
                          className="rounded border border-[#2C3A4E] bg-[#161E2B] px-1.5 py-0.5 font-mono-data text-[10px] uppercase text-[#2DD4BF] hover:border-[#14B8A6]"
                        >
                          {h.status}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteHypothesis(h.id)}
                          aria-label={`Delete hypothesis ${h.title}`}
                          className="text-[#94A3B8] hover:text-[#F43F5E]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <p className="mt-1 text-[#94A3B8]">{h.statement}</p>
                    <p className="mt-1 text-[11px] text-[#FBBF24]">Falsify: {h.falsificationCriteria}</p>
                  </div>
                ))}
              {allHypotheses.filter((h) => h.programId === activeProg.id).length === 0 && (
                <p className="p-3 text-xs text-[#64748B]">No hypotheses saved for {activeProg.code} yet.</p>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
