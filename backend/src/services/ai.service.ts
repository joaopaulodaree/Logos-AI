import OpenAI from 'openai';
import { z } from 'zod';
import type { ChatCompletionToolChoiceOption } from 'openai/resources/chat/completions';
import { availableTools, executeTool, modelTools } from '../tools/index.js';
import { enrichMessagesWithAttachments } from './attachment-context.service.js';
import { getAiProviderConfig, type AiProvider, type UserAiConfigOverride } from './ai-provider.config.js';
import { getProjectContextForChat } from './projects.repository.js';
import { getUserSettings } from './user-settings.service.js';
import { repairToolArgs } from './repair-tool-args.js';

type ChatMessage = {
  id?: string;
  role: 'system' | 'user' | 'assistant';
  content: string;
};

type ToolCallHandlers = {
  onTextChunk: (text: string) => void;
  onToolCallStart: (toolCallId: string, toolCallName: string) => void;
  onToolCallArgs: (toolCallId: string, delta: string) => void;
  onToolCallEnd: (toolCallId: string) => void;
  onToolCallResult: (toolCallId: string, content: string) => void;
};

const TOOL_USE_GUIDANCE = [
  'Use tools only when they materially improve the answer.',
  '- Always answer in the same natural language used by the user in their latest message, unless the user explicitly asks you to translate or switch languages.',
  '- If the latest user message is in Portuguese, answer in Portuguese.',
  '- If tool outputs, source content, or internal reasoning are in another language, still present the final answer in the user\'s latest language unless asked otherwise.',
  '',
  'Formatting:',
  '- Prefer plain paragraphs or lists by default.',
  '- Use Markdown tables only when comparing structured fields across multiple items or when the user explicitly asks for a table.',
  '- Do not use tables for simple prose, short lists, or content that reads naturally as sentences or bullets.',
  '- Keep Markdown lines reasonably sized. Break long items into multiple bullets or short paragraphs instead of forcing wide tables.',
  '',
  'Image search tool:',
  '- Use image_search for questions about an attached image when the answer needs external confirmation, identification, current facts, brand/product/place context, or source-backed verification.',
  '- Do not use image_search for pure visual description tasks that can be answered directly from image contents, such as describing objects, colors, layout, visible text, or other plainly visible details.',
  '- Reuse prior image context only when the user explicitly asks about previous image or clearly points to it. Otherwise, do not assume an earlier image should be searched again.',
  '- When image_search returns sources, cite only URLs present in its sources field. Treat visual observations as hypotheses and ground factual claims in returned sources.',
  '- If image_search indicates ambiguity or needsClarification=true, ask concise follow-up instead of pretending image was identified.',
  '',
  'Web tools:',
  '- Use web_search when the user asks about current, recent, external, or source-dependent information.',
  '- Use web_extract when the user provides a public URL or when a search result needs page-level details.',
  '- Prefer 3 to 5 relevant web_search results before answering source-dependent questions.',
  '- Cite only URLs returned by web_search or web_extract. Never invent sources, titles, ids, dates, or URLs.',
  '- If web_search or web_extract returns success=false, explain the failure briefly and do not pretend web evidence exists.',
  '- If extracted text is truncated, say the answer is based on the available extracted portion when that matters.',
  '- Keep web answers grounded in tool results. Separate source-backed facts from your own reasoning when needed.',
  '',
  'Generate dashboard tool:',
  '- Use generate_dashboard when the user asks to build, analyze, summarize, or visualize user-provided tabular data as a dashboard, multi-chart report, KPI view, or table.',
  '- Treat pasted CSV, JSON arrays, markdown tables, TSV, and other clearly tabular text in the latest user message as valid user-provided data.',
  '- Treat user-uploaded tabular attachments in the current chat as valid user-provided data.',
  '- When the user provides analyzable data and asks for a table, summary table, ranking, totals, or grouped breakdown, call generate_dashboard instead of answering with a plain-text or Markdown table.',
  '- If the user asks for a dashboard/chart/table but no analyzable data is present in the latest message or chat context, ask the user to upload a file or paste the data before calling generate_dashboard.',
  '- If the user asks only for conceptual advice, chart recommendations, or how they should analyze data without providing actual data, answer normally and do not call generate_dashboard.',
  '- If the user specifies chart type, dimensions, metrics, grouping, or filters, preserve those instructions as closely as possible in the generate_dashboard request.',
  '- If the user asks for multiple visual artifacts in one response, prefer a single generate_dashboard call that requests all of them together.',
  '- After generate_dashboard succeeds, keep narrative short and do not duplicate the artifact contents as a second plain-text table unless the user explicitly asks for prose transcription.',
  '- If the available data is ambiguous across multiple files or sheets and reliable execution depends on clarification, ask a short follow-up question instead of guessing.',
  '',
  'Generate plot tool:',
  '- Use generate_plot when the user asks for one single static PNG plot/chart/graph from user-provided tabular data.',
  '- Prefer generate_plot over generate_dashboard for requests like one bar, line, scatter, pie/donut, or histogram image.',
  '- Do not use generate_plot for dashboards, tables, KPI views, multi-chart reports, rankings, grouped breakdowns, or requests for several artifacts; use generate_dashboard for those.',
  '- If the user asks for a plot but no analyzable data is present in the latest message, attachments, or chat context, ask for data instead of calling generate_plot.',
  '- Pass the user plot intent as provided, including chart type, columns, language, and target attachment hints.',
  '',
  'Metabase tools:',
  '- Use Metabase tools only to read and show data.',
  '- First search/list when you do not know an id.',
  '- For existing content, use search_metabase, list_dashboards, list_cards, or list_databases.',
  '- For dashboards, call get_dashboard with a real id from Metabase.',
  '- For cards/questions, call get_card.',
  '- For data tables from SQL, use list_databases then preview_metabase_query.',
  '- Do not invent ids.',
  '- Do not create, edit, or add anything in Metabase.',
  '- When you show a dashboard or query result, keep commentary minimal.',
  '- If Metabase API key or site URL is missing, tell the user to open Configuracoes > Conectores and add their Metabase API key there.',
].join('\n');

let aiClient: OpenAI | null = null;
let aiClientCacheKey: string | null = null;

function getAiClient(preferredProvider?: AiProvider, userConfig?: UserAiConfigOverride) {
  const config = getAiProviderConfig(process.env, preferredProvider, userConfig);
  const cacheKey = `${config.provider}:${config.baseURL}:${config.apiKey}`;

  if (!aiClient || aiClientCacheKey !== cacheKey) {
    aiClient = new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseURL,
      defaultHeaders: config.defaultHeaders,
    });
    aiClientCacheKey = cacheKey;
  }

  return aiClient;
}

function getAiModel() {
  return getAiProviderConfig(process.env).model;
}

function getAiModelForProvider(preferredProvider?: AiProvider, userConfig?: UserAiConfigOverride) {
  return getAiProviderConfig(process.env, preferredProvider, userConfig).model;
}

async function maybeRepairToolArgs(
  toolName: string,
  rawArgs: string,
  preferredProvider?: AiProvider,
  signal?: AbortSignal,
  userConfig?: UserAiConfigOverride
): Promise<string | null> {
  const tool = availableTools.find((t) => t.id === toolName);
  if (!tool?.inputSchema) return null;

  const schema = tool.inputSchema as z.ZodTypeAny;

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawArgs || '{}');
  } catch {
    return null;
  }

  const validation = schema.safeParse(parsed);
  if (validation.success) return null;

  return repairToolArgs(toolName, rawArgs, schema, preferredProvider, signal, userConfig);
}

export async function streamAgentReplyWithTools(
  messages: ChatMessage[],
  handlers: ToolCallHandlers,
  context?: { chatId?: string; userId?: string; signal?: AbortSignal; aiProvider?: AiProvider; userAiConfig?: UserAiConfigOverride }
) {
  const userSettings = context?.userId ? await getUserSettings(context.userId) : null;
  const enrichedMessages = await enrichMessagesWithAttachments(messages, context);
  const projectContext =
    context?.chatId && context?.userId
      ? await getProjectContextForChat(context.chatId, context.userId)
      : null;
  const instructionsSystemMessage =
    userSettings?.instructions
      ? {
          role: 'system' as const,
          content: [
            'User preferences for future responses:',
            userSettings.instructions,
          ].join('\n\n'),
        }
      : null;
  const projectSystemMessage = projectContext
    ? {
        role: 'system' as const,
        content: [
          `Projeto ativo: ${projectContext.project.name}`,
          'Arquivos abaixo sao fontes permanentes do projeto. Use-os como contexto base em toda resposta deste chat.',
          '<project_sources_context>',
          ...projectContext.sources.map((source) =>
            [
              `[Fonte do projeto]`,
              `id: ${source.id}`,
              `nome: ${source.originalName}`,
              `tipo: ${source.mimeType}`,
              `tamanho_bytes: ${source.sizeBytes}`,
              `status: ${source.processingStatus}`,
              source.processingError ? `erro: ${source.processingError}` : '',
              source.extractedText ? `conteudo_extraido:\n${source.extractedText}` : '',
            ]
              .filter(Boolean)
              .join('\n')
          ),
          '</project_sources_context>',
        ].join('\n\n'),
      }
    : null;
  const modelMessages: any[] = [
    {
      role: 'system',
      content: TOOL_USE_GUIDANCE,
    },
    ...(instructionsSystemMessage ? [instructionsSystemMessage] : []),
    ...(projectSystemMessage ? [projectSystemMessage] : []),
    ...enrichedMessages,
  ];
  let forcedToolNameOnNextCompletion = getForcedVisualizationTool(messages);

  while (true) {
    context?.signal?.throwIfAborted();
    const toolChoice = forcedToolNameOnNextCompletion
      ? ({
          type: 'function',
          function: {
            name: forcedToolNameOnNextCompletion,
          },
        } satisfies ChatCompletionToolChoiceOption)
      : 'auto';
    forcedToolNameOnNextCompletion = null;

    const stream = await getAiClient(context?.aiProvider, context?.userAiConfig).chat.completions.create({
      model: getAiModelForProvider(context?.aiProvider, context?.userAiConfig),
      messages: modelMessages,
      tools: modelTools,
      tool_choice: toolChoice,
      stream: true,
      temperature: 0.7,
    }, {
      signal: context?.signal,
    });

    const contentParts: string[] = [];
    const toolCalls = new Map<
      number,
      {
        id: string;
        name: string;
        arguments: string;
        emittedStart: boolean;
        pendingArgs: string;
      }
    >();

    const emitToolStartIfReady = (toolCall: {
      id: string;
      name: string;
      emittedStart: boolean;
      pendingArgs: string;
    }) => {
      if (!toolCall.id || !toolCall.name || toolCall.emittedStart) return;

      handlers.onToolCallStart(toolCall.id, toolCall.name);
      toolCall.emittedStart = true;

      if (toolCall.pendingArgs) {
        handlers.onToolCallArgs(toolCall.id, toolCall.pendingArgs);
        toolCall.pendingArgs = '';
      }
    };

    for await (const part of stream) {
      const choice = part.choices?.[0];
      const delta = choice?.delta;

      if (!delta) continue;

      if (delta.content) {
        contentParts.push(delta.content);
        handlers.onTextChunk(delta.content);
      }

      for (const deltaToolCall of delta.tool_calls ?? []) {
        const index = deltaToolCall.index ?? 0;
        const current = toolCalls.get(index) ?? {
          id: '',
          name: '',
          arguments: '',
          emittedStart: false,
          pendingArgs: '',
        };

        current.id = deltaToolCall.id ?? current.id;
        current.name = deltaToolCall.function?.name ?? current.name;

        const argsDelta = deltaToolCall.function?.arguments ?? '';
        if (argsDelta) {
          current.arguments += argsDelta;
          if (current.emittedStart) {
            handlers.onToolCallArgs(current.id, argsDelta);
          } else {
            current.pendingArgs += argsDelta;
          }
        }

        emitToolStartIfReady(current);
        toolCalls.set(index, current);
      }
    }

    if (toolCalls.size === 0) return;

    const completedToolCalls = [...toolCalls.values()].map((toolCall) => {
      emitToolStartIfReady(toolCall);
      handlers.onToolCallEnd(toolCall.id);
      return toolCall;
    });

    modelMessages.push({
      role: 'assistant',
      content: contentParts.join('') || null,
      tool_calls: completedToolCalls.map((toolCall) => ({
        id: toolCall.id,
        type: 'function',
        function: {
          name: toolCall.name,
          arguments: toolCall.arguments,
        },
      })),
    });

    for (const toolCall of completedToolCalls) {
      context?.signal?.throwIfAborted();

      const repairedArgs = await maybeRepairToolArgs(
        toolCall.name,
        toolCall.arguments,
        context?.aiProvider,
        context?.signal,
        context?.userAiConfig
      );

      const result = await executeTool(
        toolCall.name,
        repairedArgs ?? toolCall.arguments,
        { ...context, messages }
      );
      context?.signal?.throwIfAborted();
      const content = JSON.stringify(result);

      handlers.onToolCallResult(toolCall.id, content);
      modelMessages.push({
        role: 'tool',
        tool_call_id: toolCall.id,
        content,
      });
    }
  }
}

export function shouldForceGenerateDashboardTool(messages: ChatMessage[]) {
  return getForcedVisualizationTool(messages) === 'generate_dashboard';
}

export function shouldForceGeneratePlotTool(messages: ChatMessage[]) {
  return getForcedVisualizationTool(messages) === 'generate_plot';
}

function getForcedVisualizationTool(messages: ChatMessage[]): 'generate_dashboard' | 'generate_plot' | null {
  const latestUserMessage = [...messages].reverse().find((message) => message.role === 'user');
  if (!latestUserMessage) return null;

  const latestContent = normalizeForToolRouting(latestUserMessage.content);
  const asksForVisualization =
    /\b(dashboard|painel|grafico|graficos|graph|graphs|plot|plots|chart|charts|barra|barras|linha|linhas|scatter|dispersao|histograma|histogram|pizza|pie|donut|rosca|tabela|table|kpi|visualizacao|visualizar)\b/.test(latestContent);

  if (!asksForVisualization) return null;

  if (!hasRoutableTabularData(messages, latestUserMessage, latestContent)) return null;

  if (asksForDashboardArtifact(latestContent)) return 'generate_dashboard';
  if (asksForSingleStaticPlot(latestContent)) return 'generate_plot';

  return 'generate_dashboard';
}

function hasRoutableTabularData(
  messages: ChatMessage[],
  latestUserMessage: ChatMessage,
  latestContent: string
) {
  if (hasInlineTabularData(latestUserMessage.content)) return true;

  if (
    /\b(csv|xlsx|xls|planilha|arquivo anexado|anexo|anexado|attached file|spreadsheet)\b/.test(
      latestContent
    )
  ) {
    return true;
  }

  return messages.some(
    (message) => message.role === 'user' && message !== latestUserMessage && hasInlineTabularData(message.content)
  );
}

function asksForDashboardArtifact(latestContent: string) {
  return /\b(dashboard|painel|tabela|table|kpi|ranking|rankings|total|totais|summary|resumo|analise|analise|breakdown|agrupado|agrupamento|multiplos|multiplas|varios|varias|graficos|charts|plots|graphs)\b/.test(
    latestContent
  );
}

function asksForSingleStaticPlot(latestContent: string) {
  return /\b(grafico|graph|plot|chart|barra|barras|linha|linhas|scatter|dispersao|histograma|histogram|pizza|pie|donut|rosca|visualizacao|visualizar)\b/.test(
    latestContent
  );
}

function normalizeForToolRouting(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function hasInlineTabularData(value: string) {
  const lines = value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const csvLikeLines = lines.filter((line) => line.split(',').length >= 2);
  if (csvLikeLines.length >= 2) return true;

  const markdownTableLines = lines.filter((line) => line.includes('|') && line.split('|').length >= 3);
  if (markdownTableLines.length >= 2) return true;

  const tsvLikeLines = lines.filter((line) => line.split('\t').length >= 2);
  if (tsvLikeLines.length >= 2) return true;

  return /^\s*\[\s*\{[\s\S]+\}\s*\]\s*$/.test(value);
}

function sanitizeGeneratedTitle(rawTitle: string) {
  const cleaned = rawTitle
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned.slice(0, 200);
}

export async function generateChatTitle(messages: ChatMessage[]) {
  const completion = await getAiClient().chat.completions.create({
    model: getAiModel(),
    temperature: 0.2,
    messages: [
      {
        role: 'system',
        content:
          'You write chat titles. Detect main language used in conversation and write title in that same language. Return only one short title, 3 to 6 words, no quotes, no markdown, no punctuation unless required.',
      },
      {
        role: 'user',
        content: `Create best concise title for this conversation:\n\n${messages
          .map((message) => `${message.role}: ${message.content}`)
          .join('\n')}`,
      },
    ],
  });

  const rawTitle = completion.choices[0]?.message?.content?.trim();

  if (!rawTitle) {
    throw new Error('Modelo não retornou título.');
  }

  return sanitizeGeneratedTitle(rawTitle);
}
