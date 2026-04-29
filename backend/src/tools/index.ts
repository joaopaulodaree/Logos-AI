import { z } from 'zod';
import type { ChatCompletionTool } from 'openai/resources/chat/completions';
import { weatherTool } from './weather.tools.js';
import { browserTool } from './browser.tools.js';
import {
  getCardTool,
  getDashboardTool,
  listCardsTool,
  listDatabasesTool,
  listDashboardsTool,
  metabaseQueryPreviewTool,
  searchMetabaseTool,
} from './dashboard.tools.js';

export const availableTools = [
  weatherTool,
  browserTool,
  searchMetabaseTool,
  listDatabasesTool,
  listDashboardsTool,
  listCardsTool,
  getDashboardTool,
  getCardTool,
  metabaseQueryPreviewTool,
];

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

export async function executeTool(toolName: string, rawArgs: string) {
  const tool = availableTools.find((tool) => tool.id === toolName);

  if (!tool?.execute) {
    throw new Error(`Ferramenta desconhecida: ${toolName}`);
  }

  const input = JSON.parse(rawArgs || '{}');
  return tool.execute(input, {} as never);
}
