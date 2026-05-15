import { createTool } from '@mastra/core/tools';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import open from 'open';
import { runBrowserAgent } from '../services/browser-agent.client.js';
import { browserAgentRequestSchema } from './browser-agent.schema.js';

function readBooleanFlag(value: string | undefined, fallback: boolean) {
  if (value === undefined) return fallback;
  const normalized = value.trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
  return fallback;
}

function isBrowserAgentEnabled(env: NodeJS.ProcessEnv = process.env) {
  return readBooleanFlag(env.AGENT_BROWSER_ENABLED, false);
}

function isBrowserFallbackEnabled(env: NodeJS.ProcessEnv = process.env) {
  return readBooleanFlag(env.AGENT_BROWSER_FALLBACK_LEGACY, true);
}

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
    if (isBrowserAgentEnabled()) {
      const request = browserAgentRequestSchema.parse({
        request_id: randomUUID(),
        input: { url: inputData.url },
      });
      const signal =
        context && typeof context === 'object' && (context as { signal?: unknown }).signal instanceof AbortSignal
          ? (context as { signal?: AbortSignal }).signal
          : undefined;
      const response = await runBrowserAgent(request, signal);
      if (response?.output) {
        return response.output;
      }
      if (!isBrowserFallbackEnabled()) {
        return {
          success: false,
          message: 'Browser agent indisponivel e fallback legado desativado.',
        };
      }
    }

    try {
      await open(inputData.url);
      return {
        success: true,
        message: `Opened ${inputData.url} in your default browser`,
      };
    } catch (error) {
      return {
        success: false,
        message: `Failed to open browser: ${error}`,
      };
    }
  },
});
