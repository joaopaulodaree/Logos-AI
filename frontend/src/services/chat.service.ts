import { API_BASE } from '../config/api';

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
  provider: 'brave' | 'tavily';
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
  const token = localStorage.getItem('auth_token');
  const response = await fetch(getAttachmentDownloadUrl(chatId, attachmentId), {
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || 'Erro ao baixar anexo.');
  }

  return response.blob();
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

export type ChatMessagePayload = {
  id?: string;
  role: ChatRole;
  content: string;
};

type StreamHandlers = {
  onChunk: (chunk: string) => void;
  onStatus?: (status: { type: string; label: string; toolName?: string }) => void;
  onToolResult?: (tool: { name: string; content: string }) => void;
  onDone?: () => void | Promise<void>;
  onError?: (message: string) => void | Promise<void>;
  signal?: AbortSignal;
};

export async function streamAgUiChatReply(
  chatId: string,
  messages: ChatMessagePayload[],
  handlers: StreamHandlers
) {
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
      messages,
    }),
    signal: handlers.signal,
  });

  if (!response.ok || !response.body) {
    const text = await response.text();
    throw new Error(text || "Erro ao iniciar streaming AG-UI.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  const toolCallNames = new Map<string, string>();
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
        label: getStreamStatusLabel(type, toolName),
        toolName,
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
    }

    if (
      parsed.type === 'TOOL_CALL_RESULT' &&
      typeof parsed.toolCallId === 'string' &&
      typeof parsed.content === 'string'
    ) {
      handlers.onToolResult?.({
        name: toolCallNames.get(parsed.toolCallId) ?? '',
        content: parsed.content,
      });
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

function getStreamStatusLabel(type: string, toolName?: string) {
  switch (type) {
    case 'RUN_STARTED':
      return 'Iniciando resposta';
    case 'TEXT_MESSAGE_START':
      return 'Organizando contexto';
    case 'TEXT_MESSAGE_CONTENT':
      return 'Escrevendo resposta';
    case 'TEXT_MESSAGE_END':
      return 'Concluindo texto';
    case 'TOOL_CALL_START':
      return `Usando ${formatToolName(toolName)}`;
    case 'TOOL_CALL_ARGS':
      return `Preparando ${formatToolName(toolName)}`;
    case 'TOOL_CALL_END':
      return `Executando ${formatToolName(toolName)}`;
    case 'TOOL_CALL_RESULT':
      return `Resultado recebido de ${formatToolName(toolName)}`;
    case 'RUN_FINISHED':
      return 'Finalizando';
    case 'RUN_ERROR':
      return 'Erro no fluxo';
    default:
      return 'Processando';
  }
}

function formatToolName(toolName?: string) {
  const labels: Record<string, string> = {
    get_weather: 'clima',
    get_dashboard: 'dashboard',
    preview_metabase_query: 'consulta Metabase',
    web_search: 'busca web',
    web_extract: 'leitura de pagina',
    image_search: 'busca por imagem',
  };

  return toolName ? labels[toolName] ?? toolName.replace(/_/g, ' ') : 'ferramenta';
}
