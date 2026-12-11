import type {
  Authorisation,
  EmploymentStatus,
  ProposedAction,
} from '@onboarding/shared';
import { getDb } from '../db/client.js';

/**
 * Single code path allowed to change an employee's employment status.
 * Requires a valid Authorisation record (HUMAN or POLICY).
 */
export function executeProposedAction(
  employeeInternalId: string,
  action: ProposedAction,
  authorisation: Authorisation
): EmploymentStatus {
  const db = getDb();

  const nextStatus: EmploymentStatus =
    action.actionType === 'CLEAR_TO_ONBOARD'
      ? 'CLEARED'
      : action.actionType === 'REJECT'
      ? 'REJECTED'
      : 'ON_HOLD';

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO authorisations (id, action_id, kind, actor, comment, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      authorisation.id,
      action.id,
      authorisation.kind,
      authorisation.actor,
      authorisation.comment ?? null,
      authorisation.createdAt
    );

    db.prepare(`UPDATE proposed_actions SET status = 'EXECUTED' WHERE id = ?`).run(
      action.id
    );

    db.prepare(`UPDATE employees SET status = ? WHERE id = ?`).run(
      nextStatus,
      employeeInternalId
    );
  });

  tx();
  return nextStatus;
}
