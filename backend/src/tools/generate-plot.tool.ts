import { randomUUID } from 'node:crypto';

import { createTool } from '@mastra/core/tools';
import { z } from 'zod';

import {
  getAttachmentsByIdsForChat,
  getLatestDatasetAttachmentsForChat,
  type AttachmentRecord,
} from '../services/attachments.repository.js';
import { isDashboardDatasetAttachmentExtension } from '../services/file-processing.service.js';
import { runPlotAgent } from '../services/plot-agent.client.js';
import { persistPlotArtifact } from '../services/plot-artifacts.repository.js';
import {
  plotAgentRequestSchema,
  plotToolResultSchema,
  type PlotAgentRequest,
  type PlotError,
  type PlotToolResult,
} from './generate-plot.schema.js';
import type { ToolExecutionContext } from './index.js';

const PLOT_LIMITS = {
  maxInputBytes: 1_000_000,
  maxRows: 10_000,
  maxPngBytes: 2_000_000,
};

export const generatePlotInputSchema = z.object({
  userRequest: z
    .string()
    .min(1)
    .max(4_000)
    .describe('Prompt/intencao do usuario para gerar um grafico PNG estatico.'),
  targetAttachmentId: z.union([z.string().uuid(), z.literal('')]).optional(),
});

export type GeneratePlotInput = z.infer<typeof generatePlotInputSchema>;

export const generatePlotTool = createTool({
  id: 'generate_plot',
  description: 'Generate one static PNG plot from tabular data in the current chat.',
  inputSchema: generatePlotInputSchema,
  outputSchema: plotToolResultSchema,
  execute: async (inputData, context) => {
    const input = generatePlotInputSchema.parse(inputData);
    return runGeneratePlot(input, context as ToolExecutionContext);
  },
});

export async function runGeneratePlot(
  input: GeneratePlotInput,
  context?: ToolExecutionContext
): Promise<PlotToolResult> {
  const chatId = context?.chatId;
  const userId = context?.userId;

  if (!chatId || !userId) {
    return buildErrorResult('Nao foi possivel gerar o grafico sem contexto do chat.', {
      code: 'VALIDATION_FAILED',
      cause: 'Missing chatId or userId in tool execution context.',
      recoverable: true,
    });
  }

  const requestId = randomUUID();
  const attachments = await resolveAttachmentContext({
    chatId,
    userId,
    targetAttachmentId: input.targetAttachmentId || undefined,
  });

  const agentRequest: PlotAgentRequest = plotAgentRequestSchema.parse({
    request_id: requestId,
    chat_id: chatId,
    user_id: userId,
    ai_provider: context?.aiProvider,
    locale: 'pt-BR',
    prompt: input.userRequest,
    conversation_context: buildConversationContext(context?.messages),
    attachments,
    limits: PLOT_LIMITS,
  });

  const agentResponse = await runPlotAgent(agentRequest, context?.signal);
  if (agentResponse.status === 'error') {
    console.warn('generate_plot failed', {
      requestId,
      chatId,
      userId,
      code: agentResponse.error.code,
    });
    return buildErrorResult(agentResponse.message, agentResponse.error);
  }

  const png = Buffer.from(agentResponse.png_base64, 'base64');
  const artifact = await persistPlotArtifact({
    chatId,
    userId,
    fileName: `plot-${requestId}.png`,
    width: agentResponse.width,
    height: agentResponse.height,
    content: png,
    metadata: {
      requestId,
      chartType: agentResponse.plot.chartType,
      dataset: agentResponse.dataset,
    },
  });

  console.info('generate_plot succeeded', {
    requestId,
    chatId,
    userId,
    artifactId: artifact.id,
  });

  return plotToolResultSchema.parse({
    kind: 'plot_image',
    version: '1',
    status: 'ready',
    message: agentResponse.message,
    title: agentResponse.title,
    artifactId: artifact.id,
    image: {
      mimeType: artifact.mimeType,
      width: artifact.width,
      height: artifact.height,
      sizeBytes: artifact.sizeBytes,
      endpoint: `/chats/${chatId}/plot-artifacts/${artifact.id}/image`,
    },
    plot: agentResponse.plot,
    dataset: agentResponse.dataset,
  });
}

async function resolveAttachmentContext(input: {
  chatId: string;
  userId: string;
  targetAttachmentId?: string;
}): Promise<PlotAgentRequest['attachments']> {
  const latest = await getLatestDatasetAttachmentsForChat(input.chatId, input.userId, 10);
  const selected = input.targetAttachmentId
    ? await getAttachmentsByIdsForChat(input.chatId, input.userId, [input.targetAttachmentId])
    : [];

  const byId = new Map<string, AttachmentRecord>();
  for (const attachment of [...selected, ...latest]) {
    if (!isDashboardDatasetAttachmentExtension(attachment.extension)) continue;
    if (attachment.processingStatus !== 'ready') continue;
    if (!attachment.extractedText) continue;
    byId.set(attachment.id, attachment);
  }

  return [...byId.values()].map((attachment) => ({
    id: attachment.id,
    name: attachment.originalName,
    mimeType: attachment.mimeType,
    sizeBytes: attachment.sizeBytes,
    extractedText: attachment.extractedText,
    processingStatus: attachment.processingStatus,
    processingError: attachment.processingError,
  }));
}

function buildConversationContext(
  messages?: ToolExecutionContext['messages']
): PlotAgentRequest['conversation_context'] {
  return (messages ?? [])
    .filter((message) => ['system', 'user', 'assistant', 'tool'].includes(message.role))
    .map((message) => ({
      id: message.id,
      role: message.role,
      content: message.content,
    }));
}

function buildErrorResult(message: string, error: PlotError): PlotToolResult {
  return plotToolResultSchema.parse({
    kind: 'plot_image',
    version: '1',
    status: 'error',
    message,
    error,
  });
}
