import { useState } from 'react';
import { CasesPage } from './pages/CasesPage';
import { CaseFormPage } from './pages/CaseFormPage';
import { CaseDetailPage } from './pages/CaseDetailPage';
import { apiClient } from './api/client';

type Screen = 'list' | 'form' | 'detail';

export function App() {
  const [screen, setScreen] = useState<Screen>('list');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [initialRunId, setInitialRunId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [seedMsg, setSeedMsg] = useState<string | null>(null);

  async function handleIngestFiles() {
    try {
      const res = await apiClient.ingestFiles();
      setSeedMsg(`Ingested ${res.documentsProcessed} PDFs across ${res.employeesProcessed} employees.`);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setSeedMsg(err instanceof Error ? err.message : 'Failed to ingest PDF files');
    }
  }

  return (
    <div className="container">
      <div className="banner">
        Synthetic data only — all employee profiles, PANs, Aadhaar last-4 digits, and documents are fictional.
      </div>
      <header className="topbar">
        <h1
          onClick={() => {
            setScreen('list');
            setSelectedId(null);
            setInitialRunId(null);
          }}
        >
          Multi-Agent Employee Onboarding Risk Reviewer
        </h1>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {seedMsg && <span style={{ fontSize: 12, color: '#475569' }}>{seedMsg}</span>}
          <button className="btn" onClick={handleIngestFiles}>
            Ingest PDFs (data/files)
          </button>
          <button
            className="btn btn-primary"
            onClick={() => {
              setSelectedId(null);
              setScreen('form');
            }}
          >
            + New Employee
          </button>
        </div>
      </header>

      {screen === 'list' && (
        <CasesPage
          refreshKey={refreshKey}
          onView={(id, runId) => {
            setSelectedId(id);
            setInitialRunId(runId ?? null);
            setScreen('detail');
          }}
          onEdit={(id) => {
            setSelectedId(id);
            setScreen('form');
          }}
        />
      )}

      {screen === 'form' && (
        <CaseFormPage
          employeeId={selectedId}
          onSaved={() => {
            setScreen('list');
            setRefreshKey((k) => k + 1);
          }}
          onCancel={() => setScreen('list')}
        />
      )}

      {screen === 'detail' && selectedId && (
        <CaseDetailPage
          employeeId={selectedId}
          initialRunId={initialRunId}
          onBack={() => {
            setScreen('list');
            setRefreshKey((k) => k + 1);
          }}
          onEdit={() => setScreen('form')}
        />
      )}
    </div>
  );
}
