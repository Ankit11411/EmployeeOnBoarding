import { z } from 'zod';
import {
  DocumentRecordSchema,
  FindingSchema,
  IdentityDetailsSchema,
  type Finding,
} from '@onboarding/shared';
import type { Agent, RunContext } from './types.js';
import { addressSimilarity, ageAtDate, nameSimilarity } from '../utils/similarity.js';

export const IdentityConsistencyInputSchema = z.object({
  fullName: z.string(),
  dob: z.string(),
  joiningDate: z.string(),
  identity: IdentityDetailsSchema,
  panDoc: DocumentRecordSchema.optional(),
  aadhaarDoc: DocumentRecordSchema.optional(),
});

export const IdentityConsistencyOutputSchema = z.object({
  findings: z.array(FindingSchema),
  confidence: z.number().min(0).max(1),
});

export type IdentityConsistencyInput = z.infer<typeof IdentityConsistencyInputSchema>;
export type IdentityConsistencyOutput = z.infer<typeof IdentityConsistencyOutputSchema>;

export const identityConsistencyAgent: Agent<
  IdentityConsistencyInput,
  IdentityConsistencyOutput
> = {
  id: 'IDENTITY_CONSISTENCY',
  goal: 'Confirm the person is who they claim to be across form and documents.',
  inputSchema: IdentityConsistencyInputSchema,
  outputSchema: IdentityConsistencyOutputSchema,
  async run(input, ctx: RunContext) {
    if (ctx.simulateFailureAgent === 'IDENTITY_CONSISTENCY') {
      throw new Error('Simulated IDENTITY_CONSISTENCY agent failure');
    }

    const findings: Finding[] = [];
    let idx = 1;
    const nextId = () => `IDC-${String(idx++).padStart(3, '0')}`;

    // 1. PAN format check
    const pan = input.identity.pan;
    if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) {
      findings.push({
        id: nextId(),
        agentId: 'IDENTITY_CONSISTENCY',
        code: 'INVALID_PAN_FORMAT',
        severity: 'CRITICAL',
        message: `PAN ${pan} does not match 5-letter, 4-digit, 1-letter format.`,
        evidence: [{ field: 'identity.pan', expected: 'AAAAA9999A', actual: pan }],
      });
    } else if (ctx.strictPan) {
      // Strict PAN: 4th char must be 'P' (Individual) and 5th char must match surname first letter
      const fourth = pan[3];
      const fifth = pan[4];
      const parts = input.fullName.trim().split(/\s+/);
      const surnameInitial = (parts[parts.length - 1]?.[0] ?? '').toUpperCase();
      if (fourth !== 'P') {
        findings.push({
          id: nextId(),
          agentId: 'IDENTITY_CONSISTENCY',
          code: 'STRICT_PAN_ENTITY_TYPE_MISMATCH',
          severity: 'MEDIUM',
          message: `Strict PAN check failed: 4th character is '${fourth}', expected 'P' for Individual.`,
          evidence: [{ field: 'identity.pan[3]', expected: 'P', actual: fourth }],
        });
      }
      if (surnameInitial && fifth !== surnameInitial) {
        findings.push({
          id: nextId(),
          agentId: 'IDENTITY_CONSISTENCY',
          code: 'STRICT_PAN_SURNAME_MISMATCH',
          severity: 'MEDIUM',
          message: `Strict PAN check failed: 5th character is '${fifth}', expected surname initial '${surnameInitial}'.`,
          evidence: [{ field: 'identity.pan[4]', expected: surnameInitial, actual: fifth }],
        });
      }
    }

    // 2. Age at joining (18 to 65)
    const age = ageAtDate(input.dob, input.joiningDate);
    if (age < 18 || age > 65) {
      findings.push({
        id: nextId(),
        agentId: 'IDENTITY_CONSISTENCY',
        code: 'AGE_OUT_OF_RANGE',
        severity: 'HIGH',
        message: `Employee age at joining (${age}) must be between 18 and 65.`,
        evidence: [{ field: 'dob', expected: '18-65 at joining', actual: String(age) }],
      });
    }

    // 3. PAN document checks
    if (input.panDoc?.present && input.panDoc.extracted) {
      const panName = String(input.panDoc.extracted.name ?? '');
      const panNum = String(input.panDoc.extracted.pan ?? '');
      const panDob = String(input.panDoc.extracted.dob ?? '');

      if (panNum && panNum !== pan) {
        findings.push({
          id: nextId(),
          agentId: 'IDENTITY_CONSISTENCY',
          code: 'PAN_NUMBER_MISMATCH',
          severity: 'CRITICAL',
          message: `PAN on document (${panNum}) differs from form (${pan}).`,
          evidence: [{ field: 'pan', expected: pan, actual: panNum, documentId: 'PAN_Card.pdf' }],
        });
      }

      const sim = nameSimilarity(input.fullName, panName);
      if (sim < 0.85) {
        let adjudicatedSame = false;
        if (sim >= 0.6) {
          const adj = await ctx.llm.completeJSON<{ samePerson?: boolean }>({
            systemPrompt: 'NAME_ADJUDICATION: Determine if two names refer to the same person.',
            userPrompt: JSON.stringify({ formName: input.fullName, documentName: panName }),
            repairError: ctx.repairError,
          });
          adjudicatedSame = Boolean(adj.samePerson);
        }
        findings.push({
          id: nextId(),
          agentId: 'IDENTITY_CONSISTENCY',
          code: 'PAN_NAME_MISMATCH',
          severity: adjudicatedSame ? 'MEDIUM' : 'HIGH',
          message: `Name on PAN (${panName}) has similarity ${sim.toFixed(2)} with form (${input.fullName}).`,
          evidence: [
            { field: 'name', expected: input.fullName, actual: panName, documentId: 'PAN_Card.pdf' },
          ],
        });
      }

      if (panDob && panDob !== input.dob) {
        findings.push({
          id: nextId(),
          agentId: 'IDENTITY_CONSISTENCY',
          code: 'DOB_MISMATCH',
          severity: 'CRITICAL',
          message: `DOB on PAN (${panDob}) differs from form DOB (${input.dob}).`,
          evidence: [
            { field: 'dob', expected: input.dob, actual: panDob, documentId: 'PAN_Card.pdf' },
          ],
        });
      }
    }

    // 4. Aadhaar document checks
    if (input.aadhaarDoc?.present && input.aadhaarDoc.extracted) {
      const aadName = String(input.aadhaarDoc.extracted.name ?? '');
      const aadDob = String(input.aadhaarDoc.extracted.dob ?? '');
      const aadLast4 = String(input.aadhaarDoc.extracted.aadhaarLast4 ?? '');
      const aadAddress = String(input.aadhaarDoc.extracted.address ?? '');

      if (aadLast4 && aadLast4 !== input.identity.aadhaarLast4) {
        findings.push({
          id: nextId(),
          agentId: 'IDENTITY_CONSISTENCY',
          code: 'AADHAAR_LAST4_MISMATCH',
          severity: 'CRITICAL',
          message: `Aadhaar last 4 on document (${aadLast4}) differs from form (${input.identity.aadhaarLast4}).`,
          evidence: [
            {
              field: 'aadhaarLast4',
              expected: input.identity.aadhaarLast4,
              actual: aadLast4,
              documentId: 'Aadhaar_Card.pdf',
            },
          ],
        });
      }

      const sim = nameSimilarity(input.fullName, aadName);
      if (sim < 0.85) {
        findings.push({
          id: nextId(),
          agentId: 'IDENTITY_CONSISTENCY',
          code: 'AADHAAR_NAME_MISMATCH',
          severity: 'MEDIUM',
          message: `Name on Aadhaar (${aadName}) has similarity ${sim.toFixed(2)} with form (${input.fullName}).`,
          evidence: [
            {
              field: 'name',
              expected: input.fullName,
              actual: aadName,
              documentId: 'Aadhaar_Card.pdf',
            },
          ],
        });
      }

      if (aadDob && aadDob !== input.dob) {
        findings.push({
          id: nextId(),
          agentId: 'IDENTITY_CONSISTENCY',
          code: 'DOB_MISMATCH',
          severity: 'CRITICAL',
          message: `DOB on Aadhaar (${aadDob}) differs from form DOB (${input.dob}).`,
          evidence: [
            {
              field: 'dob',
              expected: input.dob,
              actual: aadDob,
              documentId: 'Aadhaar_Card.pdf',
            },
          ],
        });
      }

      if (aadAddress) {
        const addrSim = addressSimilarity(input.identity.permanentAddress, aadAddress);
        if (addrSim < 0.6) {
          findings.push({
            id: nextId(),
            agentId: 'IDENTITY_CONSISTENCY',
            code: 'ADDRESS_MISMATCH',
            severity: 'MEDIUM',
            message: `Aadhaar address differs from permanent address (similarity ${addrSim.toFixed(2)}).`,
            evidence: [
              {
                field: 'permanentAddress',
                expected: input.identity.permanentAddress,
                actual: aadAddress,
                documentId: 'Aadhaar_Card.pdf',
              },
            ],
          });
        }
      }
    }

    return {
      findings,
      confidence: findings.some((f) => f.severity === 'MEDIUM') ? 0.88 : 0.95,
    };
  },
};
