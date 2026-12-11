import { describe, it, expect } from 'vitest';
import { MockProvider } from '../src/llm/mockProvider.js';
import { documentCompletenessAgent } from '../src/agents/documentCompleteness.js';

describe('Contract & Malformed Output Repair', () => {
  it('returns valid Zod output from Document Completeness agent', async () => {
    const out = await documentCompletenessAgent.run(
      { documents: [] },
      { runId: 'contract-test', llm: new MockProvider(), strictPan: false }
    );
    const parsed = documentCompletenessAgent.outputSchema.safeParse(out);
    expect(parsed.success).toBe(true);
    expect(out.missingDocs.length).toBe(7);
  });

  it('MockProvider returns malformed payload once when simulateMalformedOnce=true and recovers on repair', async () => {
    const provider = new MockProvider({ simulateMalformedOnce: true });
    const first = await provider.completeJSON({
      systemPrompt: 'NAME_ADJUDICATION',
      userPrompt: '{}',
    });
    expect((first as any).invalidPayload).toBe(true);

    const repaired = await provider.completeJSON({
      systemPrompt: 'NAME_ADJUDICATION',
      userPrompt: '{}',
      repairError: 'Missing samePerson boolean',
    });
    expect((repaired as any).samePerson).toBe(true);
  });
});
