import { z } from 'zod';
import {
  FindingSchema,
  RecommendationOutputSchema,
  RiskResultSchema,
  type RecommendationDecision,
} from '@onboarding/shared';
import type { Agent, RunContext } from './types.js';

export const RecommendationInputSchema = z.object({
  findings: z.array(FindingSchema),
  riskResult: RiskResultSchema,
  failedAgents: z.array(z.string()),
});

export const RecommendationAgentOutputSchema = RecommendationOutputSchema.extend({
  findings: z.array(FindingSchema).default([]),
});

export type RecommendationInput = z.infer<typeof RecommendationInputSchema>;
export type RecommendationAgentOutput = z.infer<typeof RecommendationAgentOutputSchema>;

export const recommendationAgent: Agent<
  RecommendationInput,
  RecommendationAgentOutput
> = {
  id: 'RECOMMENDATION',
  goal: 'Produce the final decision with reasoning.',
  inputSchema: RecommendationInputSchema,
  outputSchema: RecommendationAgentOutputSchema,
  async run(input, ctx: RunContext) {
    if (ctx.simulateFailureAgent === 'RECOMMENDATION') {
      throw new Error('Simulated RECOMMENDATION agent failure');
    }

    const hasFailures = input.failedAgents.length > 0;
    const criticalFindings = input.findings.filter((f) => f.severity === 'CRITICAL');
    const highFindings = input.findings.filter((f) => f.severity === 'HIGH');
    const mediumFindings = input.findings.filter((f) => f.severity === 'MEDIUM');

    let decision: RecommendationDecision = 'CLEAR_TO_ONBOARD';
    let confidence = 0.94;
    let rationale = 'All verification checks passed with low risk.';

    if (hasFailures) {
      decision = 'REFER_FOR_MANUAL_REVIEW';
      confidence = 0.5;
      rationale = `Agent failure (${input.failedAgents.join(', ')}) forces manual review.`;
    } else if (criticalFindings.some((f) => f.code === 'DOB_MISMATCH' || f.code === 'PAN_NUMBER_MISMATCH' || f.code === 'AADHAAR_LAST4_MISMATCH')) {
      decision = 'REJECT';
      confidence = 0.9;
      rationale = `Critical identity discrepancy detected: ${criticalFindings.map((f) => f.code).join(', ')}.`;
    } else if (criticalFindings.length > 0 || input.riskResult.band === 'HIGH' || highFindings.length > 0 || mediumFindings.length > 0) {
      decision = 'REFER_FOR_MANUAL_REVIEW';
      confidence = 0.82;
      rationale = `Manual review recommended due to ${input.findings.length} finding(s) and ${input.riskResult.band} risk band.`;
    }

    // Only cite existing finding IDs
    const validIds = new Set(input.findings.map((f) => f.id));
    const citedFindingIds = input.findings
      .filter((f) => f.severity !== 'INFO')
      .map((f) => f.id)
      .filter((id) => validIds.has(id));

    return {
      decision,
      rationale,
      citedFindingIds,
      confidence,
      policyFlags: [],
      findings: [],
    };
  },
};
