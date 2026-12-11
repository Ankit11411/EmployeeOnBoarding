export interface LLMCompletionRequest {
  systemPrompt: string;
  userPrompt: string;
  repairError?: string;
}

export interface LLMProvider {
  readonly name: 'mock' | 'gemini' | 'anthropic';
  completeJSON<T = unknown>(req: LLMCompletionRequest): Promise<T>;
}
