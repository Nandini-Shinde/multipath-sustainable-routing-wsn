import type { ProvenanceType } from '@wsn-lab/shared';
import { BookCheck, Database, FileWarning, FlaskConical, PencilLine } from 'lucide-react';

const PROVENANCE_CONFIG: Record<
  ProvenanceType,
  { label: string; className: string; title: string }
> = {
  source_document: {
    label: 'Source Taxonomy',
    className: 'border-teal-400/35 bg-teal-400/10 text-teal-200',
    title: 'Derived directly from the foundational project research taxonomy',
  },
  verified_literature: {
    label: 'Verified Literature',
    className: 'border-emerald-400/35 bg-emerald-400/10 text-emerald-200',
    title: 'Bibliographic metadata & DOI verified against peer-reviewed literature records',
  },
  simulated: {
    label: 'Simulated Engine',
    className: 'border-sky-400/35 bg-sky-400/10 text-sky-200',
    title: 'Computed deterministically by the WSN discrete-time simulation engine',
  },
  modeled_estimate: {
    label: 'Modeled Estimate',
    className: 'border-amber-400/35 bg-amber-400/10 text-amber-200',
    title: 'Parametric model conditioned on explicit boundary assumptions',
  },
  user_hypothesis: {
    label: 'User Hypothesis',
    className: 'border-slate-400/35 bg-slate-400/10 text-slate-200',
    title: 'User-authored research hypothesis or working note',
  },
  partial_reference: {
    label: 'Partial Metadata',
    className: 'border-rose-400/35 bg-rose-400/10 text-rose-200',
    title: 'Partial reference — missing bibliographic fields are explicitly disclosed',
  },
};

export function ProvenanceBadge({
  provenance,
  compact = false,
}: {
  provenance: ProvenanceType;
  compact?: boolean;
}) {
  const cfg = PROVENANCE_CONFIG[provenance] ?? PROVENANCE_CONFIG.source_document;

  const Icon =
    provenance === 'verified_literature'
      ? BookCheck
      : provenance === 'simulated'
        ? FlaskConical
        : provenance === 'partial_reference'
          ? FileWarning
          : provenance === 'user_hypothesis'
            ? PencilLine
            : Database;

  return (
    <span
      title={cfg.title}
      className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${cfg.className}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{compact ? cfg.label.split(' ')[0] : cfg.label}</span>
    </span>
  );
}
