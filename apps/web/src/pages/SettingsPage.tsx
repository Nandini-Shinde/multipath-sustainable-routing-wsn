import { useEffect, useState } from 'react';
import { RotateCcw, Server, Sliders } from 'lucide-react';
import { apiClient, buildApiUrl } from '../api/client';
import { usePreferences } from '../context/PreferencesContext';

export function SettingsPage() {
  const { prefs, updatePrefs, resetPrefs } = usePreferences();
  const [health, setHealth] = useState<{ status: string; counts: { researchGaps: number; publications: number; topologies: number } } | null>(null);
  const [openApiEndpoints, setOpenApiEndpoints] = useState<Array<{ path: string; methods: string }>>([]);

  useEffect(() => {
    apiClient.getHealth().then(setHealth).catch(() => null);
    apiClient
      .getDocs()
      .then((spec) => {
        const entries = Object.entries(spec?.paths ?? {}).map(([p, def]) => ({
          path: p,
          methods: Object.keys(def as Record<string, unknown>)
            .map((m) => m.toUpperCase())
            .join(', '),
        }));
        setOpenApiEndpoints(entries);
      })
      .catch(() => null);
  }, []);

  return (
    <div className="space-y-6">
      <div className="border-b border-white/10 pb-4">
        <h1 className="text-xl font-semibold text-[#EDF2F7]">Workbench Settings &amp; System Telemetry</h1>
        <p className="mt-1 text-xs text-[#9FB0C3]">
          Configure client telemetry formatting, default simulation parameters, canvas contrast, and inspect live backend API readiness.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="instrument-panel space-y-4 p-5 lg:col-span-6 text-xs">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2 font-semibold text-[#EDF2F7]">
              <Sliders className="h-4 w-4 text-teal-400" aria-hidden="true" />
              <span>Instrument &amp; Simulation Preferences</span>
            </div>
            <button
              type="button"
              onClick={resetPrefs}
              className="btn-press inline-flex items-center gap-1 rounded border border-white/15 bg-[#161E2B] px-2.5 py-1 text-[11px] text-[#9FB0C3] hover:text-[#EDF2F7]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Reset Defaults</span>
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="pref-unit" className="mb-1 block text-[#9FB0C3]">Telemetry Energy Display Unit</label>
              <select
                id="pref-unit"
                value={prefs.telemetryEnergyUnit}
                onChange={(e) => updatePrefs({ telemetryEnergyUnit: e.target.value as 'J' | 'mJ' })}
                className="w-full rounded border border-white/15 bg-[#161E2B] px-3 py-2 font-mono-data"
              >
                <option value="J">Joules (J)</option>
                <option value="mJ">Millijoules (mJ)</option>
              </select>
            </div>

            <div>
              <label htmlFor="pref-prec" className="mb-1 block text-[#9FB0C3]">Numeric Decimal Precision</label>
              <select
                id="pref-prec"
                value={prefs.numericPrecision}
                onChange={(e) => updatePrefs({ numericPrecision: Number(e.target.value) as 2 | 3 | 4 })}
                className="w-full rounded border border-white/15 bg-[#161E2B] px-3 py-2 font-mono-data"
              >
                <option value={2}>2 decimal places</option>
                <option value={3}>3 decimal places</option>
                <option value={4}>4 decimal places</option>
              </select>
            </div>

            <div>
              <label htmlFor="pref-seed" className="mb-1 block text-[#9FB0C3]">Default Simulation Seed</label>
              <input
                id="pref-seed"
                type="number"
                min={1}
                max={999999}
                value={prefs.defaultSeed}
                onChange={(e) => updatePrefs({ defaultSeed: Number(e.target.value) })}
                className="w-full rounded border border-white/15 bg-[#161E2B] px-3 py-2 font-mono-data"
              />
            </div>

            <div>
              <label htmlFor="pref-ticks" className="mb-1 block text-[#9FB0C3]">Default Horizon (ticks)</label>
              <input
                id="pref-ticks"
                type="number"
                min={20}
                max={500}
                value={prefs.defaultDurationTicks}
                onChange={(e) => updatePrefs({ defaultDurationTicks: Number(e.target.value) })}
                className="w-full rounded border border-white/15 bg-[#161E2B] px-3 py-2 font-mono-data"
              />
            </div>
          </div>

          <div className="space-y-2 border-t border-white/10 pt-3">
            <label className="flex cursor-pointer items-center justify-between rounded border border-white/10 bg-[#161E2B] px-3 py-2.5">
              <span>High-Contrast Topology Coordinate Grid</span>
              <input
                type="checkbox"
                checked={prefs.highContrastGrid}
                onChange={(e) => updatePrefs({ highContrastGrid: e.target.checked })}
                className="h-4 w-4 accent-teal-400"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded border border-white/10 bg-[#161E2B] px-3 py-2.5">
              <span>Show Inline Provenance Badges Across Views</span>
              <input
                type="checkbox"
                checked={prefs.showProvenanceInline}
                onChange={(e) => updatePrefs({ showProvenanceInline: e.target.checked })}
                className="h-4 w-4 accent-teal-400"
              />
            </label>
          </div>
        </section>

        <section className="instrument-panel space-y-4 p-5 lg:col-span-6 text-xs">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2 font-semibold text-[#EDF2F7]">
              <Server className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <span>Backend API &amp; Database Diagnostics</span>
            </div>
            <span className="rounded border border-emerald-400/35 bg-emerald-400/10 px-2 py-0.5 font-mono-data text-[11px] text-emerald-300">
              {health?.status === 'ok' ? 'CONNECTED' : 'CHECKING…'}
            </span>
          </div>

          {health && (
            <div className="hairline-grid grid-cols-3">
              <div className="hairline-cell p-3">
                <div className="text-[11px] text-[#9FB0C3]">SQLite Gaps</div>
                <div className="mt-0.5 font-mono-data text-base font-semibold text-teal-300">{health.counts.researchGaps}</div>
              </div>
              <div className="hairline-cell p-3">
                <div className="text-[11px] text-[#9FB0C3]">Publications</div>
                <div className="mt-0.5 font-mono-data text-base font-semibold text-[#EDF2F7]">{health.counts.publications}</div>
              </div>
              <div className="hairline-cell p-3">
                <div className="text-[11px] text-[#9FB0C3]">Topologies</div>
                <div className="mt-0.5 font-mono-data text-base font-semibold text-[#EDF2F7]">{health.counts.topologies}</div>
              </div>
            </div>
          )}

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="font-semibold text-[#EDF2F7]">Live OpenAPI 3.1 Endpoints (/api/docs)</span>
              <a
                href={buildApiUrl('/api/docs')}
                target="_blank"
                rel="noreferrer"
                className="font-mono-data text-[11px] text-teal-300 hover:underline"
              >
                Open Raw JSON
              </a>
            </div>
            <div className="max-h-60 overflow-y-auto rounded border border-white/10 bg-[#090D12]">
              <table className="w-full border-collapse text-left font-mono-data text-[11px]">
                <tbody className="divide-y divide-white/5">
                  {openApiEndpoints.map((ep) => (
                    <tr key={ep.path}>
                      <td className="px-3 py-1.5 text-teal-300">{ep.methods}</td>
                      <td className="px-3 py-1.5 text-[#EDF2F7]">/api{ep.path}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
