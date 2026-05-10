export type AiProvider = 'groq' | 'openrouter';

type AiProviderConfig = {
  provider: AiProvider;
  apiKey: string;
  baseURL: string;
  model: string;
  defaultHeaders?: Record<string, string>;
};

const DEFAULT_GROQ_BASE_URL = 'https://api.groq.com/openai/v1';
const DEFAULT_GROQ_MODEL = 'meta-llama/llama-4-scout-17b-16e-instruct';

const DEFAULT_OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
const DEFAULT_OPENROUTER_MODEL = 'qwen/qwen3.5-9b';

function readAiProvider(value: string | undefined): AiProvider {
  const normalized = value?.trim().toLowerCase();

  if (!normalized) return 'groq';
  if (normalized === 'groq' || normalized === 'openrouter') return normalized;

  throw new Error('AI_PROVIDER deve ser "groq" ou "openrouter".');
}

function readApiKey(provider: AiProvider, env: NodeJS.ProcessEnv) {
  if (provider === 'openrouter') {
    return env.OPENROUTER_API_KEY || env.AI_API_KEY;
  }

  return env.GROQ_API_KEY || env.AI_API_KEY;
}

export function getAiProviderConfig(
  env: NodeJS.ProcessEnv = process.env
): AiProviderConfig {
  const provider = readAiProvider(env.AI_PROVIDER);
  const apiKey = readApiKey(provider, env);

  if (!apiKey) {
    throw new Error(
      provider === 'openrouter'
        ? 'OPENROUTER_API_KEY ou AI_API_KEY nao configurada.'
        : 'GROQ_API_KEY ou AI_API_KEY nao configurada.'
    );
  }

  if (provider === 'openrouter') {
    return {
      provider,
      apiKey,
      baseURL: env.OPENROUTER_BASE_URL || env.AI_BASE_URL || DEFAULT_OPENROUTER_BASE_URL,
      model: env.OPENROUTER_MODEL || env.AI_MODEL || DEFAULT_OPENROUTER_MODEL,
      defaultHeaders: {
        ...(env.OPENROUTER_SITE_URL ? { 'HTTP-Referer': env.OPENROUTER_SITE_URL } : {}),
        ...(env.OPENROUTER_APP_NAME ? { 'X-Title': env.OPENROUTER_APP_NAME } : {}),
      },
    };
  }

  return {
    provider,
    apiKey,
    baseURL: env.GROQ_BASE_URL || env.AI_BASE_URL || DEFAULT_GROQ_BASE_URL,
    model: env.GROQ_MODEL || env.AI_MODEL || DEFAULT_GROQ_MODEL,
  };
}
