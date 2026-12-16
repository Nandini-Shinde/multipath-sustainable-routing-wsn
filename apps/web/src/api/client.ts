import type {
  ExportRequestPayload,
  GapId,
  LifetimeDefinition,
  Publication,
  ResearchGap,
  ResearchProgram,
  RoutingStrategyId,
  RoutingStrategyProfile,
  SimulationConfig,
  SimulationMetrics,
  SimulationSnapshot,
  StrategyBenchmarkSummary,
  SustainabilityAssumptions,
  TopologyConfig,
} from '@wsn-lab/shared';

const TOKEN_STORAGE_KEY = 'wsn_lab_auth_token';

function normalizeApiBaseUrl(rawUrl: string | undefined): string {
  const trimmed = rawUrl?.trim() ?? '';
  if (!trimmed) {
    return '';
  }
  const withoutTrailingSlash = trimmed.replace(/\/+$/, '');
  return withoutTrailingSlash.endsWith('/api')
    ? withoutTrailingSlash.slice(0, -4)
    : withoutTrailingSlash;
}

export const API_BASE_URL = normalizeApiBaseUrl(import.meta.env.VITE_API_URL);

export function buildApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalizedPath}`;
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(buildApiUrl(path), { ...init, headers });
  if (!res.ok) {
    let payload: { error?: { code?: string; message?: string } } | null = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }
    throw new ApiError(
      res.status,
      payload?.error?.code ?? 'HTTP_ERROR',
      payload?.error?.message ?? `Request failed (${res.status})`,
    );
  }
  return res.json() as Promise<T>;
}

export interface GapGraphData {
  nodes: Array<{
    id: string;
    kind: 'program' | 'gap';
    label: string;
    title: string;
    group: string;
    confidence?: string;
  }>;
  edges: Array<{
    source: string;
    target: string;
    type: string;
    justification: string;
  }>;
}

export interface SimulationListItem {
  id: string;
  topology_id: string;
  topology_name: string;
  strategy_id: RoutingStrategyId;
  total_energy_j: number;
  energy_per_useful_obs_j: number | null;
  pdr: number;
  service_on_time_ratio: number;
  mean_aoi_ticks: number;
  p95_delay_ticks: number;
  lifetime_ticks: number;
  service_uptime_ratio: number;
  created_at: string;
  seed: number;
  duration_ticks: number;
  lifetime_definition: LifetimeDefinition;
}

export interface BenchmarkRecord {
  id: string;
  title: string;
  topologyId: string;
  topologyName: string;
  seedCount: number;
  baseSeed: number;
  strategyIds: RoutingStrategyId[];
  baseConfig: Omit<SimulationConfig, 'topologyId' | 'strategyId' | 'seed'>;
  results: StrategyBenchmarkSummary[];
  createdAt: string;
}

export interface WorkspaceHypothesis {
  id: string;
  projectId: string;
  title: string;
  statement: string;
  programId: string | null;
  falsificationCriteria: string;
  status: 'draft' | 'testing' | 'supported' | 'falsified';
  gapIds: GapId[];
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceNote {
  id: string;
  projectId: string;
  title: string;
  content: string;
  linkedGapId: GapId | null;
  linkedSimulationId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceProject {
  id: string;
  title: string;
  description: string;
  programId: string | null;
  status: 'planning' | 'simulating' | 'analyzing' | 'archived';
  ownerUserId: string | null;
  selectedGapIds: GapId[];
  hypotheses: WorkspaceHypothesis[];
  notes: WorkspaceNote[];
  createdAt: string;
  updatedAt: string;
}

export interface ExportJobRecord {
  id: string;
  title: string;
  format: string;
  scope: string;
  target_id: string | null;
  byte_size: number;
  created_at: string;
}

export interface AuthUserProfile {
  id: string;
  email: string;
  name: string;
  role: string;
  affiliation?: string;
}

export const apiClient = {
  getHealth: () => requestJson<{ status: string; counts: { researchGaps: number; publications: number; topologies: number } }>('/api/health'),
  getDocs: () => requestJson<{ paths?: Record<string, unknown> }>('/api/docs'),
  getGaps: (params?: { q?: string; program?: string; cluster?: string; confidence?: string; sort?: string }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set('q', params.q);
    if (params?.program) sp.set('program', params.program);
    if (params?.cluster) sp.set('cluster', params.cluster);
    if (params?.confidence) sp.set('confidence', params.confidence);
    if (params?.sort) sp.set('sort', params.sort);
    const qs = sp.toString();
    return requestJson<{ items: ResearchGap[]; total: number }>(`/api/gaps${qs ? `?${qs}` : ''}`);
  },
  getGapGraph: () => requestJson<GapGraphData>('/api/gaps/graph'),
  getPrograms: () => requestJson<{ items: ResearchProgram[] }>('/api/programs'),
  getLiterature: (params?: { search?: string; gapId?: string; classification?: string; provenance?: string; readingList?: boolean }) => {
    const sp = new URLSearchParams();
    if (params?.search) sp.set('search', params.search);
    if (params?.gapId) sp.set('gapId', params.gapId);
    if (params?.classification) sp.set('classification', params.classification);
    if (params?.provenance) sp.set('provenance', params.provenance);
    if (params?.readingList) sp.set('readingList', 'true');
    const qs = sp.toString();
    return requestJson<{ items: Publication[]; total: number }>(`/api/literature${qs ? `?${qs}` : ''}`);
  },
  createLiterature: (body: Record<string, unknown>) =>
    requestJson<{ id: string }>('/api/literature', { method: 'POST', body: JSON.stringify(body) }),
  patchLiterature: (id: string, body: { inReadingList?: boolean; userNotes?: string }) =>
    requestJson<{ id: string; updated: boolean }>(`/api/literature/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  getStrategies: () => requestJson<{ items: RoutingStrategyProfile[] }>('/api/strategies'),
  getTopologies: () => requestJson<{ items: TopologyConfig[] }>('/api/topologies'),
  createTopology: (body: Omit<TopologyConfig, 'id' | 'isPreset' | 'provenance'>) =>
    requestJson<TopologyConfig>('/api/topologies', { method: 'POST', body: JSON.stringify(body) }),
  deleteTopology: (id: string) =>
    requestJson<{ deleted: boolean }>(`/api/topologies/${id}`, { method: 'DELETE' }),
  getSimulations: () => requestJson<{ items: SimulationListItem[] }>('/api/simulations'),
  getSimulation: (id: string) =>
    requestJson<{
      id: string;
      topologyId: string;
      strategyId: RoutingStrategyId;
      config: SimulationConfig;
      metrics: SimulationMetrics;
      telemetryHistory: SimulationSnapshot['telemetryHistory'];
      recentEvents: SimulationSnapshot['recentEvents'];
    }>(`/api/simulations/${id}`),
  runSimulation: (config: SimulationConfig) =>
    requestJson<{ id: string; configId: string; snapshot: SimulationSnapshot }>('/api/simulations/run', {
      method: 'POST',
      body: JSON.stringify(config),
    }),
  getBenchmarks: () => requestJson<{ items: BenchmarkRecord[] }>('/api/benchmarks'),
  runBenchmark: (body: {
    title: string;
    topologyId: string;
    strategyIds: RoutingStrategyId[];
    baseSeed: number;
    seedCount: number;
    baseConfig: Omit<SimulationConfig, 'topologyId' | 'strategyId' | 'seed'>;
  }) => requestJson<BenchmarkRecord>('/api/benchmarks/run', { method: 'POST', body: JSON.stringify(body) }),
  evaluateSustainability: (body: { simulationRunId?: string; assumptions?: SustainabilityAssumptions }) =>
    requestJson<{
      simulationRunId: string;
      strategyId: string;
      simulationMetrics: SimulationMetrics;
      lcaResult: import('@wsn-lab/shared').LifeCycleAssessmentResult;
      provenance: string;
    }>('/api/sustainability/evaluate', { method: 'POST', body: JSON.stringify(body) }),
  getProjects: () => requestJson<{ items: WorkspaceProject[] }>('/api/projects'),
  createProject: (body: {
    title: string;
    description: string;
    programId: string | null;
    selectedGapIds: GapId[];
    status?: string;
  }) => requestJson<WorkspaceProject>('/api/projects', { method: 'POST', body: JSON.stringify(body) }),
  updateProject: (id: string, body: Record<string, unknown>) =>
    requestJson<WorkspaceProject>(`/api/projects/${id}`, { method: 'PATCH', body: JSON.stringify(body) }),
  deleteProject: (id: string) =>
    requestJson<{ deleted: boolean }>(`/api/projects/${id}`, { method: 'DELETE' }),
  createHypothesis: (projectId: string, body: Record<string, unknown>) =>
    requestJson<WorkspaceHypothesis>(`/api/projects/${projectId}/hypotheses`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateHypothesis: (id: string, body: Record<string, unknown>) =>
    requestJson<{ id: string; updated: boolean }>(`/api/hypotheses/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteHypothesis: (id: string) =>
    requestJson<{ deleted: boolean }>(`/api/hypotheses/${id}`, { method: 'DELETE' }),
  createNote: (projectId: string, body: Record<string, unknown>) =>
    requestJson<WorkspaceNote>(`/api/projects/${projectId}/notes`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteNote: (id: string) =>
    requestJson<{ deleted: boolean }>(`/api/notes/${id}`, { method: 'DELETE' }),
  getExports: () => requestJson<{ items: ExportJobRecord[] }>('/api/exports'),
  downloadExport: async (payload: ExportRequestPayload): Promise<{ blob: Blob; filename: string }> => {
    const token = getStoredToken();
    const headers = new Headers({ 'Content-Type': 'application/json' });
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const res = await fetch(buildApiUrl('/api/exports'), {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      let msg = `Export failed (${res.status})`;
      try {
        const err = await res.json();
        msg = err?.error?.message ?? msg;
      } catch {
        // ignore
      }
      throw new ApiError(res.status, 'EXPORT_ERROR', msg);
    }
    const cd = res.headers.get('Content-Disposition') ?? '';
    const match = /filename="([^"]+)"/.exec(cd);
    const filename = match?.[1] ?? `wsn-report.${payload.format === 'markdown' ? 'md' : payload.format}`;
    const blob = await res.blob();
    return { blob, filename };
  },
  login: (email: string, password: string) =>
    requestJson<{ user: AuthUserProfile; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  register: (name: string, email: string, password: string, affiliation?: string) =>
    requestJson<{ user: AuthUserProfile; token: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password, affiliation }),
    }),
  me: () => requestJson<{ user: AuthUserProfile }>('/api/auth/me'),
};
