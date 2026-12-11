import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DocumentTypeSchema, type DocumentType } from '@onboarding/shared';
import { getDb } from '../db/client.js';
import { env } from '../config/env.js';
import { GeminiProvider } from '../llm/geminiProvider.js';
import { extractPdfText, parseDocumentFields } from './pdfExtractor.js';

export interface IngestSummary {
  employeesProcessed: number;
  documentsProcessed: number;
  details: Array<{ employeeId: string; fullName: string; docs: number }>;
}

function titleCase(str: string): string {
  return str
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export async function migrateFilesToDb(
  filesRootDir: string,
  useLlm = false
): Promise<IngestSummary> {
  if (!fs.existsSync(filesRootDir)) {
    throw new Error(`Files directory not found: ${filesRootDir}`);
  }

  const db = getDb();
  const llm =
    useLlm && env.llmProvider === 'gemini' && env.geminiApiKey
      ? new GeminiProvider(env.geminiApiKey, env.geminiModel)
      : undefined;

  const entries = fs
    .readdirSync(filesRootDir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name));

  const validDocTypes = new Set<string>(DocumentTypeSchema.options);
  const details: IngestSummary['details'] = [];
  let documentsProcessed = 0;

  for (const dir of entries) {
    const empIdMatch = /^(EMP-\d{4}-\d{3,})/.exec(dir.name);
    if (!empIdMatch) continue;
    const employeeId = empIdMatch[1];
    const dirPath = path.join(filesRootDir, dir.name);
    const pdfFiles = fs.readdirSync(dirPath).filter((f) => validDocTypes.has(f));

    const extractedByDoc = new Map<
      DocumentType,
      { filePath: string; rawText: string; extracted: Record<string, unknown> }
    >();

    for (const file of pdfFiles) {
      const docType = file as DocumentType;
      const absPath = path.join(dirPath, file);
      const rawText = await extractPdfText(absPath);
      const extracted = await parseDocumentFields(docType, rawText, llm);
      extractedByDoc.set(docType, { filePath: absPath, rawText, extracted });
      documentsProcessed++;
    }

    const panData = extractedByDoc.get('PAN_Card.pdf')?.extracted ?? {};
    const aadhaarData = extractedByDoc.get('Aadhaar_Card.pdf')?.extracted ?? {};
    const offerData = extractedByDoc.get('Offer_Letter.pdf')?.extracted ?? {};
    const offerRaw = extractedByDoc.get('Offer_Letter.pdf')?.rawText ?? '';
    const aadhaarRaw = extractedByDoc.get('Aadhaar_Card.pdf')?.rawText ?? '';

    const rawName =
      String(offerData.name || aadhaarData.name || panData.name || dir.name.replace(employeeId, '').replace(/_/g, ' ')).trim();
    const fullName = titleCase(rawName);
    const dob = String(panData.dob || aadhaarData.dob || '1995-01-01');
    const gender = /Gender:\s*FEMALE/i.test(aadhaarRaw) ? 'Female' : 'Male';
    const email = /Email:\s*([^\s|]+)/i.exec(offerRaw)?.[1] ?? `${employeeId.toLowerCase()}@example.com`;
    const phone = /Phone:\s*(\+91\d{10})/i.exec(offerRaw)?.[1]?.replace(/\s+/g, '') ?? '+919800000000';
    const designation = String(offerData.designation || 'Software Engineer');
    const department = /Finance|Analyst/i.test(designation) ? 'Finance' : /Product/i.test(designation) ? 'Product' : /Data/i.test(designation) ? 'Data' : 'Engineering';
    const joiningDate = String(offerData.joiningDate || '2027-01-15');
    const annualCtc = Number(offerData.annualCtc) || 1200000;
    const permanentAddress = String(aadhaarData.address || 'Bengaluru, Karnataka');

    const identity = {
      pan: String(panData.pan || 'ABCDE1234F'),
      aadhaarLast4: String(aadhaarData.aadhaarLast4 || '0000'),
      nationality: 'Indian',
      permanentAddress,
      currentAddress: permanentAddress,
    };

    const now = new Date().toISOString();
    const existing = db
      .prepare(`SELECT id FROM employees WHERE employee_id = ?`)
      .get(employeeId) as { id: string } | undefined;
    const internalId = existing?.id ?? crypto.randomUUID();

    db.transaction(() => {
      if (!existing) {
        db.prepare(
          `INSERT INTO employees (
            id, employee_id, full_name, dob, gender, email, phone, department,
            designation, employment_type, joining_date, annual_ctc, work_location,
            reporting_manager, identity_json, status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ONBOARDING_PENDING', ?)`
        ).run(
          internalId,
          employeeId,
          fullName,
          dob,
          gender,
          email,
          phone,
          department,
          designation,
          'Full-time',
          joiningDate,
          annualCtc,
          'Bengaluru',
          'Hiring Manager',
          JSON.stringify(identity),
          now
        );
      } else {
        db.prepare(
          `UPDATE employees SET
            full_name = ?, dob = ?, gender = ?, email = ?, phone = ?,
            department = ?, designation = ?, joining_date = ?, annual_ctc = ?,
            identity_json = ?
           WHERE id = ?`
        ).run(
          fullName,
          dob,
          gender,
          email,
          phone,
          department,
          designation,
          joiningDate,
          annualCtc,
          JSON.stringify(identity),
          internalId
        );
      }

      for (const [docType, info] of extractedByDoc.entries()) {
        db.prepare(
          `INSERT INTO documents (id, employee_id, doc_type, present, file_path, raw_text, extracted_json, uploaded_at)
           VALUES (?, ?, ?, 1, ?, ?, ?, ?)
           ON CONFLICT(employee_id, doc_type) DO UPDATE SET
             present = 1,
             file_path = excluded.file_path,
             raw_text = excluded.raw_text,
             extracted_json = excluded.extracted_json,
             uploaded_at = excluded.uploaded_at`
        ).run(
          crypto.randomUUID(),
          internalId,
          docType,
          info.filePath,
          info.rawText,
          JSON.stringify(info.extracted),
          now
        );
      }
    })();

    details.push({ employeeId, fullName, docs: extractedByDoc.size });
  }

  return {
    employeesProcessed: details.length,
    documentsProcessed,
    details,
  };
}
