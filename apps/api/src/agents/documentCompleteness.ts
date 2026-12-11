import { z } from 'zod';
import {
  AadhaarExtractSchema,
  DegreeExtractSchema,
  DocumentRecordSchema,
  DocumentTypeSchema,
  ExperienceLetterExtractSchema,
  FindingSchema,
  OfferLetterExtractSchema,
  PanExtractSchema,
  ResumeExtractSchema,
  SalarySlipsExtractSchema,
  type DocumentType,
  type Finding,
} from '@onboarding/shared';
import type { Agent, RunContext } from './types.js';

export const DocumentCompletenessInputSchema = z.object({
  documents: z.array(DocumentRecordSchema),
});

export const DocumentCompletenessOutputSchema = z.object({
  findings: z.array(FindingSchema),
  completenessScore: z.number().min(0).max(1),
  missingDocs: z.array(z.string()),
  confidence: z.number().min(0).max(1),
});

export type DocumentCompletenessInput = z.infer<typeof DocumentCompletenessInputSchema>;
export type DocumentCompletenessOutput = z.infer<typeof DocumentCompletenessOutputSchema>;

const CRITICAL_DOCS: Set<DocumentType> = new Set([
  'PAN_Card.pdf',
  'Aadhaar_Card.pdf',
  'Offer_Letter.pdf',
]);

const EXTRACT_SCHEMAS: Record<DocumentType, z.ZodTypeAny> = {
  'PAN_Card.pdf': PanExtractSchema,
  'Aadhaar_Card.pdf': AadhaarExtractSchema,
  'Resume.pdf': ResumeExtractSchema,
  'Degree_Certificate.pdf': DegreeExtractSchema,
  'Experience_Letter.pdf': ExperienceLetterExtractSchema,
  'Salary_Slips.pdf': SalarySlipsExtractSchema,
  'Offer_Letter.pdf': OfferLetterExtractSchema,
};

export const documentCompletenessAgent: Agent<
  DocumentCompletenessInput,
  DocumentCompletenessOutput
> = {
  id: 'DOCUMENT_COMPLETENESS',
  goal: 'Confirm all required documents are present, readable and current.',
  inputSchema: DocumentCompletenessInputSchema,
  outputSchema: DocumentCompletenessOutputSchema,
  async run(input, ctx: RunContext) {
    if (ctx.simulateFailureAgent === 'DOCUMENT_COMPLETENESS') {
      throw new Error('Simulated DOCUMENT_COMPLETENESS agent failure');
    }

    const findings: Finding[] = [];
    const missingDocs: string[] = [];
    const docMap = new Map(input.documents.map((d) => [d.docType, d]));
    let idx = 1;
    const nextId = () => `DOC-${String(idx++).padStart(3, '0')}`;

    const allDocTypes = DocumentTypeSchema.options;
    let presentCount = 0;

    for (const docType of allDocTypes) {
      const rec = docMap.get(docType);
      if (!rec || !rec.present) {
        missingDocs.push(docType);
        const isCritical = CRITICAL_DOCS.has(docType);
        findings.push({
          id: nextId(),
          agentId: 'DOCUMENT_COMPLETENESS',
          code: isCritical ? 'MISSING_CRITICAL_DOCUMENT' : 'MISSING_DOCUMENT',
          severity: isCritical ? 'CRITICAL' : 'MEDIUM',
          message: `Required document ${docType} is missing.`,
          evidence: [{ field: 'docType', expected: docType, actual: 'ABSENT', documentId: docType }],
        });
        continue;
      }

      presentCount++;
      const schema = EXTRACT_SCHEMAS[docType];
      const parsed = schema.safeParse(rec.extracted ?? {});
      if (!parsed.success) {
        findings.push({
          id: nextId(),
          agentId: 'DOCUMENT_COMPLETENESS',
          code: 'INCOMPLETE_DOCUMENT_EXTRACT',
          severity: 'MEDIUM',
          message: `Document ${docType} is missing required extracted fields.`,
          evidence: [
            {
              field: docType,
              expected: 'All extracted fields valid',
              actual: parsed.error.issues.map((i) => i.path.join('.')).join(', '),
              documentId: docType,
            },
          ],
        });
      }
    }

    // Check salary slips cover at least 3 months before leaving previous employer
    const salaryRec = docMap.get('Salary_Slips.pdf');
    const expRec = docMap.get('Experience_Letter.pdf');
    if (salaryRec?.present && salaryRec.extracted) {
      const months = Array.isArray(salaryRec.extracted.months)
        ? (salaryRec.extracted.months as string[])
        : [];
      if (months.length < 3) {
        findings.push({
          id: nextId(),
          agentId: 'DOCUMENT_COMPLETENESS',
          code: 'STALE_OR_INSUFFICIENT_SALARY_SLIPS',
          severity: 'MEDIUM',
          message: `Salary slips cover only ${months.length} month(s); 3 months required.`,
          evidence: [
            {
              field: 'months',
              expected: '>= 3 months',
              actual: String(months.length),
              documentId: 'Salary_Slips.pdf',
            },
          ],
        });
      } else if (expRec?.present && expRec.extracted?.endDate) {
        const endYm = String(expRec.extracted.endDate).slice(0, 7);
        const latestSlip = [...months].sort().at(-1);
        if (latestSlip && latestSlip < endYm.slice(0, 7)) {
          const endDate = new Date(`${endYm}-01`);
          const slipDate = new Date(`${latestSlip}-01`);
          const diffMonths =
            (endDate.getUTCFullYear() - slipDate.getUTCFullYear()) * 12 +
            (endDate.getUTCMonth() - slipDate.getUTCMonth());
          if (diffMonths > 2) {
            findings.push({
              id: nextId(),
              agentId: 'DOCUMENT_COMPLETENESS',
              code: 'STALE_SALARY_SLIPS',
              severity: 'LOW',
              message: `Latest salary slip (${latestSlip}) predates experience letter end (${endYm}).`,
              evidence: [
                { field: 'months', expected: endYm, actual: latestSlip, documentId: 'Salary_Slips.pdf' },
              ],
            });
          }
        }
      }
    }

    return {
      findings,
      completenessScore: Number((presentCount / allDocTypes.length).toFixed(2)),
      missingDocs,
      confidence: 0.96,
    };
  },
};
