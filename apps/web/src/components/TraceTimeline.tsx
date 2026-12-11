import type { TraceEvent } from '@onboarding/shared';

export function TraceTimeline({ events }: { events: TraceEvent[] }) {
  if (events.length === 0) {
    return <p style={{ color: '#64748b', fontSize: 13 }}>No trace events yet. Start a risk review run to inspect execution.</p>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {events.map((ev) => {
        const isError = ev.type.includes('ERROR') || ev.type.includes('FAILED');
        const isRetry = ev.type.includes('RETRY') || ev.type.includes('REPAIR');
        const time = ev.ts.slice(11, 19);
        return (
          <div
            key={ev.id}
            style={{
              padding: '8px 12px',
              borderRadius: 6,
              border: `1px solid ${isError ? '#fecaca' : isRetry ? '#fde68a' : '#e2e8f0'}`,
              background: isError ? '#fef2f2' : isRetry ? '#fffbeb' : '#f8fafc',
              fontSize: 13,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <strong>
                <code>{time}</code> · {ev.type}
              </strong>
              {ev.agentId && <span className="badge badge-NOT_RUN">{ev.agentId}</span>}
            </div>
            {Object.keys(ev.payload ?? {}).length > 0 && (
              <pre style={{ margin: '4px 0 0', fontSize: 11, color: '#475569', whiteSpace: 'pre-wrap' }}>
                {JSON.stringify(ev.payload)}
              </pre>
            )}
          </div>
        );
      })}
    </div>
  );
}
