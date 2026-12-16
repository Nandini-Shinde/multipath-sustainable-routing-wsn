import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import { literatureCreateSchema, literaturePatchSchema } from '@wsn-lab/shared';
import { resolveOptionalUser } from '../services/authService.js';

function mapGapRow(
  row: Record<string, unknown>,
  programsByGap: Map<string, string[]>,
  relsByGap: Map<string, Array<{ targetGapId: string; relationshipType: string; justification: string }>>,
  pubsByGap: Map<string, string[]>,
) {
  const id = String(row.id);
  return {
    id,
    title: String(row.title),
    cluster: String(row.cluster),
    unresolvedQuestion: String(row.unresolved_question),
    summary: String(row.summary),
    existingApproaches: JSON.parse(String(row.existing_approaches_json)),
    existingLimitations: JSON.parse(String(row.existing_limitations_json)),
    candidateApproaches: JSON.parse(String(row.candidate_approaches_json)),
    evaluationCriteria: JSON.parse(String(row.evaluation_criteria_json)),
    falsificationConditions: JSON.parse(String(row.falsification_conditions_json)),
    problemEvidenceConfidence: String(row.problem_evidence_confidence),
    feasibilityAssessment: String(row.feasibility_assessment),
    noveltyAssessment: String(row.novelty_assessment),
    qualitativeNote: String(row.qualitative_note),
    relatedPrograms: programsByGap.get(id) ?? [],
    relatedGaps: relsByGap.get(id) ?? [],
    supportingPublicationIds: pubsByGap.get(id) ?? [],
    provenance: String(row.provenance),
  };
}

export async function registerResearchRoutes(fastify: FastifyInstance, db: DatabaseSync) {
  function loadGapHelpers() {
    const progRows = db.prepare('SELECT program_id, gap_id FROM program_gaps').all() as Array<{ program_id: string; gap_id: string }>;
    const programsByGap = new Map<string, string[]>();
    for (const r of progRows) {
      const list = programsByGap.get(r.gap_id) ?? [];
      list.push(r.program_id);
      programsByGap.set(r.gap_id, list);
    }

    const relRows = db.prepare('SELECT source_gap_id, target_gap_id, relationship_type, justification FROM gap_relationships').all() as Array<{
      source_gap_id: string;
      target_gap_id: string;
      relationship_type: string;
      justification: string;
    }>;
    const relsByGap = new Map<string, Array<{ targetGapId: string; relationshipType: string; justification: string }>>();
    for (const r of relRows) {
      const list = relsByGap.get(r.source_gap_id) ?? [];
      list.push({
        targetGapId: r.target_gap_id,
        relationshipType: r.relationship_type,
        justification: r.justification,
      });
      relsByGap.set(r.source_gap_id, list);
    }

    const pubRows = db.prepare('SELECT publication_id, gap_id FROM publication_gaps').all() as Array<{ publication_id: string; gap_id: string }>;
    const pubsByGap = new Map<string, string[]>();
    for (const r of pubRows) {
      const list = pubsByGap.get(r.gap_id) ?? [];
      list.push(r.publication_id);
      pubsByGap.set(r.gap_id, list);
    }
    return { programsByGap, relsByGap, pubsByGap };
  }

  fastify.get('/api/gaps', async (request) => {
    const query = request.query as {
      q?: string;
      program?: string;
      cluster?: string;
      confidence?: string;
      feasibility?: string;
      sort?: string;
    };
    const rows = db.prepare('SELECT * FROM research_gaps ORDER BY id ASC').all() as Array<Record<string, unknown>>;
    const { programsByGap, relsByGap, pubsByGap } = loadGapHelpers();
    let gaps = rows.map((r) => mapGapRow(r, programsByGap, relsByGap, pubsByGap));

    if (query.q && query.q.trim()) {
      const needle = query.q.trim().toLowerCase();
      gaps = gaps.filter(
        (g) =>
          g.id.toLowerCase().includes(needle) ||
          g.title.toLowerCase().includes(needle) ||
          g.unresolvedQuestion.toLowerCase().includes(needle) ||
          g.summary.toLowerCase().includes(needle),
      );
    }
    if (query.program) {
      gaps = gaps.filter((g) => g.relatedPrograms.includes(query.program!));
    }
    if (query.cluster) {
      gaps = gaps.filter((g) => g.cluster === query.cluster);
    }
    if (query.confidence) {
      gaps = gaps.filter((g) => g.problemEvidenceConfidence === query.confidence);
    }
    if (query.feasibility) {
      gaps = gaps.filter((g) => g.feasibilityAssessment === query.feasibility);
    }
    if (query.sort === 'novelty') {
      const rank: Record<string, number> = { 'Very High': 4, High: 3, Moderate: 2, Low: 1 };
      gaps.sort((a, b) => (rank[b.noveltyAssessment] ?? 0) - (rank[a.noveltyAssessment] ?? 0));
    } else if (query.sort === 'feasibility') {
      const rank: Record<string, number> = { 'Very High': 4, High: 3, Moderate: 2, Low: 1 };
      gaps.sort((a, b) => (rank[b.feasibilityAssessment] ?? 0) - (rank[a.feasibilityAssessment] ?? 0));
    }

    return { items: gaps, total: gaps.length };
  });

  fastify.get('/api/gaps/graph', async () => {
    const gaps = db.prepare('SELECT id, title, cluster, problem_evidence_confidence FROM research_gaps ORDER BY id ASC').all() as Array<Record<string, unknown>>;
    const programs = db.prepare('SELECT id, code, title FROM research_programs ORDER BY id ASC').all() as Array<Record<string, unknown>>;
    const progGaps = db.prepare('SELECT program_id, gap_id FROM program_gaps').all() as Array<{ program_id: string; gap_id: string }>;
    const rels = db.prepare('SELECT source_gap_id, target_gap_id, relationship_type, justification FROM gap_relationships').all() as Array<{
      source_gap_id: string;
      target_gap_id: string;
      relationship_type: string;
      justification: string;
    }>;

    const nodes = [
      ...programs.map((p) => ({
        id: `PROG-${String(p.id)}`,
        kind: 'program',
        label: String(p.code),
        title: String(p.title),
        group: 'Program',
      })),
      ...gaps.map((g) => ({
        id: String(g.id),
        kind: 'gap',
        label: String(g.id),
        title: String(g.title),
        group: String(g.cluster),
        confidence: String(g.problem_evidence_confidence),
      })),
    ];

    const edges = [
      ...progGaps.map((pg) => ({
        source: `PROG-${pg.program_id}`,
        target: pg.gap_id,
        type: 'program_membership',
        justification: `${pg.gap_id} is a primary research gap of Program ${pg.program_id}.`,
      })),
      ...rels.map((r) => ({
        source: r.source_gap_id,
        target: r.target_gap_id,
        type: r.relationship_type,
        justification: r.justification,
      })),
    ];

    return { nodes, edges };
  });

  fastify.get('/api/gaps/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const row = db.prepare('SELECT * FROM research_gaps WHERE id = ?').get(id.toUpperCase()) as Record<string, unknown> | undefined;
    if (!row) {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: `Research gap ${id} not found.` } });
    }
    const { programsByGap, relsByGap, pubsByGap } = loadGapHelpers();
    return mapGapRow(row, programsByGap, relsByGap, pubsByGap);
  });

  fastify.get('/api/programs', async () => {
    const rows = db.prepare('SELECT * FROM research_programs ORDER BY id ASC').all() as Array<Record<string, unknown>>;
    const progGaps = db.prepare('SELECT program_id, gap_id FROM program_gaps ORDER BY gap_id ASC').all() as Array<{ program_id: string; gap_id: string }>;
    const progPubs = db.prepare('SELECT program_id, publication_id FROM program_publications').all() as Array<{ program_id: string; publication_id: string }>;

    return {
      items: rows.map((r) => {
        const pid = String(r.id);
        return {
          id: pid,
          code: String(r.code),
          title: String(r.title),
          researchQuestion: String(r.research_question),
          motivation: String(r.motivation),
          primaryGapIds: progGaps.filter((x) => x.program_id === pid).map((x) => x.gap_id),
          minimumContribution: String(r.minimum_contribution),
          evaluationRequirements: JSON.parse(String(r.evaluation_requirements_json)),
          difficultyAssessment: String(r.difficulty_assessment),
          difficultyRationale: String(r.difficulty_rationale),
          potentialLimitations: JSON.parse(String(r.potential_limitations_json)),
          relatedPublicationIds: progPubs.filter((x) => x.program_id === pid).map((x) => x.publication_id),
          provenance: String(r.provenance),
        };
      }),
    };
  });

  fastify.get('/api/literature', async (request) => {
    const q = request.query as {
      search?: string;
      gapId?: string;
      classification?: string;
      provenance?: string;
      readingList?: string;
      sort?: string;
    };
    const rows = db.prepare('SELECT * FROM publications ORDER BY year DESC, title ASC').all() as Array<Record<string, unknown>>;
    const pubGapRows = db.prepare('SELECT publication_id, gap_id FROM publication_gaps').all() as Array<{ publication_id: string; gap_id: string }>;
    const gapMap = new Map<string, string[]>();
    for (const r of pubGapRows) {
      const list = gapMap.get(r.publication_id) ?? [];
      list.push(r.gap_id);
      gapMap.set(r.publication_id, list);
    }

    let items = rows.map((r) => ({
      id: String(r.id),
      title: String(r.title),
      authors: JSON.parse(String(r.authors_json)) as string[],
      year: r.year !== null ? Number(r.year) : null,
      venue: String(r.venue),
      doi: r.doi ? String(r.doi) : null,
      url: r.url ? String(r.url) : null,
      abstractSummary: String(r.abstract_summary),
      topic: String(r.topic),
      relevantGapIds: gapMap.get(String(r.id)) ?? [],
      methodology: String(r.methodology),
      evaluationEnvironment: String(r.evaluation_environment),
      keyFindings: JSON.parse(String(r.key_findings_json)) as string[],
      knownLimitations: JSON.parse(String(r.known_limitations_json)) as string[],
      evidenceClassification: String(r.evidence_classification),
      provenance: String(r.provenance),
      metadataStatus: String(r.metadata_status),
      missingFieldsNote: r.missing_fields_note ? String(r.missing_fields_note) : undefined,
      inReadingList: Boolean(r.in_reading_list),
      userNotes: String(r.user_notes ?? ''),
    }));

    if (q.search?.trim()) {
      const needle = q.search.trim().toLowerCase();
      items = items.filter(
        (p) =>
          p.title.toLowerCase().includes(needle) ||
          p.authors.some((a) => a.toLowerCase().includes(needle)) ||
          p.topic.toLowerCase().includes(needle) ||
          (p.doi && p.doi.toLowerCase().includes(needle)) ||
          p.abstractSummary.toLowerCase().includes(needle),
      );
    }
    if (q.gapId) {
      items = items.filter((p) => p.relevantGapIds.includes(q.gapId!));
    }
    if (q.classification) {
      items = items.filter((p) => p.evidenceClassification === q.classification);
    }
    if (q.provenance) {
      items = items.filter((p) => p.provenance === q.provenance);
    }
    if (q.readingList === 'true') {
      items = items.filter((p) => p.inReadingList);
    }
    if (q.sort === 'year_asc') {
      items.sort((a, b) => (a.year ?? 0) - (b.year ?? 0));
    } else if (q.sort === 'title') {
      items.sort((a, b) => a.title.localeCompare(b.title));
    }

    return { items, total: items.length };
  });

  fastify.post('/api/literature', async (request, reply) => {
    const parsed = literatureCreateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid publication payload.', details: parsed.error.flatten() },
      });
    }
    const user = await resolveOptionalUser(request);
    const data = parsed.data;
    const id = `pub-user-${crypto.randomUUID().slice(0, 8)}`;
    const metadataStatus = data.doi && data.year ? 'complete' : 'partial';

    db.exec('BEGIN');
    try {
      db.prepare(
        `INSERT INTO publications (
          id, title, authors_json, year, venue, doi, url, abstract_summary, topic,
          methodology, evaluation_environment, key_findings_json, known_limitations_json,
          evidence_classification, provenance, metadata_status, missing_fields_note,
          in_reading_list, user_notes, created_by_user_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, '', ?)`,
      ).run(
        id,
        data.title,
        JSON.stringify(data.authors),
        data.year,
        data.venue,
        data.doi,
        data.url,
        data.abstractSummary,
        data.topic,
        data.methodology,
        data.evaluationEnvironment,
        JSON.stringify(data.keyFindings),
        JSON.stringify(data.knownLimitations),
        data.evidenceClassification,
        data.provenance,
        metadataStatus,
        metadataStatus === 'partial' ? 'User-entered partial metadata (missing DOI or publication year).' : null,
        user?.id ?? null,
      );
      const insertGap = db.prepare('INSERT OR IGNORE INTO publication_gaps (publication_id, gap_id) VALUES (?, ?)');
      for (const gid of data.relevantGapIds) {
        insertGap.run(id, gid);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return reply.code(201).send({ id, metadataStatus, provenance: data.provenance });
  });

  fastify.patch('/api/literature/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = db.prepare('SELECT id FROM publications WHERE id = ?').get(id);
    if (!existing) {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Publication not found.' } });
    }
    const parsed = literaturePatchSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid update payload.', details: parsed.error.flatten() },
      });
    }
    if (parsed.data.inReadingList !== undefined) {
      db.prepare('UPDATE publications SET in_reading_list = ? WHERE id = ?').run(
        parsed.data.inReadingList ? 1 : 0,
        id,
      );
    }
    if (parsed.data.userNotes !== undefined) {
      db.prepare('UPDATE publications SET user_notes = ? WHERE id = ?').run(parsed.data.userNotes, id);
    }
    return { id, updated: true };
  });

  fastify.get('/api/strategies', async () => {
    const rows = db.prepare('SELECT * FROM routing_strategies ORDER BY rowid ASC').all() as Array<Record<string, unknown>>;
    const sgRows = db.prepare('SELECT strategy_id, gap_id FROM strategy_gaps').all() as Array<{ strategy_id: string; gap_id: string }>;
    const spRows = db.prepare('SELECT strategy_id, publication_id FROM strategy_publications').all() as Array<{ strategy_id: string; publication_id: string }>;

    return {
      items: rows.map((r) => {
        const id = String(r.id);
        return {
          id,
          engineStrategyId: r.engine_strategy_id ? String(r.engine_strategy_id) : null,
          name: String(r.name),
          family: String(r.family),
          isRunnableInSimulator: Boolean(r.is_runnable),
          operatingPrinciple: String(r.operating_principle),
          relevantMetrics: JSON.parse(String(r.relevant_metrics_json)),
          strengths: JSON.parse(String(r.strengths_json)),
          limitations: JSON.parse(String(r.limitations_json)),
          suitableScenarios: JSON.parse(String(r.suitable_scenarios_json)),
          energyImplications: String(r.energy_implications),
          reliabilityImplications: String(r.reliability_implications),
          complexity: JSON.parse(String(r.complexity_json)),
          relevantGapIds: sgRows.filter((x) => x.strategy_id === id).map((x) => x.gap_id),
          precedentPublicationIds: spRows.filter((x) => x.strategy_id === id).map((x) => x.publication_id),
          provenance: String(r.provenance),
        };
      }),
    };
  });
}
