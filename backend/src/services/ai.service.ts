import OpenAI from 'openai';
import { executeTool, modelTools } from '../tools/index.js';
import { enrichMessagesWithAttachments } from './attachment-context.service.js';
import { getProjectContextForChat } from './projects.repository.js';
import { getUserSettings } from './user-settings.service.js';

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

const DEFAULT_GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
const DEFAULT_GROQ_MODEL = 'meta-llama/llama-4-scout-17b-16e-instruct';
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

let groqClient: OpenAI | null = null;

function getGroqClient() {
  const apiKey = process.env.AI_API_KEY;

  if (!apiKey) {
    throw new Error('AI_API_KEY não configurada.');
  }

  if (!groqClient) {
    groqClient = new OpenAI({
      apiKey,
      baseURL: process.env.AI_BASE_URL || DEFAULT_GROQ_BASE_URL,
    });
  }

  return groqClient;
}

export async function streamAgentReplyWithTools(
  messages: ChatMessage[],
  handlers: ToolCallHandlers,
  context?: { chatId?: string; userId?: string; signal?: AbortSignal }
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

  while (true) {
    context?.signal?.throwIfAborted();

    const stream = await getGroqClient().chat.completions.create({
      model: process.env.AI_MODEL || DEFAULT_GROQ_MODEL,
      messages: modelMessages,
      tools: modelTools,
      tool_choice: 'auto',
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
      const result = await executeTool(toolCall.name, toolCall.arguments, context);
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

function sanitizeGeneratedTitle(rawTitle: string) {
  const cleaned = rawTitle
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned.slice(0, 200);
}

export async function generateChatTitle(messages: ChatMessage[]) {
  const completion = await getGroqClient().chat.completions.create({
    model: process.env.AI_MODEL || DEFAULT_GROQ_MODEL,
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
