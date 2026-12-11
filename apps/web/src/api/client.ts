import type {
  AgentId,
  AutonomyMode,
  DocumentType,
  EmployeeCase,
  HumanDecisionRequest,
} from '@onboarding/shared';

const BASE_URL = '/api';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, init);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error ? JSON.stringify(data.error) : `Request failed (${res.status})`);
  }
  return data as T;
}

export const apiClient = {
  listEmployees(params?: { search?: string; status?: string; riskBand?: string }) {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.status && params.status !== 'ALL') qs.set('status', params.status);
    if (params?.riskBand && params.riskBand !== 'ALL') qs.set('riskBand', params.riskBand);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ items: any[] }>(`/employees${suffix}`);
  },
  createEmployee(payload: EmployeeCase) {
    return request<EmployeeCase>('/employees', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  updateEmployee(id: string, payload: EmployeeCase) {
    return request<EmployeeCase>(`/employees/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  getEmployee(id: string) {
    return request<EmployeeCase & { runs: any[] }>(`/employees/${id}`);
  },
  upsertDocument(id: string, docType: DocumentType, body: { present: boolean; extracted?: Record<string, unknown> }) {
    return request(`/employees/${id}/documents/${encodeURIComponent(docType)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  },
  startRun(
    id: string,
    payload: {
      mode: AutonomyMode;
      strictPan?: boolean;
      simulateFailureAgent?: AgentId;
      simulateMalformedOnce?: boolean;
    }
  ) {
    return request<{ runId: string; status: string }>(`/employees/${id}/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  },
  getRun(runId: string) {
    return request<any>(`/runs/${runId}`);
  },
  submitDecision(runId: string, body: HumanDecisionRequest) {
    return request<any>(`/runs/${runId}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  },
  loadSeedData() {
    return request<{ seeded: boolean; totalScenarios: number; inserted: number }>('/seed', {
      method: 'POST',
    });
  },
  ingestFiles() {
    return request<{ employeesProcessed: number; documentsProcessed: number }>('/ingest', {
      method: 'POST',
    });
  },
};
