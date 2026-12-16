import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import {
  authLoginSchema,
  authRegisterSchema,
  exportRequestSchema,
  hypothesisCreateSchema,
  hypothesisUpdateSchema,
  noteCreateSchema,
  noteUpdateSchema,
  projectCreateSchema,
  projectUpdateSchema,
} from '@wsn-lab/shared';
import { hashPassword, verifyPassword } from '../db/seed.js';
import { requireAuthenticatedUser, resolveOptionalUser, signUserToken } from '../services/authService.js';
import { generateExportArtifact } from '../services/exportService.js';

export async function registerWorkspaceRoutes(fastify: FastifyInstance, db: DatabaseSync) {
  // Authentication endpoints
  fastify.post('/api/auth/register', async (request, reply) => {
    const parsed = authRegisterSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid registration details.', details: parsed.error.flatten() },
      });
    }
    const { name, email, password, affiliation } = parsed.data;
    const normEmail = email.toLowerCase().trim();
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normEmail);
    if (existing) {
      return reply.code(409).send({ error: { code: 'EMAIL_EXISTS', message: 'An account with this email already exists.' } });
    }
    const id = `usr-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, affiliation, role, created_at)
       VALUES (?, ?, ?, ?, ?, 'researcher', ?)`,
    ).run(id, name.trim(), normEmail, hashPassword(password), affiliation?.trim() || 'Independent Researcher', now);

    const user = { id, email: normEmail, name: name.trim(), role: 'researcher' };
    const token = await signUserToken(user);
    return reply.code(201).send({ user, token });
  });

  fastify.post('/api/auth/login', async (request, reply) => {
    const parsed = authLoginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid login payload.', details: parsed.error.flatten() },
      });
    }
    const normEmail = parsed.data.email.toLowerCase().trim();
    const row = db.prepare('SELECT id, name, email, password_hash, affiliation, role FROM users WHERE email = ?').get(normEmail) as
      | { id: string; name: string; email: string; password_hash: string; affiliation: string; role: string }
      | undefined;
    if (!row || !verifyPassword(parsed.data.password, row.password_hash)) {
      return reply.code(401).send({ error: { code: 'INVALID_CREDENTIALS', message: 'Incorrect email or password.' } });
    }
    const user = { id: row.id, email: row.email, name: row.name, role: row.role, affiliation: row.affiliation };
    const token = await signUserToken(user);
    return { user, token };
  });

  fastify.get('/api/auth/me', async (request, reply) => {
    const user = await requireAuthenticatedUser(request, reply);
    if (!user) return;
    return { user };
  });

  // Research Projects, Hypotheses & Notes
  function loadProjects(ownerFilterId: string | null) {
    const rows = db
      .prepare('SELECT * FROM research_projects WHERE is_public = 1 OR owner_user_id = ? ORDER BY updated_at DESC')
      .all(ownerFilterId ?? '') as Array<Record<string, unknown>>;

    return rows.map((p) => {
      const pid = String(p.id);
      const gaps = db.prepare('SELECT gap_id FROM project_gaps WHERE project_id = ? ORDER BY gap_id ASC').all(pid) as Array<{ gap_id: string }>;
      const hyps = db.prepare('SELECT * FROM research_hypotheses WHERE project_id = ? ORDER BY updated_at DESC').all(pid) as Array<Record<string, unknown>>;
      const notes = db.prepare('SELECT * FROM research_notes WHERE project_id = ? ORDER BY updated_at DESC').all(pid) as Array<Record<string, unknown>>;
      return {
        id: pid,
        title: String(p.title),
        description: String(p.description),
        programId: p.program_id ? String(p.program_id) : null,
        status: String(p.status),
        ownerUserId: p.owner_user_id ? String(p.owner_user_id) : null,
        selectedGapIds: gaps.map((g) => g.gap_id),
        hypotheses: hyps.map((h) => ({
          id: String(h.id),
          projectId: String(h.project_id),
          title: String(h.title),
          statement: String(h.statement),
          programId: h.program_id ? String(h.program_id) : null,
          falsificationCriteria: String(h.falsification_criteria),
          status: String(h.status),
          gapIds: JSON.parse(String(h.gap_ids_json)),
          createdAt: String(h.created_at),
          updatedAt: String(h.updated_at),
        })),
        notes: notes.map((n) => ({
          id: String(n.id),
          projectId: String(n.project_id),
          title: String(n.title),
          content: String(n.content),
          linkedGapId: n.linked_gap_id ? String(n.linked_gap_id) : null,
          linkedSimulationId: n.linked_simulation_id ? String(n.linked_simulation_id) : null,
          createdAt: String(n.created_at),
          updatedAt: String(n.updated_at),
        })),
        createdAt: String(p.created_at),
        updatedAt: String(p.updated_at),
      };
    });
  }

  fastify.get('/api/projects', async (request) => {
    const user = await resolveOptionalUser(request);
    return { items: loadProjects(user?.id ?? null) };
  });

  fastify.post('/api/projects', async (request, reply) => {
    const parsed = projectCreateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid project payload.', details: parsed.error.flatten() },
      });
    }
    const user = await resolveOptionalUser(request);
    const d = parsed.data;
    const id = `proj-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();

    db.exec('BEGIN');
    try {
      db.prepare(
        `INSERT INTO research_projects (id, title, description, program_id, status, owner_user_id, is_public, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      ).run(id, d.title, d.description, d.programId, d.status, user?.id ?? null, now, now);

      const insGap = db.prepare('INSERT OR IGNORE INTO project_gaps (project_id, gap_id) VALUES (?, ?)');
      for (const gid of d.selectedGapIds) {
        insGap.run(id, gid);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    const created = loadProjects(user?.id ?? null).find((x) => x.id === id);
    return reply.code(201).send(created);
  });

  fastify.patch('/api/projects/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = db.prepare('SELECT id FROM research_projects WHERE id = ?').get(id);
    if (!existing) {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Project not found.' } });
    }
    const parsed = projectUpdateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid project update.', details: parsed.error.flatten() },
      });
    }
    const d = parsed.data;
    const now = new Date().toISOString();
    db.exec('BEGIN');
    try {
      db.prepare(
        `UPDATE research_projects SET
          title = COALESCE(?, title),
          description = COALESCE(?, description),
          program_id = COALESCE(?, program_id),
          status = COALESCE(?, status),
          updated_at = ?
         WHERE id = ?`,
      ).run(d.title ?? null, d.description ?? null, d.programId ?? null, d.status ?? null, now, id);

      if (d.selectedGapIds) {
        db.prepare('DELETE FROM project_gaps WHERE project_id = ?').run(id);
        const ins = db.prepare('INSERT OR IGNORE INTO project_gaps (project_id, gap_id) VALUES (?, ?)');
        for (const gid of d.selectedGapIds) ins.run(id, gid);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    const user = await resolveOptionalUser(request);
    const updated = loadProjects(user?.id ?? null).find((x) => x.id === id);
    return updated;
  });

  fastify.delete('/api/projects/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const res = db.prepare('DELETE FROM research_projects WHERE id = ?').run(id);
    if (res.changes === 0) {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Project not found.' } });
    }
    return { deleted: true, id };
  });

  fastify.post('/api/projects/:id/hypotheses', async (request, reply) => {
    const { id: projectId } = request.params as { id: string };
    const proj = db.prepare('SELECT id FROM research_projects WHERE id = ?').get(projectId);
    if (!proj) {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Project not found.' } });
    }
    const parsed = hypothesisCreateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid hypothesis.', details: parsed.error.flatten() },
      });
    }
    const d = parsed.data;
    const hypId = `hyp-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO research_hypotheses (id, project_id, title, statement, program_id, falsification_criteria, status, gap_ids_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(hypId, projectId, d.title, d.statement, d.programId, d.falsificationCriteria, d.status, JSON.stringify(d.gapIds), now, now);

    db.prepare('UPDATE research_projects SET updated_at = ? WHERE id = ?').run(now, projectId);
    return reply.code(201).send({ id: hypId, projectId, ...d, createdAt: now, updatedAt: now });
  });

  fastify.patch('/api/hypotheses/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = db.prepare('SELECT id FROM research_hypotheses WHERE id = ?').get(id);
    if (!existing) {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Hypothesis not found.' } });
    }
    const parsed = hypothesisUpdateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid hypothesis update.', details: parsed.error.flatten() },
      });
    }
    const d = parsed.data;
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE research_hypotheses SET
        title = COALESCE(?, title),
        statement = COALESCE(?, statement),
        falsification_criteria = COALESCE(?, falsification_criteria),
        status = COALESCE(?, status),
        gap_ids_json = COALESCE(?, gap_ids_json),
        updated_at = ?
       WHERE id = ?`,
    ).run(
      d.title ?? null,
      d.statement ?? null,
      d.falsificationCriteria ?? null,
      d.status ?? null,
      d.gapIds ? JSON.stringify(d.gapIds) : null,
      now,
      id,
    );
    return { id, updated: true, updatedAt: now };
  });

  fastify.delete('/api/hypotheses/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const res = db.prepare('DELETE FROM research_hypotheses WHERE id = ?').run(id);
    if (res.changes === 0) {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Hypothesis not found.' } });
    }
    return { deleted: true, id };
  });

  fastify.post('/api/projects/:id/notes', async (request, reply) => {
    const { id: projectId } = request.params as { id: string };
    const proj = db.prepare('SELECT id FROM research_projects WHERE id = ?').get(projectId);
    if (!proj) {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Project not found.' } });
    }
    const parsed = noteCreateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid research note.', details: parsed.error.flatten() },
      });
    }
    const d = parsed.data;
    const noteId = `note-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO research_notes (id, project_id, title, content, linked_gap_id, linked_simulation_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(noteId, projectId, d.title, d.content, d.linkedGapId, d.linkedSimulationId, now, now);
    db.prepare('UPDATE research_projects SET updated_at = ? WHERE id = ?').run(now, projectId);
    return reply.code(201).send({ id: noteId, projectId, ...d, createdAt: now, updatedAt: now });
  });

  fastify.patch('/api/notes/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = db.prepare('SELECT id FROM research_notes WHERE id = ?').get(id);
    if (!existing) {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Research note not found.' } });
    }
    const parsed = noteUpdateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid note update.', details: parsed.error.flatten() },
      });
    }
    const d = parsed.data;
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE research_notes SET
        title = COALESCE(?, title),
        content = COALESCE(?, content),
        linked_gap_id = COALESCE(?, linked_gap_id),
        updated_at = ?
       WHERE id = ?`,
    ).run(d.title ?? null, d.content ?? null, d.linkedGapId ?? null, now, id);
    return { id, updated: true, updatedAt: now };
  });

  fastify.delete('/api/notes/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const res = db.prepare('DELETE FROM research_notes WHERE id = ?').run(id);
    if (res.changes === 0) {
      return reply.code(404).send({ error: { code: 'NOT_FOUND', message: 'Note not found.' } });
    }
    return { deleted: true, id };
  });

  // Exports Center
  fastify.get('/api/exports', async () => {
    const rows = db
      .prepare('SELECT id, title, format, scope, target_id, byte_size, created_at FROM export_jobs ORDER BY created_at DESC LIMIT 30')
      .all();
    return { items: rows };
  });

  fastify.post('/api/exports', async (request, reply) => {
    const parsed = exportRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid export request.', details: parsed.error.flatten() },
      });
    }
    const user = await resolveOptionalUser(request);
    try {
      const artifact = await generateExportArtifact(db, parsed.data);
      const jobId = `exp-${crypto.randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO export_jobs (id, title, format, scope, target_id, owner_user_id, byte_size, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        jobId,
        parsed.data.title,
        parsed.data.format,
        parsed.data.scope,
        parsed.data.targetId ?? null,
        user?.id ?? null,
        artifact.buffer.byteLength,
        now,
      );

      reply.header('Content-Type', artifact.contentType);
      reply.header('Content-Disposition', `attachment; filename="${artifact.filename}"`);
      reply.header('X-Export-Job-Id', jobId);
      return reply.send(artifact.buffer);
    } catch (err) {
      return reply.code(400).send({
        error: {
          code: 'EXPORT_FAILED',
          message: err instanceof Error ? err.message : 'Unable to build export artifact.',
        },
      });
    }
  });
}
