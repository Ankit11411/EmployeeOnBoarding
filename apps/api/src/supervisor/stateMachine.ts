import crypto from 'node:crypto';
import type {
  AgentId,
  AutonomyMode,
  EmployeeCase,
  Finding,
  RecommendationOutput,
  RiskResult,
  WorkflowRunStatus,
} from '@onboarding/shared';
import { getDb } from '../db/client.js';
import { env } from '../config/env.js';
import { MockProvider } from '../llm/mockProvider.js';
import { GeminiProvider } from '../llm/geminiProvider.js';
import { AnthropicProvider } from '../llm/anthropicProvider.js';
import type { LLMProvider } from '../llm/provider.js';
import type { Agent, AgentOutputBase, RunContext } from '../agents/types.js';
import { documentCompletenessAgent } from '../agents/documentCompleteness.js';
import { identityConsistencyAgent } from '../agents/identityConsistency.js';
import { employmentConsistencyAgent } from '../agents/employmentConsistency.js';
import { riskIndicatorAgent } from '../agents/riskIndicator.js';
import { recommendationAgent } from '../agents/recommendation.js';
import { applyPolicyGuard } from '../policy/policyGuard.js';
import { evaluateAutonomyGate } from '../policy/autonomyGate.js';
import { planAction } from '../executor/actionPlanner.js';
import { executeProposedAction } from '../executor/actionExecutor.js';

export interface SupervisorOptions {
  mode: AutonomyMode;
  strictPan?: boolean;
  simulateFailureAgent?: AgentId;
  simulateMalformedOnce?: boolean;
  maxRetries?: number;
  agentTimeoutMs?: number;
}

export interface SupervisorResult {
  runId: string;
  status: WorkflowRunStatus;
}

function appendTrace(
  runId: string,
  type: string,
  agentId: AgentId | null,
  payload: Record<string, unknown>
): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO trace_events (id, run_id, ts, type, agent_id, payload_json)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    runId,
    new Date().toISOString(),
    type,
    agentId,
    JSON.stringify(payload)
  );
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    clearTimeout(timer!);
  }
}

async function executeAgentWithRetries<I, O extends AgentOutputBase>(
  agent: Agent<I, O>,
  input: I,
  ctx: RunContext,
  maxRetries: number,
  timeoutMs: number
): Promise<{ status: 'SUCCEEDED' | 'FAILED'; output?: O; error?: string }> {
  const db = getDb();
  const parsedInput = agent.inputSchema.parse(input);
  let repairError: string | undefined;

  for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
    const start = Date.now();
    appendTrace(ctx.runId, attempt === 1 ? 'AGENT_STARTED' : 'AGENT_RETRY', agent.id, {
      attempt,
      repairError,
    });

    try {
      const rawOutput = await withTimeout(
        agent.run(parsedInput, { ...ctx, repairError }),
        timeoutMs,
        agent.id
      );

      const validated = agent.outputSchema.safeParse(rawOutput);
      if (!validated.success) {
        const zodMsg = validated.error.message;
        db.prepare(
          `INSERT INTO agent_runs (id, run_id, agent_id, attempt, input_json, output_json, status, error, latency_ms)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          crypto.randomUUID(),
          ctx.runId,
          agent.id,
          attempt,
          JSON.stringify(parsedInput),
          JSON.stringify(rawOutput),
          'FAILED',
          `Schema validation failed: ${zodMsg}`,
          Date.now() - start
        );

        if (!repairError && attempt <= maxRetries) {
          repairError = zodMsg;
          appendTrace(ctx.runId, 'AGENT_SCHEMA_REPAIR', agent.id, { attempt, error: zodMsg });
          continue;
        }
        throw new Error(`Schema validation failed: ${zodMsg}`);
      }

      const latency = Date.now() - start;
      db.prepare(
        `INSERT INTO agent_runs (id, run_id, agent_id, attempt, input_json, output_json, status, error, latency_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        ctx.runId,
        agent.id,
        attempt,
        JSON.stringify(parsedInput),
        JSON.stringify(validated.data),
        'SUCCEEDED',
        null,
        latency
      );

      appendTrace(ctx.runId, 'AGENT_SUCCEEDED', agent.id, {
        attempt,
        findingsCount: validated.data.findings.length,
        latencyMs: latency,
      });

      return { status: 'SUCCEEDED', output: validated.data };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const latency = Date.now() - start;
      db.prepare(
        `INSERT INTO agent_runs (id, run_id, agent_id, attempt, input_json, output_json, status, error, latency_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        ctx.runId,
        agent.id,
        attempt,
        JSON.stringify(parsedInput),
        null,
        'FAILED',
        message,
        latency
      );

      appendTrace(ctx.runId, 'AGENT_ERROR', agent.id, { attempt, error: message });

      if (attempt <= maxRetries) {
        const backoff = Math.min(200 * 2 ** (attempt - 1), 1000);
        await new Promise((r) => setTimeout(r, backoff));
      } else {
        appendTrace(ctx.runId, 'AGENT_FAILED', agent.id, { attempt, error: message });
        return { status: 'FAILED', error: message };
      }
    }
  }

  return { status: 'FAILED', error: 'Exhausted retries' };
}

function buildLLMProvider(options: SupervisorOptions): LLMProvider {
  if (env.llmProvider === 'gemini' && env.geminiApiKey) {
    return new GeminiProvider(env.geminiApiKey, env.geminiModel);
  }
  if (env.llmProvider === 'anthropic' && env.anthropicApiKey) {
    return new AnthropicProvider(env.anthropicApiKey);
  }
  return new MockProvider({ simulateMalformedOnce: options.simulateMalformedOnce });
}

export async function runOnboardingSupervisor(
  runId: string,
  employeeInternalId: string,
  employeeCase: EmployeeCase,
  options: SupervisorOptions
): Promise<SupervisorResult> {
  const db = getDb();
  const maxRetries = options.maxRetries ?? 2;
  const timeoutMs = options.agentTimeoutMs ?? 20_000;
  const ctx: RunContext = {
    runId,
    llm: buildLLMProvider(options),
    strictPan: options.strictPan ?? env.strictPanMode,
    simulateFailureAgent: options.simulateFailureAgent,
  };

  appendTrace(runId, 'SUPERVISOR_STARTED', null, {
    mode: options.mode,
    strictPan: ctx.strictPan,
    provider: ctx.llm.name,
  });

  // Phase 1: Parallel agents
  const panDoc = employeeCase.documents.find((d) => d.docType === 'PAN_Card.pdf');
  const aadhaarDoc = employeeCase.documents.find((d) => d.docType === 'Aadhaar_Card.pdf');

  const [docRes, idRes, empRes] = await Promise.all([
    executeAgentWithRetries(
      documentCompletenessAgent,
      { documents: employeeCase.documents },
      ctx,
      maxRetries,
      timeoutMs
    ),
    executeAgentWithRetries(
      identityConsistencyAgent,
      {
        fullName: employeeCase.fullName,
        dob: employeeCase.dob,
        joiningDate: employeeCase.joiningDate,
        identity: employeeCase.identity,
        panDoc,
        aadhaarDoc,
      },
      ctx,
      maxRetries,
      timeoutMs
    ),
    executeAgentWithRetries(
      employmentConsistencyAgent,
      {
        fullName: employeeCase.fullName,
        designation: employeeCase.designation,
        joiningDate: employeeCase.joiningDate,
        annualCtc: employeeCase.annualCtc,
        documents: employeeCase.documents,
      },
      ctx,
      maxRetries,
      timeoutMs
    ),
  ]);

  const failedAgents: string[] = [];
  const allFindings: Finding[] = [];

  for (const [id, res] of [
    ['DOCUMENT_COMPLETENESS', docRes],
    ['IDENTITY_CONSISTENCY', idRes],
    ['EMPLOYMENT_CONSISTENCY', empRes],
  ] as const) {
    if (res.status === 'FAILED' || !res.output) {
      failedAgents.push(id);
    } else {
      allFindings.push(...res.output.findings);
    }
  }

  for (const f of allFindings) {
    db.prepare(
      `INSERT INTO findings (id, run_id, agent_id, code, severity, message, evidence_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `${runId}:${f.id}`,
      runId,
      f.agentId,
      f.code,
      f.severity,
      f.message,
      JSON.stringify(f.evidence)
    );
  }

  // Phase 2: Risk Indicator
  const riskExec = await executeAgentWithRetries(
    riskIndicatorAgent,
    { findings: allFindings, failedAgents },
    ctx,
    maxRetries,
    timeoutMs
  );

  const riskResult: RiskResult =
    riskExec.status === 'SUCCEEDED' && riskExec.output
      ? {
        score: riskExec.output.score,
        band: riskExec.output.band,
        factors: riskExec.output.factors,
        narrative: riskExec.output.narrative,
      }
      : {
        score: 100,
        band: 'HIGH',
        factors: [{ factor: 'Risk agent failure', trigger: 'Fallback', points: 100, findingIds: [] }],
        narrative: 'Risk agent failed; fallback HIGH risk applied.',
      };

  if (riskExec.status === 'FAILED') failedAgents.push('RISK_INDICATOR');

  db.prepare(
    `INSERT INTO risk_results (run_id, score, band, factors_json, narrative)
     VALUES (?, ?, ?, ?, ?)`
  ).run(
    runId,
    riskResult.score,
    riskResult.band,
    JSON.stringify(riskResult.factors),
    riskResult.narrative
  );

  // Phase 3: Recommendation
  const recExec = await executeAgentWithRetries(
    recommendationAgent,
    { findings: allFindings, riskResult, failedAgents },
    ctx,
    maxRetries,
    timeoutMs
  );

  const rawRec: RecommendationOutput =
    recExec.status === 'SUCCEEDED' && recExec.output
      ? recExec.output
      : {
        decision: 'REFER_FOR_MANUAL_REVIEW',
        rationale: 'Recommendation agent failed; deterministic fallback to manual review.',
        citedFindingIds: [],
        confidence: 0.4,
        policyFlags: ['RECOMMENDATION_FALLBACK'],
      };

  const guardedRec = applyPolicyGuard({
    recommendation: rawRec,
    findings: allFindings,
    riskResult,
    failedAgents,
    hasPan: Boolean(panDoc?.present),
    hasAadhaar: Boolean(aadhaarDoc?.present),
  });

  appendTrace(runId, 'POLICY_GUARD_APPLIED', null, {
    rawDecision: rawRec.decision,
    guardedDecision: guardedRec.decision,
    policyFlags: guardedRec.policyFlags,
  });

  db.prepare(
    `INSERT INTO recommendations (run_id, decision, rationale, cited_finding_ids, confidence, policy_flags_json)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    runId,
    guardedRec.decision,
    guardedRec.rationale,
    JSON.stringify(guardedRec.citedFindingIds),
    guardedRec.confidence,
    JSON.stringify(guardedRec.policyFlags)
  );

  // Autonomy Gate & Action Planning
  const gate = evaluateAutonomyGate({
    mode: options.mode,
    recommendation: guardedRec,
    riskResult,
    findings: allFindings,
    failedAgents,
  });

  appendTrace(runId, 'AUTONOMY_GATE_EVALUATED', null, gate);

  const proposedAction = planAction(runId, guardedRec.decision);
  db.prepare(
    `INSERT INTO proposed_actions (id, run_id, action_type, status, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(
    proposedAction.id,
    proposedAction.runId,
    proposedAction.actionType,
    proposedAction.status,
    proposedAction.createdAt
  );

  appendTrace(runId, 'ACTION_PROPOSED', null, {
    actionId: proposedAction.id,
    actionType: proposedAction.actionType,
  });

  if (gate.autoClearAllowed && gate.nextStatus === 'AUTO_CLEARED') {
    executeProposedAction(employeeInternalId, proposedAction, {
      id: crypto.randomUUID(),
      actionId: proposedAction.id,
      kind: 'POLICY',
      actor: 'autonomy-policy',
      comment: 'Auto-cleared: all exception-mode safety conditions satisfied.',
      createdAt: new Date().toISOString(),
    });
    appendTrace(runId, 'ACTION_EXECUTED', null, {
      actionId: proposedAction.id,
      kind: 'POLICY',
    });
  }

  db.prepare(
    `UPDATE workflow_runs SET status = ?, ended_at = ? WHERE id = ?`
  ).run(gate.nextStatus, new Date().toISOString(), runId);

  appendTrace(runId, 'SUPERVISOR_COMPLETED', null, { status: gate.nextStatus });

  return { runId, status: gate.nextStatus };
}
