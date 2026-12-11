import type { RiskResult } from '@onboarding/shared';

export function RiskBreakdown({ riskResult }: { riskResult: RiskResult | null }) {
  if (!riskResult) {
    return <p style={{ color: '#64748b', fontSize: 13 }}>Risk score not computed yet.</p>;
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <h3 style={{ margin: 0 }}>Score: {riskResult.score} / 100</h3>
        <span className={`badge badge-${riskResult.band}`}>{riskResult.band}</span>
      </div>
      <p style={{ fontSize: 13, color: '#334155', marginBottom: 14 }}>{riskResult.narrative}</p>
      {riskResult.factors.length === 0 ? (
        <p style={{ fontSize: 13, color: '#166534' }}>No risk factors triggered.</p>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Factor</th>
              <th>Points</th>
              <th>Evidence / Trigger</th>
              <th>Findings</th>
            </tr>
          </thead>
          <tbody>
            {riskResult.factors.map((f, idx) => (
              <tr key={idx}>
                <td><strong>{f.factor}</strong></td>
                <td>+{f.points}</td>
                <td>{f.trigger}</td>
                <td>{f.findingIds.join(', ') || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
