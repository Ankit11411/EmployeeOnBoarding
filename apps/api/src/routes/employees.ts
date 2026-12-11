import crypto from 'node:crypto';
import fs from 'node:fs';
import type { FastifyInstance } from 'fastify';
import {
  DocumentTypeSchema,
  EmployeeCaseSchema,
  StartRunRequestSchema,
  type EmployeeCase,
} from '@onboarding/shared';
import { getDb } from '../db/client.js';
import { runOnboardingSupervisor } from '../supervisor/stateMachine.js';

interface EmployeeRow {
  id: string;
  employee_id: string;
  full_name: string;
  dob: string;
  gender: EmployeeCase['gender'];
  email: string;
  phone: string;
  department: string;
  designation: string;
  employment_type: EmployeeCase['employmentType'];
  joining_date: string;
  annual_ctc: number;
  work_location: string;
  reporting_manager: string;
  identity_json: string;
  status: EmployeeCase['employmentStatus'];
  created_at: string;
}

function findEmployeeRow(idOrEmpId: string): EmployeeRow | undefined {
  const db = getDb();
  return db
    .prepare(`SELECT * FROM employees WHERE id = ? OR employee_id = ?`)
    .get(idOrEmpId, idOrEmpId) as EmployeeRow | undefined;
}

function mapRowToCase(row: EmployeeRow): EmployeeCase {
  const db = getDb();
  const docs = db
    .prepare(`SELECT id, doc_type, present, file_path, extracted_json, uploaded_at FROM documents WHERE employee_id = ?`)
    .all(row.id) as Array<{
    id: string;
    doc_type: EmployeeCase['documents'][number]['docType'];
    present: number;
    file_path: string | null;
    extracted_json: string | null;
    uploaded_at: string;
  }>;

  return {
    id: row.id,
    employeeId: row.employee_id,
    fullName: row.full_name,
    dob: row.dob,
    gender: row.gender,
    email: row.email,
    phone: row.phone,
    department: row.department,
    designation: row.designation,
    employmentType: row.employment_type,
    joiningDate: row.joining_date,
    annualCtc: row.annual_ctc,
    workLocation: row.work_location,
    reportingManager: row.reporting_manager,
    employmentStatus: row.status,
    identity: JSON.parse(row.identity_json),
    documents: docs.map((d) => ({
      id: d.id,
      docType: d.doc_type,
      present: Boolean(d.present),
      filePath: d.file_path ?? undefined,
      extracted: d.extracted_json ? JSON.parse(d.extracted_json) : undefined,
      uploadedAt: d.uploaded_at,
    })),
    createdAt: row.created_at,
  };
}

export async function employeeRoutes(app: FastifyInstance): Promise<void> {
  app.get('/employees', async (request) => {
    const db = getDb();
    const { search, status, riskBand } = request.query as {
      search?: string;
      status?: string;
      riskBand?: string;
    };

    const rows = db
      .prepare(`SELECT * FROM employees ORDER BY created_at DESC`)
      .all() as EmployeeRow[];

    const items = rows
      .map((row) => {
        const latestRun = db
          .prepare(
            `SELECT wr.id, wr.status, rr.score, rr.band
             FROM workflow_runs wr
             LEFT JOIN risk_results rr ON rr.run_id = wr.id
             WHERE wr.employee_id = ?
             ORDER BY wr.started_at DESC
             LIMIT 1`
          )
          .get(row.id) as
          | { id: string; status: string; score: number | null; band: string | null }
          | undefined;

        return {
          id: row.id,
          employeeId: row.employee_id,
          fullName: row.full_name,
          department: row.department,
          designation: row.designation,
          joiningDate: row.joining_date,
          employmentStatus: row.status,
          latestRunId: latestRun?.id ?? null,
          latestRiskBand: latestRun?.band ?? 'NOT_RUN',
          latestRiskScore: latestRun?.score ?? null,
        };
      })
      .filter((item) => {
        if (search) {
          const q = search.toLowerCase();
          if (
            !item.fullName.toLowerCase().includes(q) &&
            !item.employeeId.toLowerCase().includes(q)
          ) {
            return false;
          }
        }
        if (status && status !== 'ALL' && item.employmentStatus !== status) {
          return false;
        }
        if (riskBand && riskBand !== 'ALL' && item.latestRiskBand !== riskBand) {
          return false;
        }
        return true;
      });

    return { items };
  });

  app.post('/employees', async (request, reply) => {
    const parsed = EmployeeCaseSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const db = getDb();
    const data = parsed.data;
    const internalId = crypto.randomUUID();
    const now = new Date().toISOString();

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO employees (
          id, employee_id, full_name, dob, gender, email, phone, department,
          designation, employment_type, joining_date, annual_ctc, work_location,
          reporting_manager, identity_json, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        internalId,
        data.employeeId,
        data.fullName,
        data.dob,
        data.gender,
        data.email,
        data.phone,
        data.department,
        data.designation,
        data.employmentType,
        data.joiningDate,
        data.annualCtc,
        data.workLocation,
        data.reportingManager,
        JSON.stringify(data.identity),
        data.employmentStatus,
        now
      );

      for (const doc of data.documents) {
        db.prepare(
          `INSERT INTO documents (id, employee_id, doc_type, present, extracted_json, uploaded_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).run(
          crypto.randomUUID(),
          internalId,
          doc.docType,
          doc.present ? 1 : 0,
          doc.extracted ? JSON.stringify(doc.extracted) : null,
          now
        );
      }
    });

    try {
      tx();
    } catch (err) {
      return reply.status(409).send({
        error: err instanceof Error ? err.message : 'Employee ID already exists',
      });
    }

    const created = findEmployeeRow(internalId)!;
    return reply.status(201).send(mapRowToCase(created));
  });

  app.get('/employees/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const row = findEmployeeRow(id);
    if (!row) {
      return reply.status(404).send({ error: 'Employee not found' });
    }

    const db = getDb();
    const runs = db
      .prepare(
        `SELECT wr.id, wr.mode, wr.status, wr.started_at, wr.ended_at,
                rr.score AS risk_score, rr.band AS risk_band, rec.decision
         FROM workflow_runs wr
         LEFT JOIN risk_results rr ON rr.run_id = wr.id
         LEFT JOIN recommendations rec ON rec.run_id = wr.id
         WHERE wr.employee_id = ?
         ORDER BY wr.started_at DESC`
      )
      .all(row.id);

    return {
      ...mapRowToCase(row),
      runs,
    };
  });

  app.put('/employees/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = findEmployeeRow(id);
    if (!existing) {
      return reply.status(404).send({ error: 'Employee not found' });
    }

    const parsed = EmployeeCaseSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const db = getDb();
    const data = parsed.data;
    const now = new Date().toISOString();

    db.transaction(() => {
      db.prepare(
        `UPDATE employees SET
          full_name = ?, dob = ?, gender = ?, email = ?, phone = ?,
          department = ?, designation = ?, employment_type = ?, joining_date = ?,
          annual_ctc = ?, work_location = ?, reporting_manager = ?, identity_json = ?
         WHERE id = ?`
      ).run(
        data.fullName,
        data.dob,
        data.gender,
        data.email,
        data.phone,
        data.department,
        data.designation,
        data.employmentType,
        data.joiningDate,
        data.annualCtc,
        data.workLocation,
        data.reportingManager,
        JSON.stringify(data.identity),
        existing.id
      );

      for (const doc of data.documents) {
        db.prepare(
          `INSERT INTO documents (id, employee_id, doc_type, present, extracted_json, uploaded_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(employee_id, doc_type) DO UPDATE SET
             present = excluded.present,
             extracted_json = excluded.extracted_json,
             uploaded_at = excluded.uploaded_at`
        ).run(
          crypto.randomUUID(),
          existing.id,
          doc.docType,
          doc.present ? 1 : 0,
          doc.extracted ? JSON.stringify(doc.extracted) : null,
          now
        );
      }
    })();

    return mapRowToCase(findEmployeeRow(existing.id)!);
  });

  app.put('/employees/:id/documents/:type', async (request, reply) => {
    const { id, type } = request.params as { id: string; type: string };
    const existing = findEmployeeRow(id);
    if (!existing) {
      return reply.status(404).send({ error: 'Employee not found' });
    }

    const typeParsed = DocumentTypeSchema.safeParse(type);
    if (!typeParsed.success) {
      return reply.status(400).send({ error: 'Invalid document type' });
    }

    const body = (request.body ?? {}) as { present?: boolean; extracted?: Record<string, unknown> };
    const db = getDb();
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO documents (id, employee_id, doc_type, present, extracted_json, uploaded_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(employee_id, doc_type) DO UPDATE SET
         present = excluded.present,
         extracted_json = excluded.extracted_json,
         uploaded_at = excluded.uploaded_at`
    ).run(
      crypto.randomUUID(),
      existing.id,
      typeParsed.data,
      body.present === false ? 0 : 1,
      body.extracted ? JSON.stringify(body.extracted) : null,
      now
    );

    return { employeeId: existing.employee_id, docType: typeParsed.data, updated: true };
  });

  app.get('/employees/:id/documents/:type/file', async (request, reply) => {
    const { id, type } = request.params as { id: string; type: string };
    const existing = findEmployeeRow(id);
    if (!existing) {
      return reply.status(404).send({ error: 'Employee not found' });
    }
    const typeParsed = DocumentTypeSchema.safeParse(type);
    if (!typeParsed.success) {
      return reply.status(400).send({ error: 'Invalid document type' });
    }
    const db = getDb();
    const doc = db
      .prepare(`SELECT file_path FROM documents WHERE employee_id = ? AND doc_type = ?`)
      .get(existing.id, typeParsed.data) as { file_path: string | null } | undefined;

    if (!doc?.file_path || !fs.existsSync(doc.file_path)) {
      return reply.status(404).send({ error: 'PDF file not found on disk' });
    }

    reply.header('Content-Type', 'application/pdf');
    reply.header('Content-Disposition', `inline; filename="${typeParsed.data}"`);
    return reply.send(fs.createReadStream(doc.file_path));
  });

  app.post('/employees/:id/runs', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = findEmployeeRow(id);
    if (!existing) {
      return reply.status(404).send({ error: 'Employee not found' });
    }

    const parsed = StartRunRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const db = getDb();
    const employeeCase = mapRowToCase(existing);
    const runId = crypto.randomUUID();
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO workflow_runs (id, employee_id, mode, status, case_snapshot_json, started_at)
       VALUES (?, ?, ?, 'RUNNING', ?, ?)`
    ).run(runId, existing.id, parsed.data.mode, JSON.stringify(employeeCase), now);

    // Run supervisor asynchronously so UI can poll trace events
    setImmediate(() => {
      runOnboardingSupervisor(runId, existing.id, employeeCase, {
        mode: parsed.data.mode,
        strictPan: parsed.data.strictPan,
        simulateFailureAgent: parsed.data.simulateFailureAgent,
        simulateMalformedOnce: parsed.data.simulateMalformedOnce,
      }).catch((err) => {
        db.prepare(`UPDATE workflow_runs SET status = 'FAILED', ended_at = ? WHERE id = ?`).run(
          new Date().toISOString(),
          runId
        );
        app.log.error(err, 'Supervisor run failed');
      });
    });

    return reply.status(202).send({ runId, status: 'RUNNING' });
  });
}
