import { randomUUID } from 'node:crypto';

import {
  getImageAttachmentByIdForChat,
  getImageAttachmentsForMessage,
  getLatestImageAttachmentForChat,
  type AttachmentRecord,
  type MessageAttachmentRecord,
} from './attachments.repository.js';
import type { ImageSearchInput } from '../tools/image-search.tool.js';
import { runImageAgent } from './image-agent.client.js';
import { imageAgentRequestSchema } from '../tools/image-agent.schema.js';
import type { ToolExecutionContext } from '../tools/index.js';
import type { WebExtractOutput, WebSource } from '../tools/web.tools.js';

export type ResolvedImageSearchTarget = AttachmentRecord & {
  messageId?: string;
  position?: number;
};

export type ImageSearchTargetResolution =
  | {
      status: 'resolved';
      target: ResolvedImageSearchTarget;
    }
  | {
      status: 'needs_clarification' | 'not_found';
      message: string;
    };

export type ImageSearchSearchResult = {
  query: string;
  results: WebSource[];
};

export type ImageSearchExecutionResult = {
  success: boolean;
  message: string;
  target: {
    attachmentId: string;
    originalName: string;
    mimeType: string;
    messageId?: string;
  } | null;
  visualSummary?: string;
  hypotheses: Array<{
    label: string;
    confidence: 'low' | 'medium' | 'high';
    rationale?: string;
  }>;
  queries: string[];
  searches: ImageSearchSearchResult[];
  extracts: WebExtractOutput[];
  sources: WebSource[];
  needsClarification?: boolean;
};

function toResolvedTarget(
  attachment: AttachmentRecord | MessageAttachmentRecord
): ResolvedImageSearchTarget {
  return {
    ...attachment,
    messageId: 'messageId' in attachment ? attachment.messageId : undefined,
    position: 'position' in attachment ? attachment.position : undefined,
  };
}

export async function resolveImageSearchTarget(
  input: Pick<ImageSearchInput, 'targetAttachmentId' | 'targetMessageId'>,
  context: { chatId?: string; userId?: string; allowLatestChatImage?: boolean }
): Promise<ImageSearchTargetResolution> {
  if (!context.chatId || !context.userId) {
    return {
      status: 'not_found',
      message: 'Contexto do chat indisponivel para localizar imagem.',
    };
  }

  if (input.targetAttachmentId) {
    const attachment = await getImageAttachmentByIdForChat(
      context.chatId,
      context.userId,
      input.targetAttachmentId
    );

    if (!attachment) {
      return {
        status: 'not_found',
        message: 'Imagem solicitada nao foi encontrada neste chat.',
      };
    }

    return { status: 'resolved', target: toResolvedTarget(attachment) };
  }

  if (input.targetMessageId) {
    const attachments = await getImageAttachmentsForMessage(
      context.chatId,
      context.userId,
      input.targetMessageId
    );

    if (attachments.length === 0) {
      return {
        status: 'not_found',
        message: 'Nenhuma imagem suportada foi encontrada na mensagem indicada.',
      };
    }

    if (attachments.length > 1) {
      return {
        status: 'needs_clarification',
        message: 'A mensagem indicada possui mais de uma imagem. Escolha qual imagem devo usar.',
      };
    }

    return { status: 'resolved', target: toResolvedTarget(attachments[0]) };
  }

  if (context.allowLatestChatImage) {
    const latestAttachment = await getLatestImageAttachmentForChat(context.chatId, context.userId);

    if (!latestAttachment) {
      return {
        status: 'not_found',
        message: 'Nenhuma imagem suportada foi encontrada neste chat.',
      };
    }

    return { status: 'resolved', target: toResolvedTarget(latestAttachment) };
  }

  return {
    status: 'not_found',
    message: 'Nenhuma imagem foi referenciada explicitamente para pesquisa.',
  };
}

export async function runImageSearch(
  input: ImageSearchInput,
  context?: ToolExecutionContext
): Promise<ImageSearchExecutionResult> {
  const normalizedInput = {
    ...input,
    targetAttachmentId: input.targetAttachmentId || undefined,
    targetMessageId: input.targetMessageId || undefined,
  };

  const targetResolution = await resolveImageSearchTarget(normalizedInput, {
    chatId: context?.chatId,
    userId: context?.userId,
    allowLatestChatImage: false,
  });

  if (targetResolution.status !== 'resolved') {
    return {
      success: false,
      message: targetResolution.message,
      target: null,
      hypotheses: [],
      queries: [],
      searches: [],
      extracts: [],
      sources: [],
      needsClarification: targetResolution.status === 'needs_clarification' ? true : undefined,
    };
  }

  const resolvedTarget = targetResolution.target;
  const mappedTarget = {
    attachmentId: resolvedTarget.id,
    originalName: resolvedTarget.originalName,
    mimeType: resolvedTarget.mimeType,
    messageId: resolvedTarget.messageId,
  };

  const request = imageAgentRequestSchema.parse({
    request_id: randomUUID(),
    input: {
      userQuestion: normalizedInput.userQuestion,
      hints: normalizedInput.hints,
      target: {
        ...mappedTarget,
        base64Content: resolvedTarget.content.toString('base64'),
      },
    },
  });

  const response = await runImageAgent(request, context?.signal);

  if (response?.output) {
    return response.output as ImageSearchExecutionResult;
  }

  return {
    success: false,
    message: 'Image agent indisponivel.',
    target: mappedTarget,
    hypotheses: [],
    queries: [],
    searches: [],
    extracts: [],
    sources: [],
  };
}
