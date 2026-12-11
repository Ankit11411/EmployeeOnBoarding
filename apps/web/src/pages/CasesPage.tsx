import { useEffect, useState } from 'react';
import type { AgentId, AutonomyMode } from '@onboarding/shared';
import { apiClient } from '../api/client';

interface CasesPageProps {
  refreshKey: number;
  onView: (id: string, runId?: string) => void;
  onEdit: (id: string) => void;
}

export function CasesPage({ refreshKey, onView, onEdit }: CasesPageProps) {
  const [items, setItems] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const [riskBand, setRiskBand] = useState('ALL');
  const [loading, setLoading] = useState(true);

  const [runTarget, setRunTarget] = useState<any | null>(null);
  const [mode, setMode] = useState<AutonomyMode>('HUMAN_APPROVAL_REQUIRED');
  const [strictPan, setStrictPan] = useState(false);
  const [simulateFailureAgent, setSimulateFailureAgent] = useState<AgentId | ''>('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiClient
      .listEmployees({ search, status, riskBand })
      .then((res) => {
        if (active) setItems(res.items ?? []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey, search, status, riskBand]);

  async function handleStartRun() {
    if (!runTarget) return;
    const res = await apiClient.startRun(runTarget.employeeId, {
      mode,
      strictPan,
      simulateFailureAgent: simulateFailureAgent || undefined,
    });
    const empId = runTarget.employeeId;
    setRunTarget(null);
    onView(empId, res.runId);
  }

  return (
    <section className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>Onboarding Cases</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            placeholder="Search name or EMP ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
          />
          <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}>
            <option value="ALL">Status: All</option>
            <option value="ONBOARDING_PENDING">Pending</option>
            <option value="CLEARED">Cleared</option>
            <option value="ON_HOLD">On Hold</option>
            <option value="REJECTED">Rejected</option>
            <option value="DRAFT">Draft</option>
          </select>
          <select value={riskBand} onChange={(e) => setRiskBand(e.target.value)} style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}>
            <option value="ALL">Risk: All</option>
            <option value="LOW">Low</option>
            <option value="MEDIUM">Medium</option>
            <option value="HIGH">High</option>
            <option value="NOT_RUN">Not run</option>
          </select>
        </div>
      </div>

      {loading ? (
        <p style={{ fontSize: 13, color: '#64748b' }}>Loading cases...</p>
      ) : items.length === 0 ? (
        <div style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>
          <p>No onboarding cases found. Click <strong>Load sample data</strong> or <strong>+ New Employee</strong>.</p>
        </div>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Emp ID</th>
              <th>Name</th>
              <th>Department</th>
              <th>Joining Date</th>
              <th>Risk</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((row) => (
              <tr key={row.employeeId}>
                <td><code>{row.employeeId}</code></td>
                <td><strong>{row.fullName}</strong></td>
                <td>{row.department}</td>
                <td>{row.joiningDate}</td>
                <td>
                  <span className={`badge badge-${row.latestRiskBand}`}>
                    {row.latestRiskBand}
                    {row.latestRiskScore !== null ? ` (${row.latestRiskScore})` : ''}
                  </span>
                </td>
                <td>
                  <span className={`badge badge-${row.employmentStatus}`}>
                    {row.employmentStatus}
                  </span>
                </td>
                <td>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button className="btn btn-sm" onClick={() => onView(row.employeeId)}>View</button>
                    <button className="btn btn-sm btn-primary" onClick={() => setRunTarget(row)}>Run Review</button>
                    <button className="btn btn-sm" onClick={() => onEdit(row.employeeId)}>Edit</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {runTarget && (
        <div className="modal-backdrop">
          <div className="modal">
            <h3 style={{ marginTop: 0 }}>Run Risk Review: {runTarget.fullName}</h3>
            <div className="field" style={{ marginBottom: 12 }}>
              <label>Autonomy Mode</label>
              <select value={mode} onChange={(e) => setMode(e.target.value as AutonomyMode)}>
                <option value="HUMAN_APPROVAL_REQUIRED">Human approval required</option>
                <option value="HUMAN_REVIEW_ON_EXCEPTION">Human review only on exception</option>
              </select>
            </div>
            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" checked={strictPan} onChange={(e) => setStrictPan(e.target.checked)} />
                Enable Strict PAN mode (entity-type & surname-letter check)
              </label>
            </div>
            <div className="field" style={{ marginBottom: 16 }}>
              <label>Demo: Simulate Agent Failure (optional)</label>
              <select value={simulateFailureAgent} onChange={(e) => setSimulateFailureAgent(e.target.value as AgentId | '')}>
                <option value="">None (normal run)</option>
                <option value="EMPLOYMENT_CONSISTENCY">Force Employment Agent to throw</option>
                <option value="IDENTITY_CONSISTENCY">Force Identity Agent to throw</option>
                <option value="DOCUMENT_COMPLETENESS">Force Document Agent to throw</option>
              </select>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="btn" onClick={() => setRunTarget(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={handleStartRun}>Start Review</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
