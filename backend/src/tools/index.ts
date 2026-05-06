import { z } from 'zod';
import type { ChatCompletionTool } from 'openai/resources/chat/completions';
import { weatherTool } from './weather.tools.js';
import { browserTool } from './browser.tools.js';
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
type ToolDefinition = {
  id: string;
  description: string;
  inputSchema?: unknown;
  execute?: (...args: any[]) => Promise<unknown>;
};

const staticTools: ToolDefinition[] = [
  weatherTool,
  browserTool,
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

export const availableTools = staticTools;
export const modelTools: ChatCompletionTool[] = availableTools.map((tool) => {
  const schema = z.toJSONSchema(tool.inputSchema as z.ZodTypeAny);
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
  context?: { userId?: string; signal?: AbortSignal }
) {
  const tool = availableTools.find((candidate) => candidate.id === toolName);

  if (!tool?.execute) {
    throw new Error(`Ferramenta desconhecida: ${toolName}`);
  }

  const input = JSON.parse(rawArgs || '{}');
  return tool.execute(input, context as never);
}
