import { useEffect, useState } from 'react';
import {
  formatINR,
  maskPAN,
  type AutonomyMode,
  type EmployeeCase,
} from '@onboarding/shared';
import { apiClient } from '../api/client';
import { TraceTimeline } from '../components/TraceTimeline';
import { FindingCard } from '../components/FindingCard';
import { RiskBreakdown } from '../components/RiskBreakdown';
import { DecisionPanel } from '../components/DecisionPanel';

interface CaseDetailPageProps {
  employeeId: string;
  initialRunId: string | null;
  onBack: () => void;
  onEdit: () => void;
}

export function CaseDetailPage({
  employeeId,
  initialRunId,
  onBack,
  onEdit,
}: CaseDetailPageProps) {
  const [emp, setEmp] = useState<(EmployeeCase & { runs: any[] }) | null>(null);
  const [activeRunId, setActiveRunId] = useState<string | null>(initialRunId);
  const [runDetail, setRunDetail] = useState<any | null>(null);
  const [tab, setTab] = useState<'trace' | 'findings' | 'risk' | 'decision'>('trace');
  const [mode, setMode] = useState<AutonomyMode>('HUMAN_APPROVAL_REQUIRED');
  const [revealPan, setRevealPan] = useState(false);

  async function loadEmployee() {
    const data = await apiClient.getEmployee(employeeId);
    setEmp(data);
    if (!activeRunId && data.runs.length > 0) {
      setActiveRunId(data.runs[0].id);
    }
  }

  useEffect(() => {
    loadEmployee();
  }, [employeeId]);

  useEffect(() => {
    if (!activeRunId) return;
    let timer: number | undefined;
    let cancelled = false;

    async function poll() {
      const data = await apiClient.getRun(activeRunId!);
      if (cancelled) return;
      setRunDetail(data);
      if (data.status === 'RUNNING') {
        timer = window.setTimeout(poll, 1000);
      } else {
        loadEmployee();
      }
    }

    poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [activeRunId]);

  async function handleRunReview() {
    const res = await apiClient.startRun(employeeId, { mode });
    setActiveRunId(res.runId);
    setTab('trace');
  }

  async function handleDecision(decision: 'APPROVE' | 'REJECT' | 'REQUEST_INFO', comment: string) {
    if (!activeRunId) return;
    await apiClient.submitDecision(activeRunId, {
      decision,
      actor: 'compliance-reviewer',
      comment,
    });
    const updated = await apiClient.getRun(activeRunId);
    setRunDetail(updated);
    await loadEmployee();
  }

  if (!emp) {
    return <p style={{ fontSize: 13, color: '#64748b' }}>Loading case...</p>;
  }

  return (
    <section>
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button className="btn btn-sm" onClick={onBack}>← Back</button>
          <div>
            <strong>{emp.employeeId}</strong> · {emp.fullName}
            <div>
              <span className={`badge badge-${emp.employmentStatus}`}>{emp.employmentStatus}</span>
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn btn-sm" onClick={onEdit}>Edit</button>
          <select value={mode} onChange={(e) => setMode(e.target.value as AutonomyMode)} style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}>
            <option value="HUMAN_APPROVAL_REQUIRED">Human approval required</option>
            <option value="HUMAN_REVIEW_ON_EXCEPTION">Human review on exception</option>
          </select>
          <button className="btn btn-primary" onClick={handleRunReview}>Run Risk Review</button>
        </div>
      </div>

      <div className="grid-2">
        <div>
          <div className="card">
            <h3 style={{ marginTop: 0, fontSize: 15 }}>Profile & Identity</h3>
            <div style={{ fontSize: 13, lineHeight: 1.7 }}>
              <div><strong>Department:</strong> {emp.department} ({emp.designation})</div>
              <div><strong>Joining:</strong> {emp.joiningDate}</div>
              <div><strong>Annual CTC:</strong> ₹{formatINR(emp.annualCtc)}</div>
              <div>
                <strong>PAN:</strong> <code>{revealPan ? emp.identity.pan : maskPAN(emp.identity.pan)}</code>{' '}
                <button className="btn btn-sm" onClick={() => setRevealPan((r) => !r)}>
                  {revealPan ? 'Hide' : 'Reveal'}
                </button>
              </div>
              <div><strong>Aadhaar:</strong> XXXX-XXXX-{emp.identity.aadhaarLast4}</div>
              <div><strong>Permanent Address:</strong> {emp.identity.permanentAddress}</div>
            </div>
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0, fontSize: 15 }}>Documents ({emp.documents.filter((d) => d.present).length}/7)</h3>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
              {emp.documents.map((d) => (
                <li key={d.docType} style={{ marginBottom: 4 }}>
                  {d.docType} — {d.present ? 'Attached' : 'Missing'}
                  {d.filePath && (
                    <>
                      {' '}
                      <a
                        href={`/api/employees/${encodeURIComponent(emp.employeeId)}/documents/${encodeURIComponent(d.docType)}/file`}
                        target="_blank"
                        rel="noreferrer"
                        style={{ fontSize: 12, color: '#2563eb' }}
                      >
                        [View PDF]
                      </a>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0, fontSize: 15 }}>Run History ({emp.runs.length})</h3>
            {emp.runs.length === 0 ? (
              <p style={{ fontSize: 12, color: '#64748b' }}>No runs yet.</p>
            ) : (
              emp.runs.map((r, idx) => (
                <div
                  key={r.id}
                  onClick={() => setActiveRunId(r.id)}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 6,
                    cursor: 'pointer',
                    marginBottom: 6,
                    background: r.id === activeRunId ? '#eff6ff' : '#f8fafc',
                    border: `1px solid ${r.id === activeRunId ? '#93c5fd' : '#e2e8f0'}`,
                    fontSize: 12,
                  }}
                >
                  <strong>#{emp.runs.length - idx}</strong> · <span className={`badge badge-${r.status}`}>{r.status}</span>
                  {r.risk_band && <span style={{ marginLeft: 6 }}>Risk: {r.risk_band} ({r.risk_score})</span>}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="card">
          {!runDetail ? (
            <p style={{ color: '#64748b', fontSize: 13 }}>Select a run or press <strong>Run Risk Review</strong> to start.</p>
          ) : (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div>
                  <strong>Run:</strong> <code>{runDetail.runId.slice(0, 8)}</code> ·{' '}
                  <span className={`badge badge-${runDetail.status}`}>{runDetail.status}</span>
                </div>
                {runDetail.riskResult && (
                  <span className={`badge badge-${runDetail.riskResult.band}`}>
                    Risk: {runDetail.riskResult.band} ({runDetail.riskResult.score})
                  </span>
                )}
              </div>

              <div className="tabs">
                <button className={`tab-btn ${tab === 'trace' ? 'active' : ''}`} onClick={() => setTab('trace')}>
                  Trace ({runDetail.traceEvents?.length ?? 0})
                </button>
                <button className={`tab-btn ${tab === 'findings' ? 'active' : ''}`} onClick={() => setTab('findings')}>
                  Findings ({runDetail.findings?.length ?? 0})
                </button>
                <button className={`tab-btn ${tab === 'risk' ? 'active' : ''}`} onClick={() => setTab('risk')}>
                  Risk
                </button>
                <button className={`tab-btn ${tab === 'decision' ? 'active' : ''}`} onClick={() => setTab('decision')}>
                  Decision
                </button>
              </div>

              {tab === 'trace' && <TraceTimeline events={runDetail.traceEvents ?? []} />}
              {tab === 'findings' && (
                <div>
                  {(runDetail.findings ?? []).length === 0 ? (
                    <p style={{ color: '#64748b', fontSize: 13 }}>No findings raised.</p>
                  ) : (
                    runDetail.findings.map((f: any) => <FindingCard key={f.id} finding={f} />)
                  )}
                </div>
              )}
              {tab === 'risk' && <RiskBreakdown riskResult={runDetail.riskResult} />}
              {tab === 'decision' && (
                <DecisionPanel
                  recommendation={runDetail.recommendation}
                  proposedAction={runDetail.proposedAction}
                  runStatus={runDetail.status}
                  onDecide={handleDecision}
                />
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
