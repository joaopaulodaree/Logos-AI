import { z } from 'zod';

export const webSearchProviderSchema = z.enum(['brave', 'tavily']);
export type WebSearchProvider = z.infer<typeof webSearchProviderSchema>;

const intOrNumericStringSchema = (
  min: number,
  max: number,
  fieldName: string
) =>
  z
    .union([
      z.number().int().min(min).max(max),
      z.string().regex(/^\d+$/, `${fieldName} must be an integer string.`),
    ]);

export const webSearchInputSchema = z.object({
  query: z.string().min(1).max(500).describe('Search query'),
  count: intOrNumericStringSchema(1, 10, 'count')
    .default(5)
    .describe('Maximum number of results'),
  country: z.string().min(2).max(2).optional().describe('ISO 3166-1 alpha-2 country code'),
  language: z.string().min(2).max(8).optional().describe('Search language code'),
});

export const webSourceSchema = z.object({
  title: z.string(),
  url: z.string().url(),
  snippet: z.string().optional(),
  source: z.string().optional(),
  publishedAt: z.string().optional(),
});

export const webSearchOutputSchema = z.object({
  success: z.boolean(),
  message: z.string(),
  query: z.string(),
  provider: webSearchProviderSchema,
  results: z.array(webSourceSchema),
});

export const webExtractInputSchema = z.object({
  url: z.string().url().describe('Public HTTP(S) URL to extract'),
  maxChars: intOrNumericStringSchema(1000, 30000, 'maxChars').optional(),
});

export const webExtractOutputSchema = z.object({
  success: z.boolean(),
  message: z.string(),
  url: z.string().url(),
  finalUrl: z.string().url().optional(),
  title: z.string().optional(),
  text: z.string().optional(),
  excerpt: z.string().optional(),
  contentType: z.string().optional(),
  truncated: z.boolean(),
  source: webSourceSchema.optional(),
});

export type WebSearchInput = z.infer<typeof webSearchInputSchema>;
export type WebSource = z.infer<typeof webSourceSchema>;
export type WebSearchOutput = z.infer<typeof webSearchOutputSchema>;
export type WebExtractInput = z.infer<typeof webExtractInputSchema>;
export type WebExtractOutput = z.infer<typeof webExtractOutputSchema>;

export const DEFAULT_WEB_SEARCH_PROVIDER: WebSearchProvider = 'brave';
export const DEFAULT_WEB_SEARCH_COUNT = 5;
export const DEFAULT_WEB_EXTRACT_MAX_CHARS = 12_000;
