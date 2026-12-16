import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { RESEARCH_GAPS, ROUTING_STRATEGIES, VERIFIED_PUBLICATIONS, type RoutingStrategyProfile } from '@wsn-lab/shared';
import { PlayCircle } from 'lucide-react';
import { apiClient } from '../api/client';
import { ProvenanceBadge } from '../components/ProvenanceBadge';

export function StrategiesPage() {
  const [strategies, setStrategies] = useState<RoutingStrategyProfile[]>(ROUTING_STRATEGIES);
  const [selectedId, setSelectedId] = useState<string>(ROUTING_STRATEGIES[0]!.id);
  const [familyFilter, setFamilyFilter] = useState('');
  const [runnabilityFilter, setRunnabilityFilter] = useState<'all' | 'runnable' | 'conceptual'>('all');

  useEffect(() => {
    apiClient.getStrategies().then((res) => setStrategies(res.items)).catch(() => null);
  }, []);

  const families = useMemo(() => Array.from(new Set(strategies.map((s) => s.family))), [strategies]);
  const filtered = useMemo(() => {
    return strategies.filter((s) => {
      if (familyFilter && s.family !== familyFilter) return false;
      if (runnabilityFilter === 'runnable' && !s.isRunnableInSimulator) return false;
      if (runnabilityFilter === 'conceptual' && s.isRunnableInSimulator) return false;
      return true;
    });
  }, [strategies, familyFilter, runnabilityFilter]);

  const runnableCount = useMemo(() => strategies.filter((s) => s.isRunnableInSimulator).length, [strategies]);
  const conceptualCount = strategies.length - runnableCount;

  const active = filtered.find((s) => s.id === selectedId) ?? filtered[0] ?? strategies[0]!;

  return (
    <div className="space-y-5">
      <section className="instrument-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-[#F1F5F9]">Routing Strategy Explorer</h1>
            <p className="text-xs text-[#94A3B8]">
              Research-grounded taxonomy across {strategies.length} WSN routing families. Strategies marked Engine-Runnable ({runnableCount}) execute directly in the Topology Lab and Multi-Seed Benchmark.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded border border-[#2C3A4E] bg-[#0B1017] p-0.5 text-[11px]">
              {(['all', 'runnable', 'conceptual'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setRunnabilityFilter(mode)}
                  className={`rounded px-2.5 py-1 capitalize ${
                    runnabilityFilter === mode ? 'bg-[#161E2B] text-[#2DD4BF]' : 'text-[#94A3B8]'
                  }`}
                >
                  {mode === 'all' ? `All (${strategies.length})` : mode === 'runnable' ? `Runnable (${runnableCount})` : `Conceptual (${conceptualCount})`}
                </button>
              ))}
            </div>
            <select
              value={familyFilter}
              onChange={(e) => setFamilyFilter(e.target.value)}
              aria-label="Filter by routing family"
              className="rounded border border-[#2C3A4E] bg-[#0B1017] px-3 py-1.5 text-xs text-[#F1F5F9]"
            >
              <option value="">All 12 Routing Families</option>
              {families.map((f) => (
                <option key={f} value={f}>{f}</option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Interactive Strategy × Gap Applicability Matrix */}
      <section className="instrument-panel overflow-hidden">
        <div className="border-b border-[#1E2936] bg-[#0B1017] px-5 py-2.5 text-xs text-[#94A3B8]">
          Strategy × Research Gap Mapping Matrix (Click row to inspect strategy or click cell to open gap)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-[11px]">
            <thead>
              <tr className="border-b border-[#1E2936] bg-[#10161F] text-[#94A3B8]">
                <th className="px-4 py-2 font-medium">Strategy</th>
                <th className="px-3 py-2 font-medium">Mode</th>
                {RESEARCH_GAPS.map((g) => (
                  <th key={g.id} className="px-1 py-2 text-center font-mono-data">
                    <Link to={`/gaps?focus=${g.id}`} className="hover:text-[#2DD4BF]">{g.id}</Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2936]">
              {filtered.map((s) => {
                const isSelected = s.id === active.id;
                return (
                  <tr
                    key={s.id}
                    onClick={() => setSelectedId(s.id)}
                    className={`cursor-pointer ${isSelected ? 'bg-[#14B8A6]/12' : 'hover-row'}`}
                  >
                    <td className="px-4 py-2 font-medium text-[#F1F5F9]">{s.name}</td>
                    <td className="px-3 py-2 font-mono-data text-[10px]">
                      <span className={s.isRunnableInSimulator ? 'text-[#2DD4BF]' : 'text-[#64748B]'}>
                        {s.isRunnableInSimulator ? 'ENGINE' : 'CONCEPT'}
                      </span>
                    </td>
                    {RESEARCH_GAPS.map((g) => {
                      const hits = s.relevantGapIds.includes(g.id);
                      return (
                        <td key={`${s.id}-${g.id}`} className="px-1 py-2 text-center">
                          {hits ? (
                            <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[#14B8A6]" title={`${s.name} addresses ${g.id}`} />
                          ) : (
                            <span className="inline-block h-1 w-1 rounded-full bg-[#1E2936]" />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-12">
        <div className="instrument-panel overflow-hidden xl:col-span-5">
          <div className="divide-y divide-[#1E2936]">
            {filtered.map((s) => {
              const isSelected = s.id === active.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedId(s.id)}
                  className={`block w-full px-4 py-3 text-left transition-colors ${
                    isSelected ? 'border-l-2 border-l-[#14B8A6] bg-[#14B8A6]/10' : 'hover-row'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#2DD4BF]">{s.family}</span>
                    <span className="font-mono-data text-[10px] text-[#64748B]">
                      {s.isRunnableInSimulator ? 'SIM-RUNNABLE' : 'CONCEPTUAL'}
                    </span>
                  </div>
                  <div className="mt-0.5 text-sm font-semibold text-[#F1F5F9]">{s.name}</div>
                  <div className="mt-1 font-mono-data text-[11px] text-[#94A3B8]">
                    Gaps: {s.relevantGapIds.join(', ')}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <motion.article
          key={active.id}
          initial={{ opacity: 0, transform: 'translateY(4px)' }}
          animate={{ opacity: 1, transform: 'translateY(0px)' }}
          transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
          className="instrument-panel overflow-hidden xl:col-span-7"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1E2936] p-5">
            <div>
              <div className="text-xs font-medium text-[#2DD4BF]">{active.family}</div>
              <h2 className="mt-0.5 text-lg font-semibold text-[#F1F5F9]">{active.name}</h2>
            </div>
            <div className="flex items-center gap-2">
              <ProvenanceBadge provenance={active.provenance} />
              {active.isRunnableInSimulator && active.engineStrategyId && (
                <Link
                  to={`/topology?strategy=${active.engineStrategyId}`}
                  className="btn-press inline-flex min-h-8 items-center gap-1.5 rounded bg-[#14B8A6] px-3 py-1 text-xs font-semibold text-[#061214]"
                >
                  <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Simulate Strategy</span>
                </Link>
              )}
            </div>
          </div>

          <div className="space-y-4 p-5 text-xs">
            <div>
              <h3 className="font-semibold text-[#F1F5F9]">Operating Principle</h3>
              <p className="mt-1 leading-relaxed text-[#CBD5E1]">{active.operatingPrinciple}</p>
            </div>

            <div className="grid divide-y divide-[#1E2936] rounded border border-[#1E2936] bg-[#0B1017] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <div className="p-3">
                <div className="text-[11px] text-[#94A3B8]">Time Complexity</div>
                <div className="mt-0.5 font-mono-data text-[#F1F5F9]">{active.complexity.time}</div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-[#94A3B8]">State / Memory</div>
                <div className="mt-0.5 font-mono-data text-[#F1F5F9]">{active.complexity.stateMemory}</div>
              </div>
              <div className="p-3">
                <div className="text-[11px] text-[#94A3B8]">Control Overhead</div>
                <div className="mt-0.5 font-mono-data text-[#FBBF24]">{active.complexity.controlOverhead}</div>
              </div>
            </div>

            <div className="grid gap-px overflow-hidden rounded border border-[#1E2936] bg-[#1E2936] md:grid-cols-2">
              <div className="bg-[#10161F] p-3.5">
                <h3 className="font-semibold text-[#34D399]">Strengths</h3>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#CBD5E1]">
                  {active.strengths.map((x) => <li key={x}>{x}</li>)}
                </ul>
              </div>
              <div className="bg-[#10161F] p-3.5">
                <h3 className="font-semibold text-[#FDA4AF]">Limitations</h3>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#CBD5E1]">
                  {active.limitations.map((x) => <li key={x}>{x}</li>)}
                </ul>
              </div>
            </div>

            <div className="grid gap-4 border-t border-[#1E2936] pt-3 md:grid-cols-2">
              <div>
                <h3 className="font-semibold text-[#F1F5F9]">Energy Implications</h3>
                <p className="mt-1 text-[#94A3B8]">{active.energyImplications}</p>
              </div>
              <div>
                <h3 className="font-semibold text-[#F1F5F9]">Reliability Implications</h3>
                <p className="mt-1 text-[#94A3B8]">{active.reliabilityImplications}</p>
              </div>
            </div>

            <div className="grid gap-4 border-t border-[#1E2936] pt-3 md:grid-cols-2">
              <div>
                <h3 className="font-semibold text-[#F1F5F9]">Relevant Research Gaps</h3>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {active.relevantGapIds.map((gid) => (
                    <Link
                      key={gid}
                      to={`/gaps?focus=${gid}`}
                      className="rounded border border-[#14B8A6]/40 bg-[#14B8A6]/15 px-2 py-0.5 font-mono-data text-[#2DD4BF]"
                    >
                      {gid}
                    </Link>
                  ))}
                </div>
              </div>
              <div>
                <h3 className="font-semibold text-[#F1F5F9]">Research Precedents</h3>
                <ul className="mt-1.5 space-y-1">
                  {active.precedentPublicationIds.map((pid) => {
                    const pub = VERIFIED_PUBLICATIONS.find((p) => p.id === pid);
                    if (!pub) return null;
                    return (
                      <li key={pid}>
                        <Link
                          to={`/literature?search=${encodeURIComponent(pub.title.slice(0, 22))}`}
                          className="text-[#2DD4BF] hover:underline"
                        >
                          {pub.authors[0]} ({pub.year ?? 'n.d.'}) — {pub.title.slice(0, 46)}…
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          </div>
        </motion.article>
      </div>
    </div>
  );
}
