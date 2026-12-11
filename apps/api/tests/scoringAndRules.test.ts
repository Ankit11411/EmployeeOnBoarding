import { describe, it, expect } from 'vitest';
import { nameSimilarity } from '../src/utils/similarity.js';
import { computeDeterministicRisk } from '../src/agents/riskIndicator.js';
import { employmentConsistencyAgent } from '../src/agents/employmentConsistency.js';
import { identityConsistencyAgent } from '../src/agents/identityConsistency.js';
import { MockProvider } from '../src/llm/mockProvider.js';

describe('Unit tests: similarity, PAN rules, hike calculation, risk bands', () => {
  it('computes normalized name similarity accurately', () => {
    expect(nameSimilarity('Rahul Sharma', 'rahul   sharma')).toBe(1);
    expect(nameSimilarity('Rahul Sharma', 'R. Sharma')).toBeLessThan(0.85);
  });

  it('flags strict PAN entity-type and surname-letter checks when strictPan=true', async () => {
    const res = await identityConsistencyAgent.run(
      {
        fullName: 'Rahul Sharma',
        dob: '1996-05-14',
        joiningDate: '2027-01-05',
        identity: {
          pan: 'ABCDE1234F',
          aadhaarLast4: '4321',
          nationality: 'Indian',
          permanentAddress: '42 MG Road, Bengaluru',
          currentAddress: '42 MG Road, Bengaluru',
        },
      },
      { runId: 'test', llm: new MockProvider(), strictPan: true }
    );
    const codes = res.findings.map((f) => f.code);
    expect(codes).toContain('STRICT_PAN_ENTITY_TYPE_MISMATCH');
    expect(codes).toContain('STRICT_PAN_SURNAME_MISMATCH');
  });

  it('flags hike above 100 percent', async () => {
    const res = await employmentConsistencyAgent.run(
      {
        fullName: 'Kavya Krishnan',
        designation: 'Staff Engineer',
        joiningDate: '2027-02-10',
        annualCtc: 1200000,
        documents: [
          {
            docType: 'Salary_Slips.pdf',
            present: true,
            extracted: {
              name: 'Kavya Krishnan',
              employer: 'StartUpX',
              monthlyGross: 33333,
              months: ['2026-10', '2026-11', '2026-12'],
            },
          },
        ],
      },
      { runId: 'test', llm: new MockProvider(), strictPan: false }
    );
    expect(res.hikePercentage).toBeGreaterThan(100);
    expect(res.findings.some((f) => f.code === 'HIKE_ABOVE_100_PERCENT')).toBe(true);
  });

  it('sets minimum band to HIGH when any CRITICAL finding is present', () => {
    const risk = computeDeterministicRisk(
      [
        {
          id: 'DOC-001',
          agentId: 'DOCUMENT_COMPLETENESS',
          code: 'MISSING_CRITICAL_DOCUMENT',
          severity: 'CRITICAL',
          message: 'PAN missing',
          evidence: [],
        },
      ],
      []
    );
    expect(risk.score).toBe(25);
    expect(risk.band).toBe('HIGH');
  });
});
