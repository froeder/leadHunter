import type {
  AppSettings,
  CreateJobInput,
  CreateManualLeadInput,
  CrmStatus,
  DashboardStats,
  GenerateDossierInput,
  GeneratePricingInput,
  JobEventPayload,
  Lead,
  LeadFilters,
  LlmModelInfo,
  LlmTestResult,
  PaginatedLeads,
  SearchJob,
  UpdateLeadInput,
  UpdatePricingInput,
} from '@leadhunter/shared';

const TOKEN_STORAGE_KEY = 'leadhunter_auth_token';

export function getAuthToken(): string {
  return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
}

export function setAuthToken(token: string): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const token = getAuthToken();
  if (token) {
    headers.set('x-auth-token', token);
  }

  const res = await fetch(path, { ...init, headers });
  if (!res.ok) {
    let message = `Erro HTTP ${res.status}`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      // ignore parse failure
    }
    const err = new Error(message) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as T;
}

function buildLeadQueryString(filters: LeadFilters): string {
  const params = new URLSearchParams();
  if (filters.search) params.set('search', filters.search);
  if (filters.city && filters.city !== 'ALL') params.set('city', filters.city);
  if (filters.category && filters.category !== 'ALL') params.set('category', filters.category);
  if (filters.crmStatus && filters.crmStatus !== 'ALL') params.set('crmStatus', filters.crmStatus);
  if (filters.opportunity && filters.opportunity !== 'ALL') params.set('opportunity', filters.opportunity);
  if (filters.websiteKind && filters.websiteKind !== 'ALL') params.set('websiteKind', filters.websiteKind);
  if (filters.minScore !== undefined && filters.minScore > 0) params.set('minScore', String(filters.minScore));
  if (filters.minReviews !== undefined && filters.minReviews > 0) {
    params.set('minReviews', String(filters.minReviews));
  }
  if (filters.hasPhone) params.set('hasPhone', 'true');
  if (filters.hasInsight) params.set('hasInsight', 'true');
  if (filters.jobId !== undefined) params.set('jobId', String(filters.jobId));
  if (filters.sortBy) params.set('sortBy', filters.sortBy);
  if (filters.sortDir) params.set('sortDir', filters.sortDir);
  if (filters.page) params.set('page', String(filters.page));
  if (filters.pageSize) params.set('pageSize', String(filters.pageSize));
  return params.toString();
}

export const api = {
  authStatus: () => request<{ authEnabled: boolean; authenticated: boolean }>('/api/auth/status'),
  login: (password: string) =>
    request<{ ok: boolean; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),

  getStats: () => request<DashboardStats>('/api/stats'),

  listJobs: () => request<{ items: SearchJob[] }>('/api/jobs'),
  createJob: (input: CreateJobInput) =>
    request<SearchJob>('/api/jobs', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  cancelJob: (id: number) =>
    request<SearchJob>(`/api/jobs/${id}/cancel`, { method: 'POST' }),
  deleteJob: (id: number) =>
    request<{ ok: boolean }>(`/api/jobs/${id}`, { method: 'DELETE' }),

  listLeads: (filters: LeadFilters) => {
    const qs = buildLeadQueryString(filters);
    return request<PaginatedLeads>(`/api/leads${qs ? `?${qs}` : ''}`);
  },
  getLead: (id: number) => request<Lead>(`/api/leads/${id}`),
  createManualLead: (input: CreateManualLeadInput) =>
    request<Lead>('/api/leads', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateLead: (id: number, patch: UpdateLeadInput) =>
    request<Lead>(`/api/leads/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteLead: (id: number) =>
    request<{ ok: boolean }>(`/api/leads/${id}`, { method: 'DELETE' }),
  auditLead: (id: number) =>
    request<Lead>(`/api/leads/${id}/audit`, { method: 'POST' }),
  generateInsight: (id: number) =>
    request<Lead>(`/api/leads/${id}/insight`, { method: 'POST' }),
  generateDossier: (id: number, input: GenerateDossierInput) =>
    request<Lead>(`/api/leads/${id}/dossier`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  deleteDossier: (id: number) =>
    request<{ ok: boolean }>(`/api/leads/${id}/dossier`, { method: 'DELETE' }),
  generatePricing: (id: number, input: GeneratePricingInput) =>
    request<Lead>(`/api/leads/${id}/pricing`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updatePricing: (id: number, input: UpdatePricingInput) =>
    request<Lead>(`/api/leads/${id}/pricing`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  planProposalUrl: (id: number, plan: number, download: boolean) =>
    `/api/leads/${id}/pricing/proposal.pdf?plan=${plan}${download ? '&download=1' : ''}`,
  deletePricing: (id: number) =>
    request<{ ok: boolean }>(`/api/leads/${id}/pricing`, { method: 'DELETE' }),
  dossierFileUrl: (id: number, filename: string, download = false, cacheBust?: string) => {
    const params = new URLSearchParams();
    if (download) params.set('download', '1');
    if (cacheBust) params.set('v', cacheBust);
    const token = getAuthToken();
    if (token) params.set('token', token);
    const qs = params.toString();
    return `/api/leads/${id}/dossier/files/${encodeURIComponent(filename)}${qs ? `?${qs}` : ''}`;
  },
  dossierZipUrl: (id: number) => {
    const token = getAuthToken();
    return `/api/leads/${id}/dossier/download.zip${token ? `?token=${encodeURIComponent(token)}` : ''}`;
  },

  batchAudit: (ids: number[]) =>
    request<{ succeeded: number; failed: number }>('/api/leads/batch/audit', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),
  batchInsight: (ids: number[]) =>
    request<{ succeeded: number; failed: number }>('/api/leads/batch/insight', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),
  batchStatus: (ids: number[], crmStatus: CrmStatus) =>
    request<{ updated: number }>('/api/leads/batch/status', {
      method: 'POST',
      body: JSON.stringify({ ids, crmStatus }),
    }),
  batchDelete: (ids: number[]) =>
    request<{ deleted: number }>('/api/leads/batch/delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),

  exportCsvUrl: (filters: LeadFilters) => {
    const params = new URLSearchParams(buildLeadQueryString(filters));
    const token = getAuthToken();
    if (token) params.set('token', token);
    const qs = params.toString();
    return `/api/leads/export.csv${qs ? `?${qs}` : ''}`;
  },

  getSettings: () => request<AppSettings>('/api/settings'),
  saveSettings: (patch: Partial<AppSettings>) =>
    request<AppSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),
  testLlm: (llmBaseUrl: string, llmApiKey: string) =>
    request<LlmTestResult>('/api/settings/llm/test', {
      method: 'POST',
      body: JSON.stringify({ llmBaseUrl, llmApiKey }),
    }),
  listLlmModels: (llmBaseUrl: string, llmApiKey: string) =>
    request<{ models: LlmModelInfo[] }>('/api/settings/llm/models', {
      method: 'POST',
      body: JSON.stringify({ llmBaseUrl, llmApiKey }),
    }),
  recalculateScores: () =>
    request<{ recalculated: number }>('/api/settings/recalculate-scores', {
      method: 'POST',
    }),
};

export function subscribeToJobEvents(onEvent: (event: JobEventPayload) => void): () => void {
  const token = getAuthToken();
  const url = token
    ? `/api/jobs/events?token=${encodeURIComponent(token)}`
    : '/api/jobs/events';

  const source = new EventSource(url);
  source.onmessage = (msg) => {
    try {
      const payload = JSON.parse(msg.data) as JobEventPayload;
      onEvent(payload);
    } catch {
      // ignore malformed messages
    }
  };
  return () => {
    source.close();
  };
}
