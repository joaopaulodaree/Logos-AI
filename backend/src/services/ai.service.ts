import OpenAI from 'openai';
import { getAiProviderConfig, type AiProvider, type UserAiConfigOverride } from './ai-provider.config.js';

type ChatMessage = {
  id?: string;
  role: 'system' | 'user' | 'assistant';
  content: string;
};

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
