import { createTool } from '@mastra/core/tools';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { runBrowserAgent } from '../services/browser-agent.client.js';
import { browserAgentRequestSchema } from './browser-agent.schema.js';

export const browserTool = createTool({
  id: 'open_browser',
  description: 'Open a URL in the default web browser',
  inputSchema: z.object({
    url: z.string().url().describe('The URL to open'),
  }),
  outputSchema: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
  execute: async (inputData, context: unknown) => {
    const request = browserAgentRequestSchema.parse({
      request_id: randomUUID(),
      input: { url: inputData.url },
    });
    const signal =
      context && typeof context === 'object' && (context as { signal?: unknown }).signal instanceof AbortSignal
        ? (context as { signal?: AbortSignal }).signal
        : undefined;
    const response = await runBrowserAgent(request, signal);
    if (!response?.output) {
      return { success: false, message: 'Browser agent indisponivel.' };
    }
    return response.output;
  },
});
