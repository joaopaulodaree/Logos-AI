import { z } from 'zod';

import {
  webExtractInputSchema,
  webExtractOutputSchema,
  webSearchInputSchema,
  webSearchOutputSchema,
} from './web.schemas.js';

export const webAgentOperationSchema = z.enum(['search', 'extract']);

const webAgentBaseRequestSchema = z.object({
  operation: webAgentOperationSchema,
  request_id: z.string().min(1),
});

export const webAgentSearchRequestSchema = webAgentBaseRequestSchema.extend({
  operation: z.literal('search'),
  input: webSearchInputSchema,
});

export const webAgentExtractRequestSchema = webAgentBaseRequestSchema.extend({
  operation: z.literal('extract'),
  input: webExtractInputSchema,
});

export const webAgentRequestSchema = z.discriminatedUnion('operation', [
  webAgentSearchRequestSchema,
  webAgentExtractRequestSchema,
]);

export const webAgentSearchResponseSchema = z.object({
  operation: z.literal('search'),
  output: webSearchOutputSchema,
});

export const webAgentExtractResponseSchema = z.object({
  operation: z.literal('extract'),
  output: webExtractOutputSchema,
});

export const webAgentResponseSchema = z.discriminatedUnion('operation', [
  webAgentSearchResponseSchema,
  webAgentExtractResponseSchema,
]);

export type WebAgentRequest = z.infer<typeof webAgentRequestSchema>;
export type WebAgentSearchRequest = z.infer<typeof webAgentSearchRequestSchema>;
export type WebAgentExtractRequest = z.infer<typeof webAgentExtractRequestSchema>;

export type WebAgentResponse = z.infer<typeof webAgentResponseSchema>;
export type WebAgentSearchResponse = z.infer<typeof webAgentSearchResponseSchema>;
export type WebAgentExtractResponse = z.infer<typeof webAgentExtractResponseSchema>;
