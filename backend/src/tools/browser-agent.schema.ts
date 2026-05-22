import { z } from 'zod';

export const browserAgentRequestSchema = z.object({
  request_id: z.string().min(1),
  input: z.object({
    url: z.string().url(),
  }),
});

export const browserAgentResponseSchema = z.object({
  output: z.object({
    success: z.boolean(),
    message: z.string(),
  }),
});

export type BrowserAgentRequest = z.infer<typeof browserAgentRequestSchema>;
export type BrowserAgentResponse = z.infer<typeof browserAgentResponseSchema>;
