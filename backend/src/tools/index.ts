import type { AiProvider } from '../services/ai-provider.config.js';
import { generatePlotTool } from './generate-plot.tool.js';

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

type ToolDefinition = {
  id: string;
  description: string;
  inputSchema?: unknown;
  execute?: (...args: any[]) => Promise<unknown>;
};

export const availableTools: ToolDefinition[] = [
  generatePlotTool,
];

export function resetToolCachesForUser(userId?: string) {
  void userId;
}

export function resetAllToolCaches() {
}
