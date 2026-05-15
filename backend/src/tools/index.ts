import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import type { ChatCompletionTool } from 'openai/resources/chat/completions';
import { weatherTool } from './weather.tools.js';
import { browserTool } from './browser.tools.js';
import { imageSearchTool } from './image-search.tool.js';
import { generateDashboardTool } from './generate-dashboard.tool.js';
import { generatePlotTool } from './generate-plot.tool.js';
import { webExtractTool, webSearchTool } from './web.tools.js';
import {
  getCardTool,
  getDashboardTool,
  listCardsTool,
  listDatabasesTool,
  listDashboardsTool,
  metabaseQueryPreviewTool,
  searchMetabaseTool,
} from './dashboard.tools.js';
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

type ToolDefinition = {
  id: string;
  description: string;
  inputSchema?: unknown;
  execute?: (...args: any[]) => Promise<unknown>;
};

const staticTools = [
  weatherTool,
  browserTool,
  imageSearchTool,
  generateDashboardTool,
  generatePlotTool,
  webSearchTool,
  webExtractTool,
  searchMetabaseTool,
  listDatabasesTool,
  listDashboardsTool,
  listCardsTool,
  getDashboardTool,
  getCardTool,
  metabaseQueryPreviewTool,
];

export const availableTools = staticTools as ToolDefinition[];
export const modelTools: ChatCompletionTool[] = availableTools.map((tool) => {
  const schema = zodToJsonSchema(tool.inputSchema as z.ZodTypeAny);
  delete schema.$schema;

  return {
    type: 'function',
    function: {
      name: tool.id,
      description: tool.description,
      parameters: schema,
    },
  };
});

export function resetToolCachesForUser(userId?: string) {
  void userId;
}

export function resetAllToolCaches() {
}

export async function executeTool(
  toolName: string,
  rawArgs: string,
  context?: ToolExecutionContext
): Promise<unknown> {
  const tool = availableTools.find((candidate) => candidate.id === toolName);

  if (!tool?.execute) {
    return { error: `Ferramenta desconhecida: ${toolName}` };
  }

  let input: unknown;
  try {
    input = JSON.parse(rawArgs || '{}');
  } catch {
    return { error: `Argumentos com formato inválido para ${toolName}. Não foi possível processar a requisição.` };
  }

  try {
    return await tool.execute(input, (context ?? {}) as never);
  } catch (error) {
    const message = error instanceof Error ? error.message : `Ferramenta ${toolName} falhou inesperadamente.`;
    return { error: message };
  }
}
