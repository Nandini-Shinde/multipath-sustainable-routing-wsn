import PDFDocument from 'pdfkit';
import type { DatabaseSync } from 'node:sqlite';
import {
  computeLifecycleSustainability,
  DEFAULT_SUSTAINABILITY_ASSUMPTIONS,
  type ExportRequestPayload,
  type SimulationMetrics,
  type StrategyBenchmarkSummary,
} from '@wsn-lab/shared';

export interface GeneratedExport {
  buffer: Buffer;
  contentType: string;
  filename: string;
}

function csvEscape(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (str.includes('"') || str.includes(',') || str.includes('\n')) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 56) || 'wsn-report';
}

async function renderPdfReport(
  title: string,
  subtitle: string,
  sections: Array<{ heading: string; lines: string[] }>,
  provenanceStatement: string,
  citations: string[],
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48 });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(10).fillColor('#475569').text('SUSTAINABLE ROUTING LAB — SCIENTIFIC EXPORT', { align: 'left' });
    doc.moveDown(0.4);
    doc.fontSize(20).fillColor('#0F172A').text(title);
    doc.moveDown(0.2);
    doc.fontSize(11).fillColor('#334155').text(subtitle);
    doc.fontSize(9).fillColor('#64748B').text(`Generated: ${new Date().toISOString()}`);
    doc.moveDown(0.6);
    doc.moveTo(48, doc.y).lineTo(547, doc.y).strokeColor('#CBD5E1').stroke();
    doc.moveDown(0.8);

    doc.fontSize(10).fillColor('#0F172A').text('Provenance & Scientific Integrity Disclosure', { underline: true });
    doc.fontSize(9).fillColor('#334155').text(provenanceStatement);
    doc.moveDown(0.8);

    for (const sec of sections) {
      if (doc.y > 700) doc.addPage();
      doc.fontSize(13).fillColor('#0F172A').text(sec.heading);
      doc.moveDown(0.25);
      for (const line of sec.lines) {
        if (doc.y > 740) doc.addPage();
        doc.fontSize(9.5).fillColor('#1E293B').text(line, { lineGap: 2 });
      }
      doc.moveDown(0.6);
    }

    if (citations.length > 0) {
      if (doc.y > 680) doc.addPage();
      doc.fontSize(12).fillColor('#0F172A').text('Relevant Verified Citations');
      doc.moveDown(0.3);
      for (const c of citations) {
        if (doc.y > 740) doc.addPage();
        doc.fontSize(8.5).fillColor('#334155').text(`• ${c}`, { lineGap: 1.5 });
      }
    }

    doc.end();
  });
}

export async function generateExportArtifact(
  db: DatabaseSync,
  payload: ExportRequestPayload,
): Promise<GeneratedExport> {
  const generatedAt = new Date().toISOString();
  const baseSlug = slugify(payload.title);

  let structuredData: Record<string, unknown> = {};
  let sections: Array<{ heading: string; lines: string[] }> = [];
  let csvRows: string[][] = [];
  let provenance = 'Research data curated with strict separation between source-document taxonomy, verified literature, and deterministic simulation output.';
  let citations: string[] = [];

  if (payload.scope === 'gaps') {
    const allGaps = db.prepare('SELECT * FROM research_gaps ORDER BY id ASC').all() as Array<Record<string, unknown>>;
    const filtered = payload.gapIds && payload.gapIds.length > 0
      ? allGaps.filter((g) => payload.gapIds!.includes(g.id as never))
      : allGaps;

    structuredData = {
      scope: 'research_gaps',
      count: filtered.length,
      gaps: filtered.map((g) => ({
        id: g.id,
        title: g.title,
        cluster: g.cluster,
        unresolvedQuestion: g.unresolved_question,
        qualitativeAssessments: {
          problemEvidenceConfidence: g.problem_evidence_confidence,
          feasibilityAssessment: g.feasibility_assessment,
          noveltyAssessment: g.novelty_assessment,
          note: g.qualitative_note,
        },
        evaluationCriteria: JSON.parse(String(g.evaluation_criteria_json)),
        falsificationConditions: JSON.parse(String(g.falsification_conditions_json)),
        provenance: g.provenance,
      })),
    };
    provenance = 'Gap identifiers G01–G13 and taxonomy are source-document-derived; confidence/feasibility/novelty ratings are qualitative assessments.';
    sections = filtered.map((g) => ({
      heading: `${String(g.id)} — ${String(g.title)}`,
      lines: [
        `Cluster: ${String(g.cluster)} | Provenance: ${String(g.provenance)}`,
        `Qualitative Assessments: Confidence=${String(g.problem_evidence_confidence)}, Feasibility=${String(g.feasibility_assessment)}, Novelty=${String(g.novelty_assessment)}`,
        `Unresolved Question: ${String(g.unresolved_question)}`,
        `Falsification Conditions: ${(JSON.parse(String(g.falsification_conditions_json)) as string[]).join(' | ')}`,
      ],
    }));
    csvRows = [
      ['GapID', 'Title', 'Cluster', 'EvidenceConfidence', 'Feasibility', 'Novelty', 'UnresolvedQuestion', 'Provenance'],
      ...filtered.map((g) => [
        String(g.id),
        String(g.title),
        String(g.cluster),
        String(g.problem_evidence_confidence),
        String(g.feasibility_assessment),
        String(g.novelty_assessment),
        String(g.unresolved_question),
        String(g.provenance),
      ]),
    ];
  } else if (payload.scope === 'literature') {
    const pubs = db.prepare('SELECT * FROM publications ORDER BY year DESC').all() as Array<Record<string, unknown>>;
    const filtered = payload.publicationIds && payload.publicationIds.length > 0
      ? pubs.filter((p) => payload.publicationIds!.includes(String(p.id)))
      : pubs;

    structuredData = {
      scope: 'literature',
      count: filtered.length,
      publications: filtered.map((p) => ({
        id: p.id,
        title: p.title,
        authors: JSON.parse(String(p.authors_json)),
        year: p.year,
        venue: p.venue,
        doi: p.doi,
        url: p.url,
        evidenceClassification: p.evidence_classification,
        provenance: p.provenance,
        metadataStatus: p.metadata_status,
        missingFieldsNote: p.missing_fields_note,
      })),
    };
    provenance = 'External publications are independently verified records (or explicitly flagged partial references where metadata like DOI was unavailable in source excerpts).';
    citations = filtered.map((p) => {
      const authors = (JSON.parse(String(p.authors_json)) as string[]).join(', ');
      return `${authors} (${p.year ?? 'n.d.'}). ${String(p.title)}. ${String(p.venue)}. ${p.doi ? `DOI: ${String(p.doi)}` : '[DOI missing — partial metadata]'}`;
    });
    sections = filtered.map((p) => ({
      heading: `${String(p.title)} (${p.year ?? 'n.d.'})`,
      lines: [
        `Authors: ${(JSON.parse(String(p.authors_json)) as string[]).join(', ')}`,
        `Venue: ${String(p.venue)} | Classification: ${String(p.evidence_classification)} | Provenance: ${String(p.provenance)}`,
        `DOI: ${p.doi ? String(p.doi) : 'Missing (partial reference)'}`,
        `Summary: ${String(p.abstract_summary)}`,
      ],
    }));
    csvRows = [
      ['ID', 'Title', 'Authors', 'Year', 'Venue', 'DOI', 'Classification', 'Provenance', 'MetadataStatus'],
      ...filtered.map((p) => [
        String(p.id),
        String(p.title),
        (JSON.parse(String(p.authors_json)) as string[]).join('; '),
        p.year ? String(p.year) : '',
        String(p.venue),
        p.doi ? String(p.doi) : '',
        String(p.evidence_classification),
        String(p.provenance),
        String(p.metadata_status),
      ]),
    ];
  } else if (payload.scope === 'simulation' || payload.scope === 'sustainability') {
    const runRow = (payload.targetId
      ? db.prepare('SELECT * FROM simulation_runs WHERE id = ?').get(payload.targetId)
      : db.prepare('SELECT * FROM simulation_runs ORDER BY created_at DESC LIMIT 1').get()) as Record<string, unknown> | undefined;

    if (!runRow) {
      throw new Error('No simulation run available to export.');
    }
    const cfgRow = db.prepare('SELECT * FROM simulation_configurations WHERE id = ?').get(String(runRow.config_id)) as Record<string, unknown>;
    const topoRow = db.prepare('SELECT * FROM network_topologies WHERE id = ?').get(String(runRow.topology_id)) as Record<string, unknown>;
    const metrics = JSON.parse(String(runRow.metrics_json)) as SimulationMetrics;
    const nodes = JSON.parse(String(runRow.final_nodes_json)) as Array<{ role: string; initialEnergyJ: number }>;

    const assumptions = payload.sustainabilityAssumptions ?? DEFAULT_SUSTAINABILITY_ASSUMPTIONS;
    const initialTotal = nodes.filter((n) => n.role !== 'sink').reduce((s, n) => s + n.initialEnergyJ, 0);
    const lca = computeLifecycleSustainability(
      metrics,
      nodes.length,
      initialTotal,
      Number(cfgRow.tick_duration_sec),
      Number(cfgRow.duration_ticks),
      assumptions,
    );

    structuredData = {
      scope: payload.scope,
      runId: runRow.id,
      topology: topoRow.name,
      strategyId: runRow.strategy_id,
      configuration: cfgRow,
      metrics,
      sustainabilityLcaModel: lca,
      provenance: 'simulated + modeled_estimate',
    };
    provenance = 'Simulation telemetry is generated deterministically by the WSN Simulation Engine; Life Cycle carbon values are modeled estimates conditioned on explicit boundary assumptions.';
    sections = [
      {
        heading: 'Experimental Configuration',
        lines: [
          `Run ID: ${String(runRow.id)} | Topology: ${String(topoRow.name)} | Strategy: ${String(runRow.strategy_id)}`,
          `Seed: ${String(cfgRow.seed)} | Ticks: ${String(cfgRow.duration_ticks)} (${String(cfgRow.tick_duration_sec)}s/tick) | Offered Load: ${String(cfgRow.offered_load_multiplier)}x`,
          `Lifetime Definition: ${metrics.lifetimeDefinitionUsed} -> ${metrics.lifetimeTicks} ticks`,
        ],
      },
      {
        heading: 'Energy Accounting & Service-Equivalent Metrics (Simulated)',
        lines: [
          `Total Energy: ${metrics.totalEnergyJ} J | Sense: ${metrics.energyBreakdown.senseJ} J | CPU: ${metrics.energyBreakdown.cpuJ} J | TX: ${metrics.energyBreakdown.txJ} J`,
          `RX/Listen: ${metrics.energyBreakdown.rxListenJ} J | Control: ${metrics.energyBreakdown.controlJ} J | Recovery: ${metrics.energyBreakdown.recoveryJ} J | AI Learning: ${metrics.energyBreakdown.learningJ} J`,
          `Sensing Opportunities Required: ${metrics.sensingOpportunitiesRequired} | Admitted Generated: ${metrics.packetsGenerated} | Suppressed: ${metrics.packetsSuppressedByAdmission}`,
          `Packet Delivery Ratio (generated): ${(metrics.packetDeliveryRatio * 100).toFixed(2)}% | Service-Equivalent On-Time Ratio: ${(metrics.serviceEquivalentOnTimeRatio * 100).toFixed(2)}%`,
          `Energy per Useful Observation: ${metrics.energyPerUsefulObservationJ ?? 'N/A'} J | Mean AoI: ${metrics.meanAoITicks} ticks | P95 Delay: ${metrics.p95DelayTicks} ticks`,
        ],
      },
      {
        heading: 'Life-Cycle Sustainability Boundary Estimate (Modeled)',
        lines: [
          `Horizon: ${assumptions.evaluationHorizonDays} days | Grid Intensity: ${assumptions.gridCarbonKgCo2PerKwh} kgCO2e/kWh | Gateway: ${assumptions.gatewayPowerW} W`,
          `Estimated Battery Replacements: ${lca.estimatedReplacementsOverHorizon} | Maintenance Dispatches: ${lca.maintenanceTripsRequired}`,
          `Embodied Hardware: ${lca.embodiedNodesCarbonKgCo2} kgCO2e | Battery Cells: ${lca.replacementBatteriesCarbonKgCo2} kgCO2e | Transport: ${lca.maintenanceTransportCarbonKgCo2} kgCO2e`,
          `Gateway Grid Carbon: ${lca.gatewayCarbonKgCo2} kgCO2e | Mote Radio Carbon: ${lca.operationalMoteCarbonKgCo2} kgCO2e | Total: ${lca.totalLifecycleCarbonKgCo2} kgCO2e`,
          `Dominant Phase: ${lca.dominantPhase}`,
        ],
      },
      {
        heading: 'Model Assumptions & Limitations',
        lines: [...metrics.modelAssumptions, ...metrics.modelLimitations, ...lca.boundaryNotes],
      },
    ];
    csvRows = [
      ['Metric', 'Value', 'Unit', 'Provenance'],
      ['TotalEnergy', String(metrics.totalEnergyJ), 'J', 'Simulated'],
      ['Energy_Sense', String(metrics.energyBreakdown.senseJ), 'J', 'Simulated'],
      ['Energy_TX', String(metrics.energyBreakdown.txJ), 'J', 'Simulated'],
      ['Energy_RX_Listen', String(metrics.energyBreakdown.rxListenJ), 'J', 'Simulated'],
      ['Energy_Control', String(metrics.energyBreakdown.controlJ), 'J', 'Simulated'],
      ['Energy_Recovery', String(metrics.energyBreakdown.recoveryJ), 'J', 'Simulated'],
      ['Energy_Learning', String(metrics.energyBreakdown.learningJ), 'J', 'Simulated'],
      ['PDR', String(metrics.packetDeliveryRatio), 'ratio', 'Simulated'],
      ['ServiceEquivalentOnTimeRatio', String(metrics.serviceEquivalentOnTimeRatio), 'ratio', 'Simulated'],
      ['EnergyPerUsefulObservation', String(metrics.energyPerUsefulObservationJ ?? ''), 'J/obs', 'Simulated'],
      ['MeanAoI', String(metrics.meanAoITicks), 'ticks', 'Simulated'],
      ['TotalLifecycleCarbon', String(lca.totalLifecycleCarbonKgCo2), 'kgCO2e', 'Modeled-LCA'],
    ];
    citations = [
      'Maistriaux, P., et al. (2022). Modeling the Carbon Footprint of Battery-Powered IoT Sensor Nodes. DOI: 10.1145/3567445.3567448',
      'Bonvoisin, J., et al. (2012). An environmental assessment method for wireless sensor networks. DOI: 10.1016/j.jclepro.2012.04.016',
    ];
  } else if (payload.scope === 'benchmark') {
    const benchRow = (payload.targetId
      ? db.prepare('SELECT * FROM saved_comparisons WHERE id = ?').get(payload.targetId)
      : db.prepare('SELECT * FROM saved_comparisons ORDER BY created_at DESC LIMIT 1').get()) as Record<string, unknown> | undefined;
    if (!benchRow) throw new Error('No benchmark comparison available to export.');
    const summaries = JSON.parse(String(benchRow.results_json)) as StrategyBenchmarkSummary[];
    structuredData = {
      scope: 'benchmark',
      title: benchRow.title,
      topologyId: benchRow.topology_id,
      seedCount: benchRow.seed_count,
      baseSeed: benchRow.base_seed,
      results: summaries,
    };
    provenance = 'Multi-seed independent simulation replications (each seed run is an experimental unit; packets within a run are never treated as independent samples).';
    sections = summaries.map((s) => ({
      heading: `${s.strategyName} (N=${s.seedCount} seeds)`,
      lines: [
        `On-Time Service Ratio: ${(s.metrics.serviceEquivalentOnTimeRatio.mean * 100).toFixed(2)}% (95% CI: ${(s.metrics.serviceEquivalentOnTimeRatio.ci95Low * 100).toFixed(2)}%..${(s.metrics.serviceEquivalentOnTimeRatio.ci95High * 100).toFixed(2)}%)`,
        `Total Energy: ${s.metrics.totalEnergyJ.mean} J (SD=${s.metrics.totalEnergyJ.stdDev}) | E/Obs: ${s.metrics.energyPerUsefulObservationJ.mean} J/obs`,
        `Control+Learning+Recovery Overhead Ratio: ${(s.metrics.controlOverheadRatio.mean * 100).toFixed(1)}% | Mean AoI: ${s.metrics.meanAoITicks.mean} ticks`,
        `Cohen d vs ${s.effectSizeVsBaseline.baselineStrategyId}: OnTime=${s.effectSizeVsBaseline.onTimeDeliveryCohensD}, E/Obs=${s.effectSizeVsBaseline.energyPerObsCohensD}`,
      ],
    }));
    csvRows = [
      ['StrategyID', 'StrategyName', 'Seeds', 'OnTimeMean', 'OnTimeCI95Low', 'OnTimeCI95High', 'TotalEnergyMeanJ', 'EnergyPerObsMeanJ', 'MeanAoI', 'ControlOverheadRatio', 'CohensD_OnTime'],
      ...summaries.map((s) => [
        s.strategyId,
        s.strategyName,
        String(s.seedCount),
        String(s.metrics.serviceEquivalentOnTimeRatio.mean),
        String(s.metrics.serviceEquivalentOnTimeRatio.ci95Low),
        String(s.metrics.serviceEquivalentOnTimeRatio.ci95High),
        String(s.metrics.totalEnergyJ.mean),
        String(s.metrics.energyPerUsefulObservationJ.mean),
        String(s.metrics.meanAoITicks.mean),
        String(s.metrics.controlOverheadRatio.mean),
        String(s.effectSizeVsBaseline.onTimeDeliveryCohensD),
      ]),
    ];
  } else {
    // project scope
    const projRow = (payload.targetId
      ? db.prepare('SELECT * FROM research_projects WHERE id = ?').get(payload.targetId)
      : db.prepare('SELECT * FROM research_projects ORDER BY updated_at DESC LIMIT 1').get()) as Record<string, unknown> | undefined;
    if (!projRow) throw new Error('No research project found to export.');
    const hyps = db.prepare('SELECT * FROM research_hypotheses WHERE project_id = ?').all(String(projRow.id)) as Array<Record<string, unknown>>;
    const notes = db.prepare('SELECT * FROM research_notes WHERE project_id = ?').all(String(projRow.id)) as Array<Record<string, unknown>>;
    const gaps = db.prepare('SELECT gap_id FROM project_gaps WHERE project_id = ?').all(String(projRow.id)) as Array<{ gap_id: string }>;

    structuredData = {
      scope: 'project',
      project: projRow,
      selectedGapIds: gaps.map((g) => g.gap_id),
      hypotheses: hyps,
      notes,
    };
    provenance = 'User-created research hypotheses and notes integrated with foundational research gaps.';
    sections = [
      {
        heading: `Project: ${String(projRow.title)}`,
        lines: [
          `Status: ${String(projRow.status)} | Program: ${String(projRow.program_id ?? 'General')} | Linked Gaps: ${gaps.map((g) => g.gap_id).join(', ')}`,
          String(projRow.description),
        ],
      },
      {
        heading: `Hypotheses (${hyps.length})`,
        lines: hyps.map(
          (h) => `[${String(h.status).toUpperCase()}] ${String(h.title)}: ${String(h.statement)} (Falsification: ${String(h.falsification_criteria)})`,
        ),
      },
      {
        heading: `Research Notes (${notes.length})`,
        lines: notes.map((n) => `${String(n.title)}: ${String(n.content)}`),
      },
    ];
    csvRows = [
      ['Type', 'Title', 'StatusOrGap', 'Details'],
      ...hyps.map((h) => ['Hypothesis', String(h.title), String(h.status), String(h.statement)]),
      ...notes.map((n) => ['Note', String(n.title), String(n.linked_gap_id ?? ''), String(n.content)]),
    ];
  }

  if (payload.format === 'json') {
    const body = JSON.stringify(
      {
        title: payload.title,
        generatedAt,
        provenance,
        citations,
        ...structuredData,
      },
      null,
      2,
    );
    return {
      buffer: Buffer.from(body, 'utf-8'),
      contentType: 'application/json; charset=utf-8',
      filename: `${baseSlug}.json`,
    };
  }

  if (payload.format === 'csv') {
    const csv = csvRows.map((row) => row.map(csvEscape).join(',')).join('\n');
    return {
      buffer: Buffer.from(csv, 'utf-8'),
      contentType: 'text/csv; charset=utf-8',
      filename: `${baseSlug}.csv`,
    };
  }

  if (payload.format === 'markdown') {
    const mdLines: string[] = [
      `# ${payload.title}`,
      '',
      `- **Generated:** ${generatedAt}`,
      `- **Scope:** ${payload.scope}`,
      `- **Provenance:** ${provenance}`,
      '',
      ...sections.flatMap((s) => [`## ${s.heading}`, '', ...s.lines.map((l) => `- ${l}`), '']),
    ];
    if (citations.length > 0) {
      mdLines.push('## Verified Citations', '', ...citations.map((c) => `- ${c}`), '');
    }
    return {
      buffer: Buffer.from(mdLines.join('\n'), 'utf-8'),
      contentType: 'text/markdown; charset=utf-8',
      filename: `${baseSlug}.md`,
    };
  }

  const pdfBuffer = await renderPdfReport(
    payload.title,
    `Scope: ${payload.scope.toUpperCase()} Report`,
    sections,
    provenance,
    citations,
  );
  return {
    buffer: pdfBuffer,
    contentType: 'application/pdf',
    filename: `${baseSlug}.pdf`,
  };
}
