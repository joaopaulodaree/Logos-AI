import { readFileSync } from 'fs';
import { resolve } from 'path';

export type AiProvider = 'groq' | 'openrouter' | 'ollama';

type ProviderDef = { defaultBaseUrl: string; defaultModel: string; apiKeyPrefix?: string };

// providers.json is kept in sync with agents/shared/providers.json — update both when adding a provider.
const _PROVIDERS = JSON.parse(
  readFileSync(resolve(__dirname, '../../providers.json'), 'utf-8')
) as Record<AiProvider, ProviderDef>;

type AiProviderConfig = {
  provider: AiProvider;
  apiKey: string;
  baseURL: string;
  model: string;
  defaultHeaders?: Record<string, string>;
};

export function readAiProvider(value: string | undefined): AiProvider {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) return 'groq';
  if (normalized === 'groq' || normalized === 'openrouter' || normalized === 'ollama') {
    return normalized;
  }
  throw new Error('AI_PROVIDER deve ser "groq", "openrouter" ou "ollama".');
}

function readApiKey(provider: AiProvider, env: NodeJS.ProcessEnv) {
  const readNonEmpty = (value: string | undefined) => {
    const normalized = value?.trim();
    return normalized || undefined;
  };

  if (provider === 'openrouter') {
    return readNonEmpty(env.OPENROUTER_API_KEY) || readNonEmpty(env.AI_API_KEY);
  }
  if (provider === 'ollama') {
    return readNonEmpty(env.OLLAMA_API_KEY) || readNonEmpty(env.AI_API_KEY) || 'ollama';
  }

  return readNonEmpty(env.GROQ_API_KEY) || readNonEmpty(env.AI_API_KEY);
}

export function isAiApiKeyCompatible(provider: AiProvider, apiKey: string) {
  const normalized = apiKey.trim();
  if (!normalized) return true;
  const prefix = _PROVIDERS[provider]?.apiKeyPrefix;
  if (!prefix) return true;
  return normalized.startsWith(prefix);
}

export type UserAiConfigOverride = {
  apiKey?: string | null;
  model?: string | null;
  baseUrl?: string | null;
};

export function getAiProviderConfig(
  env: NodeJS.ProcessEnv = process.env,
  preferredProvider?: AiProvider,
  userConfig?: UserAiConfigOverride
): AiProviderConfig {
  const provider = preferredProvider ?? readAiProvider(env.AI_PROVIDER);
  const p = _PROVIDERS[provider];
  const envApiKey = readApiKey(provider, env);
  const userApiKey = userConfig?.apiKey?.trim();
  const apiKey = userApiKey && isAiApiKeyCompatible(provider, userApiKey) ? userApiKey : envApiKey;

  if (!apiKey) {
    throw new Error(
      provider === 'openrouter'
        ? 'OPENROUTER_API_KEY ou AI_API_KEY nao configurada.'
        : provider === 'groq'
          ? 'GROQ_API_KEY ou AI_API_KEY nao configurada.'
          : 'OLLAMA_API_KEY opcionalmente pode ser definida, mas nao foi possivel montar cliente.'
    );
  }

  if (provider === 'openrouter') {
    return {
      provider,
      apiKey,
      baseURL: userConfig?.baseUrl || env.OPENROUTER_BASE_URL || env.AI_BASE_URL || p.defaultBaseUrl,
      model: userConfig?.model || env.OPENROUTER_MODEL || env.AI_MODEL || p.defaultModel,
      defaultHeaders: {
        ...(env.OPENROUTER_SITE_URL ? { 'HTTP-Referer': env.OPENROUTER_SITE_URL } : {}),
        ...(env.OPENROUTER_APP_NAME ? { 'X-Title': env.OPENROUTER_APP_NAME } : {}),
      },
    };
  }

  if (provider === 'ollama') {
    return {
      provider,
      apiKey,
      baseURL: userConfig?.baseUrl || env.OLLAMA_BASE_URL || env.AI_BASE_URL || p.defaultBaseUrl,
      model: userConfig?.model || env.OLLAMA_MODEL || env.AI_MODEL || p.defaultModel,
    };
  }

  return {
    provider,
    apiKey,
    baseURL: userConfig?.baseUrl || env.GROQ_BASE_URL || env.AI_BASE_URL || p.defaultBaseUrl,
    model: userConfig?.model || env.GROQ_MODEL || env.AI_MODEL || p.defaultModel,
  };
}

export function getAvailableAiProviders(env: NodeJS.ProcessEnv = process.env): AiProvider[] {
  const providers: AiProvider[] = ['ollama'];
  if (env.GROQ_API_KEY || env.AI_API_KEY) providers.push('groq');
  if (env.OPENROUTER_API_KEY || env.AI_API_KEY) providers.push('openrouter');
  return [...new Set(providers)];
}
