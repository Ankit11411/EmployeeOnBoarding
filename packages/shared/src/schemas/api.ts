import { z } from 'zod';
import { AutonomyModeSchema } from './agents.js';

export const StartRunRequestSchema = z.object({
  mode: AutonomyModeSchema,
  strictPan: z.boolean().optional(),
  simulateFailureAgent: z.enum([
    'DOCUMENT_COMPLETENESS',
    'IDENTITY_CONSISTENCY',
    'EMPLOYMENT_CONSISTENCY',
    'RISK_INDICATOR',
    'RECOMMENDATION',
  ]).optional(),
  simulateMalformedOnce: z.boolean().optional(),
});
export type StartRunRequest = z.infer<typeof StartRunRequestSchema>;

export const HumanDecisionRequestSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT', 'REQUEST_INFO']),
  actor: z.string().min(1).default('compliance-reviewer'),
  comment: z.string().optional(),
});
export type HumanDecisionRequest = z.infer<typeof HumanDecisionRequestSchema>;
