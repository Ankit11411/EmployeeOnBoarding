import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import type { EmployeeCase } from '@onboarding/shared';
import { getDb } from '../db/client.js';
import { migrateFilesToDb } from '../services/fileIngestion.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function seedRoutes(app: FastifyInstance): Promise<void> {
  app.post('/ingest', async () => {
    const filesDir = path.resolve(__dirname, '../../../../data/files');
    return migrateFilesToDb(filesDir, true);
  });

  app.post('/seed', async () => {
    const seedPath = path.resolve(__dirname, '../../../../data/seed.json');
    const raw = JSON.parse(fs.readFileSync(seedPath, 'utf-8')) as {
      scenarios: Array<EmployeeCase & { scenario?: string }>;
    };

    const db = getDb();
    const now = new Date().toISOString();
    let inserted = 0;

    db.transaction(() => {
      for (const s of raw.scenarios) {
        const existing = db
          .prepare(`SELECT id FROM employees WHERE employee_id = ?`)
          .get(s.employeeId) as { id: string } | undefined;

        const internalId = existing?.id ?? crypto.randomUUID();

        if (!existing) {
          db.prepare(
            `INSERT INTO employees (
              id, employee_id, full_name, dob, gender, email, phone, department,
              designation, employment_type, joining_date, annual_ctc, work_location,
              reporting_manager, identity_json, status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            internalId,
            s.employeeId,
            s.fullName,
            s.dob,
            s.gender,
            s.email,
            s.phone,
            s.department,
            s.designation,
            s.employmentType,
            s.joiningDate,
            s.annualCtc,
            s.workLocation,
            s.reportingManager,
            JSON.stringify(s.identity),
            s.employmentStatus,
            now
          );
          inserted++;
        }

        for (const doc of s.documents) {
          db.prepare(
            `INSERT INTO documents (id, employee_id, doc_type, present, extracted_json, uploaded_at)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(employee_id, doc_type) DO UPDATE SET
               present = excluded.present,
               extracted_json = excluded.extracted_json`
          ).run(
            crypto.randomUUID(),
            internalId,
            doc.docType,
            doc.present ? 1 : 0,
            doc.extracted ? JSON.stringify(doc.extracted) : null,
            now
          );
        }
      }
    })();

    return { seeded: true, totalScenarios: raw.scenarios.length, inserted };
  });
}
