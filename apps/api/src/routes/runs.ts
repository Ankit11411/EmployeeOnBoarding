import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { HumanDecisionRequestSchema, type ProposedAction } from '@onboarding/shared';
import { getDb } from '../db/client.js';
import { executeProposedAction } from '../executor/actionExecutor.js';

export async function runRoutes(app: FastifyInstance): Promise<void> {
  app.get('/runs/:runId', async (request, reply) => {
    const { runId } = request.params as { runId: string };
    const db = getDb();

    const run = db
      .prepare(`SELECT * FROM workflow_runs WHERE id = ?`)
      .get(runId) as
      | {
          id: string;
          employee_id: string;
          mode: string;
          status: string;
          case_snapshot_json: string;
          started_at: string;
          ended_at: string | null;
        }
      | undefined;

    if (!run) {
      return reply.status(404).send({ error: 'Run not found' });
    }

    const traceEvents = db
      .prepare(`SELECT id, run_id, ts, type, agent_id, payload_json FROM trace_events WHERE run_id = ? ORDER BY ts ASC`)
      .all(runId)
      .map((r: any) => ({
        id: r.id,
        runId: r.run_id,
        ts: r.ts,
        type: r.type,
        agentId: r.agent_id ?? undefined,
        payload: JSON.parse(r.payload_json),
      }));

    const agentRuns = db
      .prepare(`SELECT * FROM agent_runs WHERE run_id = ?`)
      .all(runId);

    const findings = db
      .prepare(`SELECT id, agent_id, code, severity, message, evidence_json FROM findings WHERE run_id = ?`)
      .all(runId)
      .map((f: any) => ({
        id: f.id.includes(':') ? f.id.split(':')[1] : f.id,
        agentId: f.agent_id,
        code: f.code,
        severity: f.severity,
        message: f.message,
        evidence: JSON.parse(f.evidence_json),
      }));

    const riskRow = db
      .prepare(`SELECT score, band, factors_json, narrative FROM risk_results WHERE run_id = ?`)
      .get(runId) as any;

    const recRow = db
      .prepare(`SELECT decision, rationale, cited_finding_ids, confidence, policy_flags_json FROM recommendations WHERE run_id = ?`)
      .get(runId) as any;

    const actionRow = db
      .prepare(`SELECT id, run_id, action_type, status, created_at FROM proposed_actions WHERE run_id = ?`)
      .get(runId) as any;

    const authRow = actionRow
      ? (db.prepare(`SELECT * FROM authorisations WHERE action_id = ?`).get(actionRow.id) as any)
      : null;

    return {
      runId: run.id,
      employeeId: run.employee_id,
      mode: run.mode,
      status: run.status,
      startedAt: run.started_at,
      endedAt: run.ended_at,
      traceEvents,
      agentRuns,
      findings,
      riskResult: riskRow
        ? {
            score: riskRow.score,
            band: riskRow.band,
            factors: JSON.parse(riskRow.factors_json),
            narrative: riskRow.narrative,
          }
        : null,
      recommendation: recRow
        ? {
            decision: recRow.decision,
            rationale: recRow.rationale,
            citedFindingIds: JSON.parse(recRow.cited_finding_ids),
            confidence: recRow.confidence,
            policyFlags: JSON.parse(recRow.policy_flags_json),
          }
        : null,
      proposedAction: actionRow
        ? {
            id: actionRow.id,
            runId: actionRow.run_id,
            actionType: actionRow.action_type,
            status: actionRow.status,
            createdAt: actionRow.created_at,
          }
        : null,
      authorisation: authRow,
    };
  });

  app.post('/runs/:runId/decision', async (request, reply) => {
    const { runId } = request.params as { runId: string };
    const parsed = HumanDecisionRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const db = getDb();
    const run = db
      .prepare(`SELECT id, employee_id, status FROM workflow_runs WHERE id = ?`)
      .get(runId) as { id: string; employee_id: string; status: string } | undefined;

    if (!run) {
      return reply.status(404).send({ error: 'Run not found' });
    }

    const recRow = db
      .prepare(`SELECT decision FROM recommendations WHERE run_id = ?`)
      .get(runId) as { decision: string } | undefined;

    const { decision, actor, comment } = parsed.data;
    const isOverride =
      (decision === 'APPROVE' && recRow?.decision !== 'CLEAR_TO_ONBOARD') ||
      (decision === 'REJECT' && recRow?.decision !== 'REJECT');

    if (isOverride && (!comment || !comment.trim())) {
      return reply.status(400).send({
        error: 'A comment is mandatory when overriding the AI recommendation.',
      });
    }

    const actionRow = db
      .prepare(`SELECT id, run_id, action_type, status, created_at FROM proposed_actions WHERE run_id = ?`)
      .get(runId) as any;

    if (!actionRow) {
      return reply.status(400).send({ error: 'No proposed action found for this run' });
    }

    const targetActionType =
      decision === 'APPROVE'
        ? 'CLEAR_TO_ONBOARD'
        : decision === 'REJECT'
        ? 'REJECT'
        : 'HOLD';

    const action: ProposedAction = {
      id: actionRow.id,
      runId: actionRow.run_id,
      actionType: targetActionType,
      status: actionRow.status,
      createdAt: actionRow.created_at,
    };

    const nextEmpStatus = executeProposedAction(run.employee_id, action, {
      id: crypto.randomUUID(),
      actionId: action.id,
      kind: 'HUMAN',
      actor,
      comment,
      createdAt: new Date().toISOString(),
    });

    const nextRunStatus =
      decision === 'APPROVE'
        ? 'CLEARED'
        : decision === 'REJECT'
        ? 'REJECTED'
        : 'ON_HOLD';

    db.prepare(`UPDATE workflow_runs SET status = ?, ended_at = ? WHERE id = ?`).run(
      nextRunStatus,
      new Date().toISOString(),
      runId
    );

    db.prepare(
      `INSERT INTO trace_events (id, run_id, ts, type, agent_id, payload_json)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      runId,
      new Date().toISOString(),
      'HUMAN_DECISION_EXECUTED',
      null,
      JSON.stringify({ decision, actor, comment, nextEmpStatus, nextRunStatus })
    );

    return {
      runId,
      decision,
      runStatus: nextRunStatus,
      employeeStatus: nextEmpStatus,
    };
  });
}
