import type { ZodType, ZodTypeDef } from 'zod';
import type { AgentId, Finding } from '@onboarding/shared';
import type { LLMProvider } from '../llm/provider.js';

export interface RunContext {
  runId: string;
  llm: LLMProvider;
  strictPan: boolean;
  repairError?: string;
  simulateFailureAgent?: AgentId;
}

export interface AgentOutputBase {
  findings: Finding[];
  confidence: number;
}

export interface Agent<I, O extends AgentOutputBase> {
  id: AgentId;
  goal: string;
  inputSchema: ZodType<I, ZodTypeDef, any>;
  outputSchema: ZodType<O, ZodTypeDef, any>;
  run(input: I, ctx: RunContext): Promise<O>;
}
