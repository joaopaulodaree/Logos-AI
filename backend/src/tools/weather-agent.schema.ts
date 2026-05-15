import { z } from 'zod';

export const weatherAgentRequestSchema = z.object({
  request_id: z.string().min(1),
  input: z.object({
    location: z.string().min(1),
  }),
});

export const weatherAgentResponseSchema = z.object({
  output: z.object({
    temperature: z.number(),
    feelsLike: z.number(),
    humidity: z.number(),
    windSpeed: z.number(),
    windGust: z.number(),
    conditions: z.string(),
    location: z.string(),
  }),
});

export type WeatherAgentRequest = z.infer<typeof weatherAgentRequestSchema>;
export type WeatherAgentResponse = z.infer<typeof weatherAgentResponseSchema>;
