import { z } from 'zod';

export const generatedDashboardArtifactKindSchema = z.enum([
  'dashboard',
  'chart',
  'table',
  'kpi',
  'error',
]);

export const generatedDashboardArtifactStatusSchema = z.enum(['ready', 'partial', 'error']);

export const generatedDashboardExportFormatSchema = z.enum(['pdf', 'xlsx']);

export const generatedDashboardExportScopeSchema = z.enum(['block', 'dashboard', 'dataset']);

export const generatedDashboardSourceTypeSchema = z.enum([
  'attachment',
  'message_text',
  'conversation_context',
]);

export const generatedDashboardLayoutModeSchema = z.enum(['grid', 'stack', 'tabs']);

export const generatedDashboardChartTypeSchema = z.enum([
  'bar',
  'line',
  'area',
  'pie',
  'donut',
  'scatter',
  'combo',
]);

export const generatedDashboardAggregationSchema = z.enum([
  'sum',
  'avg',
  'count',
  'count_distinct',
  'min',
  'max',
  'none',
]);

export const generatedDashboardValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
  z.array(z.union([z.string(), z.number(), z.boolean(), z.null()])),
]);

export const generatedDashboardBlockLayoutSchema = z.object({
  x: z.number().int().min(0).optional(),
  y: z.number().int().min(0).optional(),
  w: z.number().int().positive().optional(),
  h: z.number().int().positive().optional(),
  minW: z.number().int().positive().optional(),
  minH: z.number().int().positive().optional(),
});

export const generatedDashboardLayoutSchema = z.object({
  mode: generatedDashboardLayoutModeSchema.default('grid'),
  columns: z.number().int().positive().max(24).optional(),
  rowHeight: z.number().positive().optional(),
  gap: z.number().nonnegative().optional(),
});

export const generatedDashboardExportCapabilitySchema = z.object({
  format: generatedDashboardExportFormatSchema,
  label: z.string().min(1).optional(),
  scope: generatedDashboardExportScopeSchema.default('block'),
  artifactId: z.string().min(1).optional(),
  endpoint: z.string().min(1).optional(),
  fileName: z.string().min(1).optional(),
  targetBlockIds: z.array(z.string().min(1)).optional(),
});

export const generatedDashboardDatasetSummarySchema = z.object({
  id: z.string().min(1).optional(),
  sourceType: generatedDashboardSourceTypeSchema,
  attachmentId: z.string().min(1).optional(),
  attachmentName: z.string().min(1).optional(),
  sheetName: z.string().min(1).optional(),
  rowCount: z.number().int().nonnegative().optional(),
  columnCount: z.number().int().nonnegative().optional(),
  truncated: z.boolean().optional(),
});

export const generatedDashboardDatasetRefSchema = z.object({
  datasetId: z.string().min(1).optional(),
  rowStart: z.number().int().nonnegative().optional(),
  rowEnd: z.number().int().nonnegative().optional(),
  rowCount: z.number().int().nonnegative().optional(),
  sampled: z.boolean().optional(),
});

export const generatedDashboardFilterOptionSchema = z.object({
  label: z.string().min(1),
  value: generatedDashboardValueSchema,
});

export const generatedDashboardFilterSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  column: z.string().min(1),
  type: z.enum(['select', 'multi_select', 'date_range', 'number_range']),
  defaultValue: generatedDashboardValueSchema.optional(),
  options: z.array(generatedDashboardFilterOptionSchema).optional(),
});

export const generatedDashboardMetricSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  aggregation: generatedDashboardAggregationSchema.default('none'),
  format: z.string().min(1).optional(),
});

export const generatedDashboardDimensionSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  type: z.enum(['string', 'number', 'date', 'boolean']).optional(),
});

export const generatedDashboardChartSeriesSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  type: generatedDashboardChartTypeSchema.optional(),
  color: z.string().min(1).optional(),
  format: z.string().min(1).optional(),
});

export const generatedDashboardChartAxisSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  type: z.enum(['category', 'number', 'date']),
  format: z.string().min(1).optional(),
});

export const generatedDashboardChartDatumSchema = z.record(z.string(), generatedDashboardValueSchema);

export const generatedDashboardTableColumnSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  type: z.enum(['string', 'number', 'date', 'boolean']).optional(),
  format: z.string().min(1).optional(),
  sortable: z.boolean().optional(),
});

export const generatedDashboardTableSortSchema = z.object({
  column: z.string().min(1),
  direction: z.enum(['asc', 'desc']),
});

export const generatedDashboardTableRowSchema = z.record(z.string(), generatedDashboardValueSchema);

export const generatedDashboardKpiTrendSchema = z.object({
  direction: z.enum(['up', 'down', 'flat']),
  value: z.number().optional(),
  label: z.string().min(1).optional(),
});

const generatedDashboardBaseBlockSchema = z.object({
  id: z.string().min(1),
  kind: generatedDashboardArtifactKindSchema,
  title: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  layout: generatedDashboardBlockLayoutSchema.optional(),
  dataset: generatedDashboardDatasetRefSchema.optional(),
  exports: z.array(generatedDashboardExportCapabilitySchema).optional(),
});

export const generatedDashboardContainerBlockSchema = generatedDashboardBaseBlockSchema.extend({
  kind: z.literal('dashboard'),
  render: z.object({
    layout: generatedDashboardLayoutSchema.default({ mode: 'grid' }),
    blockIds: z.array(z.string().min(1)).min(1),
    filters: z.array(generatedDashboardFilterSchema).optional(),
    narrative: z.string().min(1).optional(),
  }),
});

export const generatedDashboardChartBlockSchema = generatedDashboardBaseBlockSchema.extend({
  kind: z.literal('chart'),
  render: z.object({
    chartType: generatedDashboardChartTypeSchema,
    xAxis: generatedDashboardChartAxisSchema,
    yAxis: generatedDashboardChartAxisSchema.optional(),
    series: z.array(generatedDashboardChartSeriesSchema).min(1),
    dimensions: z.array(generatedDashboardDimensionSchema).optional(),
    metrics: z.array(generatedDashboardMetricSchema).optional(),
    filters: z.array(generatedDashboardFilterSchema).optional(),
    data: z.array(generatedDashboardChartDatumSchema),
    emptyState: z.string().min(1).optional(),
  }),
});

export const generatedDashboardTableBlockSchema = generatedDashboardBaseBlockSchema.extend({
  kind: z.literal('table'),
  render: z.object({
    columns: z.array(generatedDashboardTableColumnSchema).min(1),
    rows: z.array(generatedDashboardTableRowSchema),
    defaultSort: generatedDashboardTableSortSchema.optional(),
    filters: z.array(generatedDashboardFilterSchema).optional(),
    summary: z.string().min(1).optional(),
    emptyState: z.string().min(1).optional(),
  }),
});

export const generatedDashboardKpiBlockSchema = generatedDashboardBaseBlockSchema.extend({
  kind: z.literal('kpi'),
  render: z.object({
    metric: generatedDashboardMetricSchema,
    value: generatedDashboardValueSchema,
    previousValue: generatedDashboardValueSchema.optional(),
    trend: generatedDashboardKpiTrendSchema.optional(),
    comparisonLabel: z.string().min(1).optional(),
    sparkline: z.array(z.number()).optional(),
  }),
});

export const generatedDashboardErrorBlockSchema = generatedDashboardBaseBlockSchema.extend({
  kind: z.literal('error'),
  render: z.object({
    code: z.string().min(1),
    message: z.string().min(1),
    detail: z.string().min(1).optional(),
    recoverable: z.boolean().default(true),
    suggestions: z.array(z.string().min(1)).optional(),
  }),
});

export const generatedDashboardBlockSchema = z.discriminatedUnion('kind', [
  generatedDashboardContainerBlockSchema,
  generatedDashboardChartBlockSchema,
  generatedDashboardTableBlockSchema,
  generatedDashboardKpiBlockSchema,
  generatedDashboardErrorBlockSchema,
]);

export const generatedDashboardToolResultSchema = z.object({
  kind: z.literal('generated_dashboard_artifacts'),
  version: z.literal('1'),
  status: generatedDashboardArtifactStatusSchema,
  message: z.string().min(1),
  title: z.string().min(1).optional(),
  summary: z.string().min(1).optional(),
  dataset: generatedDashboardDatasetSummarySchema.optional(),
  layout: generatedDashboardLayoutSchema.optional(),
  exports: z.array(generatedDashboardExportCapabilitySchema).optional(),
  blocks: z.array(generatedDashboardBlockSchema).min(1),
});

export type GeneratedDashboardToolResultSchema = z.infer<typeof generatedDashboardToolResultSchema>;
