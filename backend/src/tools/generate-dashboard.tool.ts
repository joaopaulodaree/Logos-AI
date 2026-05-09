import { createTool } from '@mastra/core/tools';
import { z } from 'zod';

import { runGenerateDashboard } from '../services/dashboard-generation.service.js';
import { generatedDashboardToolResultSchema } from './generate-dashboard.schema.js';

export const generateDashboardInputSchema = z.object({
  userRequest: z
    .string()
    .min(1)
    .max(4_000)
    .describe('Pedido do usuario para gerar dashboard, grafico ou tabela a partir dos dados do chat.'),
  targetAttachmentId: z.union([z.string().uuid(), z.literal('')]).optional(),
  targetMessageId: z.union([z.string().uuid(), z.literal('')]).optional(),
});

export type GenerateDashboardInput = z.infer<typeof generateDashboardInputSchema>;

export const generateDashboardTool = createTool({
  id: 'generate_dashboard',
  description:
    'Resolve tabular data from the current chat and generate declarative dashboard, chart, table, or KPI artifacts.',
  inputSchema: generateDashboardInputSchema,
  outputSchema: generatedDashboardToolResultSchema,
  execute: async (inputData, context) => {
    const input = generateDashboardInputSchema.parse(inputData);
    return runGenerateDashboard(input, context as never);
  },
});
