import { API_BASE } from '../config/api';
import { t } from '../i18n';
import type { UserLanguage } from '../types/settings';
import type { AiProvider } from '../types/settings';
import { loadCachedSettings } from '../utils/user-preferences';

export interface Chat {
  id: string;
  title: string;
  project_id: string | null;
  created_at: string;
  updated_at: string;
}

export type AttachmentStatus = 'ready' | 'error' | 'unsupported';

export interface ChatAttachment {
  id: string;
  originalName: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  status: AttachmentStatus;
  processingError?: string;
  createdAt: string;
}

export type FailedAttachmentUpload = {
  originalName: string;
  reason: string;
};

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
  attachments?: ChatAttachment[];
}

export type PlanningStep = {
  id: string;
  title: string;
  description: string;
  enabled: boolean;
};

export type PlanningProposal = {
  isPlanning: true;
  steps: PlanningStep[];
};

export async function classifyIntent(
  message: string,
  locale: string,
  aiProvider?: string,
  options?: RequestInit,
): Promise<PlanningProposal | null> {
  try {
    const token = localStorage.getItem('auth_token');
    const res = await fetch(`${API_BASE}/chats/classify-intent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ message, locale, ...(aiProvider ? { aiProvider } : {}) }),
      ...options,
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.isPlanning ? (data as PlanningProposal) : null;
  } catch {
    return null;
  }
}

export type WeatherToolResult = {
  temperature: number;
  feelsLike: number;
  humidity: number;
  windSpeed: number;
  windGust: number;
  conditions: string;
  location: string;
};

export type DashboardToolResult = {
  kind: 'metabase_dashboard';
  status: 'ready' | 'setup_required';
  dashboardId: number;
  title: string;
  description?: string;
  url?: string;
  height: number;
  message: string;
};

export type GeneratedDashboardArtifactKind =
  | 'dashboard'
  | 'chart'
  | 'table'
  | 'kpi'
  | 'error';

export type GeneratedDashboardArtifactStatus = 'ready' | 'partial' | 'error';

export type GeneratedDashboardExportFormat = 'pdf' | 'xlsx';

export type GeneratedDashboardExportTarget = {
  format: GeneratedDashboardExportFormat;
  label?: string;
  scope?: 'block' | 'dashboard' | 'dataset';
  artifactId?: string;
  endpoint?: string;
  fileName?: string;
  targetBlockIds?: string[];
};

export type GeneratedDashboardBlockLayout = {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  minW?: number;
  minH?: number;
};

export type GeneratedDashboardLayout = {
  mode?: 'grid' | 'stack' | 'tabs';
  columns?: number;
  rowHeight?: number;
  gap?: number;
};

export type GeneratedDashboardDatasetSummary = {
  id?: string;
  sourceType: 'attachment' | 'message_text' | 'conversation_context';
  attachmentId?: string;
  attachmentName?: string;
  sheetName?: string;
  rowCount?: number;
  columnCount?: number;
  truncated?: boolean;
};

export type GeneratedDashboardValue = string | number | boolean | null | Array<string | number | boolean | null>;

export type GeneratedDashboardDatasetRef = {
  datasetId?: string;
  rowStart?: number;
  rowEnd?: number;
  rowCount?: number;
  sampled?: boolean;
};

export type GeneratedDashboardFilterOption = {
  label: string;
  value: GeneratedDashboardValue;
};

export type GeneratedDashboardFilter = {
  id: string;
  label: string;
  column: string;
  type: 'select' | 'multi_select' | 'date_range' | 'number_range';
  defaultValue?: GeneratedDashboardValue;
  options?: GeneratedDashboardFilterOption[];
};

export type GeneratedDashboardMetric = {
  key: string;
  label: string;
  aggregation?: 'sum' | 'avg' | 'count' | 'count_distinct' | 'min' | 'max' | 'none';
  format?: string;
};

export type GeneratedDashboardDimension = {
  key: string;
  label: string;
  type?: 'string' | 'number' | 'date' | 'boolean';
};

export type GeneratedDashboardChartSeries = {
  key: string;
  label: string;
  type?: 'bar' | 'line' | 'area' | 'pie' | 'donut' | 'scatter' | 'combo';
  color?: string;
  format?: string;
};

export type GeneratedDashboardChartAxis = {
  key: string;
  label: string;
  type: 'category' | 'number' | 'date';
  format?: string;
};

export type GeneratedDashboardTableColumn = {
  key: string;
  label: string;
  type?: 'string' | 'number' | 'date' | 'boolean';
  format?: string;
  sortable?: boolean;
};

export type GeneratedDashboardBlockBase = {
  id: string;
  kind: GeneratedDashboardArtifactKind;
  title?: string;
  description?: string;
  layout?: GeneratedDashboardBlockLayout;
  dataset?: GeneratedDashboardDatasetRef;
  exports?: GeneratedDashboardExportTarget[];
};

export type GeneratedDashboardContainerBlock = GeneratedDashboardBlockBase & {
  kind: 'dashboard';
  render?: {
    layout?: GeneratedDashboardLayout;
    blockIds: string[];
    filters?: GeneratedDashboardFilter[];
    narrative?: string;
  };
};

export type GeneratedDashboardChartBlock = GeneratedDashboardBlockBase & {
  kind: 'chart';
  render?: {
    chartType: 'bar' | 'line' | 'area' | 'pie' | 'donut' | 'scatter' | 'combo';
    xAxis: GeneratedDashboardChartAxis;
    yAxis?: GeneratedDashboardChartAxis;
    series: GeneratedDashboardChartSeries[];
    dimensions?: GeneratedDashboardDimension[];
    metrics?: GeneratedDashboardMetric[];
    filters?: GeneratedDashboardFilter[];
    data: Array<Record<string, GeneratedDashboardValue>>;
    emptyState?: string;
  };
};

export type GeneratedDashboardTableBlock = GeneratedDashboardBlockBase & {
  kind: 'table';
  render?: {
    columns: GeneratedDashboardTableColumn[];
    rows: Array<Record<string, GeneratedDashboardValue>>;
    defaultSort?: {
      column: string;
      direction: 'asc' | 'desc';
    };
    filters?: GeneratedDashboardFilter[];
    summary?: string;
    emptyState?: string;
  };
};

export type GeneratedDashboardKpiBlock = GeneratedDashboardBlockBase & {
  kind: 'kpi';
  render?: {
    metric: GeneratedDashboardMetric;
    value: GeneratedDashboardValue;
    previousValue?: GeneratedDashboardValue;
    trend?: {
      direction: 'up' | 'down' | 'flat';
      value?: number;
      label?: string;
    };
    comparisonLabel?: string;
    sparkline?: number[];
  };
};

export type GeneratedDashboardErrorBlock = GeneratedDashboardBlockBase & {
  kind: 'error';
  render?: {
    code: string;
    message: string;
    detail?: string;
    recoverable?: boolean;
    suggestions?: string[];
  };
};

export type GeneratedDashboardBlock =
  | GeneratedDashboardContainerBlock
  | GeneratedDashboardChartBlock
  | GeneratedDashboardTableBlock
  | GeneratedDashboardKpiBlock
  | GeneratedDashboardErrorBlock;

export type GeneratedDashboardToolResult = {
  kind: 'generated_dashboard_artifacts';
  version: '1';
  status: GeneratedDashboardArtifactStatus;
  message: string;
  title?: string;
  summary?: string;
  dataset?: GeneratedDashboardDatasetSummary;
  layout?: GeneratedDashboardLayout;
  exports?: GeneratedDashboardExportTarget[];
  blocks: GeneratedDashboardBlock[];
};

export type PlotChartType = 'bar' | 'line' | 'scatter' | 'pie' | 'donut' | 'histogram';

export type PlotDatasetSummary = {
  sourceType: 'message_text' | 'attachment' | 'conversation_context';
  attachmentId?: string;
  attachmentName?: string;
  rowCount?: number;
  columnCount?: number;
};

export type PlotImageToolResult = {
  kind: 'plot_image';
  version: '1';
  status: 'ready' | 'error';
  message: string;
  title?: string;
  artifactId?: string;
  image?: {
    mimeType: 'image/png';
    width: number;
    height: number;
    sizeBytes: number;
    endpoint: string;
  };
  plot?: {
    chartType: PlotChartType;
    x?: string;
    y?: string;
    series?: string[];
    rationale?: string;
  };
  dataset?: PlotDatasetSummary;
  error?: {
    code:
      | 'NO_DATA'
      | 'AMBIGUOUS_DATA'
      | 'UNSUPPORTED_DATA'
      | 'PLOT_FAILED'
      | 'AGENT_UNAVAILABLE'
      | 'VALIDATION_FAILED';
    cause: string;
    recoverable: boolean;
    clarificationPrompt?: string;
  };
};

export type PersistGeneratedDashboardArtifactsResponse = {
  payload: GeneratedDashboardToolResult;
  artifacts: Array<{
    id: string;
    format: GeneratedDashboardExportFormat;
    scope: 'block' | 'dashboard' | 'dataset';
    fileName: string;
    endpoint: string;
    expiresAt: string;
  }>;
  expiresAt: string | null;
};

export type MetabaseQueryToolResult = {
  kind: 'metabase_query_preview';
  status: 'ready' | 'setup_required';
  rows?: Array<Record<string, unknown>>;
  result?: Record<string, unknown>;
  message: string;
};

export type WebSource = {
  title: string;
  url: string;
  snippet?: string;
  source?: string;
  publishedAt?: string;
};

export type WebSearchToolResult = {
  success: boolean;
  message: string;
  query: string;
  provider: 'tavily';
  results: WebSource[];
};

export type WebExtractToolResult = {
  success: boolean;
  message: string;
  url: string;
  finalUrl?: string;
  title?: string;
  text?: string;
  excerpt?: string;
  contentType?: string;
  truncated: boolean;
  source?: WebSource;
};

export type WebSourcesToolResult = {
  message: string;
  sources: WebSource[];
};

export type ImageSearchHypothesis = {
  label: string;
  confidence: 'low' | 'medium' | 'high';
  rationale?: string;
};

export type ImageSearchToolResult = {
  success: boolean;
  message: string;
  target: {
    attachmentId: string;
    originalName: string;
    mimeType: string;
    messageId?: string;
  } | null;
  visualSummary?: string;
  hypotheses: ImageSearchHypothesis[];
  queries: string[];
  searches: Array<{
    query: string;
    results: WebSource[];
  }>;
  extracts: WebExtractToolResult[];
  sources: WebSource[];
  needsClarification?: boolean;
};

async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const token = localStorage.getItem('auth_token');
  
  const headers: HeadersInit = {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  if (options?.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...headers,
      ...options?.headers,
    },
  });

  const data = await res.json();

  if (!res.ok) {
    throw new Error(data.error ?? 'Erro desconhecido');
  }

  return data as T;
}

export async function getChats(): Promise<{ chats: Chat[] }> {
  return apiFetch<{ chats: Chat[] }>('/chats');
}

export async function createChat(
  title: string,
  options?: { projectId?: string | null }
): Promise<{ chat: Chat }> {
  return apiFetch<{ chat: Chat }>('/chats', {
    method: 'POST',
    body: JSON.stringify({ title, projectId: options?.projectId ?? null }),
  });
}

export async function updateChatTitle(chatId: string, title: string): Promise<{ success: boolean }> {
  return apiFetch<{ success: boolean }>(`/chats/${chatId}`, {
    method: 'PATCH',
    body: JSON.stringify({ title }),
  });
}

export async function moveChatToProject(chatId: string, projectId: string | null): Promise<{ success: boolean }> {
  return apiFetch<{ success: boolean }>(`/chats/${chatId}`, {
    method: 'PATCH',
    body: JSON.stringify({ projectId }),
  });
}

export async function suggestChatTitle(
  chatId: string,
  messages: ChatMessagePayload[],
): Promise<{ chat: Chat }> {
  return apiFetch<{ chat: Chat }>(`/chats/${chatId}/title/suggest`, {
    method: 'POST',
    body: JSON.stringify({ messages }),
  });
}

export async function deleteChat(chatId: string): Promise<{ success: boolean }> {
  return apiFetch<{ success: boolean }>(`/chats/${chatId}`, {
    method: 'DELETE',
  });
}

export async function getChatMessages(chatId: string): Promise<{ messages: Message[] }> {
  return apiFetch<{ messages: Message[] }>(`/chats/${chatId}/messages`);
}

export async function uploadAttachments(
  chatId: string,
  files: File[]
): Promise<{ attachments: ChatAttachment[]; failed: FailedAttachmentUpload[] }> {
  const formData = new FormData();
  for (const file of files) {
    formData.append('files', file);
  }

  return apiFetch<{ attachments: ChatAttachment[]; failed: FailedAttachmentUpload[] }>(
    `/chats/${chatId}/attachments`,
    {
      method: 'POST',
      body: formData,
    }
  );
}

export function getAttachmentDownloadUrl(chatId: string, attachmentId: string) {
  return `${API_BASE}/chats/${chatId}/attachments/${attachmentId}`;
}

export async function downloadAttachment(chatId: string, attachmentId: string): Promise<Blob> {
  const language = loadCachedSettings().language;
  const token = localStorage.getItem('auth_token');
  const response = await fetch(getAttachmentDownloadUrl(chatId, attachmentId), {
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || t(language, 'chat.downloadAttachmentFailed'));
  }

  return response.blob();
}

export async function persistGeneratedDashboardArtifacts(
  chatId: string,
  payload: GeneratedDashboardToolResult,
  options?: {
    messageId?: string;
    toolCallId?: string;
  }
): Promise<PersistGeneratedDashboardArtifactsResponse> {
  return apiFetch<PersistGeneratedDashboardArtifactsResponse>(
    `/chats/${chatId}/generated-dashboard-artifacts`,
    {
      method: 'POST',
      body: JSON.stringify({
        messageId: options?.messageId,
        toolCallId: options?.toolCallId,
        payload,
      }),
    }
  );
}

export function getGeneratedDashboardExportUrl(
  chatId: string,
  artifactId: string,
  format: GeneratedDashboardExportFormat,
  endpoint?: string
) {
  if (endpoint?.startsWith('http://') || endpoint?.startsWith('https://')) {
    return endpoint;
  }

  if (endpoint?.startsWith('/generate-dashboard-replay/')) {
    return endpoint;
  }

  return endpoint
    ? `${API_BASE}${endpoint}`
    : `${API_BASE}/chats/${chatId}/generated-dashboard-artifacts/${artifactId}/exports/${format}`;
}

export async function downloadGeneratedDashboardExport(
  chatId: string,
  artifactId: string,
  format: GeneratedDashboardExportFormat,
  endpoint?: string
): Promise<Blob> {
  const language = loadCachedSettings().language;
  const token = localStorage.getItem('auth_token');
  const response = await fetch(
    getGeneratedDashboardExportUrl(chatId, artifactId, format, endpoint),
    {
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    }
  );

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || t(language, 'chat.downloadAttachmentFailed'));
  }

  return response.blob();
}

export function getPlotArtifactImageUrl(
  chatId: string,
  artifactId: string,
  endpoint?: string
) {
  if (endpoint?.startsWith('http://') || endpoint?.startsWith('https://')) {
    return endpoint;
  }

  return endpoint
    ? `${API_BASE}${endpoint}`
    : `${API_BASE}/chats/${chatId}/plot-artifacts/${artifactId}/image`;
}

export function parsePlotImageToolResult(content: string): PlotImageToolResult | null {
  try {
    const value = JSON.parse(content) as Partial<PlotImageToolResult>;

    if (
      value.kind !== 'plot_image' ||
      value.version !== '1' ||
      (value.status !== 'ready' && value.status !== 'error') ||
      typeof value.message !== 'string'
    ) {
      return null;
    }

    if (value.status === 'ready') {
      if (
        typeof value.title !== 'string' ||
        typeof value.artifactId !== 'string' ||
        !value.image ||
        value.image.mimeType !== 'image/png' ||
        typeof value.image.width !== 'number' ||
        typeof value.image.height !== 'number' ||
        typeof value.image.sizeBytes !== 'number' ||
        typeof value.image.endpoint !== 'string' ||
        !value.plot ||
        !isPlotChartType(value.plot.chartType)
      ) {
        return null;
      }

      return {
        kind: value.kind,
        version: value.version,
        status: value.status,
        message: value.message,
        title: value.title,
        artifactId: value.artifactId,
        image: value.image,
        plot: {
          chartType: value.plot.chartType,
          x: typeof value.plot.x === 'string' ? value.plot.x : undefined,
          y: typeof value.plot.y === 'string' ? value.plot.y : undefined,
          series: Array.isArray(value.plot.series)
            ? value.plot.series.filter((item): item is string => typeof item === 'string')
            : undefined,
          rationale: typeof value.plot.rationale === 'string' ? value.plot.rationale : undefined,
        },
        dataset: parsePlotDatasetSummary(value.dataset),
      };
    }

    if (
      !value.error ||
      !isPlotErrorCode(value.error.code) ||
      typeof value.error.cause !== 'string' ||
      typeof value.error.recoverable !== 'boolean'
    ) {
      return null;
    }

    return {
      kind: value.kind,
      version: value.version,
      status: value.status,
      message: value.message,
      error: {
        code: value.error.code,
        cause: value.error.cause,
        recoverable: value.error.recoverable,
        clarificationPrompt:
          typeof value.error.clarificationPrompt === 'string'
            ? value.error.clarificationPrompt
            : undefined,
      },
    };
  } catch {
    return null;
  }
}

function isPlotChartType(value: unknown): value is PlotChartType {
  return (
    value === 'bar' ||
    value === 'line' ||
    value === 'scatter' ||
    value === 'pie' ||
    value === 'donut' ||
    value === 'histogram'
  );
}

function isPlotErrorCode(value: unknown): value is NonNullable<PlotImageToolResult['error']>['code'] {
  return (
    value === 'NO_DATA' ||
    value === 'AMBIGUOUS_DATA' ||
    value === 'UNSUPPORTED_DATA' ||
    value === 'PLOT_FAILED' ||
    value === 'AGENT_UNAVAILABLE' ||
    value === 'VALIDATION_FAILED'
  );
}

function parsePlotDatasetSummary(value: unknown): PlotDatasetSummary | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const dataset = value as Partial<PlotDatasetSummary>;

  if (
    dataset.sourceType !== 'message_text' &&
    dataset.sourceType !== 'attachment' &&
    dataset.sourceType !== 'conversation_context'
  ) {
    return undefined;
  }

  return {
    sourceType: dataset.sourceType,
    attachmentId:
      typeof dataset.attachmentId === 'string' ? dataset.attachmentId : undefined,
    attachmentName:
      typeof dataset.attachmentName === 'string' ? dataset.attachmentName : undefined,
    rowCount: typeof dataset.rowCount === 'number' ? dataset.rowCount : undefined,
    columnCount: typeof dataset.columnCount === 'number' ? dataset.columnCount : undefined,
  };
}

export async function saveMessage(
  chatId: string,
  role: 'user' | 'assistant',
  content: string,
  attachmentIds?: string[]
): Promise<{ message: Message }> {
  return apiFetch<{ message: Message }>(`/chats/${chatId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ role, content, attachmentIds }),
  });
}

export async function updateAssistantMessage(chatId: string, messageId: string, content: string): Promise<{ message: Message }> {
  return apiFetch<{ message: Message }>(`/chats/${chatId}/messages/${messageId}`, {
    method: 'PATCH',
    body: JSON.stringify({ content }),
  });
}

export async function updateUserMessage(
  chatId: string,
  messageId: string,
  content: string
): Promise<{ message: Message; deletedMessageIds: string[] }> {
  return apiFetch<{ message: Message; deletedMessageIds: string[] }>(
    `/chats/${chatId}/messages/${messageId}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ content, deleteAfter: true }),
    }
  );
}

type ChatRole = "system" | "user" | "assistant";

export interface ThinkingStep {
  toolCallId: string;
  toolName: string;
  status: 'running' | 'done' | 'error';
  startedAt: number;
  duration?: number;
}

export type ChatMessagePayload = {
  id?: string;
  role: ChatRole;
  content: string;
};

type StreamHandlers = {
  onChunk: (chunk: string) => void;
  onStatus?: (status: { type: string; label: string; toolName?: string }) => void;
  onToolResult?: (tool: { name: string; content: string }) => void;
  onThinkingStep?: (step: ThinkingStep) => void;
  onLifecycleStep?: (step: ThinkingStep) => void;
  onDone?: () => void | Promise<void>;
  onError?: (message: string) => void | Promise<void>;
  signal?: AbortSignal;
};

export async function streamAgUiChatReply(
  chatId: string,
  messages: ChatMessagePayload[],
  handlers: StreamHandlers,
  language: UserLanguage = 'pt-BR',
  aiProvider?: AiProvider,
  enableWebSearch?: boolean,
  planningContext?: string
) {
  const resolvedLanguage = language || loadCachedSettings().language;
  const token = localStorage.getItem('auth_token');

  const response = await fetch(`${API_BASE}/chats/${chatId}/ag-ui`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      threadId: chatId,
      aiProvider,
      messages,
      ...(enableWebSearch ? { enableWebSearch: true } : {}),
      ...(planningContext ? { planningContext } : {}),
    }),
    signal: handlers.signal,
  });

  if (!response.ok || !response.body) {
    const text = await response.text();
    throw new Error(text || t(resolvedLanguage, 'chat.startStreamingFailed'));
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  const toolCallNames = new Map<string, string>();
  const toolCallStartTimes = new Map<string, number>();
  const lifecycleStartTimes = new Map<string, number>();

  const finishToolStep = (toolCallId: string, status: 'done' | 'error') => {
    const startedAt = toolCallStartTimes.get(toolCallId);
    if (startedAt === undefined) return;
    toolCallStartTimes.delete(toolCallId);
    handlers.onThinkingStep?.({
      toolCallId,
      toolName: toolCallNames.get(toolCallId) ?? '',
      status,
      startedAt,
      duration: Date.now() - startedAt,
    });
  };
  let buffer = '';
  let completed = false;

  const processEvent = async (event: string) => {
    const rawData = event
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart())
      .join('\n')
      .trim();

    if (!rawData) return false;

    let parsed: {
      type?: unknown;
      delta?: unknown;
      message?: unknown;
      toolCallId?: unknown;
      toolCallName?: unknown;
      content?: unknown;
    };

    try {
      parsed = JSON.parse(rawData);
    } catch {
      return false;
    }

    const type = typeof parsed.type === 'string' ? parsed.type : '';

    if (type) {
      const toolName =
        typeof parsed.toolCallName === 'string'
          ? parsed.toolCallName
          : typeof parsed.toolCallId === 'string'
            ? toolCallNames.get(parsed.toolCallId)
            : undefined;

      handlers.onStatus?.({
        type,
        label: getStreamStatusLabel(type, toolName, language),
        toolName,
      });
    }

    if (parsed.type === 'RUN_STARTED') {
      const startedAt = Date.now();
      lifecycleStartTimes.set('lc-thinking', startedAt);
      handlers.onLifecycleStep?.({
        toolCallId: 'lc-thinking',
        toolName: '__thinking__',
        status: 'running',
        startedAt,
      });
    }

    if (parsed.type === 'TEXT_MESSAGE_START') {
      const thinkingStart = lifecycleStartTimes.get('lc-thinking') ?? Date.now();
      handlers.onLifecycleStep?.({
        toolCallId: 'lc-thinking',
        toolName: '__thinking__',
        status: 'done',
        startedAt: thinkingStart,
        duration: Date.now() - thinkingStart,
      });
      const writingStart = Date.now();
      lifecycleStartTimes.set('lc-writing', writingStart);
      handlers.onLifecycleStep?.({
        toolCallId: 'lc-writing',
        toolName: '__writing__',
        status: 'running',
        startedAt: writingStart,
      });
    }

    if (parsed.type === 'TEXT_MESSAGE_END') {
      const writingStart = lifecycleStartTimes.get('lc-writing') ?? Date.now();
      handlers.onLifecycleStep?.({
        toolCallId: 'lc-writing',
        toolName: '__writing__',
        status: 'done',
        startedAt: writingStart,
        duration: Date.now() - writingStart,
      });
    }

    if (parsed.type === 'TEXT_MESSAGE_CONTENT' && typeof parsed.delta === 'string') {
      handlers.onChunk(parsed.delta);
    }

    if (
      parsed.type === 'TOOL_CALL_START' &&
      typeof parsed.toolCallId === 'string' &&
      typeof parsed.toolCallName === 'string'
    ) {
      toolCallNames.set(parsed.toolCallId, parsed.toolCallName);
      const startedAt = Date.now();
      toolCallStartTimes.set(parsed.toolCallId, startedAt);
      handlers.onThinkingStep?.({
        toolCallId: parsed.toolCallId,
        toolName: parsed.toolCallName,
        status: 'running',
        startedAt,
      });
    }

    if (
      parsed.type === 'TOOL_CALL_RESULT' &&
      typeof parsed.toolCallId === 'string' &&
      typeof parsed.content === 'string'
    ) {
      // TOOL_CALL_END marca apenas o fim da emissão da chamada; a execução da
      // ferramenta só termina quando o resultado chega.
      finishToolStep(parsed.toolCallId, isFailedToolResult(parsed.content) ? 'error' : 'done');
      handlers.onToolResult?.({
        name: toolCallNames.get(parsed.toolCallId) ?? '',
        content: parsed.content,
      });
    }

    if (parsed.type === 'RUN_FINISHED' || parsed.type === 'RUN_ERROR') {
      const status = parsed.type === 'RUN_ERROR' ? 'error' : 'done';
      for (const toolCallId of [...toolCallStartTimes.keys()]) finishToolStep(toolCallId, status);
    }

    if (parsed.type === 'RUN_FINISHED') {
      completed = true;
      await handlers.onDone?.();
      return true;
    }

    if (parsed.type === 'RUN_ERROR') {
      completed = true;
      await handlers.onError?.(
        typeof parsed.message === 'string' ? parsed.message : 'Erro interno'
      );
      return true;
    }

    return false;
  };

  while (true) {
    const { value, done } = await reader.read();

    if (done) {
      buffer += decoder.decode();
      break;
    }

    buffer += decoder.decode(value, { stream: true });

    const parts = buffer.split('\n\n');
    buffer = parts.pop() || '';

    for (const part of parts) {
      if (await processEvent(part)) {
        return;
      }
    }
  }

  if (buffer.trim()) {
    await processEvent(buffer);
  }

  if (!completed) {
    await handlers.onDone?.();
  }
}

function getStreamStatusLabel(type: string, toolName: string | undefined, language: UserLanguage) {
  const localizedToolName = formatToolName(toolName, language);

  switch (type) {
    case 'RUN_STARTED':
      return t(language, 'stream.startingReply');
    case 'TEXT_MESSAGE_START':
      return t(language, 'stream.organizingContext');
    case 'TEXT_MESSAGE_CONTENT':
      return t(language, 'stream.writingReply');
    case 'TEXT_MESSAGE_END':
      return t(language, 'stream.finishingText');
    case 'TOOL_CALL_START':
      return t(language, 'stream.usingTool', { tool: localizedToolName });
    case 'TOOL_CALL_ARGS':
      return t(language, 'stream.preparingTool', { tool: localizedToolName });
    case 'TOOL_CALL_END':
      return t(language, 'stream.executingTool', { tool: localizedToolName });
    case 'TOOL_CALL_RESULT':
      return t(language, 'stream.toolResultReceived', { tool: localizedToolName });
    case 'RUN_FINISHED':
      return t(language, 'stream.finishing');
    case 'RUN_ERROR':
      return t(language, 'stream.flowError');
    default:
      return t(language, 'stream.processing');
  }
}

export interface MessageSearchResult {
  chat_id: string;
  chat_title: string;
  message_id: string;
  role: string;
  snippet: string;
  created_at: string;
}

function isFailedToolResult(content: string): boolean {
  try {
    const result = JSON.parse(content) as { success?: unknown; status?: unknown } | null;
    return result?.success === false || result?.status === 'error';
  } catch {
    return false;
  }
}

export async function searchMessages(q: string): Promise<MessageSearchResult[]> {
  const data = await apiFetch<{ results: MessageSearchResult[] }>(
    `/chats/search?q=${encodeURIComponent(q)}`
  );
  return data.results;
}

function formatToolName(toolName: string | undefined, language: UserLanguage) {
  const labels: Record<string, string> = {
    get_weather: t(language, 'tool.weather'),
    get_dashboard: t(language, 'tool.dashboard'),
    generate_dashboard: t(language, 'tool.dashboard'),
    preview_metabase_query: t(language, 'tool.metabaseQuery'),
    web_search: t(language, 'tool.webSearch'),
    web_extract: t(language, 'tool.webExtract'),
    image_search: t(language, 'tool.imageSearch'),
  };

  return toolName ? labels[toolName] ?? toolName.replace(/_/g, ' ') : t(language, 'tool.generic');
}
