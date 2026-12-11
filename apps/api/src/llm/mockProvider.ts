import type { LLMCompletionRequest, LLMProvider } from './provider.js';

export interface MockProviderOptions {
  simulateMalformedOnce?: boolean;
}

export class MockProvider implements LLMProvider {
  readonly name = 'mock' as const;
  private malformedTriggered = false;

  constructor(private readonly options: MockProviderOptions = {}) {}

  async completeJSON<T = unknown>(req: LLMCompletionRequest): Promise<T> {
    if (this.options.simulateMalformedOnce && !this.malformedTriggered && !req.repairError) {
      this.malformedTriggered = true;
      // Intentionally return invalid payload to trigger Supervisor repair retry (Scenario 9)
      return { invalidPayload: true } as T;
    }

    if (req.systemPrompt.includes('NAME_ADJUDICATION')) {
      return {
        samePerson: true,
        reasoning: 'Initials and surname match after normalization.',
      } as T;
    }

    if (req.systemPrompt.includes('RISK_NARRATIVE')) {
      return {
        narrative:
          'Risk score calculated deterministically from Phase 1 findings and agent execution status.',
      } as T;
    }

    return {} as T;
  }
}
