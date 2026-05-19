import { z } from 'zod';

const spreadsheetAnalysisTargetSchema = z.object({
  attachmentId: z.string().min(1),
  originalName: z.string().min(1),
  mimeType: z.string().min(1),
  messageId: z.string().uuid().optional().nullable(),
  base64Content: z.string().min(1),
});

const spreadsheetDataPointSchema = z.object({
  label: z.string(),
  value: z.string(),
});

const spreadsheetAnalysisOutputSchema = z.object({
  success: z.boolean(),
  message: z.string(),
  rowCount: z.number().optional().nullable(),
  columnCount: z.number().optional().nullable(),
  columns: z.array(z.string()).default([]),
  summary: z.string().optional().nullable(),
  dataPoints: z.array(spreadsheetDataPointSchema).default([]),
  insights: z.array(z.string()).default([]),
  suggestions: z.array(z.string()).default([]),
  availableSheets: z.array(z.string()).default([]),
  confidence: z.enum(['low', 'medium', 'high']).default('low'),
});

export const spreadsheetAgentRequestSchema = z.object({
  request_id: z.string().min(1),
  input: z.object({
    userQuestion: z.string(),
    target: spreadsheetAnalysisTargetSchema,
  }),
  ai_provider: z.string().optional().nullable(),
  ai_config: z.record(z.unknown()).optional().nullable(),
});

export const spreadsheetAgentResponseSchema = z.object({
  output: spreadsheetAnalysisOutputSchema,
});

export type SpreadsheetAgentRequest = z.infer<typeof spreadsheetAgentRequestSchema>;
export type SpreadsheetAgentResponse = z.infer<typeof spreadsheetAgentResponseSchema>;
export type SpreadsheetAnalysisTarget = z.infer<typeof spreadsheetAnalysisTargetSchema>;
export type SpreadsheetAnalysisOutput = z.infer<typeof spreadsheetAnalysisOutputSchema>;
