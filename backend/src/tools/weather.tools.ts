import { createTool } from '@mastra/core/tools';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { runWeatherAgent } from '../services/weather-agent.client.js';
import { weatherAgentRequestSchema } from './weather-agent.schema.js';

export const weatherTool = createTool({
  id: 'get_weather',
  description: 'Get current weather for a location',
  inputSchema: z.object({
    location: z.string().describe('City name'),
  }),
  outputSchema: z.object({
    temperature: z.number(),
    feelsLike: z.number(),
    humidity: z.number(),
    windSpeed: z.number(),
    windGust: z.number(),
    conditions: z.string(),
    location: z.string(),
  }),
  execute: async (inputData, context: unknown) => {
    const request = weatherAgentRequestSchema.parse({
      request_id: randomUUID(),
      input: { location: inputData.location },
    });
    const signal =
      context && typeof context === 'object' && (context as { signal?: unknown }).signal instanceof AbortSignal
        ? (context as { signal?: AbortSignal }).signal
        : undefined;
    const response = await runWeatherAgent(request, signal);
    if (!response?.output) {
      throw new Error('Weather agent indisponivel.');
    }
    return response.output;
  },
});
