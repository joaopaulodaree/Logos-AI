import { createTool } from '@mastra/core/tools';
import { randomUUID } from 'node:crypto';
import { runWebAgent } from '../services/web-agent.client.js';
import {
  webAgentExtractRequestSchema,
  webAgentSearchRequestSchema,
} from './web-agent.schema.js';
import {
  DEFAULT_WEB_SEARCH_COUNT,
  webExtractInputSchema,
  webExtractOutputSchema,
  webSearchInputSchema,
  webSearchOutputSchema,
  webSearchProviderSchema,
  webSourceSchema,
  type WebExtractInput,
  type WebExtractOutput,
  type WebSearchInput,
  type WebSearchOutput,
  type WebSearchProvider,
  type WebSource,
} from './web.schemas.js';

export {
  webSearchProviderSchema,
  webSearchInputSchema,
  webSourceSchema,
  webSearchOutputSchema,
  webExtractInputSchema,
  webExtractOutputSchema,
};
export type {
  WebSearchProvider,
  WebSearchInput,
  WebSource,
  WebSearchOutput,
  WebExtractInput,
  WebExtractOutput,
};

function normalizeOptionalInt(value: number | string | undefined) {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return Number.parseInt(value, 10);
  return undefined;
}

function normalizeWebSearchInput(input: WebSearchInput): WebSearchInput {
  return {
    ...input,
    count: normalizeOptionalInt(input.count) ?? DEFAULT_WEB_SEARCH_COUNT,
  };
}

function normalizeWebExtractInput(input: WebExtractInput): WebExtractInput {
  return {
    ...input,
    maxChars: normalizeOptionalInt(input.maxChars),
  };
}

function getAbortSignal(context: unknown) {
  if (!context || typeof context !== 'object') return undefined;
  const signal = (context as { signal?: unknown }).signal;
  return signal instanceof AbortSignal ? signal : undefined;
}

export const webSearchTool = createTool({
  id: 'web_search',
  description:
    'Search the public web for current or external information. Returns source URLs and snippets for citation.',
  inputSchema: webSearchInputSchema,
  outputSchema: webSearchOutputSchema,
  execute: async (inputData, context: unknown) => {
    const input = normalizeWebSearchInput(webSearchInputSchema.parse(inputData));
    const signal = getAbortSignal(context);

    try {
      const agentRequest = webAgentSearchRequestSchema.parse({
        operation: 'search',
        request_id: randomUUID(),
        input,
      });
      const agentResponse = await runWebAgent(agentRequest, signal);

      if (agentResponse?.operation === 'search') {
        return agentResponse.output;
      }

      return {
        success: false,
        message: 'Web agent indisponivel.',
        query: input.query,
        provider: 'brave' as WebSearchProvider,
        results: [],
      };
    } catch (error) {
      return {
        success: false,
        message: error instanceof Error ? error.message : 'Busca web falhou.',
        query: input.query,
        provider: 'brave' as WebSearchProvider,
        results: [],
      };
    }
  },
});

export const webExtractTool = createTool({
  id: 'web_extract',
  description:
    'Extract readable text from one public HTTP(S) URL. Use after web_search or when the user provides a URL.',
  inputSchema: webExtractInputSchema,
  outputSchema: webExtractOutputSchema,
  execute: async (inputData, context: unknown) => {
    const input = normalizeWebExtractInput(webExtractInputSchema.parse(inputData));
    const signal = getAbortSignal(context);

    try {
      const agentRequest = webAgentExtractRequestSchema.parse({
        operation: 'extract',
        request_id: randomUUID(),
        input,
      });
      const agentResponse = await runWebAgent(agentRequest, signal);

      if (agentResponse?.operation === 'extract') {
        return agentResponse.output;
      }

      return {
        success: false,
        message: 'Web agent indisponivel.',
        url: input.url,
        truncated: false,
      };
    } catch (error) {
      return {
        success: false,
        message: error instanceof Error ? error.message : 'Extracao web falhou.',
        url: input.url,
        truncated: false,
      };
    }
  },
});

