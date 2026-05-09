import type { z } from 'zod';
import type {
  generatedDashboardArtifactKindSchema,
  generatedDashboardArtifactStatusSchema,
  generatedDashboardBlockLayoutSchema,
  generatedDashboardBlockSchema,
  generatedDashboardDatasetSummarySchema,
  generatedDashboardExportCapabilitySchema,
  generatedDashboardExportFormatSchema,
  generatedDashboardToolResultSchema,
} from '../tools/generate-dashboard.schema.js';

export type GeneratedDashboardArtifactKind = z.infer<typeof generatedDashboardArtifactKindSchema>;

export type GeneratedDashboardArtifactStatus = z.infer<
  typeof generatedDashboardArtifactStatusSchema
>;

export type GeneratedDashboardExportFormat = z.infer<typeof generatedDashboardExportFormatSchema>;

export type GeneratedDashboardExportTarget = z.infer<
  typeof generatedDashboardExportCapabilitySchema
>;

export type GeneratedDashboardBlockLayout = z.infer<
  typeof generatedDashboardBlockLayoutSchema
>;

export type GeneratedDashboardDatasetSummary = z.infer<
  typeof generatedDashboardDatasetSummarySchema
>;

export type GeneratedDashboardBlock = z.infer<typeof generatedDashboardBlockSchema>;

export type GeneratedDashboardToolResult = z.infer<typeof generatedDashboardToolResultSchema>;
