import type { AiProvider } from '../services/ai-provider.config.js';

export type ToolExecutionContext = {
  chatId?: string;
  userId?: string;
  aiProvider?: AiProvider;
  signal?: AbortSignal;
  messages?: Array<{
    id?: string;
    role: 'system' | 'user' | 'assistant';
    content: string;
  }>;
};

export function resetToolCachesForUser(userId?: string) {
  void userId;
}

export function resetAllToolCaches() {
}
