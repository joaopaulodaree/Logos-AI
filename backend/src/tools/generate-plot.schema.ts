import { z } from 'zod';

export const plotChartTypeSchema = z.enum([
  'bar',
  'line',
  'scatter',
  'pie',
  'donut',
  'histogram',
]);

export const plotSourceTypeSchema = z.enum([
  'message_text',
  'attachment',
  'conversation_context',
]);

export const plotErrorCodeSchema = z.enum([
  'NO_DATA',
  'AMBIGUOUS_DATA',
  'UNSUPPORTED_DATA',
  'PLOT_FAILED',
  'AGENT_UNAVAILABLE',
  'VALIDATION_FAILED',
]);

export const plotErrorSchema = z.object({
  code: plotErrorCodeSchema,
  cause: z.string().min(1),
  recoverable: z.boolean(),
  clarificationPrompt: z.string().min(1).optional(),
});

export const plotSpecSchema = z.object({
  chartType: plotChartTypeSchema,
  x: z.string().min(1).optional(),
  y: z.string().min(1).optional(),
  series: z.array(z.string().min(1)).optional(),
  rationale: z.string().min(1).optional(),
});

export const plotDatasetSummarySchema = z.object({
  sourceType: plotSourceTypeSchema,
  attachmentId: z.string().min(1).optional(),
  attachmentName: z.string().min(1).optional(),
  rowCount: z.number().int().nonnegative().optional(),
  columnCount: z.number().int().nonnegative().optional(),
});

export const plotImageSchema = z.object({
  mimeType: z.literal('image/png'),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  sizeBytes: z.number().int().positive(),
  endpoint: z.string().min(1),
});

export const plotToolReadyResultSchema = z.object({
  kind: z.literal('plot_image'),
  version: z.literal('1'),
  status: z.literal('ready'),
  message: z.string().min(1),
  title: z.string().min(1),
  artifactId: z.string().min(1),
  image: plotImageSchema,
  plot: plotSpecSchema,
  dataset: plotDatasetSummarySchema.optional(),
});

export const plotToolErrorResultSchema = z.object({
  kind: z.literal('plot_image'),
  version: z.literal('1'),
  status: z.literal('error'),
  message: z.string().min(1),
  error: plotErrorSchema,
});

export const plotToolResultSchema = z.discriminatedUnion('status', [
  plotToolReadyResultSchema,
  plotToolErrorResultSchema,
]);

export const plotAgentMessageSchema = z.object({
  id: z.string().min(1).optional(),
  role: z.enum(['system', 'user', 'assistant', 'tool']),
  content: z.string(),
});

export const plotAttachmentContextSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  mimeType: z.string().min(1),
  sizeBytes: z.number().int().nonnegative(),
  extractedText: z.string().optional(),
  processingStatus: z.enum(['ready', 'error', 'unsupported']),
  processingError: z.string().min(1).optional(),
});

export const plotLimitsSchema = z.object({
  maxInputBytes: z.number().int().positive(),
  maxRows: z.number().int().positive(),
  maxPngBytes: z.number().int().positive(),
});

export const plotAgentRequestSchema = z.object({
  request_id: z.string().min(1),
  chat_id: z.string().min(1),
  user_id: z.string().min(1),
  ai_provider: z.enum(['groq', 'openrouter', 'ollama']).optional(),
  locale: z.string().min(1).default('pt-BR'),
  prompt: z.string().min(1),
  conversation_context: z.array(plotAgentMessageSchema).default([]),
  attachments: z.array(plotAttachmentContextSchema).default([]),
  limits: plotLimitsSchema,
});

const plotAgentReadyResponseSchema = z.object({
  status: z.literal('ready'),
  message: z.string().min(1),
  title: z.string().min(1),
  png_base64: z.string().min(1),
  mime_type: z.literal('image/png'),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  size_bytes: z.number().int().positive(),
  plot: plotSpecSchema,
  dataset: plotDatasetSummarySchema.nullable().optional(),
  error: z.null().optional(),
});

const plotAgentErrorResponseSchema = z.object({
  status: z.literal('error'),
  message: z.string().min(1),
  title: z.null().optional(),
  png_base64: z.null().optional(),
  mime_type: z.null().optional(),
  width: z.null().optional(),
  height: z.null().optional(),
  size_bytes: z.null().optional(),
  plot: z.null().optional(),
  dataset: plotDatasetSummarySchema.optional(),
  error: plotErrorSchema,
});

export const plotAgentResponseSchema = z.discriminatedUnion('status', [
  plotAgentReadyResponseSchema,
  plotAgentErrorResponseSchema,
]);

export type PlotChartType = z.infer<typeof plotChartTypeSchema>;
export type PlotErrorCode = z.infer<typeof plotErrorCodeSchema>;
export type PlotError = z.infer<typeof plotErrorSchema>;
export type PlotSpec = z.infer<typeof plotSpecSchema>;
export type PlotDatasetSummary = z.infer<typeof plotDatasetSummarySchema>;
export type PlotToolResult = z.infer<typeof plotToolResultSchema>;
export type PlotAgentRequest = z.infer<typeof plotAgentRequestSchema>;
export type PlotAgentResponse = z.infer<typeof plotAgentResponseSchema>;
