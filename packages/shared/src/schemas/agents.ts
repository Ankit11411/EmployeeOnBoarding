import { z } from 'zod';

export const SeveritySchema = z.enum(['INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
export type Severity = z.infer<typeof SeveritySchema>;

export const AgentIdSchema = z.enum([
  'DOCUMENT_COMPLETENESS',
  'IDENTITY_CONSISTENCY',
  'EMPLOYMENT_CONSISTENCY',
  'RISK_INDICATOR',
  'RECOMMENDATION',
]);
export type AgentId = z.infer<typeof AgentIdSchema>;

export const AgentStatusSchema = z.enum(['PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED']);
export type AgentStatus = z.infer<typeof AgentStatusSchema>;

export const EvidenceItemSchema = z.object({
  field: z.string(),
  expected: z.string().optional(),
  actual: z.string().optional(),
  documentId: z.string().optional(),
});

export const FindingSchema = z.object({
  id: z.string(),
  agentId: AgentIdSchema,
  code: z.string(),
  severity: SeveritySchema,
  message: z.string(),
  evidence: z.array(EvidenceItemSchema),
});
export type Finding = z.infer<typeof FindingSchema>;

export const RiskBandSchema = z.enum(['LOW', 'MEDIUM', 'HIGH']);
export type RiskBand = z.infer<typeof RiskBandSchema>;

export const RiskFactorSchema = z.object({
  factor: z.string(),
  trigger: z.string(),
  points: z.number().int().nonnegative(),
  findingIds: z.array(z.string()),
});

export const RiskResultSchema = z.object({
  score: z.number().int().min(0).max(100),
  band: RiskBandSchema,
  factors: z.array(RiskFactorSchema),
  narrative: z.string(),
});
export type RiskResult = z.infer<typeof RiskResultSchema>;

export const RecommendationDecisionSchema = z.enum([
  'CLEAR_TO_ONBOARD',
  'REFER_FOR_MANUAL_REVIEW',
  'REJECT',
]);
export type RecommendationDecision = z.infer<typeof RecommendationDecisionSchema>;

export const RecommendationOutputSchema = z.object({
  decision: RecommendationDecisionSchema,
  rationale: z.string(),
  citedFindingIds: z.array(z.string()),
  confidence: z.number().min(0).max(1),
  policyFlags: z.array(z.string()).default([]),
});
export type RecommendationOutput = z.infer<typeof RecommendationOutputSchema>;

export const AutonomyModeSchema = z.enum([
  'HUMAN_APPROVAL_REQUIRED',
  'HUMAN_REVIEW_ON_EXCEPTION',
]);
export type AutonomyMode = z.infer<typeof AutonomyModeSchema>;

export const WorkflowRunStatusSchema = z.enum([
  'CREATED',
  'RUNNING',
  'AWAITING_APPROVAL',
  'AUTO_CLEARED',
  'ESCALATED',
  'CLEARED',
  'REJECTED',
  'ON_HOLD',
  'FAILED',
]);
export type WorkflowRunStatus = z.infer<typeof WorkflowRunStatusSchema>;

export const TraceEventSchema = z.object({
  id: z.string(),
  runId: z.string(),
  ts: z.string(),
  type: z.string(),
  agentId: AgentIdSchema.optional(),
  payload: z.record(z.unknown()),
});
export type TraceEvent = z.infer<typeof TraceEventSchema>;

export const ProposedActionSchema = z.object({
  id: z.string(),
  runId: z.string(),
  actionType: z.enum(['CLEAR_TO_ONBOARD', 'HOLD', 'REJECT']),
  status: z.enum(['PROPOSED', 'EXECUTED', 'CANCELLED']),
  createdAt: z.string(),
});
export type ProposedAction = z.infer<typeof ProposedActionSchema>;

export const AuthorisationSchema = z.object({
  id: z.string(),
  actionId: z.string(),
  kind: z.enum(['HUMAN', 'POLICY']),
  actor: z.string(),
  comment: z.string().optional(),
  createdAt: z.string(),
});
export type Authorisation = z.infer<typeof AuthorisationSchema>;
