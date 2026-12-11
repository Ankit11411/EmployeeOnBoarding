import type { ProposedAction, RecommendationDecision } from '@onboarding/shared';
import crypto from 'node:crypto';

export function planAction(
  runId: string,
  decision: RecommendationDecision
): ProposedAction {
  const actionType =
    decision === 'CLEAR_TO_ONBOARD'
      ? 'CLEAR_TO_ONBOARD'
      : decision === 'REJECT'
      ? 'REJECT'
      : 'HOLD';

  return {
    id: crypto.randomUUID(),
    runId,
    actionType,
    status: 'PROPOSED',
    createdAt: new Date().toISOString(),
  };
}
