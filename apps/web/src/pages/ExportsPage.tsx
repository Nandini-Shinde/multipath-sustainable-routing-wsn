import { useEffect, useState } from 'react';
import { Download, Eye, FileText } from 'lucide-react';
import {
  apiClient,
  type BenchmarkRecord,
  type ExportJobRecord,
  type SimulationListItem,
  type WorkspaceProject,
} from '../api/client';

export function ExportsPage() {
  const [title, setTitle] = useState('Sustainable Routing Lab Research Package');
  const [scope, setScope] = useState<'gaps' | 'literature' | 'simulation' | 'benchmark' | 'sustainability' | 'project'>('gaps');
  const [format, setFormat] = useState<'pdf' | 'csv' | 'json' | 'markdown'>('pdf');
  const [targetId, setTargetId] = useState('');

  const [sims, setSims] = useState<SimulationListItem[]>([]);
  const [benches, setBenches] = useState<BenchmarkRecord[]>([]);
  const [projects, setProjects] = useState<WorkspaceProject[]>([]);
  const [history, setHistory] = useState<ExportJobRecord[]>([]);
  const [downloading, setDownloading] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const loadData = async () => {
    const [s, b, p, e] = await Promise.all([
      apiClient.getSimulations(),
      apiClient.getBenchmarks(),
      apiClient.getProjects(),
      apiClient.getExports(),
    ]);
    setSims(s.items);
    setBenches(b.items);
    setProjects(p.items);
    setHistory(e.items);
  };

  useEffect(() => {
    loadData().catch(() => null);
  }, []);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setDownloading(true);
    setStatus(null);
    try {
      const { blob, filename } = await apiClient.downloadExport({
        title: title.trim() || 'WSN Research Export',
        format,
        scope,
        targetId: targetId || undefined,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      setStatus(`Generated and downloaded "${filename}" (${blob.size.toLocaleString()} bytes).`);
      const expRes = await apiClient.getExports();
      setHistory(expRes.items);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setDownloading(false);
    }
  };

  const handlePreview = async () => {
    setPreviewing(true);
    setStatus(null);
    try {
      const previewFmt = format === 'pdf' ? 'markdown' : format;
      const { blob } = await apiClient.downloadExport({
        title: title.trim() || 'WSN Research Export',
        format: previewFmt,
        scope,
        targetId: targetId || undefined,
      });
      const text = await blob.text();
      setPreviewText(text.slice(0, 6000));
      const expRes = await apiClient.getExports();
      setHistory(expRes.items);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Preview failed.');
    } finally {
      setPreviewing(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="instrument-panel p-5">
        <h1 className="text-xl font-semibold text-[#F1F5F9]">Report &amp; Dataset Export Center</h1>
        <p className="mt-1 text-xs text-[#94A3B8]">
          Generates authentic downloadable PDF monographs, RFC-4180 CSV datasets, structured JSON archives, and Markdown reports directly from persisted database records with provenance and citation disclosures.
        </p>
      </section>

      <div className="grid gap-5 xl:grid-cols-12">
        <form onSubmit={handleGenerate} className="instrument-panel space-y-4 p-5 text-xs xl:col-span-5">
          <h2 className="border-b border-[#1E2936] pb-2.5 text-sm font-semibold text-[#F1F5F9]">Build Report Package</h2>

          <div>
            <label htmlFor="exp-title" className="mb-1 block text-[#94A3B8]">Report Title</label>
            <input
              id="exp-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-3 py-2 text-[#F1F5F9]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="exp-scope" className="mb-1 block text-[#94A3B8]">Dataset Scope</label>
              <select
                id="exp-scope"
                value={scope}
                onChange={(e) => {
                  setScope(e.target.value as typeof scope);
                  setTargetId('');
                  setPreviewText(null);
                }}
                className="w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-2.5 py-2"
              >
                <option value="gaps">Research Gaps (G01–G13)</option>
                <option value="literature">Verified Literature Library</option>
                <option value="simulation">Simulation Run Telemetry</option>
                <option value="benchmark">Multi-Seed Benchmark</option>
                <option value="sustainability">Sustainability &amp; LCA</option>
                <option value="project">Workspace Project &amp; Notes</option>
              </select>
            </div>

            <div>
              <label htmlFor="exp-format" className="mb-1 block text-[#94A3B8]">Output Format</label>
              <select
                id="exp-format"
                value={format}
                onChange={(e) => {
                  setFormat(e.target.value as typeof format);
                  setPreviewText(null);
                }}
                className="w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-2.5 py-2 font-mono-data"
              >
                <option value="pdf">PDF (.pdf)</option>
                <option value="csv">CSV (.csv)</option>
                <option value="json">JSON (.json)</option>
                <option value="markdown">Markdown (.md)</option>
              </select>
            </div>
          </div>

          {(scope === 'simulation' || scope === 'sustainability') && sims.length > 0 && (
            <div>
              <label htmlFor="exp-target-sim" className="mb-1 block text-[#94A3B8]">Select Simulation Run</label>
              <select
                id="exp-target-sim"
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-2.5 py-2"
              >
                <option value="">Latest Persisted Simulation</option>
                {sims.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.topology_name} · {s.strategy_id} ({s.total_energy_j.toFixed(2)} J)
                  </option>
                ))}
              </select>
            </div>
          )}

          {scope === 'benchmark' && benches.length > 0 && (
            <div>
              <label htmlFor="exp-target-bench" className="mb-1 block text-[#94A3B8]">Select Benchmark Run</label>
              <select
                id="exp-target-bench"
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-2.5 py-2"
              >
                <option value="">Latest Persisted Benchmark</option>
                {benches.map((b) => (
                  <option key={b.id} value={b.id}>{b.title} ({b.seedCount} seeds)</option>
                ))}
              </select>
            </div>
          )}

          {scope === 'project' && projects.length > 0 && (
            <div>
              <label htmlFor="exp-target-proj" className="mb-1 block text-[#94A3B8]">Select Workspace Project</label>
              <select
                id="exp-target-proj"
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="w-full rounded border border-[#2C3A4E] bg-[#0B1017] px-2.5 py-2"
              >
                <option value="">Latest Active Project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
              </select>
            </div>
          )}

          {status && (
            <div role="status" className="rounded border border-[#14B8A6]/40 bg-[#14B8A6]/10 px-3 py-2 text-[#2DD4BF]">
              {status}
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={handlePreview}
              disabled={previewing || downloading}
              className="btn-press inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded border border-[#2C3A4E] bg-[#161E2B] px-3 py-2 font-medium text-[#F1F5F9] hover:border-[#14B8A6]/60 disabled:opacity-50"
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
              <span>{previewing ? 'Loading…' : `Preview ${format === 'pdf' ? 'Markdown Outline' : format.toUpperCase()}`}</span>
            </button>

            <button
              type="submit"
              disabled={downloading}
              className="btn-press inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded bg-[#14B8A6] px-4 py-2 font-semibold text-[#061214] hover:bg-[#2DD4BF] disabled:opacity-50"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>{downloading ? 'Compiling…' : `Generate & Download ${format.toUpperCase()}`}</span>
            </button>
          </div>
        </form>

        {/* Right: Live Report Preview + Export Audit Log */}
        <div className="space-y-5 xl:col-span-7">
          {previewText !== null && (
            <section className="instrument-panel overflow-hidden">
              <div className="flex items-center justify-between border-b border-[#1E2936] bg-[#0B1017] px-4 py-2.5 text-xs">
                <span className="font-semibold text-[#2DD4BF]">
                  Live Server-Compiled {format === 'pdf' ? 'Markdown Outline' : format.toUpperCase()} Preview
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewText(null)}
                  className="text-[11px] text-[#94A3B8] hover:text-[#F1F5F9]"
                >
                  Close Preview
                </button>
              </div>
              <pre className="max-h-72 overflow-auto bg-[#070A0E] p-4 font-mono-data text-[11px] leading-relaxed text-[#CBD5E1] whitespace-pre-wrap">
                {previewText}
              </pre>
            </section>
          )}

          <section className="instrument-panel overflow-hidden">
            <div className="flex items-center gap-2 border-b border-[#1E2936] px-5 py-3">
              <FileText className="h-4 w-4 text-[#14B8A6]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[#F1F5F9]">Export Job Audit History</h2>
            </div>

            {history.length === 0 ? (
              <p className="p-8 text-center text-xs text-[#94A3B8]">
                No export artifacts generated yet. Generate a PDF, CSV, JSON, or Markdown report to record it here.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs font-mono-data">
                  <thead>
                    <tr className="border-b border-[#1E2936] bg-[#0B1017] text-[#94A3B8]">
                      <th className="px-4 py-2 font-sans">Title</th>
                      <th className="px-2 py-2">Scope</th>
                      <th className="px-2 py-2">Format</th>
                      <th className="px-2 py-2 text-right">Size</th>
                      <th className="px-4 py-2 text-right">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1E2936]">
                    {history.map((job) => (
                      <tr key={job.id} className="hover-row">
                        <td className="px-4 py-2 font-sans text-[#F1F5F9]">{job.title}</td>
                        <td className="px-2 py-2 text-[#94A3B8]">{job.scope}</td>
                        <td className="px-2 py-2 uppercase text-[#2DD4BF]">{job.format}</td>
                        <td className="px-2 py-2 text-right text-[#CBD5E1]">{job.byte_size.toLocaleString()} B</td>
                        <td className="px-4 py-2 text-right text-[#64748B]">
                          {new Date(job.created_at).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
