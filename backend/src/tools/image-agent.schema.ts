import { z } from 'zod';

const imageSearchHypothesisSchema = z.object({
  label: z.string().min(1).max(300),
  confidence: z.enum(['low', 'medium', 'high']),
  rationale: z.string().min(1).max(500).optional(),
});

const imageSearchTargetSchema = z.object({
  attachmentId: z.string().uuid(),
  originalName: z.string().min(1),
  mimeType: z.string().min(1),
  messageId: z.string().uuid().optional(),
});

const imageSearchSearchSchema = z.object({
  query: z.string().min(1).max(500),
  results: z.array(z.object({
    title: z.string(),
    url: z.string().url(),
    snippet: z.string().optional(),
    source: z.string().optional(),
    publishedAt: z.string().optional(),
  })),
});

const imageSearchOutputSchema = z.object({
  success: z.boolean(),
  message: z.string(),
  target: imageSearchTargetSchema.nullable(),
  visualSummary: z.string().min(1).max(2_000).optional(),
  hypotheses: z.array(imageSearchHypothesisSchema),
  queries: z.array(z.string().min(1).max(500)).max(3),
  searches: z.array(imageSearchSearchSchema),
  extracts: z.array(z.object({
    success: z.boolean(),
    message: z.string(),
    url: z.string().url(),
    finalUrl: z.string().url().optional(),
    title: z.string().optional(),
    text: z.string().optional(),
    excerpt: z.string().optional(),
    contentType: z.string().optional(),
    truncated: z.boolean(),
    source: z.object({
      title: z.string(),
      url: z.string().url(),
      snippet: z.string().optional(),
      source: z.string().optional(),
      publishedAt: z.string().optional(),
    }).optional(),
  })),
  sources: z.array(z.object({
    title: z.string(),
    url: z.string().url(),
    snippet: z.string().optional(),
    source: z.string().optional(),
    publishedAt: z.string().optional(),
  })),
  needsClarification: z.boolean().optional(),
});

export const imageAgentRequestSchema = z.object({
  request_id: z.string().min(1),
  input: z.object({
    userQuestion: z.string().min(1).max(2_000),
    hints: z.array(z.string().min(1).max(200)).max(5).optional(),
    target: imageSearchTargetSchema.extend({
      base64Content: z.string().min(1),
    }),
  }),
});

export const imageAgentResponseSchema = z.object({
  output: imageSearchOutputSchema.extend({
    target: imageSearchTargetSchema.nullable(),
    visualSummary: z.string().min(1).max(2_000).optional(),
    hypotheses: z.array(imageSearchHypothesisSchema),
  }),
});

export type ImageAgentRequest = z.infer<typeof imageAgentRequestSchema>;
export type ImageAgentResponse = z.infer<typeof imageAgentResponseSchema>;
