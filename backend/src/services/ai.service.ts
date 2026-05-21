import OpenAI from 'openai';
import { getAiProviderConfig, type AiProvider, type UserAiConfigOverride } from './ai-provider.config.js';

type ChatMessage = {
  id?: string;
  role: 'system' | 'user' | 'assistant';
  content: string;
};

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
    .replace(/[̀-ͯ]/g, '')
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

function sanitizeGeneratedTitle(rawTitle: string) {
  const cleaned = rawTitle
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned.slice(0, 200);
}

export async function generateChatTitle(
  messages: ChatMessage[],
  provider?: AiProvider,
  userConfig?: UserAiConfigOverride
) {
  const config = getAiProviderConfig(process.env, provider, userConfig);
  const completion = await getAiClient(provider, userConfig).chat.completions.create({
    model: config.model,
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
