import { useEffect, useMemo, useState } from 'react';
import { RESEARCH_GAPS, type GapId } from '@wsn-lab/shared';
import { FolderPlus, Plus, Search, Trash2 } from 'lucide-react';
import { apiClient, type SimulationListItem, type WorkspaceProject } from '../api/client';
import { ProvenanceBadge } from '../components/ProvenanceBadge';
import { usePreferences } from '../context/PreferencesContext';

const STATUS_TABS: Array<'all' | WorkspaceProject['status']> = ['all', 'planning', 'simulating', 'analyzing', 'archived'];

export function WorkspacePage() {
  const { formatEnergy } = usePreferences();
  const [projects, setProjects] = useState<WorkspaceProject[]>([]);
  const [activeId, setActiveId] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | WorkspaceProject['status']>('all');
  const [noteQuery, setNoteQuery] = useState('');
  const [sims, setSims] = useState<SimulationListItem[]>([]);

  // New project form
  const [newProjTitle, setNewProjTitle] = useState('');
  const [newProjDesc, setNewProjDesc] = useState('');
  const [newProjProg, setNewProjProg] = useState<string>('A');

  // New hypothesis form
  const [hypTitle, setHypTitle] = useState('');
  const [hypStatement, setHypStatement] = useState('');
  const [hypFalsify, setHypFalsify] = useState('');

  // New note form
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteGap, setNoteGap] = useState<string>('G01');
  const [noteSim, setNoteSim] = useState<string>('');

  const loadWorkspace = async () => {
    const [pRes, sRes] = await Promise.all([apiClient.getProjects(), apiClient.getSimulations()]);
    setProjects(pRes.items);
    setSims(sRes.items);
    if (pRes.items.length > 0 && (!activeId || !pRes.items.some((x) => x.id === activeId))) {
      setActiveId(pRes.items[0]!.id);
    }
  };

  useEffect(() => {
    loadWorkspace().catch(() => null);
  }, []);

  const filteredProjects = useMemo(
    () => (statusFilter === 'all' ? projects : projects.filter((p) => p.status === statusFilter)),
    [projects, statusFilter],
  );

  const activeProject =
    filteredProjects.find((p) => p.id === activeId) ??
    filteredProjects[0] ??
    projects.find((p) => p.id === activeId) ??
    projects[0] ??
    null;

  const filteredNotes = useMemo(() => {
    if (!activeProject) return [];
    const q = noteQuery.trim().toLowerCase();
    if (!q) return activeProject.notes;
    return activeProject.notes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        (n.linkedGapId ?? '').toLowerCase().includes(q),
    );
  }, [activeProject, noteQuery]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const created = await apiClient.createProject({
      title: newProjTitle,
      description: newProjDesc,
      programId: newProjProg || null,
      selectedGapIds: ['G01'],
      status: 'planning',
    });
    setNewProjTitle('');
    setNewProjDesc('');
    setStatusFilter('all');
    setProjects((prev) => [created, ...prev]);
    setActiveId(created.id);
  };

  const handleToggleProjectGap = async (gapId: GapId) => {
    if (!activeProject) return;
    const exists = activeProject.selectedGapIds.includes(gapId);
    const nextGaps = exists
      ? activeProject.selectedGapIds.filter((g) => g !== gapId)
      : [...activeProject.selectedGapIds, gapId];
    const updated = await apiClient.updateProject(activeProject.id, { selectedGapIds: nextGaps });
    setProjects((prev) => prev.map((p) => (p.id === activeProject.id ? updated : p)));
  };

  const handleStatusChange = async (status: WorkspaceProject['status']) => {
    if (!activeProject) return;
    const updated = await apiClient.updateProject(activeProject.id, { status });
    setProjects((prev) => prev.map((p) => (p.id === activeProject.id ? updated : p)));
  };

  const handleAddHypothesis = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject) return;
    await apiClient.createHypothesis(activeProject.id, {
      title: hypTitle,
      statement: hypStatement,
      programId: activeProject.programId,
      gapIds: activeProject.selectedGapIds,
      falsificationCriteria: hypFalsify,
      status: 'draft',
    });
    setHypTitle('');
    setHypStatement('');
    setHypFalsify('');
    await loadWorkspace();
  };

  const handleHypothesisStatus = async (hypId: string, status: string) => {
    await apiClient.updateHypothesis(hypId, { status });
    await loadWorkspace();
  };

  const handleDeleteHypothesis = async (hypId: string) => {
    await apiClient.deleteHypothesis(hypId);
    await loadWorkspace();
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject) return;
    await apiClient.createNote(activeProject.id, {
      title: noteTitle,
      content: noteContent,
      linkedGapId: noteGap || null,
      linkedSimulationId: noteSim || null,
    });
    setNoteTitle('');
    setNoteContent('');
    await loadWorkspace();
  };

  const handleDeleteNote = async (noteId: string) => {
    await apiClient.deleteNote(noteId);
    await loadWorkspace();
  };

  const handleDeleteProject = async (id: string) => {
    await apiClient.deleteProject(id);
    await loadWorkspace();
  };

  return (
    <div className="space-y-5">
      <section className="instrument-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold text-[#F1F5F9]">Persistent Research Workspace</h1>
              <ProvenanceBadge provenance="user_hypothesis" compact />
            </div>
            <p className="mt-1 text-xs text-[#94A3B8]">
              Research projects, linked gaps, falsifiable hypotheses, and run-linked field notes persist directly to the relational database.
            </p>
          </div>
          <div className="inline-flex flex-wrap gap-1 rounded border border-[#2C3A4E] bg-[#0B1017] p-0.5 text-[11px]">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`rounded px-2.5 py-1 capitalize ${
                  statusFilter === tab ? 'bg-[#161E2B] text-[#2DD4BF]' : 'text-[#94A3B8]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-12">
        {/* Left Rail: Projects List & New Project Form */}
        <div className="space-y-4 xl:col-span-4">
          <section className="instrument-panel overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#1E2936] bg-[#0B1017] px-4 py-3 text-xs font-semibold text-[#F1F5F9]">
              <span>Research Projects ({filteredProjects.length})</span>
              <span className="font-mono-data text-[10px] text-[#64748B]">{projects.length} total</span>
            </div>
            <div className="divide-y divide-[#1E2936]">
              {filteredProjects.map((p) => {
                const active = activeProject?.id === p.id;
                return (
                  <div
                    key={p.id}
                    className={`flex items-start justify-between gap-2 px-4 py-3 ${
                      active ? 'border-l-2 border-l-[#14B8A6] bg-[#14B8A6]/10' : 'hover-row'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveId(p.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono-data text-[10px] uppercase text-[#2DD4BF]">{p.status}</span>
                        {p.programId && <span className="font-mono-data text-[10px] text-[#64748B]">Program {p.programId}</span>}
                      </div>
                      <div className="mt-0.5 text-sm font-medium text-[#F1F5F9]">{p.title}</div>
                      <div className="mt-1 text-[11px] text-[#94A3B8]">
                        {p.hypotheses.length} hypotheses · {p.notes.length} notes
                      </div>
                    </button>
                    {projects.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Delete project ${p.title}`}
                        onClick={() => handleDeleteProject(p.id)}
                        className="mt-1 rounded p-1 text-[#64748B] hover:text-[#F43F5E]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                );
              })}
              {filteredProjects.length === 0 && (
                <div className="p-4 text-center text-xs text-[#64748B]">
                  No projects match filter "{statusFilter}".
                </div>
              )}
            </div>
          </section>

          <form onSubmit={handleCreateProject} className="instrument-panel space-y-3 p-4 text-xs">
            <div className="flex items-center gap-2 font-semibold text-[#F1F5F9]">
              <FolderPlus className="h-4 w-4 text-[#14B8A6]" aria-hidden="true" />
              <span>Create Research Project</span>
            </div>
            <input
              type="text"
              required
              minLength={2}
              value={newProjTitle}
              onChange={(e) => setNewProjTitle(e.target.value)}
              placeholder="Project title…"
              aria-label="New project title"
              className="w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-3 py-2 text-[#F1F5F9]"
            />
            <textarea
              required
              minLength={4}
              rows={2}
              value={newProjDesc}
              onChange={(e) => setNewProjDesc(e.target.value)}
              placeholder="Research scope & research question…"
              aria-label="New project description"
              className="w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-3 py-2 text-[#F1F5F9]"
            />
            <div className="flex gap-2">
              <select
                value={newProjProg}
                onChange={(e) => setNewProjProg(e.target.value)}
                aria-label="Aligned research program"
                className="flex-1 rounded border border-[#2C3A4E] bg-[#0B1017] px-2.5 py-2"
              >
                <option value="A">Program A</option>
                <option value="B">Program B</option>
                <option value="C">Program C</option>
                <option value="D">Program D</option>
                <option value="">Independent</option>
              </select>
              <button
                type="submit"
                className="btn-press rounded bg-[#14B8A6] px-3 py-2 font-semibold text-[#061214]"
              >
                Create
              </button>
            </div>
          </form>
        </div>

        {/* Right Main Project Canvas */}
        <div className="space-y-5 xl:col-span-8">
          {activeProject ? (
            <>
              <section className="instrument-panel p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-[#F1F5F9]">{activeProject.title}</h2>
                    <p className="mt-1 text-xs text-[#94A3B8]">{activeProject.description}</p>
                  </div>
                  <select
                    aria-label="Project status"
                    value={activeProject.status}
                    onChange={(e) => handleStatusChange(e.target.value as WorkspaceProject['status'])}
                    className="rounded border border-[#2C3A4E] bg-[#0B1017] px-2.5 py-1.5 font-mono-data text-xs text-[#2DD4BF]"
                  >
                    <option value="planning">planning</option>
                    <option value="simulating">simulating</option>
                    <option value="analyzing">analyzing</option>
                    <option value="archived">archived</option>
                  </select>
                </div>

                {/* Linked Gap Tagging */}
                <div className="mt-4 border-t border-[#1E2936] pt-3">
                  <div className="mb-2 text-xs font-medium text-[#94A3B8]">Linked Research Gaps</div>
                  <div className="flex flex-wrap gap-1.5">
                    {RESEARCH_GAPS.map((g) => {
                      const active = activeProject.selectedGapIds.includes(g.id);
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => handleToggleProjectGap(g.id)}
                          aria-pressed={active}
                          className={`rounded border px-2 py-0.5 font-mono-data text-[11px] ${
                            active
                              ? 'border-[#14B8A6] bg-[#14B8A6]/15 text-[#2DD4BF]'
                              : 'border-[#1E2936] bg-[#0B1017] text-[#64748B] hover:text-[#F1F5F9]'
                          }`}
                        >
                          {g.id}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* Hypotheses Manager */}
              <section className="instrument-panel p-5">
                <h3 className="border-b border-[#1E2936] pb-2.5 text-sm font-semibold text-[#F1F5F9]">
                  Research Hypotheses ({activeProject.hypotheses.length})
                </h3>
                <div className="mt-3 divide-y divide-[#1E2936] rounded border border-[#1E2936] bg-[#0B1017]">
                  {activeProject.hypotheses.map((h) => (
                    <div key={h.id} className="p-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#F1F5F9]">{h.title}</span>
                        <div className="flex items-center gap-2">
                          <select
                            aria-label={`Status for ${h.title}`}
                            value={h.status}
                            onChange={(e) => handleHypothesisStatus(h.id, e.target.value)}
                            className="rounded border border-[#2C3A4E] bg-[#161E2B] px-2 py-0.5 font-mono-data text-[11px] text-[#2DD4BF]"
                          >
                            <option value="draft">draft</option>
                            <option value="testing">testing</option>
                            <option value="supported">supported</option>
                            <option value="falsified">falsified</option>
                          </select>
                          <button
                            type="button"
                            aria-label={`Delete hypothesis ${h.title}`}
                            onClick={() => handleDeleteHypothesis(h.id)}
                            className="rounded p-1 text-[#64748B] hover:text-[#F43F5E]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                      <p className="mt-1.5 text-[#CBD5E1]">{h.statement}</p>
                      <p className="mt-1 font-mono-data text-[11px] text-[#FBBF24]">
                        Falsification: {h.falsificationCriteria}
                      </p>
                    </div>
                  ))}
                  {activeProject.hypotheses.length === 0 && (
                    <p className="p-3 text-xs text-[#64748B]">No hypotheses attached yet.</p>
                  )}
                </div>

                <form onSubmit={handleAddHypothesis} className="mt-4 grid gap-2.5 border-t border-[#1E2936] pt-4 text-xs sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={hypTitle}
                    onChange={(e) => setHypTitle(e.target.value)}
                    placeholder="New hypothesis title…"
                    className="rounded border border-[#2C3A4E] bg-[#0B1017] px-3 py-2"
                  />
                  <input
                    type="text"
                    required
                    minLength={5}
                    value={hypFalsify}
                    onChange={(e) => setHypFalsify(e.target.value)}
                    placeholder="Explicit falsification condition…"
                    className="rounded border border-[#2C3A4E] bg-[#0B1017] px-3 py-2"
                  />
                  <textarea
                    required
                    minLength={10}
                    rows={2}
                    value={hypStatement}
                    onChange={(e) => setHypStatement(e.target.value)}
                    placeholder="Testable hypothesis statement…"
                    className="rounded border border-[#2C3A4E] bg-[#0B1017] px-3 py-2 sm:col-span-2"
                  />
                  <div className="flex justify-end sm:col-span-2">
                    <button
                      type="submit"
                      className="btn-press inline-flex items-center gap-1.5 rounded border border-[#14B8A6]/50 bg-[#14B8A6]/15 px-3 py-1.5 font-medium text-[#2DD4BF]"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Add Hypothesis</span>
                    </button>
                  </div>
                </form>
              </section>

              {/* Experiment Notes */}
              <section className="instrument-panel p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E2936] pb-3">
                  <h3 className="text-sm font-semibold text-[#F1F5F9]">
                    Research Notes &amp; Run Logs ({filteredNotes.length})
                  </h3>
                  <label className="relative flex items-center">
                    <Search className="pointer-events-none absolute left-2.5 h-3 w-3 text-[#64748B]" aria-hidden="true" />
                    <input
                      type="search"
                      value={noteQuery}
                      onChange={(e) => setNoteQuery(e.target.value)}
                      placeholder="Filter notes…"
                      aria-label="Filter research notes"
                      className="w-44 rounded border border-[#2C3A4E] bg-[#0B1017] py-1 pr-2.5 pl-7 text-xs text-[#F1F5F9]"
                    />
                  </label>
                </div>

                <div className="mt-3 divide-y divide-[#1E2936] rounded border border-[#1E2936] bg-[#0B1017]">
                  {filteredNotes.map((n) => {
                    const linkedRun = n.linkedSimulationId
                      ? sims.find((s) => s.id === n.linkedSimulationId)
                      : null;
                    return (
                      <div key={n.id} className="p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#F1F5F9]">{n.title}</span>
                          <div className="flex items-center gap-2 font-mono-data text-[11px] text-[#64748B]">
                            {n.linkedGapId && <span className="text-[#2DD4BF]">{n.linkedGapId}</span>}
                            {linkedRun && (
                              <span className="rounded border border-[#2C3A4E] bg-[#161E2B] px-1.5 py-0.5 text-[10px] text-[#38BDF8]">
                                {linkedRun.strategy_id} ({formatEnergy(linkedRun.total_energy_j)})
                              </span>
                            )}
                            <button
                              type="button"
                              aria-label={`Delete note ${n.title}`}
                              onClick={() => handleDeleteNote(n.id)}
                              className="rounded p-1 hover:text-[#F43F5E]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                        <p className="mt-1 text-[#CBD5E1]">{n.content}</p>
                      </div>
                    );
                  })}
                  {filteredNotes.length === 0 && (
                    <p className="p-3 text-xs text-[#64748B]">No research notes matching filter.</p>
                  )}
                </div>

                <form onSubmit={handleAddNote} className="mt-4 grid gap-2.5 border-t border-[#1E2936] pt-4 text-xs sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={noteTitle}
                    onChange={(e) => setNoteTitle(e.target.value)}
                    placeholder="Note title…"
                    className="rounded border border-[#2C3A4E] bg-[#0B1017] px-3 py-2"
                  />
                  <div className="flex gap-2">
                    <select
                      aria-label="Linked gap"
                      value={noteGap}
                      onChange={(e) => setNoteGap(e.target.value)}
                      className="w-1/2 rounded border border-[#2C3A4E] bg-[#0B1017] px-2 py-2"
                    >
                      <option value="">No Gap Link</option>
                      {RESEARCH_GAPS.map((g) => (
                        <option key={g.id} value={g.id}>{g.id}</option>
                      ))}
                    </select>
                    <select
                      aria-label="Linked simulation"
                      value={noteSim}
                      onChange={(e) => setNoteSim(e.target.value)}
                      className="w-1/2 rounded border border-[#2C3A4E] bg-[#0B1017] px-2 py-2"
                    >
                      <option value="">No Sim Link</option>
                      {sims.map((s) => (
                        <option key={s.id} value={s.id}>{s.strategy_id}</option>
                      ))}
                    </select>
                  </div>
                  <textarea
                    required
                    rows={2}
                    value={noteContent}
                    onChange={(e) => setNoteContent(e.target.value)}
                    placeholder="Record experimental findings, causal observations, or testbed anomalies…"
                    className="rounded border border-[#2C3A4E] bg-[#0B1017] px-3 py-2 sm:col-span-2"
                  />
                  <div className="flex justify-end sm:col-span-2">
                    <button
                      type="submit"
                      className="btn-press inline-flex items-center gap-1.5 rounded border border-[#14B8A6]/50 bg-[#14B8A6]/15 px-3 py-1.5 font-medium text-[#2DD4BF]"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Save Note</span>
                    </button>
                  </div>
                </form>
              </section>
            </>
          ) : (
            <div className="instrument-panel p-8 text-center text-xs text-[#94A3B8]">
              Create or select a research project to manage hypotheses and notes.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
