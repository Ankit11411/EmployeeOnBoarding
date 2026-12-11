import type {
  Finding,
  RecommendationOutput,
  RiskResult,
} from '@onboarding/shared';

export interface PolicyGuardInput {
  recommendation: RecommendationOutput;
  findings: Finding[];
  riskResult: RiskResult;
  failedAgents: string[];
  hasPan: boolean;
  hasAadhaar: boolean;
}

/**
 * Deterministic policy guard: can only downgrade a decision (Clear -> Refer -> Reject),
 * never upgrade.
 */
export function applyPolicyGuard(input: PolicyGuardInput): RecommendationOutput {
  const flags: string[] = [...input.recommendation.policyFlags];
  let decision = input.recommendation.decision;

  if (input.findings.some((f) => f.severity === 'CRITICAL')) {
    flags.push('CRITICAL_FINDING_PRESENT');
    if (decision === 'CLEAR_TO_ONBOARD') decision = 'REFER_FOR_MANUAL_REVIEW';
  }
  if (!input.hasPan || !input.hasAadhaar) {
    flags.push('MISSING_PRIMARY_IDENTITY_DOC');
    if (decision === 'CLEAR_TO_ONBOARD') decision = 'REFER_FOR_MANUAL_REVIEW';
  }
  if (input.riskResult.band === 'HIGH') {
    flags.push('HIGH_RISK_BAND');
    if (decision === 'CLEAR_TO_ONBOARD') decision = 'REFER_FOR_MANUAL_REVIEW';
  }
  if (input.failedAgents.length > 0) {
    flags.push('AGENT_FAILURE');
    if (decision === 'CLEAR_TO_ONBOARD') decision = 'REFER_FOR_MANUAL_REVIEW';
  }
  if (input.recommendation.confidence < 0.75) {
    flags.push('LOW_CONFIDENCE');
    if (decision === 'CLEAR_TO_ONBOARD') decision = 'REFER_FOR_MANUAL_REVIEW';
  }

  return {
    ...input.recommendation,
    decision,
    policyFlags: Array.from(new Set(flags)),
  };
}
