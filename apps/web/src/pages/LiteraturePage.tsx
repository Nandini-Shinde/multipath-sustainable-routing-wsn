import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RESEARCH_GAPS, VERIFIED_PUBLICATIONS, type GapId, type Publication } from '@wsn-lab/shared';
import { Bookmark, BookmarkCheck, Check, Copy, Download, ExternalLink, Plus, RotateCcw, Search } from 'lucide-react';
import { apiClient } from '../api/client';
import { ProvenanceBadge } from '../components/ProvenanceBadge';

function toBibTeX(pub: Publication): string {
  const firstAuthor = pub.authors[0]?.split(/\s+/).pop()?.replace(/[^a-zA-Z]/g, '') || 'ref';
  const key = `${firstAuthor.toLowerCase()}${pub.year ?? 'nd'}_${pub.id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6)}`;
  const lines = [
    `@article{${key},`,
    `  title = {${pub.title}},`,
    `  author = {${pub.authors.join(' and ')}},`,
    pub.year ? `  year = {${pub.year}},` : null,
    `  journal = {${pub.venue}},`,
    pub.doi ? `  doi = {${pub.doi}},` : null,
    pub.metadataStatus === 'partial' ? `  note = {Partial bibliographic reference; DOI unavailable in source text},` : null,
    `}`,
  ].filter(Boolean);
  return lines.join('\n');
}

export function LiteraturePage() {
  const [searchParams] = useSearchParams();
  const [pubs, setPubs] = useState<Publication[]>(VERIFIED_PUBLICATIONS);
  const [selectedPub, setSelectedPub] = useState<Publication | null>(VERIFIED_PUBLICATIONS[0] ?? null);

  const [search, setSearch] = useState(searchParams.get('search') ?? '');
  const [gapId, setGapId] = useState('');
  const [classification, setClassification] = useState('');
  const [provenanceFilter, setProvenanceFilter] = useState('');
  const [onlyReadingList, setOnlyReadingList] = useState(false);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);

  const [noteDraft, setNoteDraft] = useState('');
  const [noteSavedFeedback, setNoteSavedFeedback] = useState(false);
  const [copiedBib, setCopiedBib] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newAuthors, setNewAuthors] = useState('');
  const [newYear, setNewYear] = useState('2025');
  const [newVenue, setNewVenue] = useState('');
  const [newDoi, setNewDoi] = useState('');
  const [newSummary, setNewSummary] = useState('');
  const [newGap, setNewGap] = useState<GapId>('G01');

  const fetchLiterature = async () => {
    try {
      const res = await apiClient.getLiterature({
        search: search || undefined,
        gapId: gapId || undefined,
        classification: classification || undefined,
        provenance: provenanceFilter || undefined,
        readingList: onlyReadingList,
      });
      setPubs(res.items);
      if (res.items.length > 0 && (!selectedPub || !res.items.some((x) => x.id === selectedPub.id))) {
        setSelectedPub(res.items[0]!);
        setNoteDraft(res.items[0]!.userNotes ?? '');
      }
    } catch {
      // fallback already populated
    }
  };

  useEffect(() => {
    fetchLiterature();
  }, [search, gapId, classification, provenanceFilter, onlyReadingList]);

  useEffect(() => {
    if (selectedPub) {
      setNoteDraft(selectedPub.userNotes ?? '');
      setNoteSavedFeedback(false);
    }
  }, [selectedPub?.id]);

  // Publication Year Histogram derived from loaded items
  const yearHistogram = useMemo(() => {
    const counts = new Map<number, number>();
    for (const p of pubs) {
      if (p.year !== null) {
        counts.set(p.year, (counts.get(p.year) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([year, count]) => ({ year, count }));
  }, [pubs]);

  const maxYearCount = Math.max(1, ...yearHistogram.map((d) => d.count));

  const visiblePubs = useMemo(
    () => (selectedYear === null ? pubs : pubs.filter((p) => p.year === selectedYear)),
    [pubs, selectedYear],
  );

  const toggleReadingList = async (pub: Publication) => {
    const nextVal = !pub.inReadingList;
    await apiClient.patchLiterature(pub.id, { inReadingList: nextVal });
    setPubs((prev) => prev.map((p) => (p.id === pub.id ? { ...p, inReadingList: nextVal } : p)));
    if (selectedPub?.id === pub.id) {
      setSelectedPub({ ...selectedPub, inReadingList: nextVal });
    }
  };

  const saveNote = async () => {
    if (!selectedPub) return;
    await apiClient.patchLiterature(selectedPub.id, { userNotes: noteDraft });
    setPubs((prev) => prev.map((p) => (p.id === selectedPub.id ? { ...p, userNotes: noteDraft } : p)));
    setSelectedPub({ ...selectedPub, userNotes: noteDraft });
    setNoteSavedFeedback(true);
    setTimeout(() => setNoteSavedFeedback(false), 2000);
  };

  const handleCopyBibTeX = async () => {
    if (!selectedPub) return;
    try {
      await navigator.clipboard.writeText(toBibTeX(selectedPub));
      setCopiedBib(true);
      setTimeout(() => setCopiedBib(false), 2000);
    } catch {
      // clipboard blocked
    }
  };

  const handleAddReference = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiClient.createLiterature({
      title: newTitle,
      authors: newAuthors.split(',').map((s) => s.trim()).filter(Boolean),
      year: newYear ? Number(newYear) : null,
      venue: newVenue,
      doi: newDoi.trim() || null,
      url: newDoi.trim() ? `https://doi.org/${newDoi.trim()}` : null,
      abstractSummary: newSummary,
      topic: 'User-Added Reference',
      relevantGapIds: [newGap],
      methodology: 'External user reference',
      evaluationEnvironment: 'User-supplied',
      evidenceClassification: 'Protocol / Empirical',
      provenance: newDoi.trim() ? 'verified_literature' : 'partial_reference',
    });
    setNewTitle('');
    setNewAuthors('');
    setNewVenue('');
    setNewDoi('');
    setNewSummary('');
    setShowAddForm(false);
    fetchLiterature();
  };

  const exportBibCsv = async () => {
    const { blob, filename } = await apiClient.downloadExport({
      title: 'WSN Multipath Verified Literature Export',
      format: 'csv',
      scope: 'literature',
      publicationIds: visiblePubs.map((p) => p.id),
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <section className="instrument-panel overflow-hidden">
        <div className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold text-[#F1F5F9]">Literature &amp; Evidence Library</h1>
              <p className="text-xs text-[#94A3B8]">
                Strict source integrity: independently verified papers carry exact DOIs; partial references disclose missing bibliographic fields transparently.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm((v) => !v)}
                className="btn-press inline-flex min-h-9 items-center gap-1.5 rounded border border-[#2C3A4E] bg-[#161E2B] px-3 py-1.5 text-xs font-medium text-[#F1F5F9]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add Reference</span>
              </button>
              <button
                type="button"
                onClick={exportBibCsv}
                className="btn-press inline-flex min-h-9 items-center gap-1.5 rounded bg-[#14B8A6] px-3 py-1.5 text-xs font-semibold text-[#061214]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <label className="relative flex items-center">
              <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title, author, DOI…"
                aria-label="Search literature"
                className="w-full rounded border border-[#2C3A4E] bg-[#0B1017] py-2 pr-3 pl-8 text-xs text-[#F1F5F9]"
              />
            </label>

            <select
              value={gapId}
              onChange={(e) => setGapId(e.target.value)}
              aria-label="Filter literature by gap"
              className="rounded border border-[#2C3A4E] bg-[#0B1017] px-3 py-2 text-xs text-[#F1F5F9]"
            >
              <option value="">All Gaps (G01–G13)</option>
              {RESEARCH_GAPS.map((g) => (
                <option key={g.id} value={g.id}>{g.id} — {g.title.slice(0, 32)}</option>
              ))}
            </select>

            <select
              value={classification}
              onChange={(e) => setClassification(e.target.value)}
              aria-label="Filter by evidence classification"
              className="rounded border border-[#2C3A4E] bg-[#0B1017] px-3 py-2 text-xs text-[#F1F5F9]"
            >
              <option value="">All Evidence Types</option>
              <option value="Survey">Survey</option>
              <option value="Protocol / Empirical">Protocol / Empirical</option>
              <option value="Testbed / Reproducibility">Testbed / Reproducibility</option>
              <option value="LCA / Sustainability Model">LCA / Sustainability Model</option>
              <option value="Analytical / Optimization">Analytical / Optimization</option>
            </select>

            <select
              value={provenanceFilter}
              onChange={(e) => setProvenanceFilter(e.target.value)}
              aria-label="Filter by source provenance"
              className="rounded border border-[#2C3A4E] bg-[#0B1017] px-3 py-2 text-xs text-[#F1F5F9]"
            >
              <option value="">All Provenance Levels</option>
              <option value="verified_literature">Verified Literature</option>
              <option value="partial_reference">Partial Metadata</option>
              <option value="user_hypothesis">User Added</option>
            </select>

            <button
              type="button"
              onClick={() => setOnlyReadingList((v) => !v)}
              aria-pressed={onlyReadingList}
              className={`btn-press rounded border px-3 py-2 text-xs font-medium ${
                onlyReadingList
                  ? 'border-[#14B8A6]/60 bg-[#14B8A6]/15 text-[#2DD4BF]'
                  : 'border-[#2C3A4E] bg-[#161E2B] text-[#CBD5E1]'
              }`}
            >
              {onlyReadingList ? 'Reading List Only' : 'Show Reading List'}
            </button>
          </div>

          {showAddForm && (
            <form onSubmit={handleAddReference} className="mt-4 grid gap-3 rounded border border-[#2C3A4E] bg-[#0B1017] p-4 sm:grid-cols-2">
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Paper title…"
                className="rounded border border-[#2C3A4E] bg-[#10161F] px-3 py-2 text-xs text-[#F1F5F9]"
              />
              <input
                type="text"
                required
                value={newAuthors}
                onChange={(e) => setNewAuthors(e.target.value)}
                placeholder="Authors (comma-separated)…"
                className="rounded border border-[#2C3A4E] bg-[#10161F] px-3 py-2 text-xs text-[#F1F5F9]"
              />
              <input
                type="text"
                required
                value={newVenue}
                onChange={(e) => setNewVenue(e.target.value)}
                placeholder="Journal / Conference venue…"
                className="rounded border border-[#2C3A4E] bg-[#10161F] px-3 py-2 text-xs text-[#F1F5F9]"
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  value={newYear}
                  onChange={(e) => setNewYear(e.target.value)}
                  placeholder="Year…"
                  className="w-24 rounded border border-[#2C3A4E] bg-[#10161F] px-3 py-2 text-xs text-[#F1F5F9]"
                />
                <input
                  type="text"
                  value={newDoi}
                  onChange={(e) => setNewDoi(e.target.value)}
                  placeholder="DOI (leave blank if unverified)…"
                  className="flex-1 rounded border border-[#2C3A4E] bg-[#10161F] px-3 py-2 text-xs text-[#F1F5F9]"
                />
                <select
                  value={newGap}
                  onChange={(e) => setNewGap(e.target.value as GapId)}
                  className="rounded border border-[#2C3A4E] bg-[#10161F] px-2 py-2 text-xs text-[#F1F5F9]"
                >
                  {RESEARCH_GAPS.map((g) => (
                    <option key={g.id} value={g.id}>{g.id}</option>
                  ))}
                </select>
              </div>
              <textarea
                required
                rows={2}
                value={newSummary}
                onChange={(e) => setNewSummary(e.target.value)}
                placeholder="Summary of methodology & findings…"
                className="rounded border border-[#2C3A4E] bg-[#10161F] px-3 py-2 text-xs text-[#F1F5F9] sm:col-span-2"
              />
              <div className="flex justify-end gap-2 sm:col-span-2">
                <button type="button" onClick={() => setShowAddForm(false)} className="rounded border border-[#2C3A4E] px-3 py-1.5 text-xs">
                  Cancel
                </button>
                <button type="submit" className="rounded bg-[#14B8A6] px-3 py-1.5 text-xs font-semibold text-[#061214]">
                  Persist Reference
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Interactive Publication Year Distribution Filter Bar */}
        {yearHistogram.length > 0 && (
          <div className="border-t border-[#1E2936] bg-[#0B1017] px-5 py-3">
            <div className="mb-2 flex items-center justify-between text-[11px] text-[#94A3B8]">
              <span>Interactive Timeline Distribution (Click year bar to filter)</span>
              {selectedYear !== null && (
                <button
                  type="button"
                  onClick={() => setSelectedYear(null)}
                  className="inline-flex items-center gap-1 font-mono-data text-[#2DD4BF] hover:underline"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Reset Year ({selectedYear})</span>
                </button>
              )}
            </div>
            <div className="flex items-end gap-1.5 overflow-x-auto pt-1" role="group" aria-label="Publication year filter bars">
              {yearHistogram.map((bin) => {
                const active = selectedYear === bin.year;
                const hPx = Math.max(10, Math.round((bin.count / maxYearCount) * 34));
                return (
                  <button
                    key={bin.year}
                    type="button"
                    onClick={() => setSelectedYear(active ? null : bin.year)}
                    aria-pressed={active}
                    title={`${bin.year}: ${bin.count} publication(s)`}
                    className="group flex flex-col items-center gap-1"
                  >
                    <div
                      style={{ height: `${hPx}px` }}
                      className={`w-7 rounded-t transition-colors ${
                        active
                          ? 'bg-[#14B8A6]'
                          : 'bg-[#2C3A4E] group-hover:bg-[#38BDF8]'
                      }`}
                    />
                    <span className={`font-mono-data text-[10px] ${active ? 'text-[#2DD4BF] font-semibold' : 'text-[#64748B]'}`}>
                      {bin.year}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      <div className="grid gap-5 xl:grid-cols-12">
        <div className="instrument-panel overflow-hidden xl:col-span-7">
          <div className="flex items-center justify-between border-b border-[#1E2936] bg-[#0B1017] px-4 py-2.5 text-xs text-[#94A3B8]">
            <span>{visiblePubs.length} publications matching filters</span>
            <span className="font-mono-data text-[11px] text-[#2DD4BF]">
              {visiblePubs.filter((p) => p.provenance === 'verified_literature').length} DOI-verified
            </span>
          </div>
          <div className="max-h-[680px] divide-y divide-[#1E2936] overflow-y-auto">
            {visiblePubs.map((p) => {
              const isSelected = selectedPub?.id === p.id;
              return (
                <div
                  key={p.id}
                  className={`flex items-start justify-between gap-3 px-4 py-3 ${
                    isSelected ? 'border-l-2 border-l-[#14B8A6] bg-[#14B8A6]/10' : 'hover-row'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedPub(p)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-data text-xs text-[#2DD4BF]">{p.year ?? 'n.d.'}</span>
                      <ProvenanceBadge provenance={p.provenance} compact />
                      <span className="text-[11px] text-[#64748B]">{p.evidenceClassification}</span>
                    </div>
                    <div className="mt-1 text-sm font-medium text-[#F1F5F9]">{p.title}</div>
                    <div className="mt-0.5 text-xs text-[#94A3B8]">
                      {p.authors.join(', ')} — {p.venue}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 font-mono-data text-[10px] text-[#64748B]">
                      <span>{p.doi ? `DOI: ${p.doi}` : 'DOI unavailable (partial metadata)'}</span>
                      <span>· Gaps: {p.relevantGapIds.join(', ')}</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleReadingList(p)}
                    aria-label={p.inReadingList ? `Remove ${p.title} from reading list` : `Save ${p.title} to reading list`}
                    className={`mt-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded border ${
                      p.inReadingList
                        ? 'border-[#14B8A6]/60 bg-[#14B8A6]/15 text-[#2DD4BF]'
                        : 'border-[#2C3A4E] bg-[#161E2B] text-[#94A3B8]'
                    }`}
                  >
                    {p.inReadingList ? <BookmarkCheck className="h-4 w-4" aria-hidden="true" /> : <Bookmark className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Publication Detail Inspector */}
        <aside className="instrument-panel p-5 xl:col-span-5">
          {selectedPub ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E2936] pb-3">
                <ProvenanceBadge provenance={selectedPub.provenance} />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyBibTeX}
                    className="inline-flex items-center gap-1 rounded border border-[#2C3A4E] bg-[#161E2B] px-2 py-1 font-mono-data text-[11px] text-[#CBD5E1] hover:border-[#14B8A6]/60"
                  >
                    {copiedBib ? <Check className="h-3 w-3 text-[#34D399]" aria-hidden="true" /> : <Copy className="h-3 w-3" aria-hidden="true" />}
                    <span>{copiedBib ? 'BibTeX Copied' : 'Copy BibTeX'}</span>
                  </button>
                  {selectedPub.url && (
                    <a
                      href={selectedPub.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono-data text-xs text-[#2DD4BF] hover:underline"
                    >
                      <span>Open DOI</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>

              <div>
                <h2 className="text-base font-semibold text-[#F1F5F9]">{selectedPub.title}</h2>
                <p className="mt-1 text-xs text-[#94A3B8]">
                  {selectedPub.authors.join(', ')} ({selectedPub.year ?? 'n.d.'}) · {selectedPub.venue}
                </p>
              </div>

              {selectedPub.missingFieldsNote && (
                <div className="rounded border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-3 py-2 text-xs text-[#FDA4AF]">
                  {selectedPub.missingFieldsNote}
                </div>
              )}

              <div>
                <h3 className="text-xs font-semibold text-[#F1F5F9]">Abstract / Evidence Summary</h3>
                <p className="mt-1 text-xs leading-relaxed text-[#CBD5E1]">{selectedPub.abstractSummary}</p>
              </div>

              <div className="grid grid-cols-2 divide-x divide-[#1E2936] rounded border border-[#1E2936] bg-[#0B1017] text-xs">
                <div className="p-3">
                  <div className="text-[11px] text-[#94A3B8]">Methodology</div>
                  <div className="mt-0.5 text-[#F1F5F9]">{selectedPub.methodology}</div>
                </div>
                <div className="p-3">
                  <div className="text-[11px] text-[#94A3B8]">Evaluation Environment</div>
                  <div className="mt-0.5 text-[#F1F5F9]">{selectedPub.evaluationEnvironment}</div>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-[#2DD4BF]">Key Findings</h3>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-[#CBD5E1]">
                  {selectedPub.keyFindings.map((k) => <li key={k}>{k}</li>)}
                </ul>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-[#FBBF24]">Known Limitations</h3>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-[#CBD5E1]">
                  {selectedPub.knownLimitations.map((l) => <li key={l}>{l}</li>)}
                </ul>
              </div>

              <div className="border-t border-[#1E2936] pt-3">
                <label htmlFor="pub-study-notes" className="mb-1 block text-xs font-semibold text-[#F1F5F9]">
                  Persisted Study Notes
                </label>
                <textarea
                  id="pub-study-notes"
                  rows={3}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="Record evaluation notes or replication checks…"
                  className="w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-3 py-2 text-xs text-[#F1F5F9]"
                />
                <div className="mt-2 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={saveNote}
                    className="btn-press rounded border border-[#14B8A6]/50 bg-[#14B8A6]/15 px-3 py-1.5 text-xs font-medium text-[#2DD4BF]"
                  >
                    Save Study Notes
                  </button>
                  {noteSavedFeedback && <span className="text-xs text-[#34D399]">Saved to database</span>}
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-[#94A3B8]">Select a publication to inspect metadata and provenance.</p>
          )}
        </aside>
      </div>
    </div>
  );
}
