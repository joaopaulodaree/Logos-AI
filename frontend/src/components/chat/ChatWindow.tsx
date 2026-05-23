import { useState, useEffect, useRef } from 'react';
import { Loader2 } from 'lucide-react';
import { ChatMessage } from './ChatMessage.tsx';
import { ChatInput, type PendingAttachment } from './ChatInput.tsx';
import { ProjectSourcesPanel } from './ProjectSourcesPanel.tsx';
import { useChat } from '../../contexts/ChatContext';
import { useAuth } from '../../contexts/AuthContext';
import { t } from '../../i18n';
import { getAiProviders, patchSettings } from '../../services/settings.service';
import {
  parsePlotImageToolResult,
  persistGeneratedDashboardArtifacts,
  getChatMessages,
  classifyIntent,
  type ImageSearchToolResult,
  saveMessage,
  suggestChatTitle,
  streamAgUiChatReply,
  updateAssistantMessage,
  updateUserMessage,
  uploadAttachments,
  type ChatAttachment,
  type DashboardToolResult,
  type GeneratedDashboardToolResult,
  type MetabaseQueryToolResult,
  type Message,
  type PlotImageToolResult,
  type PlanningProposal,
  type PlanningStep,
  type ThinkingStep,
  type WebExtractToolResult,
  type WebSearchToolResult,
  type WebSource,
  type WebSourcesToolResult,
  type WeatherToolResult,
} from '../../services/chat.service';
import type { AiProvider } from '../../types/settings';
import { usePromptTemplates } from '../../hooks/usePromptTemplates';
import './ChatWindow.css';

type WeatherCardsByMessageId = Record<string, WeatherToolResult | undefined>;
type DashboardCardsByMessageId = Record<string, DashboardToolResult | undefined>;
type GeneratedDashboardCardsByMessageId = Record<string, GeneratedDashboardToolResult | undefined>;
type PlotImageCardsByMessageId = Record<string, PlotImageToolResult | undefined>;
type QueryCardsByMessageId = Record<string, MetabaseQueryToolResult | undefined>;
type WebSourcesCardsByMessageId = Record<string, WebSourcesToolResult | undefined>;
type ThinkingStepsByMessageId = Record<string, ThinkingStep[] | undefined>;

function parseWeatherToolResult(content: string): WeatherToolResult | null {
  try {
    const value = JSON.parse(content) as Partial<WeatherToolResult>;

    if (
      typeof value.location === 'string' &&
      typeof value.conditions === 'string' &&
      typeof value.temperature === 'number' &&
      typeof value.feelsLike === 'number' &&
      typeof value.humidity === 'number' &&
      typeof value.windSpeed === 'number' &&
      typeof value.windGust === 'number'
    ) {
      return {
        location: value.location,
        conditions: value.conditions,
        temperature: value.temperature,
        feelsLike: value.feelsLike,
        humidity: value.humidity,
        windSpeed: value.windSpeed,
        windGust: value.windGust,
      };
    }
  } catch {
    return null;
  }

  return null;
}

function parseDashboardToolResult(content: string): DashboardToolResult | null {
  try {
    const value = JSON.parse(content) as Partial<DashboardToolResult>;

    if (
      value.kind === 'metabase_dashboard' &&
      (value.status === 'ready' || value.status === 'setup_required') &&
      typeof value.dashboardId === 'number' &&
      typeof value.title === 'string' &&
      typeof value.height === 'number' &&
      typeof value.message === 'string'
    ) {
      return {
        kind: value.kind,
        status: value.status,
        dashboardId: value.dashboardId,
        title: value.title,
        description: typeof value.description === 'string' ? value.description : undefined,
        url: typeof value.url === 'string' ? value.url : undefined,
        height: value.height,
        message: value.message,
      };
    }
  } catch {
    return null;
  }

  return null;
}

function parseMetabaseQueryToolResult(content: string): MetabaseQueryToolResult | null {
  try {
    const value = JSON.parse(content) as Partial<MetabaseQueryToolResult>;

    if (
      value.kind === 'metabase_query_preview' &&
      (value.status === 'ready' || value.status === 'setup_required') &&
      typeof value.message === 'string'
    ) {
      return {
        kind: value.kind,
        status: value.status,
        rows: Array.isArray(value.rows) ? value.rows : undefined,
        result:
          value.result && typeof value.result === 'object' && !Array.isArray(value.result)
            ? value.result
            : undefined,
        message: value.message,
      };
    }
  } catch {
    return null;
  }

  return null;
}

function parseWebSource(value: unknown): WebSource | null {
  if (!value || typeof value !== 'object') return null;

  const source = value as Partial<WebSource>;

  if (typeof source.title !== 'string' || typeof source.url !== 'string') {
    return null;
  }

  return {
    title: source.title,
    url: source.url,
    snippet: typeof source.snippet === 'string' ? source.snippet : undefined,
    source: typeof source.source === 'string' ? source.source : undefined,
    publishedAt: typeof source.publishedAt === 'string' ? source.publishedAt : undefined,
  };
}

function parseWebSearchToolResult(content: string): WebSearchToolResult | null {
  try {
    const value = JSON.parse(content) as Partial<WebSearchToolResult>;

    if (
      typeof value.success === 'boolean' &&
      typeof value.message === 'string' &&
      typeof value.query === 'string' &&
      value.provider === 'tavily' &&
      Array.isArray(value.results)
    ) {
      return {
        success: value.success,
        message: value.message,
        query: value.query,
        provider: value.provider,
        results: value.results
          .map(parseWebSource)
          .filter((source): source is WebSource => Boolean(source)),
      };
    }
  } catch {
    return null;
  }

  return null;
}

function parseWebExtractToolResult(content: string): WebExtractToolResult | null {
  try {
    const value = JSON.parse(content) as Partial<WebExtractToolResult>;

    if (
      typeof value.success === 'boolean' &&
      typeof value.message === 'string' &&
      typeof value.url === 'string' &&
      typeof value.truncated === 'boolean'
    ) {
      return {
        success: value.success,
        message: value.message,
        url: value.url,
        finalUrl: typeof value.finalUrl === 'string' ? value.finalUrl : undefined,
        title: typeof value.title === 'string' ? value.title : undefined,
        text: typeof value.text === 'string' ? value.text : undefined,
        excerpt: typeof value.excerpt === 'string' ? value.excerpt : undefined,
        contentType: typeof value.contentType === 'string' ? value.contentType : undefined,
        truncated: value.truncated,
        source: parseWebSource(value.source) ?? undefined,
      };
    }
  } catch {
    return null;
  }

  return null;
}

function parseGeneratedDashboardToolResult(content: string): GeneratedDashboardToolResult | null {
  try {
    const value = JSON.parse(content) as Partial<GeneratedDashboardToolResult>;

    if (
      value.kind === 'generated_dashboard_artifacts' &&
      value.version === '1' &&
      (value.status === 'ready' || value.status === 'partial' || value.status === 'error') &&
      typeof value.message === 'string' &&
      Array.isArray(value.blocks)
    ) {
      return {
        kind: value.kind,
        version: value.version,
        status: value.status,
        message: value.message,
        title: typeof value.title === 'string' ? value.title : undefined,
        summary: typeof value.summary === 'string' ? value.summary : undefined,
        dataset:
          value.dataset && typeof value.dataset === 'object' ? value.dataset : undefined,
        layout:
          value.layout && typeof value.layout === 'object' ? value.layout : undefined,
        exports: Array.isArray(value.exports) ? value.exports : undefined,
        blocks: value.blocks.filter(
          (block): block is GeneratedDashboardToolResult['blocks'][number] =>
            Boolean(
              block &&
                typeof block === 'object' &&
                typeof block.id === 'string' &&
                typeof block.kind === 'string'
            )
        ),
      };
    }
  } catch {
    return null;
  }

  return null;
}

function parseImageSearchToolResult(content: string): ImageSearchToolResult | null {
  try {
    const value = JSON.parse(content) as Partial<ImageSearchToolResult>;

    if (
      typeof value.success === 'boolean' &&
      typeof value.message === 'string' &&
      Array.isArray(value.hypotheses) &&
      Array.isArray(value.queries) &&
      Array.isArray(value.searches) &&
      Array.isArray(value.extracts) &&
      Array.isArray(value.sources)
    ) {
      return {
        success: value.success,
        message: value.message,
        target:
          value.target &&
          typeof value.target === 'object' &&
          typeof value.target.attachmentId === 'string' &&
          typeof value.target.originalName === 'string' &&
          typeof value.target.mimeType === 'string'
            ? {
                attachmentId: value.target.attachmentId,
                originalName: value.target.originalName,
                mimeType: value.target.mimeType,
                messageId:
                  typeof value.target.messageId === 'string'
                    ? value.target.messageId
                    : undefined,
              }
            : null,
        visualSummary:
          typeof value.visualSummary === 'string' ? value.visualSummary : undefined,
        hypotheses: value.hypotheses.filter(
          (
            hypothesis
          ): hypothesis is ImageSearchToolResult['hypotheses'][number] =>
            Boolean(
              hypothesis &&
                typeof hypothesis === 'object' &&
                typeof hypothesis.label === 'string' &&
                (hypothesis.confidence === 'low' ||
                  hypothesis.confidence === 'medium' ||
                  hypothesis.confidence === 'high')
            )
        ),
        queries: value.queries.filter((query): query is string => typeof query === 'string'),
        searches: value.searches
          .filter(
            (
              search
            ): search is ImageSearchToolResult['searches'][number] =>
              Boolean(
                search &&
                  typeof search === 'object' &&
                  typeof search.query === 'string' &&
                  Array.isArray(search.results)
              )
          )
          .map((search) => ({
            query: search.query,
            results: search.results
              .map(parseWebSource)
              .filter((source): source is WebSource => Boolean(source)),
          })),
        extracts: value.extracts
          .map((extract) => parseWebExtractToolResult(JSON.stringify(extract)))
          .filter((extract): extract is WebExtractToolResult => Boolean(extract)),
        sources: value.sources
          .map(parseWebSource)
          .filter((source): source is WebSource => Boolean(source)),
        needsClarification:
          typeof value.needsClarification === 'boolean'
            ? value.needsClarification
            : undefined,
      };
    }
  } catch {
    return null;
  }

  return null;
}

function mergeWebSources(
  current: WebSourcesToolResult | undefined,
  next: WebSourcesToolResult
): WebSourcesToolResult {
  const seen = new Set<string>();
  const sources = [...(current?.sources ?? []), ...next.sources].filter((source) => {
    if (seen.has(source.url)) return false;
    seen.add(source.url);
    return true;
  });

  return {
    message: next.message || current?.message || '',
    sources,
  };
}

function mergeImageSearchSources(
  current: WebSourcesToolResult | undefined,
  result: ImageSearchToolResult
) {
  if (result.sources.length === 0) return current;

  return mergeWebSources(current, {
    message: result.message || '',
    sources: result.sources,
  });
}

const TOOL_RESULT_MARKER_PREFIX = '<!--LOGOS_TOOL_RESULT:';
const TOOL_RESULT_MARKER_SUFFIX = '-->';

function encodeBase64Url(text: string) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function decodeBase64Url(token: string) {
  const normalized = token.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function encodePersistedToolResult(content: string) {
  return `${TOOL_RESULT_MARKER_PREFIX}${encodeBase64Url(content)}${TOOL_RESULT_MARKER_SUFFIX}`;
}

function extractPersistedToolResults(rawContent: string) {
  const toolResults: Array<{
    name: string;
    content: string;
  }> = [];

  const markerRegex = /<!--LOGOS_TOOL_RESULT:([A-Za-z0-9_-]+)-->/g;
  let match: RegExpExecArray | null;

  while ((match = markerRegex.exec(rawContent))) {
    try {
      const decoded = decodeBase64Url(match[1]);
      const parsed = JSON.parse(decoded) as { name?: unknown; content?: unknown };

      if (typeof parsed.name === 'string' && typeof parsed.content === 'string') {
        toolResults.push({ name: parsed.name, content: parsed.content });
      }
    } catch {
      continue;
    }
  }

  const content = rawContent
    .replace(markerRegex, '')
    .replace(/\s+$/, '');

  return { content, toolResults };
}

function attachPersistedToolResults(
  content: string,
  toolResults: Array<{ name: string; content: string }>
) {
  if (toolResults.length === 0) return content;
  const markers = toolResults.map((tool) =>
    encodePersistedToolResult(JSON.stringify(tool))
  );
  return `${content}${content ? '\n\n' : ''}${markers.join('\n')}`;
}

function collectRenderableToolResults(
  toolResults: Array<{ name: string; content: string }>
) {
  const weather = toolResults.find((tool) => tool.name === 'get_weather');
  const dashboard = toolResults.find((tool) => tool.name === 'get_dashboard');
  const generatedDashboard = toolResults.find((tool) => tool.name === 'generate_dashboard');
  const plotImage = toolResults.find((tool) => tool.name === 'generate_plot');
  const query = toolResults.find((tool) => tool.name === 'preview_metabase_query');
  const webSources = toolResults.reduce<WebSourcesToolResult | undefined>((current, tool) => {
    if (tool.name === 'web_search') {
      const search = parseWebSearchToolResult(tool.content);
      if (!search || !search.success || search.results.length === 0) return current;

      return mergeWebSources(current, {
        message: search.message,
        sources: search.results,
      });
    }

    if (tool.name === 'web_extract') {
      const extract = parseWebExtractToolResult(tool.content);
      if (!extract || !extract.success || !extract.source) return current;

      return mergeWebSources(current, {
        message: extract.message,
        sources: [extract.source],
      });
    }

    if (tool.name === 'image_search') {
      const imageSearch = parseImageSearchToolResult(tool.content);
      if (!imageSearch || !imageSearch.success) return current;

      return mergeImageSearchSources(current, imageSearch);
    }

    return current;
  }, undefined);

  return {
    weather: weather ? parseWeatherToolResult(weather.content) ?? undefined : undefined,
    dashboard: dashboard ? parseDashboardToolResult(dashboard.content) ?? undefined : undefined,
    generatedDashboard: generatedDashboard
      ? parseGeneratedDashboardToolResult(generatedDashboard.content) ?? undefined
      : undefined,
    plotImage: plotImage ? parsePlotImageToolResult(plotImage.content) ?? undefined : undefined,
    query: query ? parseMetabaseQueryToolResult(query.content) ?? undefined : undefined,
    webSources,
  };
}

function sanitizeMessages(messages: Message[]) {
  return messages.map((message) => {
    if (message.role !== 'assistant') return message;

    const { content } = extractPersistedToolResults(message.content);
    return { ...message, content };
  });
}

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === 'AbortError';
}

function formatProviderLabel(provider: AiProvider) {
  if (provider === 'groq') return 'Groq';
  if (provider === 'openrouter') return 'OpenRouter';
  return 'Ollama';
}

function messageToPayload(message: Message) {
  return {
    id: message.id,
    role: message.role,
    content: message.content,
  };
}

function pendingAttachmentToChatAttachment(
  attachment: PendingAttachment,
  status: ChatAttachment['status'] = attachment.status === 'error' ? 'error' : 'ready',
  error = attachment.error
): ChatAttachment {
  return {
    id: attachment.localId,
    originalName: attachment.file.name,
    mimeType: attachment.file.type || 'application/octet-stream',
    extension: attachment.file.name.includes('.')
      ? attachment.file.name.slice(attachment.file.name.lastIndexOf('.')).toLowerCase()
      : '',
    sizeBytes: attachment.file.size,
    status,
    processingError: error,
    createdAt: new Date().toISOString(),
  };
}

export function ChatWindow() {
  const { templates } = usePromptTemplates();
  const { settings, setSettings } = useAuth();
  const language = settings.language;
  const {
    chats,
    currentChatId,
    currentProject,
    currentWorkspaceTab,
    createNewChat,
    setWorkspaceTab,
    syncChat,
  } = useChat();

  const [messages, setMessages] = useState<Message[]>([]);
  const [weatherCards, setWeatherCards] = useState<WeatherCardsByMessageId>({});
  const [dashboardCards, setDashboardCards] = useState<DashboardCardsByMessageId>({});
  const [generatedDashboardCards, setGeneratedDashboardCards] =
    useState<GeneratedDashboardCardsByMessageId>({});
  const [plotImageCards, setPlotImageCards] = useState<PlotImageCardsByMessageId>({});
  const [queryCards, setQueryCards] = useState<QueryCardsByMessageId>({});
  const [webSourcesCards, setWebSourcesCards] = useState<WebSourcesCardsByMessageId>({});
  const [thinkingSteps, setThinkingSteps] = useState<ThinkingStepsByMessageId>({});
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [isTyping, setIsTyping] = useState(false);
  const [activityStatus, setActivityStatus] = useState<string | null>(null);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [regeneratingMessageId, setRegeneratingMessageId] = useState<string | null>(null);
  const [providerOptions, setProviderOptions] = useState<AiProvider[]>(['groq', 'openrouter', 'ollama']);
  const [selectedProvider, setSelectedProvider] = useState<AiProvider>(settings.aiProvider);
  const [pendingPlanState, setPendingPlanState] = useState<{
    proposal: PlanningProposal;
    messageId: string;
    chatId: string;
    payload: Array<{ id: string; role: string; content: string }>;
  } | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const activeSendChatIdRef = useRef<string | null>(null);
  const activeStreamControllerRef = useRef<AbortController | null>(null);
  const hasActiveLocalDraftRef = useRef(false);

  const canSuggestTitle = (chatId: string | null) => {
    if (!chatId) return false;
    const chat = chats.find(item => item.id === chatId);
    const localizedNewChat = t(language, 'sidebar.newChat');
    return !chat || chat.title === 'Novo chat' || chat.title === 'New chat' || chat.title === localizedNewChat;
  };

  useEffect(() => {
    setSelectedProvider(settings.aiProvider);
  }, [settings.aiProvider]);

  useEffect(() => {
    let active = true;
    void getAiProviders()
      .then((response) => {
        if (!active) return;
        setProviderOptions(response.providers.length > 0 ? response.providers : ['ollama']);
      })
      .catch(() => {
        if (!active) return;
        setProviderOptions(['groq', 'openrouter', 'ollama']);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleProviderChange = (provider: AiProvider) => {
    setSelectedProvider(provider);
    void patchSettings({ aiProvider: provider })
      .then((response) => setSettings(response.settings))
      .catch((error) => {
        console.error('Failed to save AI provider preference', error);
      });
  };

  useEffect(() => {
    let isCurrent = true;

    async function loadMessages() {
      if (!currentChatId) {
        activeStreamControllerRef.current?.abort();
        setMessages([]);
        setActivityStatus(null);
        setIsLoadingMessages(false);
        return;
      }

      if (activeSendChatIdRef.current && activeSendChatIdRef.current !== currentChatId) {
        activeStreamControllerRef.current?.abort();
      }

      if (activeSendChatIdRef.current === currentChatId && hasActiveLocalDraftRef.current) {
        setIsLoadingMessages(false);
        return;
      }

      try {
        setIsLoadingMessages(true);
        const res = await getChatMessages(currentChatId);
        if (isCurrent && !hasActiveLocalDraftRef.current) {
          const nextWeatherCards: WeatherCardsByMessageId = {};
          const nextDashboardCards: DashboardCardsByMessageId = {};
          const nextGeneratedDashboardCards: GeneratedDashboardCardsByMessageId = {};
          const nextPlotImageCards: PlotImageCardsByMessageId = {};
          const nextQueryCards: QueryCardsByMessageId = {};
          const nextWebSourcesCards: WebSourcesCardsByMessageId = {};

          for (const message of res.messages) {
            if (message.role !== 'assistant') continue;

            const { toolResults } = extractPersistedToolResults(message.content);
            const { weather, dashboard, generatedDashboard, plotImage, query, webSources } =
              collectRenderableToolResults(toolResults);

            if (weather) nextWeatherCards[message.id] = weather;
            if (dashboard) nextDashboardCards[message.id] = dashboard;
            if (generatedDashboard) nextGeneratedDashboardCards[message.id] = generatedDashboard;
            if (plotImage) nextPlotImageCards[message.id] = plotImage;
            if (query) nextQueryCards[message.id] = query;
            if (webSources) nextWebSourcesCards[message.id] = webSources;
          }

          setMessages(sanitizeMessages(res.messages));
          setWeatherCards(nextWeatherCards);
          setDashboardCards(nextDashboardCards);
          setGeneratedDashboardCards(nextGeneratedDashboardCards);
          setPlotImageCards(nextPlotImageCards);
          setQueryCards(nextQueryCards);
          setWebSourcesCards(nextWebSourcesCards);
        }
      } catch (err) {
        if (isCurrent) {
          console.error('Failed to load messages', err);
        }
      } finally {
        if (isCurrent) {
          setIsLoadingMessages(false);
        }
      }
    }

    loadMessages();

    return () => {
      isCurrent = false;
    };
  }, [currentChatId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  const runAssistantStream = async ({
    chatId,
    payload,
    tempAssistantId,
    planningContext,
    streamController,
  }: {
    chatId: string;
    payload: Array<{ id: string; role: string; content: string }>;
    tempAssistantId: string;
    planningContext?: string;
    streamController: AbortController;
  }) => {
    let finalAssistantText = '';
    let weatherForAssistant: WeatherToolResult | undefined;
    let dashboardForAssistant: DashboardToolResult | undefined;
    let generatedDashboardForAssistant: GeneratedDashboardToolResult | undefined;
    let plotImageForAssistant: PlotImageToolResult | undefined;
    let queryForAssistant: MetabaseQueryToolResult | undefined;
    let webSourcesForAssistant: WebSourcesToolResult | undefined;
    const persistedToolResults: Array<{ name: string; content: string }> = [];
    const pendingGeneratedDashboardPersistences: Promise<void>[] = [];
    const liveThinkingSteps = new Map<string, ThinkingStep>();
    let planningHalted = false;

    setStreamingMessageId(tempAssistantId);

    try {
      await streamAgUiChatReply(chatId, payload, {
        signal: streamController.signal,
        onStatus: status => {
          if (planningHalted) return;
          setActivityStatus(status.label);
        },
        onThinkingStep: step => {
          liveThinkingSteps.set(step.toolCallId, step);
          setThinkingSteps(prev => ({
            ...prev,
            [tempAssistantId]: Array.from(liveThinkingSteps.values()),
          }));
        },
        onLifecycleStep: step => {
          liveThinkingSteps.set(step.toolCallId, step);
          setThinkingSteps(prev => ({
            ...prev,
            [tempAssistantId]: Array.from(liveThinkingSteps.values()),
          }));
        },
        onChunk: chunk => {
          if (planningHalted) return;
          finalAssistantText += chunk;
          setMessages(prev =>
            prev.map(m =>
              m.id === tempAssistantId ? { ...m, content: finalAssistantText } : m
            )
          );
        },
        onToolResult: tool => {
          if (tool.name === 'get_weather') {
            const weather = parseWeatherToolResult(tool.content);
            if (!weather) return;
            weatherForAssistant = weather;
            persistedToolResults.push({ name: tool.name, content: tool.content });
            setWeatherCards(prev => ({ ...prev, [tempAssistantId]: weather }));
            return;
          }
          if (tool.name === 'get_dashboard') {
            const dashboard = parseDashboardToolResult(tool.content);
            if (!dashboard) return;
            dashboardForAssistant = dashboard;
            persistedToolResults.push({ name: tool.name, content: tool.content });
            setDashboardCards(prev => ({ ...prev, [tempAssistantId]: dashboard }));
            return;
          }
          if (tool.name === 'preview_metabase_query') {
            const query = parseMetabaseQueryToolResult(tool.content);
            if (!query) return;
            queryForAssistant = query;
            persistedToolResults.push({ name: tool.name, content: tool.content });
            setQueryCards(prev => ({ ...prev, [tempAssistantId]: query }));
            return;
          }
          if (tool.name === 'web_search') {
            const search = parseWebSearchToolResult(tool.content);
            if (!search || !search.success || search.results.length === 0) return;
            webSourcesForAssistant = mergeWebSources(webSourcesForAssistant, {
              message: search.message,
              sources: search.results,
            });
            persistedToolResults.push({ name: tool.name, content: tool.content });
            setWebSourcesCards(prev => ({ ...prev, [tempAssistantId]: webSourcesForAssistant }));
            return;
          }
          if (tool.name === 'web_extract') {
            const extract = parseWebExtractToolResult(tool.content);
            if (!extract || !extract.success || !extract.source) return;
            webSourcesForAssistant = mergeWebSources(webSourcesForAssistant, {
              message: extract.message,
              sources: [extract.source],
            });
            persistedToolResults.push({ name: tool.name, content: tool.content });
            setWebSourcesCards(prev => ({ ...prev, [tempAssistantId]: webSourcesForAssistant }));
            return;
          }
          if (tool.name === 'generate_dashboard') {
            const generatedDashboard = parseGeneratedDashboardToolResult(tool.content);
            if (!generatedDashboard) return;
            generatedDashboardForAssistant = generatedDashboard;
            const persistedToolResult = { name: tool.name, content: tool.content };
            persistedToolResults.push(persistedToolResult);
            setGeneratedDashboardCards(prev => ({ ...prev, [tempAssistantId]: generatedDashboard }));
            pendingGeneratedDashboardPersistences.push(
              persistGeneratedDashboardArtifacts(chatId, generatedDashboard)
                .then(({ payload: persistedPayload }) => {
                  generatedDashboardForAssistant = persistedPayload;
                  persistedToolResult.content = JSON.stringify(persistedPayload);
                  setGeneratedDashboardCards(prev => ({ ...prev, [tempAssistantId]: persistedPayload }));
                })
                .catch(err => {
                  console.error('Failed to persist generated dashboard artifacts', err);
                })
            );
            return;
          }
          if (tool.name === 'generate_plot') {
            const plotImage = parsePlotImageToolResult(tool.content);
            if (!plotImage) return;
            plotImageForAssistant = plotImage;
            persistedToolResults.push({ name: tool.name, content: tool.content });
            setPlotImageCards(prev => ({ ...prev, [tempAssistantId]: plotImage }));
            return;
          }
          if (tool.name === 'image_search') {
            const imageSearch = parseImageSearchToolResult(tool.content);
            if (!imageSearch || !imageSearch.success) return;
            persistedToolResults.push({ name: tool.name, content: tool.content });
            webSourcesForAssistant = mergeImageSearchSources(webSourcesForAssistant, imageSearch);
            if (!webSourcesForAssistant) return;
            setWebSourcesCards(prev => ({ ...prev, [tempAssistantId]: webSourcesForAssistant }));
          }
          if (tool.name === 'create_plan') {
            try {
              const result = JSON.parse(tool.content) as { success: boolean; steps?: Array<{ id: string; title: string; description: string }> };
              if (result.success && result.steps && result.steps.length > 0) {
                const proposal = {
                  isPlanning: true as const,
                  steps: result.steps.map(s => ({ ...s, enabled: true })),
                };
                planningHalted = true;
                finalAssistantText = '';
                persistedToolResults.length = 0;
                persistedToolResults.push({ name: tool.name, content: tool.content });
                setMessages(prev =>
                  prev.map(m => (m.id === tempAssistantId ? { ...m, content: '' } : m))
                );
                setPendingPlanState({ proposal, messageId: tempAssistantId, chatId, payload });
                // Clear typing indicators immediately — don't wait for onDone
                setStreamingMessageId(null);
                setIsTyping(false);
                setActivityStatus(null);
              }
            } catch {
              // malformed tool result — ignore
            }
          }
        },
        onDone: async () => {
          try {
            // Skip save and message update — card is already shown and typing cleared via onToolResult
            if (planningHalted) return;
            await Promise.all(pendingGeneratedDashboardPersistences);
            const persistedAssistantText = attachPersistedToolResults(
              finalAssistantText,
              persistedToolResults
            );
            const assistantContent = persistedAssistantText || finalAssistantText;
            const { message: savedAssistant } = await saveMessage(
              chatId,
              'assistant',
              assistantContent
            );
            const { content: cleanedAssistantText } = extractPersistedToolResults(
              savedAssistant.content
            );
            setMessages(prev =>
              prev.map(m =>
                m.id === tempAssistantId
                  ? { ...savedAssistant, content: cleanedAssistantText }
                  : m
              )
            );
            setPendingPlanState(prev =>
              prev?.messageId === tempAssistantId ? { ...prev, messageId: savedAssistant.id } : prev
            );
            if (weatherForAssistant) {
              setWeatherCards(prev => {
                const next = { ...prev };
                delete next[tempAssistantId];
                next[savedAssistant.id] = weatherForAssistant;
                return next;
              });
            }
            if (dashboardForAssistant) {
              setDashboardCards(prev => {
                const next = { ...prev };
                delete next[tempAssistantId];
                next[savedAssistant.id] = dashboardForAssistant;
                return next;
              });
            }
            if (generatedDashboardForAssistant) {
              setGeneratedDashboardCards(prev => {
                const next = { ...prev };
                delete next[tempAssistantId];
                next[savedAssistant.id] = generatedDashboardForAssistant;
                return next;
              });
            }
            if (plotImageForAssistant) {
              setPlotImageCards(prev => {
                const next = { ...prev };
                delete next[tempAssistantId];
                next[savedAssistant.id] = plotImageForAssistant;
                return next;
              });
            }
            if (queryForAssistant) {
              setQueryCards(prev => {
                const next = { ...prev };
                delete next[tempAssistantId];
                next[savedAssistant.id] = queryForAssistant;
                return next;
              });
            }
            if (webSourcesForAssistant) {
              setWebSourcesCards(prev => {
                const next = { ...prev };
                delete next[tempAssistantId];
                next[savedAssistant.id] = webSourcesForAssistant;
                return next;
              });
            }
            setThinkingSteps(prev => {
              const steps = prev[tempAssistantId];
              if (!steps) return prev;
              const next = { ...prev };
              delete next[tempAssistantId];
              next[savedAssistant.id] = steps;
              return next;
            });
          } catch (err) {
            console.error('Erro ao salvar resposta do bot', err);
          } finally {
            activeSendChatIdRef.current = null;
            hasActiveLocalDraftRef.current = false;
            if (activeStreamControllerRef.current === streamController) {
              activeStreamControllerRef.current = null;
            }
            setStreamingMessageId(null);
            setIsTyping(false);
            setActivityStatus(null);
          }
        },
        onError: message => {
          setMessages(prev =>
            prev.map(m =>
              m.id === tempAssistantId
                ? { ...m, content: t(language, 'chat.errorPrefix', { message }) }
                : m
            )
          );
          activeSendChatIdRef.current = null;
          hasActiveLocalDraftRef.current = false;
          if (activeStreamControllerRef.current === streamController) {
            activeStreamControllerRef.current = null;
          }
          setStreamingMessageId(null);
          setIsTyping(false);
          setActivityStatus(null);
        },
      }, language, selectedProvider, true, planningContext);
    } catch (err) {
      if (isAbortError(err)) {
        setMessages(prev =>
          prev.map(m =>
            m.id === tempAssistantId && m.content.trim().length === 0
              ? { ...m, content: t(language, 'chat.responseInterrupted') }
              : m
          )
        );
      } else {
        console.error('Failed during assistant stream', err);
        setMessages(prev =>
          prev.map(m =>
            m.id === tempAssistantId
              ? { ...m, content: t(language, 'chat.errorPrefix', { message: String(err) }) }
              : m
          )
        );
      }
      activeSendChatIdRef.current = null;
      hasActiveLocalDraftRef.current = false;
      if (activeStreamControllerRef.current === streamController) {
        activeStreamControllerRef.current = null;
      }
      setStreamingMessageId(null);
      setIsTyping(false);
      setActivityStatus(null);
    }
  };

  const handleSendMessage = async (content: string, pendingAttachments: PendingAttachment[] = []) => {
    const trimmed = content.trim();
    const validPendingAttachments = pendingAttachments.filter(
      attachment => attachment.status !== 'error'
    );
    const localFailedAttachments = pendingAttachments.filter(
      attachment => attachment.status === 'error'
    );
    if ((!trimmed && validPendingAttachments.length === 0) || isTyping) return;
    const userContent = trimmed || t(language, 'chat.analyzeAttachments');

    const tempUserId = `temp-user-${Date.now()}`;
    const tempAssistantId = `temp-assistant-${Date.now()}`;

    const optimisticUser: Message = {
      id: tempUserId,
      role: 'user',
      content: userContent,
      created_at: new Date().toISOString(),
      attachments: pendingAttachments.map(attachment =>
        pendingAttachmentToChatAttachment(attachment)
      ),
    };

    const optimisticAssistant: Message = {
      id: tempAssistantId,
      role: 'assistant',
      content: '',
      created_at: new Date().toISOString(),
    };

    setMessages(prev => [...prev, optimisticUser, optimisticAssistant]);
    setIsTyping(true);
    setActivityStatus(t(language, 'chat.preparingConversation'));
    hasActiveLocalDraftRef.current = true;

    let activeChatId = currentChatId;
    const streamController = new AbortController();
    activeStreamControllerRef.current = streamController;

    try {
      if (!activeChatId) {
        const newChat = await createNewChat(t(language, 'sidebar.newChat'), {
          beforeSelect: chat => {
            activeSendChatIdRef.current = chat.id;
          },
        });
        activeChatId = newChat.id;
      }

      activeSendChatIdRef.current = activeChatId;
      let uploadedAttachments: ChatAttachment[] = [];
      let failedAttachments: ChatAttachment[] = localFailedAttachments.map(attachment =>
        pendingAttachmentToChatAttachment(attachment, 'error')
      );

      if (validPendingAttachments.length > 0) {
        setActivityStatus(t(language, 'chat.uploadingFiles'));
        const uploadResult = await uploadAttachments(
          activeChatId,
          validPendingAttachments.map(attachment => attachment.file)
        );
        uploadedAttachments = uploadResult.attachments;
        failedAttachments = [
          ...failedAttachments,
          ...uploadResult.failed.map((failed, index) => {
            const source = validPendingAttachments[index];
            return source
              ? pendingAttachmentToChatAttachment(source, 'error', failed.reason)
              : {
                  id: `failed-${Date.now()}-${index}`,
                  originalName: failed.originalName,
                  mimeType: 'application/octet-stream',
                  extension: '',
                  sizeBytes: 0,
                  status: 'error' as const,
                  processingError: failed.reason,
                  createdAt: new Date().toISOString(),
                };
          }),
        ];

        setMessages(prev =>
          prev.map(m =>
            m.id === tempUserId
              ? { ...m, attachments: [...uploadedAttachments, ...failedAttachments] }
              : m
          )
        );
      }

      const { message: savedUserMsg } = await saveMessage(
        activeChatId,
        'user',
        userContent,
        uploadedAttachments.map(attachment => attachment.id)
      );

      setMessages(prev =>
        prev.map(m =>
          m.id === tempUserId
            ? {
                ...savedUserMsg,
                attachments: [...(savedUserMsg.attachments ?? []), ...failedAttachments],
              }
            : m
        )
      );

      const payload = messages
        .filter(m => m.id !== tempAssistantId)
        .concat(savedUserMsg)
        .map(messageToPayload);

      if (canSuggestTitle(activeChatId)) {
        void suggestChatTitle(activeChatId, payload)
          .then(({ chat }) => {
            syncChat(chat);
          })
          .catch(err => {
            console.error('Failed to suggest chat title', err);
          });
      }

      await runAssistantStream({
        chatId: activeChatId,
        payload,
        tempAssistantId,
        planningContext: undefined,
        streamController,
      });
    } catch (err) {
      if (!isAbortError(err)) {
        console.error('Failed to send message', err);
        setMessages(prev =>
          prev.filter(m => m.id !== tempUserId && m.id !== tempAssistantId)
        );
      }

      activeSendChatIdRef.current = null;
      hasActiveLocalDraftRef.current = false;
      if (activeStreamControllerRef.current === streamController) {
        activeStreamControllerRef.current = null;
      }
      setIsTyping(false);
      setActivityStatus(null);
    }
  };

  const handlePlanConfirm = async (confirmedSteps: PlanningStep[]) => {
    if (!pendingPlanState) return;
    const enabledSteps = confirmedSteps.filter(s => s.enabled);
    const { chatId: planChatId, payload: planPayload, messageId: planMsgId } = pendingPlanState;
    setPendingPlanState(null);
    setMessages(prev => prev.filter(m => m.id !== planMsgId));

    const stepsList = enabledSteps
      .map((s, i) => `${i + 1}. ${s.title}: ${s.description}`)
      .join('\n');
    const planningContext = language.startsWith('en')
      ? `The user approved this plan. Execute each step in order:\n${stepsList}`
      : `O usuário aprovou este plano. Execute cada etapa na ordem:\n${stepsList}`;

    const tempAssistantId = `temp-assistant-${Date.now()}`;
    const optimisticAssistant: Message = {
      id: tempAssistantId,
      role: 'assistant',
      content: '',
      created_at: new Date().toISOString(),
    };

    setMessages(prev => [...prev, optimisticAssistant]);
    setIsTyping(true);
    hasActiveLocalDraftRef.current = true;
    activeSendChatIdRef.current = planChatId;

    const streamController = new AbortController();
    activeStreamControllerRef.current = streamController;

    await runAssistantStream({
      chatId: planChatId,
      payload: planPayload,
      tempAssistantId,
      planningContext,
      streamController,
    });
  };

  const handlePlanDismiss = () => {
    setPendingPlanState(null);
  };

  const handleRegenerateResponse = async (messageId: string) => {
    if (!currentChatId || isTyping || regeneratingMessageId) return;

    const messageIndex = messages.findIndex(message => message.id === messageId);
    const targetMessage = messages[messageIndex];

    if (!targetMessage || targetMessage.role !== 'assistant') return;

    const payload = messages
      .slice(0, messageIndex)
      .filter(message => message.content.trim().length > 0)
      .map(messageToPayload);

    if (payload.length === 0) return;

      const previousContent = targetMessage.content;
      const previousWeather = weatherCards[messageId];
      const previousDashboard = dashboardCards[messageId];
      const previousGeneratedDashboard = generatedDashboardCards[messageId];
      const previousPlotImage = plotImageCards[messageId];
      const previousQuery = queryCards[messageId];
      const previousWebSources = webSourcesCards[messageId];
      let finalAssistantText = '';
      let weatherForAssistant: WeatherToolResult | undefined;
      let dashboardForAssistant: DashboardToolResult | undefined;
      let generatedDashboardForAssistant: GeneratedDashboardToolResult | undefined;
      let plotImageForAssistant: PlotImageToolResult | undefined;
      let queryForAssistant: MetabaseQueryToolResult | undefined;
      let webSourcesForAssistant: WebSourcesToolResult | undefined;
      const persistedToolResults: Array<{ name: string; content: string }> = [];
      const pendingGeneratedDashboardPersistences: Promise<void>[] = [];

    setRegeneratingMessageId(messageId);
    setIsTyping(true);
    setActivityStatus('Preparando regeneracao');
    hasActiveLocalDraftRef.current = true;
    const streamController = new AbortController();
    activeStreamControllerRef.current = streamController;
    setMessages(prev =>
      prev.map(message =>
        message.id === messageId ? { ...message, content: '' } : message
      )
    );
    setWeatherCards(prev => {
      const next = { ...prev };
      delete next[messageId];
      return next;
    });
    setDashboardCards(prev => {
      const next = { ...prev };
      delete next[messageId];
      return next;
    });
    setGeneratedDashboardCards(prev => {
      const next = { ...prev };
      delete next[messageId];
      return next;
    });
    setPlotImageCards(prev => {
      const next = { ...prev };
      delete next[messageId];
      return next;
    });
    setQueryCards(prev => {
      const next = { ...prev };
      delete next[messageId];
      return next;
    });
    setWebSourcesCards(prev => {
      const next = { ...prev };
      delete next[messageId];
      return next;
    });

    try {
      await streamAgUiChatReply(currentChatId, payload, {
        signal: streamController.signal,
        onStatus: status => {
          setActivityStatus(status.label);
        },
        onChunk: chunk => {
          finalAssistantText += chunk;

          setMessages(prev =>
            prev.map(message =>
              message.id === messageId
                ? { ...message, content: finalAssistantText }
                : message
            )
          );
        },

        onToolResult: tool => {
          if (tool.name === 'get_weather') {
            const weather = parseWeatherToolResult(tool.content);
            if (!weather) return;

            weatherForAssistant = weather;
            persistedToolResults.push({ name: tool.name, content: tool.content });
            setWeatherCards(prev => ({
              ...prev,
              [messageId]: weather,
            }));
            return;
          }

          if (tool.name === 'get_dashboard') {
            const dashboard = parseDashboardToolResult(tool.content);
            if (!dashboard) return;

            dashboardForAssistant = dashboard;
            persistedToolResults.push({ name: tool.name, content: tool.content });
            setDashboardCards(prev => ({
              ...prev,
              [messageId]: dashboard,
            }));
            return;
          }

          if (tool.name === 'preview_metabase_query') {
            const query = parseMetabaseQueryToolResult(tool.content);
            if (!query) return;

            queryForAssistant = query;
            persistedToolResults.push({ name: tool.name, content: tool.content });
            setQueryCards(prev => ({
              ...prev,
              [messageId]: query,
            }));
            return;
          }

          if (tool.name === 'web_search') {
            const search = parseWebSearchToolResult(tool.content);
            if (!search || !search.success || search.results.length === 0) return;

            webSourcesForAssistant = mergeWebSources(webSourcesForAssistant, {
              message: search.message,
              sources: search.results,
            });
            persistedToolResults.push({ name: tool.name, content: tool.content });
            setWebSourcesCards(prev => ({
              ...prev,
              [messageId]: webSourcesForAssistant,
            }));
            return;
          }

          if (tool.name === 'web_extract') {
            const extract = parseWebExtractToolResult(tool.content);
            if (!extract || !extract.success || !extract.source) return;

            webSourcesForAssistant = mergeWebSources(webSourcesForAssistant, {
              message: extract.message,
              sources: [extract.source],
            });
            persistedToolResults.push({ name: tool.name, content: tool.content });
            setWebSourcesCards(prev => ({
              ...prev,
              [messageId]: webSourcesForAssistant,
            }));
            return;
          }

          if (tool.name === 'generate_dashboard') {
            const generatedDashboard = parseGeneratedDashboardToolResult(tool.content);
            if (!generatedDashboard) return;

            generatedDashboardForAssistant = generatedDashboard;
            const persistedToolResult = { name: tool.name, content: tool.content };
            persistedToolResults.push(persistedToolResult);
            setGeneratedDashboardCards(prev => ({
              ...prev,
              [messageId]: generatedDashboard,
            }));

            pendingGeneratedDashboardPersistences.push(
              persistGeneratedDashboardArtifacts(currentChatId, generatedDashboard, {
                messageId: messageId.startsWith('temp-') ? undefined : messageId,
              })
                .then(({ payload: persistedPayload }) => {
                  generatedDashboardForAssistant = persistedPayload;
                  persistedToolResult.content = JSON.stringify(persistedPayload);
                  setGeneratedDashboardCards(prev => ({
                    ...prev,
                    [messageId]: persistedPayload,
                  }));
                })
                .catch(err => {
                  console.error('Failed to persist regenerated dashboard artifacts', err);
                })
            );
            return;
          }

          if (tool.name === 'generate_plot') {
            const plotImage = parsePlotImageToolResult(tool.content);
            if (!plotImage) return;

            plotImageForAssistant = plotImage;
            persistedToolResults.push({ name: tool.name, content: tool.content });
            setPlotImageCards(prev => ({
              ...prev,
              [messageId]: plotImage,
            }));
            return;
          }

          if (tool.name === 'image_search') {
            const imageSearch = parseImageSearchToolResult(tool.content);
            if (!imageSearch || !imageSearch.success) return;

            persistedToolResults.push({ name: tool.name, content: tool.content });
            webSourcesForAssistant = mergeImageSearchSources(
              webSourcesForAssistant,
              imageSearch
            );
            if (!webSourcesForAssistant) return;

            setWebSourcesCards(prev => ({
              ...prev,
              [messageId]: webSourcesForAssistant,
            }));
          }
        },

        onDone: async () => {
          try {
            await Promise.all(pendingGeneratedDashboardPersistences);
            const content = attachPersistedToolResults(
              finalAssistantText || previousContent,
              persistedToolResults
            );
            const { message: updatedAssistant } = messageId.startsWith('temp-')
              ? await saveMessage(currentChatId, 'assistant', content)
              : await updateAssistantMessage(currentChatId, messageId, content);

            const { content: cleanedAssistantText } = extractPersistedToolResults(
              updatedAssistant.content
            );

            setMessages(prev =>
              prev.map(message =>
                message.id === messageId
                  ? { ...updatedAssistant, content: cleanedAssistantText }
                  : message
              )
            );

            if (updatedAssistant.id !== messageId && weatherForAssistant) {
              setWeatherCards(prev => {
                const next = { ...prev };
                delete next[messageId];
                next[updatedAssistant.id] = weatherForAssistant;
                return next;
              });
            }

            if (updatedAssistant.id !== messageId && dashboardForAssistant) {
              setDashboardCards(prev => {
                const next = { ...prev };
                delete next[messageId];
                next[updatedAssistant.id] = dashboardForAssistant;
                return next;
              });
            }

            if (updatedAssistant.id !== messageId && generatedDashboardForAssistant) {
              setGeneratedDashboardCards(prev => {
                const next = { ...prev };
                delete next[messageId];
                next[updatedAssistant.id] = generatedDashboardForAssistant;
                return next;
              });
            }

            if (updatedAssistant.id !== messageId && plotImageForAssistant) {
              setPlotImageCards(prev => {
                const next = { ...prev };
                delete next[messageId];
                next[updatedAssistant.id] = plotImageForAssistant;
                return next;
              });
            }

            if (updatedAssistant.id !== messageId && queryForAssistant) {
              setQueryCards(prev => {
                const next = { ...prev };
                delete next[messageId];
                next[updatedAssistant.id] = queryForAssistant;
                return next;
              });
            }

            if (updatedAssistant.id !== messageId && webSourcesForAssistant) {
              setWebSourcesCards(prev => {
                const next = { ...prev };
                delete next[messageId];
                next[updatedAssistant.id] = webSourcesForAssistant;
                return next;
              });
            }
          } catch (err) {
            console.error('Erro ao atualizar resposta do bot', err);
            setMessages(prev =>
              prev.map(message =>
                message.id === messageId
                  ? { ...message, content: finalAssistantText || previousContent }
                  : message
              )
            );
          } finally {
            setRegeneratingMessageId(null);
            hasActiveLocalDraftRef.current = false;
            if (activeStreamControllerRef.current === streamController) {
              activeStreamControllerRef.current = null;
            }
            setIsTyping(false);
            setActivityStatus(null);
          }
        },

        onError: message => {
          setMessages(prev =>
            prev.map(item =>
              item.id === messageId
                ? { ...item, content: t(language, 'chat.errorPrefix', { message }) }
                : item
            )
          );
          setRegeneratingMessageId(null);
          hasActiveLocalDraftRef.current = false;
          if (activeStreamControllerRef.current === streamController) {
            activeStreamControllerRef.current = null;
          }
          setIsTyping(false);
          setActivityStatus(null);
        },
      }, language, selectedProvider);
    } catch (err) {
      if (isAbortError(err)) {
        setMessages(prev =>
          prev.map(message =>
            message.id === messageId
              ? { ...message, content: finalAssistantText || t(language, 'chat.responseInterrupted') }
              : message
          )
        );
        setRegeneratingMessageId(null);
        hasActiveLocalDraftRef.current = false;
        if (activeStreamControllerRef.current === streamController) {
          activeStreamControllerRef.current = null;
        }
        setIsTyping(false);
        setActivityStatus(null);
        return;
      }

      console.error('Failed to regenerate message', err);
      setMessages(prev =>
        prev.map(message =>
          message.id === messageId
            ? { ...message, content: previousContent }
            : message
        )
      );
      setWeatherCards(prev => ({
        ...prev,
        [messageId]: previousWeather,
      }));
      setDashboardCards(prev => ({
        ...prev,
        [messageId]: previousDashboard,
      }));
      setGeneratedDashboardCards(prev => ({
        ...prev,
        [messageId]: previousGeneratedDashboard,
      }));
      setPlotImageCards(prev => ({
        ...prev,
        [messageId]: previousPlotImage,
      }));
      setQueryCards(prev => ({
        ...prev,
        [messageId]: previousQuery,
      }));
      setWebSourcesCards(prev => ({
        ...prev,
        [messageId]: previousWebSources,
      }));
      setRegeneratingMessageId(null);
      hasActiveLocalDraftRef.current = false;
      if (activeStreamControllerRef.current === streamController) {
        activeStreamControllerRef.current = null;
      }
      setIsTyping(false);
      setActivityStatus(null);
    }
  };

  const handleEditUserMessage = async (messageId: string, nextContent: string) => {
    if (!currentChatId || isTyping || regeneratingMessageId) return;

    const messageIndex = messages.findIndex(message => message.id === messageId);
    const targetMessage = messages[messageIndex];

    if (!targetMessage || targetMessage.role !== 'user') return;

    const tempAssistantId = `temp-assistant-${Date.now()}`;
    const previousMessages = messages;
    const previousWeatherCards = weatherCards;
    const previousDashboardCards = dashboardCards;
    const previousGeneratedDashboardCards = generatedDashboardCards;
    const previousPlotImageCards = plotImageCards;
    const previousQueryCards = queryCards;
    const previousWebSourcesCards = webSourcesCards;
    const streamController = new AbortController();
    let persistedEdit = false;

    setIsTyping(true);
    setActivityStatus(t(language, 'chat.updatingMessage'));
    hasActiveLocalDraftRef.current = true;
    activeSendChatIdRef.current = currentChatId;
    activeStreamControllerRef.current = streamController;

    try {
      const { message: updatedUser, deletedMessageIds } = await updateUserMessage(
        currentChatId,
        messageId,
        nextContent.trim()
      );
      persistedEdit = true;
      const removedMessageIds = new Set([
        ...deletedMessageIds,
        ...previousMessages.slice(messageIndex + 1).map(message => message.id),
      ]);

      const optimisticAssistant: Message = {
        id: tempAssistantId,
        role: 'assistant',
        content: '',
        created_at: new Date().toISOString(),
      };

      setMessages([
        ...previousMessages.slice(0, messageIndex),
        updatedUser,
        optimisticAssistant,
      ]);
      setWeatherCards(prev => {
        const next = { ...prev };
        removedMessageIds.forEach(id => delete next[id]);
        return next;
      });
      setDashboardCards(prev => {
        const next = { ...prev };
        removedMessageIds.forEach(id => delete next[id]);
        return next;
      });
      setGeneratedDashboardCards(prev => {
        const next = { ...prev };
        removedMessageIds.forEach(id => delete next[id]);
        return next;
      });
      setPlotImageCards(prev => {
        const next = { ...prev };
        removedMessageIds.forEach(id => delete next[id]);
        return next;
      });
      setQueryCards(prev => {
        const next = { ...prev };
        removedMessageIds.forEach(id => delete next[id]);
        return next;
      });
      setWebSourcesCards(prev => {
        const next = { ...prev };
        removedMessageIds.forEach(id => delete next[id]);
        return next;
      });

      const payload = previousMessages
        .slice(0, messageIndex)
        .concat(updatedUser)
        .filter(message => message.content.trim().length > 0)
        .map(messageToPayload);

      if (canSuggestTitle(currentChatId)) {
        void suggestChatTitle(currentChatId, payload)
          .then(({ chat }) => {
            syncChat(chat);
          })
          .catch(err => {
            console.error('Failed to suggest chat title', err);
          });
      }

      let finalAssistantText = '';
      let weatherForAssistant: WeatherToolResult | undefined;
      let dashboardForAssistant: DashboardToolResult | undefined;
      let generatedDashboardForAssistant: GeneratedDashboardToolResult | undefined;
      let plotImageForAssistant: PlotImageToolResult | undefined;
      let queryForAssistant: MetabaseQueryToolResult | undefined;
      let webSourcesForAssistant: WebSourcesToolResult | undefined;
      const persistedToolResults: Array<{ name: string; content: string }> = [];
      const pendingGeneratedDashboardPersistences: Promise<void>[] = [];

      await streamAgUiChatReply(currentChatId, payload, {
        signal: streamController.signal,
        onStatus: status => {
          setActivityStatus(status.label);
        },
        onChunk: chunk => {
          finalAssistantText += chunk;

          setMessages(prev =>
            prev.map(message =>
              message.id === tempAssistantId
                ? { ...message, content: finalAssistantText }
                : message
            )
          );
        },
        onToolResult: tool => {
          if (tool.name === 'get_weather') {
            const weather = parseWeatherToolResult(tool.content);
            if (!weather) return;

            weatherForAssistant = weather;
            persistedToolResults.push({ name: tool.name, content: tool.content });
            setWeatherCards(prev => ({ ...prev, [tempAssistantId]: weather }));
            return;
          }

          if (tool.name === 'get_dashboard') {
            const dashboard = parseDashboardToolResult(tool.content);
            if (!dashboard) return;

            dashboardForAssistant = dashboard;
            persistedToolResults.push({ name: tool.name, content: tool.content });
            setDashboardCards(prev => ({ ...prev, [tempAssistantId]: dashboard }));
            return;
          }

          if (tool.name === 'generate_dashboard') {
            const generatedDashboard = parseGeneratedDashboardToolResult(tool.content);
            if (!generatedDashboard) return;

            generatedDashboardForAssistant = generatedDashboard;
            const persistedToolResult = { name: tool.name, content: tool.content };
            persistedToolResults.push(persistedToolResult);
            setGeneratedDashboardCards(prev => ({
              ...prev,
              [tempAssistantId]: generatedDashboard,
            }));

            pendingGeneratedDashboardPersistences.push(
              persistGeneratedDashboardArtifacts(currentChatId, generatedDashboard)
                .then(({ payload: persistedPayload }) => {
                  generatedDashboardForAssistant = persistedPayload;
                  persistedToolResult.content = JSON.stringify(persistedPayload);
                  setGeneratedDashboardCards(prev => ({
                    ...prev,
                    [tempAssistantId]: persistedPayload,
                  }));
                })
                .catch(err => {
                  console.error('Failed to persist edited dashboard artifacts', err);
                })
            );
            return;
          }

          if (tool.name === 'generate_plot') {
            const plotImage = parsePlotImageToolResult(tool.content);
            if (!plotImage) return;

            plotImageForAssistant = plotImage;
            persistedToolResults.push({ name: tool.name, content: tool.content });
            setPlotImageCards(prev => ({ ...prev, [tempAssistantId]: plotImage }));
            return;
          }

          if (tool.name === 'preview_metabase_query') {
            const query = parseMetabaseQueryToolResult(tool.content);
            if (!query) return;

            queryForAssistant = query;
            persistedToolResults.push({ name: tool.name, content: tool.content });
            setQueryCards(prev => ({ ...prev, [tempAssistantId]: query }));
            return;
          }

          if (tool.name === 'web_search') {
            const search = parseWebSearchToolResult(tool.content);
            if (!search || !search.success || search.results.length === 0) return;

            webSourcesForAssistant = mergeWebSources(webSourcesForAssistant, {
              message: search.message,
              sources: search.results,
            });
            persistedToolResults.push({ name: tool.name, content: tool.content });
            setWebSourcesCards(prev => ({ ...prev, [tempAssistantId]: webSourcesForAssistant }));
            return;
          }

          if (tool.name === 'web_extract') {
            const extract = parseWebExtractToolResult(tool.content);
            if (!extract || !extract.success || !extract.source) return;

            webSourcesForAssistant = mergeWebSources(webSourcesForAssistant, {
              message: extract.message,
              sources: [extract.source],
            });
            persistedToolResults.push({ name: tool.name, content: tool.content });
            setWebSourcesCards(prev => ({ ...prev, [tempAssistantId]: webSourcesForAssistant }));
            return;
          }

          if (tool.name === 'image_search') {
            const imageSearch = parseImageSearchToolResult(tool.content);
            if (!imageSearch || !imageSearch.success) return;

            persistedToolResults.push({ name: tool.name, content: tool.content });
            webSourcesForAssistant = mergeImageSearchSources(
              webSourcesForAssistant,
              imageSearch
            );
            if (!webSourcesForAssistant) return;

            setWebSourcesCards(prev => ({ ...prev, [tempAssistantId]: webSourcesForAssistant }));
          }
        },
        onDone: async () => {
          try {
            await Promise.all(pendingGeneratedDashboardPersistences);
            const persistedAssistantText = attachPersistedToolResults(
              finalAssistantText,
              persistedToolResults
            );
            const { message: savedAssistant } = await saveMessage(
              currentChatId,
              'assistant',
              persistedAssistantText || finalAssistantText
            );
            const { content: cleanedAssistantText } = extractPersistedToolResults(
              savedAssistant.content
            );

            setMessages(prev =>
              prev.map(message =>
                message.id === tempAssistantId
                  ? { ...savedAssistant, content: cleanedAssistantText }
                  : message
              )
            );

            if (weatherForAssistant) {
              setWeatherCards(prev => {
                const next = { ...prev };
                delete next[tempAssistantId];
                next[savedAssistant.id] = weatherForAssistant;
                return next;
              });
            }

            if (dashboardForAssistant) {
              setDashboardCards(prev => {
                const next = { ...prev };
                delete next[tempAssistantId];
                next[savedAssistant.id] = dashboardForAssistant;
                return next;
              });
            }

            if (generatedDashboardForAssistant) {
              setGeneratedDashboardCards(prev => {
                const next = { ...prev };
                delete next[tempAssistantId];
                next[savedAssistant.id] = generatedDashboardForAssistant;
                return next;
              });
            }

            if (plotImageForAssistant) {
              setPlotImageCards(prev => {
                const next = { ...prev };
                delete next[tempAssistantId];
                next[savedAssistant.id] = plotImageForAssistant;
                return next;
              });
            }

            if (queryForAssistant) {
              setQueryCards(prev => {
                const next = { ...prev };
                delete next[tempAssistantId];
                next[savedAssistant.id] = queryForAssistant;
                return next;
              });
            }

            if (webSourcesForAssistant) {
              setWebSourcesCards(prev => {
                const next = { ...prev };
                delete next[tempAssistantId];
                next[savedAssistant.id] = webSourcesForAssistant;
                return next;
              });
            }
          } catch (err) {
            console.error('Erro ao salvar resposta editada do bot', err);
          } finally {
            activeSendChatIdRef.current = null;
            hasActiveLocalDraftRef.current = false;
            if (activeStreamControllerRef.current === streamController) {
              activeStreamControllerRef.current = null;
            }
            setIsTyping(false);
            setActivityStatus(null);
          }
        },
        onError: message => {
          setMessages(prev =>
            prev.map(item =>
              item.id === tempAssistantId
                ? { ...item, content: t(language, 'chat.errorPrefix', { message }) }
                : item
            )
          );
          activeSendChatIdRef.current = null;
          hasActiveLocalDraftRef.current = false;
          if (activeStreamControllerRef.current === streamController) {
            activeStreamControllerRef.current = null;
          }
          setIsTyping(false);
          setActivityStatus(null);
        },
      }, language, selectedProvider);
    } catch (err) {
      if (isAbortError(err)) {
        setMessages(prev =>
          prev.map(message =>
            message.id === tempAssistantId && message.content.trim().length === 0
              ? { ...message, content: t(language, 'chat.responseInterrupted') }
              : message
          )
        );
      } else {
        console.error('Failed to edit user message', err);
        if (persistedEdit) {
          setMessages(prev =>
            prev.map(message =>
              message.id === tempAssistantId
                ? { ...message, content: t(language, 'chat.errorGeneratingNewResponse') }
                : message
            )
          );
        } else {
          setMessages(previousMessages);
          setWeatherCards(previousWeatherCards);
          setDashboardCards(previousDashboardCards);
          setGeneratedDashboardCards(previousGeneratedDashboardCards);
          setPlotImageCards(previousPlotImageCards);
          setQueryCards(previousQueryCards);
          setWebSourcesCards(previousWebSourcesCards);
        }
      }

      activeSendChatIdRef.current = null;
      hasActiveLocalDraftRef.current = false;
      if (activeStreamControllerRef.current === streamController) {
        activeStreamControllerRef.current = null;
      }
      setIsTyping(false);
      setActivityStatus(null);
    }
  };

  const handleStopGeneration = () => {
    activeStreamControllerRef.current?.abort();
  };

  const lastAssistantMessageId = [...messages]
    .reverse()
    .find(message => message.role === 'assistant' && message.content.trim().length > 0)
    ?.id;
  const lastUserMessageId = [...messages]
    .reverse()
    .find(message => message.role === 'user' && message.content.trim().length > 0)
    ?.id;
  const showSourcesTab = Boolean(currentProject);
  const showSourcePanel = showSourcesTab && currentWorkspaceTab === 'sources';

  return (
    <div className="chat-window">
      <header className="chat-header">
        <div className="chat-header-main">
          <div className="model-selector">
            <span className="model-name">Logos</span>
            <span className="provider-badge">{formatProviderLabel(selectedProvider)}</span>
          </div>
          <div className="workspace-context">
            <span className="workspace-label">{t(language, 'chat.activeProject')}</span>
            <strong>{currentProject?.name ?? t(language, 'chat.noProject')}</strong>
          </div>
        </div>

        {showSourcesTab ? (
          <div className="workspace-tabs">
            <button
              type="button"
              className={currentWorkspaceTab === 'chat' ? 'active' : ''}
              onClick={() => setWorkspaceTab('chat')}
            >
              Chat
            </button>
            <button
              type="button"
              className={currentWorkspaceTab === 'sources' ? 'active' : ''}
              onClick={() => setWorkspaceTab('sources')}
            >
              {t(language, 'chat.sourcesTab')}
            </button>
          </div>
        ) : null}
      </header>

      <div className="chat-messages-container">
        {showSourcePanel ? (
          <ProjectSourcesPanel />
        ) : isLoadingMessages ? (
          <div className="empty-chat">
            <Loader2
              className="animate-spin"
              size={32}
              color="var(--accent-color)"
              style={{ animation: 'spin 1.5s linear infinite' }}
            />
            <p style={{ marginTop: 12, color: 'var(--text-secondary)' }}>
              {t(language, 'chat.loadingMessages')}
            </p>
          </div>
        ) : messages.length === 0 ? (
          <div className="empty-chat">
            <h2>{t(language, 'chat.emptyGreeting')}</h2>
          </div>
        ) : (
          <div className="messages-list">
            {messages.map(msg => (
              <ChatMessage
                key={msg.id}
                role={msg.role}
                content={msg.content}
                chatId={currentChatId}
                attachments={msg.attachments ?? []}
                steps={thinkingSteps[msg.id]}
                isStreaming={streamingMessageId === msg.id}
                weather={weatherCards[msg.id]}
                dashboard={dashboardCards[msg.id]}
                generatedDashboard={generatedDashboardCards[msg.id]}
                plotImage={plotImageCards[msg.id]}
                query={queryCards[msg.id]}
                webSources={webSourcesCards[msg.id]}
                canRegenerate={
                  msg.id === lastAssistantMessageId &&
                  !isTyping &&
                  !isLoadingMessages &&
                  Boolean(currentChatId)
                }
                isRegenerating={regeneratingMessageId === msg.id}
                onRegenerate={() => handleRegenerateResponse(msg.id)}
                canEdit={
                  msg.id === lastUserMessageId &&
                  !isTyping &&
                  !regeneratingMessageId &&
                  !isLoadingMessages &&
                  Boolean(currentChatId)
                }
                onEdit={content => handleEditUserMessage(msg.id, content)}
                planningProposal={
                  pendingPlanState?.messageId === msg.id
                    ? pendingPlanState.proposal
                    : undefined
                }
                onPlanConfirm={
                  pendingPlanState?.messageId === msg.id
                    ? handlePlanConfirm
                    : undefined
                }
                onPlanDismiss={
                  pendingPlanState?.messageId === msg.id
                    ? handlePlanDismiss
                    : undefined
                }
              />
            ))}

            <div ref={messagesEndRef} style={{ height: 1, padding: 10 }} />
          </div>
        )}
      </div>

      <div className="chat-input-wrapper">
        {(isTyping || regeneratingMessageId) && activityStatus ? (
          <div className="model-activity-bar" role="status" aria-live="polite">
            <Loader2
              className="model-activity-icon"
              size={16}
              aria-hidden="true"
            />
            <span>{activityStatus}</span>
          </div>
        ) : null}

        {!showSourcePanel ? (
          <>
            <ChatInput
              onSend={handleSendMessage}
              onStop={handleStopGeneration}
              isStreaming={isTyping || Boolean(regeneratingMessageId)}
              selectedProvider={selectedProvider}
              providerOptions={providerOptions}
              onProviderChange={handleProviderChange}
              templates={templates}
            />

            <div className="disclaimer">
              {t(language, 'chat.disclaimer')}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}

