import type { LLMCompletionRequest, LLMProvider } from './provider.js';

export class AnthropicProvider implements LLMProvider {
  readonly name = 'anthropic' as const;

  constructor(private readonly apiKey: string) {}

  async completeJSON<T = unknown>(req: LLMCompletionRequest): Promise<T> {
    if (!this.apiKey) {
      throw new Error('ANTHROPIC_API_KEY is not configured');
    }

    const userContent = req.repairError
      ? `${req.userPrompt}\n\nPrevious response failed schema validation with error:\n${req.repairError}\nReturn ONLY valid JSON.`
      : `${req.userPrompt}\n\nReturn ONLY valid JSON.`;

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-3-5-sonnet-20241022',
        max_tokens: 1024,
        system: req.systemPrompt,
        messages: [{ role: 'user', content: userContent }],
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Anthropic API error ${response.status}: ${text}`);
    }

    const data = (await response.json()) as {
      content?: Array<{ type: string; text?: string }>;
    };
    const text = data.content?.find((c) => c.type === 'text')?.text ?? '{}';
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    return JSON.parse(jsonMatch ? jsonMatch[0] : text) as T;
  }
}
