import { useState } from 'react';
import type { Finding } from '@onboarding/shared';

export function FindingCard({ finding }: { finding: Finding }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      style={{
        border: '1px solid #e2e8f0',
        borderRadius: 8,
        padding: 12,
        marginBottom: 10,
        background: '#fff',
      }}
    >
      <div
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer' }}
        onClick={() => setExpanded((e) => !e)}
      >
        <div>
          <span className={`badge badge-${finding.severity}`} style={{ marginRight: 8 }}>
            {finding.severity}
          </span>
          <strong>{finding.id}</strong> · <code>{finding.code}</code>
        </div>
        <span style={{ fontSize: 12, color: '#64748b' }}>
          {finding.agentId} · {expanded ? '▲' : '▼'}
        </span>
      </div>
      <p style={{ margin: '8px 0 0', fontSize: 13 }}>{finding.message}</p>
      {expanded && finding.evidence.length > 0 && (
        <table className="table" style={{ marginTop: 10, fontSize: 12 }}>
          <thead>
            <tr>
              <th>Field</th>
              <th>Expected</th>
              <th>Actual</th>
              <th>Document</th>
            </tr>
          </thead>
          <tbody>
            {finding.evidence.map((ev, i) => (
              <tr key={i}>
                <td>{ev.field}</td>
                <td>{ev.expected ?? '-'}</td>
                <td>{ev.actual ?? '-'}</td>
                <td>{ev.documentId ?? '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
