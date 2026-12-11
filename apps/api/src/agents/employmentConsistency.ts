import { z } from 'zod';
import { DocumentRecordSchema, FindingSchema, type Finding } from '@onboarding/shared';
import type { Agent, RunContext } from './types.js';
import { monthsBetween, nameSimilarity, normalizeText } from '../utils/similarity.js';

export const EmploymentConsistencyInputSchema = z.object({
  fullName: z.string(),
  designation: z.string(),
  joiningDate: z.string(),
  annualCtc: z.number(),
  documents: z.array(DocumentRecordSchema),
});

export const EmploymentConsistencyOutputSchema = z.object({
  findings: z.array(FindingSchema),
  hikePercentage: z.number().optional(),
  confidence: z.number().min(0).max(1),
});

export type EmploymentConsistencyInput = z.infer<typeof EmploymentConsistencyInputSchema>;
export type EmploymentConsistencyOutput = z.infer<typeof EmploymentConsistencyOutputSchema>;

export const employmentConsistencyAgent: Agent<
  EmploymentConsistencyInput,
  EmploymentConsistencyOutput
> = {
  id: 'EMPLOYMENT_CONSISTENCY',
  goal: 'Confirm history, education, salary and offer agree with the form.',
  inputSchema: EmploymentConsistencyInputSchema,
  outputSchema: EmploymentConsistencyOutputSchema,
  async run(input, ctx: RunContext) {
    if (ctx.simulateFailureAgent === 'EMPLOYMENT_CONSISTENCY') {
      throw new Error('Simulated EMPLOYMENT_CONSISTENCY agent failure');
    }

    const findings: Finding[] = [];
    let idx = 1;
    const nextId = () => `EMP-${String(idx++).padStart(3, '0')}`;

    const docMap = new Map(input.documents.map((d) => [d.docType, d]));
    const resume = docMap.get('Resume.pdf');
    const degree = docMap.get('Degree_Certificate.pdf');
    const exp = docMap.get('Experience_Letter.pdf');
    const salary = docMap.get('Salary_Slips.pdf');
    const offer = docMap.get('Offer_Letter.pdf');

    // 1. Name consistency across employment docs
    for (const [docType, doc] of [
      ['Resume.pdf', resume],
      ['Degree_Certificate.pdf', degree],
      ['Experience_Letter.pdf', exp],
      ['Salary_Slips.pdf', salary],
      ['Offer_Letter.pdf', offer],
    ] as const) {
      if (doc?.present && doc.extracted?.name) {
        const docName = String(doc.extracted.name);
        if (nameSimilarity(input.fullName, docName) < 0.85) {
          findings.push({
            id: nextId(),
            agentId: 'EMPLOYMENT_CONSISTENCY',
            code: 'EMPLOYMENT_DOC_NAME_MISMATCH',
            severity: 'MEDIUM',
            message: `Name on ${docType} (${docName}) differs from form (${input.fullName}).`,
            evidence: [{ field: 'name', expected: input.fullName, actual: docName, documentId: docType }],
          });
        }
      }
    }

    // 2. Offer letter vs form
    if (offer?.present && offer.extracted) {
      const offerDesig = String(offer.extracted.designation ?? '');
      const offerCtc = Number(offer.extracted.annualCtc ?? 0);
      const offerJoin = String(offer.extracted.joiningDate ?? '');

      if (offerDesig && normalizeText(offerDesig) !== normalizeText(input.designation)) {
        findings.push({
          id: nextId(),
          agentId: 'EMPLOYMENT_CONSISTENCY',
          code: 'OFFER_MISMATCH',
          severity: 'HIGH',
          message: `Offer designation (${offerDesig}) differs from form (${input.designation}).`,
          evidence: [{ field: 'designation', expected: input.designation, actual: offerDesig, documentId: 'Offer_Letter.pdf' }],
        });
      }
      if (offerCtc && offerCtc !== input.annualCtc) {
        findings.push({
          id: nextId(),
          agentId: 'EMPLOYMENT_CONSISTENCY',
          code: 'OFFER_MISMATCH',
          severity: 'HIGH',
          message: `Offer CTC (${offerCtc}) differs from form CTC (${input.annualCtc}).`,
          evidence: [{ field: 'annualCtc', expected: String(input.annualCtc), actual: String(offerCtc), documentId: 'Offer_Letter.pdf' }],
        });
      }
      if (offerJoin && offerJoin !== input.joiningDate) {
        findings.push({
          id: nextId(),
          agentId: 'EMPLOYMENT_CONSISTENCY',
          code: 'OFFER_MISMATCH',
          severity: 'HIGH',
          message: `Offer joining date (${offerJoin}) differs from form (${input.joiningDate}).`,
          evidence: [{ field: 'joiningDate', expected: input.joiningDate, actual: offerJoin, documentId: 'Offer_Letter.pdf' }],
        });
      }
    }

    // 3. Employer consistency & gap checks
    const resumeEmployer = resume?.present ? String(resume.extracted?.lastEmployer ?? '') : '';
    const expEmployer = exp?.present ? String(exp.extracted?.employer ?? '') : '';
    const salaryEmployer = salary?.present ? String(salary.extracted?.employer ?? '') : '';

    if (expEmployer && resumeEmployer && normalizeText(expEmployer) !== normalizeText(resumeEmployer)) {
      findings.push({
        id: nextId(),
        agentId: 'EMPLOYMENT_CONSISTENCY',
        code: 'EMPLOYER_MISMATCH',
        severity: 'HIGH',
        message: `Experience letter employer (${expEmployer}) differs from resume last employer (${resumeEmployer}).`,
        evidence: [{ field: 'employer', expected: resumeEmployer, actual: expEmployer, documentId: 'Experience_Letter.pdf' }],
      });
    }
    if (salaryEmployer && expEmployer && normalizeText(salaryEmployer) !== normalizeText(expEmployer)) {
      findings.push({
        id: nextId(),
        agentId: 'EMPLOYMENT_CONSISTENCY',
        code: 'EMPLOYER_MISMATCH',
        severity: 'HIGH',
        message: `Salary slips employer (${salaryEmployer}) differs from experience letter (${expEmployer}).`,
        evidence: [{ field: 'employer', expected: expEmployer, actual: salaryEmployer, documentId: 'Salary_Slips.pdf' }],
      });
    }

    if (exp?.present && exp.extracted?.endDate) {
      const endDate = String(exp.extracted.endDate);
      if (endDate > input.joiningDate) {
        findings.push({
          id: nextId(),
          agentId: 'EMPLOYMENT_CONSISTENCY',
          code: 'OVERLAPPING_EMPLOYMENT',
          severity: 'HIGH',
          message: `Previous employment end date (${endDate}) is after joining date (${input.joiningDate}).`,
          evidence: [{ field: 'endDate', expected: `<= ${input.joiningDate}`, actual: endDate, documentId: 'Experience_Letter.pdf' }],
        });
      } else {
        const gapMonths = monthsBetween(endDate, input.joiningDate);
        if (gapMonths > 12) {
          findings.push({
            id: nextId(),
            agentId: 'EMPLOYMENT_CONSISTENCY',
            code: 'UNEXPLAINED_GAP_OVER_12M',
            severity: 'MEDIUM',
            message: `Employment gap of ${gapMonths} months before joining exceeds 12 months.`,
            evidence: [{ field: 'endDate', expected: '<= 12 months gap', actual: `${gapMonths} months`, documentId: 'Experience_Letter.pdf' }],
          });
        } else if (gapMonths > 6) {
          findings.push({
            id: nextId(),
            agentId: 'EMPLOYMENT_CONSISTENCY',
            code: 'EMPLOYMENT_GAP_INFO',
            severity: 'INFO',
            message: `Employment gap of ${gapMonths} months observed before joining.`,
            evidence: [{ field: 'endDate', expected: '<= 6 months', actual: `${gapMonths} months`, documentId: 'Experience_Letter.pdf' }],
          });
        }
      }
    }

    // 4. Degree passing year before first job start
    if (degree?.present && degree.extracted?.passingYear && exp?.present && exp.extracted?.startDate) {
      const passingYear = Number(degree.extracted.passingYear);
      const startYear = new Date(String(exp.extracted.startDate)).getUTCFullYear();
      if (!Number.isNaN(startYear) && passingYear > startYear) {
        findings.push({
          id: nextId(),
          agentId: 'EMPLOYMENT_CONSISTENCY',
          code: 'DEGREE_AFTER_FIRST_JOB',
          severity: 'HIGH',
          message: `Degree passing year (${passingYear}) is after employment start year (${startYear}).`,
          evidence: [{ field: 'passingYear', expected: `<= ${startYear}`, actual: String(passingYear), documentId: 'Degree_Certificate.pdf' }],
        });
      }
    }

    // 5. Hike percentage check (> 100%)
    let hikePercentage: number | undefined;
    if (salary?.present && salary.extracted?.monthlyGross) {
      const monthlyGross = Number(salary.extracted.monthlyGross);
      if (monthlyGross > 0) {
        const previousAnnual = monthlyGross * 12;
        hikePercentage = Number((((input.annualCtc - previousAnnual) / previousAnnual) * 100).toFixed(2));
        if (hikePercentage > 100) {
          findings.push({
            id: nextId(),
            agentId: 'EMPLOYMENT_CONSISTENCY',
            code: 'HIKE_ABOVE_100_PERCENT',
            severity: 'MEDIUM',
            message: `Compensation hike of ${hikePercentage}% exceeds 100% threshold.`,
            evidence: [{ field: 'annualCtc', expected: `<= ${previousAnnual * 2}`, actual: String(input.annualCtc), documentId: 'Salary_Slips.pdf' }],
          });
        }
      }
    }

    return {
      findings,
      hikePercentage,
      confidence: 0.94,
    };
  },
};
