import { z } from 'zod';
import { FindingSchema, RiskResultSchema, type RiskBand } from '@onboarding/shared';
import type { Agent, RunContext } from './types.js';

export const RiskIndicatorInputSchema = z.object({
  findings: z.array(FindingSchema),
  failedAgents: z.array(z.string()),
});

export const RiskIndicatorOutputSchema = RiskResultSchema.extend({
  findings: z.array(FindingSchema).default([]),
  confidence: z.number().min(0).max(1),
});

export type RiskIndicatorInput = z.infer<typeof RiskIndicatorInputSchema>;
export type RiskIndicatorOutput = z.infer<typeof RiskIndicatorOutputSchema>;

const CODE_POINTS: Record<string, { label: string; points: number }> = {
  MISSING_CRITICAL_DOCUMENT: { label: 'Missing critical document', points: 25 },
  MISSING_DOCUMENT: { label: 'Missing other document', points: 8 },
  PAN_NAME_MISMATCH: { label: 'PAN or Aadhaar name mismatch', points: 20 },
  AADHAAR_NAME_MISMATCH: { label: 'PAN or Aadhaar name mismatch', points: 20 },
  DOB_MISMATCH: { label: 'DOB mismatch', points: 25 },
  ADDRESS_MISMATCH: { label: 'Aadhaar vs permanent address mismatch', points: 10 },
  OFFER_MISMATCH: { label: 'Offer vs form mismatch', points: 15 },
  EMPLOYER_MISMATCH: { label: 'Employer mismatch', points: 15 },
  UNEXPLAINED_GAP_OVER_12M: { label: 'Unexplained gap > 12 months', points: 10 },
  DEGREE_AFTER_FIRST_JOB: { label: 'Degree after first job', points: 20 },
  HIKE_ABOVE_100_PERCENT: { label: 'Hike above 100 percent', points: 10 },
  STRICT_PAN_ENTITY_TYPE_MISMATCH: { label: 'Strict PAN entity-type mismatch', points: 10 },
  STRICT_PAN_SURNAME_MISMATCH: { label: 'Strict PAN surname-letter mismatch', points: 10 },
};

export function computeDeterministicRisk(
  findings: z.infer<typeof FindingSchema>[],
  failedAgents: string[]
): { score: number; band: RiskBand; factors: z.infer<typeof RiskResultSchema>['factors'] } {
  const factors: z.infer<typeof RiskResultSchema>['factors'] = [];
  let rawScore = 0;

  for (const f of findings) {
    const rule = CODE_POINTS[f.code];
    if (rule) {
      rawScore += rule.points;
      factors.push({
        factor: rule.label,
        trigger: f.message,
        points: rule.points,
        findingIds: [f.id],
      });
    } else if (f.severity === 'CRITICAL' || f.severity === 'HIGH') {
      const pts = f.severity === 'CRITICAL' ? 25 : 15;
      rawScore += pts;
      factors.push({
        factor: f.code,
        trigger: f.message,
        points: pts,
        findingIds: [f.id],
      });
    }
  }

  for (const agent of failedAgents) {
    rawScore += 15;
    factors.push({
      factor: 'Agent failure',
      trigger: `Required agent ${agent} failed`,
      points: 15,
      findingIds: [],
    });
  }

  const score = Math.min(100, rawScore);
  let band: RiskBand = score >= 60 ? 'HIGH' : score >= 25 ? 'MEDIUM' : 'LOW';
  if (findings.some((f) => f.severity === 'CRITICAL')) {
    band = 'HIGH';
  }

  return { score, band, factors };
}

export const riskIndicatorAgent: Agent<RiskIndicatorInput, RiskIndicatorOutput> = {
  id: 'RISK_INDICATOR',
  goal: 'Convert findings and case indicators into a score and band.',
  inputSchema: RiskIndicatorInputSchema,
  outputSchema: RiskIndicatorOutputSchema,
  async run(input, ctx: RunContext) {
    if (ctx.simulateFailureAgent === 'RISK_INDICATOR') {
      throw new Error('Simulated RISK_INDICATOR agent failure');
    }

    const { score, band, factors } = computeDeterministicRisk(input.findings, input.failedAgents);

    let narrative = `Computed risk score ${score}/100 (${band}) across ${factors.length} factor(s).`;
    try {
      const llmRes = await ctx.llm.completeJSON<{ narrative?: string }>({
        systemPrompt: 'RISK_NARRATIVE: Summarize the risk score and triggered factors concisely.',
        userPrompt: JSON.stringify({ score, band, factors }),
        repairError: ctx.repairError,
      });
      if (llmRes.narrative) {
        narrative = llmRes.narrative;
      }
    } catch {
      // Keep deterministic narrative on LLM error
    }

    return {
      score,
      band,
      factors,
      narrative,
      findings: [],
      confidence: 0.98,
    };
  },
};
