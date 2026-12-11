import type {
  AutonomyMode,
  Finding,
  RecommendationOutput,
  RiskResult,
  WorkflowRunStatus,
} from '@onboarding/shared';

export interface AutonomyEvaluationInput {
  mode: AutonomyMode;
  recommendation: RecommendationOutput;
  riskResult: RiskResult;
  findings: Finding[];
  failedAgents: string[];
}

export function evaluateAutonomyGate(input: AutonomyEvaluationInput): {
  nextStatus: WorkflowRunStatus;
  autoClearAllowed: boolean;
  reasons: string[];
} {
  if (input.mode === 'HUMAN_APPROVAL_REQUIRED') {
    return {
      nextStatus: 'AWAITING_APPROVAL',
      autoClearAllowed: false,
      reasons: ['Human approval required mode'],
    };
  }

  const reasons: string[] = [];
  if (input.recommendation.decision !== 'CLEAR_TO_ONBOARD') {
    reasons.push(`Decision is ${input.recommendation.decision}`);
  }
  if (input.riskResult.band !== 'LOW') {
    reasons.push(`Risk band is ${input.riskResult.band}`);
  }
  if (input.recommendation.confidence < 0.85) {
    reasons.push(`Confidence ${input.recommendation.confidence} < 0.85`);
  }
  if (input.failedAgents.length > 0) {
    reasons.push(`Failed agents: ${input.failedAgents.join(', ')}`);
  }
  if (input.recommendation.policyFlags.length > 0) {
    reasons.push(`Policy flags: ${input.recommendation.policyFlags.join(', ')}`);
  }
  if (input.findings.some((f) => f.severity === 'CRITICAL' || f.severity === 'HIGH')) {
    reasons.push('CRITICAL or HIGH severity finding present');
  }

  const autoClearAllowed = reasons.length === 0;
  return {
    nextStatus: autoClearAllowed ? 'AUTO_CLEARED' : 'ESCALATED',
    autoClearAllowed,
    reasons,
  };
}
