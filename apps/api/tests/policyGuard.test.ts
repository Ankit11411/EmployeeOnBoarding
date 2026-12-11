import { describe, it, expect } from 'vitest';
import { applyPolicyGuard } from '../src/policy/policyGuard.js';

describe('Policy Guard', () => {
  it('downgrades CLEAR_TO_ONBOARD when PAN or Aadhaar is missing', () => {
    const res = applyPolicyGuard({
      recommendation: {
        decision: 'CLEAR_TO_ONBOARD',
        rationale: 'Looks fine',
        citedFindingIds: [],
        confidence: 0.95,
        policyFlags: [],
      },
      findings: [],
      riskResult: { score: 0, band: 'LOW', factors: [], narrative: '' },
      failedAgents: [],
      hasPan: false,
      hasAadhaar: true,
    });
    expect(res.decision).toBe('REFER_FOR_MANUAL_REVIEW');
    expect(res.policyFlags).toContain('MISSING_PRIMARY_IDENTITY_DOC');
  });

  it('never upgrades REJECT to CLEAR_TO_ONBOARD even when all checks pass', () => {
    const res = applyPolicyGuard({
      recommendation: {
        decision: 'REJECT',
        rationale: 'Manual reject',
        citedFindingIds: [],
        confidence: 0.95,
        policyFlags: [],
      },
      findings: [],
      riskResult: { score: 0, band: 'LOW', factors: [], narrative: '' },
      failedAgents: [],
      hasPan: true,
      hasAadhaar: true,
    });
    expect(res.decision).toBe('REJECT');
  });
});
