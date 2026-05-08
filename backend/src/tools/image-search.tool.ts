import { createTool } from '@mastra/core/tools';
import { z } from 'zod';

import { runImageSearch } from '../services/image-search.service.js';
import type { WebExtractOutput, WebSource } from './web.tools.js';

export const imageSearchHypothesisSchema = z.object({
  label: z.string().min(1).max(300),
  confidence: z.enum(['low', 'medium', 'high']),
  rationale: z.string().min(1).max(500).optional(),
});

export const imageSearchInputSchema = z.object({
  userQuestion: z.string().min(1).max(2_000).describe('User question about attached image.'),
  targetAttachmentId: z.union([z.string().uuid(), z.literal('')]).optional(),
  targetMessageId: z.union([z.string().uuid(), z.literal('')]).optional(),
  hints: z.array(z.string().min(1).max(200)).max(5).optional(),
});

export const imageSearchTargetSchema = z.object({
  attachmentId: z.string().uuid(),
  originalName: z.string().min(1),
  mimeType: z.string().min(1),
  messageId: z.string().uuid().optional(),
});

export const imageSearchSearchSchema = z.object({
  query: z.string().min(1).max(500),
  results: z.array(z.custom<WebSource>()),
});

export const imageSearchOutputSchema = z.object({
  success: z.boolean(),
  message: z.string(),
  target: imageSearchTargetSchema.nullable(),
  visualSummary: z.string().min(1).max(2_000).optional(),
  hypotheses: z.array(imageSearchHypothesisSchema),
  queries: z.array(z.string().min(1).max(500)).max(3),
  searches: z.array(imageSearchSearchSchema),
  extracts: z.array(z.custom<WebExtractOutput>()),
  sources: z.array(z.custom<WebSource>()),
  needsClarification: z.boolean().optional(),
});

export type ImageSearchHypothesis = z.infer<typeof imageSearchHypothesisSchema>;
export type ImageSearchInput = z.infer<typeof imageSearchInputSchema>;
export type ImageSearchTarget = z.infer<typeof imageSearchTargetSchema>;
export type ImageSearchSearch = z.infer<typeof imageSearchSearchSchema>;
export type ImageSearchOutput = z.infer<typeof imageSearchOutputSchema>;

export const imageSearchTool = createTool({
  id: 'image_search',
  description:
    'Analyze one explicitly referenced attached image, generate web search queries, and return related sources for factual confirmation.',
  inputSchema: imageSearchInputSchema,
  outputSchema: imageSearchOutputSchema,
  execute: async (inputData, context) => {
    const input = imageSearchInputSchema.parse(inputData);
    return runImageSearch(input, context as never);
  },
});
