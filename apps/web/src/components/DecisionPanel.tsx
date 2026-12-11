import { useState } from 'react';
import type { ProposedAction, RecommendationOutput } from '@onboarding/shared';

interface DecisionPanelProps {
  recommendation: RecommendationOutput | null;
  proposedAction: ProposedAction | null;
  runStatus: string;
  onDecide: (decision: 'APPROVE' | 'REJECT' | 'REQUEST_INFO', comment: string) => Promise<void>;
}

export function DecisionPanel({
  recommendation,
  proposedAction,
  runStatus,
  onDecide,
}: DecisionPanelProps) {
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!recommendation) {
    return <p style={{ color: '#64748b', fontSize: 13 }}>No recommendation available yet.</p>;
  }

  const canAct = runStatus === 'AWAITING_APPROVAL' || runStatus === 'ESCALATED';

  async function handleAction(decision: 'APPROVE' | 'REJECT' | 'REQUEST_INFO') {
    setError(null);
    setSubmitting(true);
    try {
      await onDecide(decision, comment);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record decision');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div style={{ marginBottom: 12 }}>
        <h3 style={{ margin: '0 0 6px' }}>Recommendation: {recommendation.decision}</h3>
        <div style={{ fontSize: 13, color: '#475569' }}>
          Confidence: <strong>{(recommendation.confidence * 100).toFixed(0)}%</strong>
          {recommendation.policyFlags.length > 0 && (
            <> · Policy Flags: {recommendation.policyFlags.map((f) => <code key={f} style={{ marginRight: 6 }}>{f}</code>)}</>
          )}
        </div>
      </div>

      <p style={{ fontSize: 13, background: '#f8fafc', padding: 12, borderRadius: 6, border: '1px solid #e2e8f0' }}>
        {recommendation.rationale}
      </p>

      {recommendation.citedFindingIds.length > 0 && (
        <p style={{ fontSize: 12, color: '#64748b' }}>
          Cited findings: {recommendation.citedFindingIds.join(', ')}
        </p>
      )}

      {proposedAction && (
        <p style={{ fontSize: 12, color: '#475569' }}>
          Proposed Action: <strong>{proposedAction.actionType}</strong> (Status: <code>{proposedAction.status}</code>)
        </p>
      )}

      {canAct && (
        <div style={{ marginTop: 16, borderTop: '1px solid #e2e8f0', paddingTop: 14 }}>
          <div className="field" style={{ marginBottom: 10 }}>
            <label>Reviewer Comment (mandatory when overriding AI recommendation)</label>
            <textarea
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Enter rationale or requested information..."
            />
          </div>
          {error && <div className="error-text" style={{ marginBottom: 8 }}>{error}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-success" disabled={submitting} onClick={() => handleAction('APPROVE')}>
              Approve
            </button>
            <button className="btn btn-danger" disabled={submitting} onClick={() => handleAction('REJECT')}>
              Reject
            </button>
            <button className="btn" disabled={submitting} onClick={() => handleAction('REQUEST_INFO')}>
              Request info
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
