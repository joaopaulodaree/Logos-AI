import type { MessageAttachmentRecord } from './attachments.repository.js';
import {
  getAttachmentsByIdsForChat,
  getDatasetAttachmentsForMessage,
  getLatestDatasetAttachmentsForChat,
} from './attachments.repository.js';
import {
  processAttachmentToDataset,
  processTextToDataset,
  type DatasetProcessingResult,
  type StructuredDataset,
} from './dataset-processing.service.js';

export type ChatContextMessage = {
  id?: string;
  role: 'system' | 'user' | 'assistant';
  content: string;
};

export type DatasetResolutionCandidate = {
  attachmentId?: string;
  messageId?: string;
  sourceType: 'attachment' | 'message_text';
  label: string;
  origin: 'current_message' | 'conversation_history';
};

export type ResolvedDatasetContext = {
  sourceType: 'attachment' | 'message_text';
  origin: 'current_message' | 'conversation_history';
  messageId?: string;
  attachmentId?: string;
  attachmentName?: string;
  dataset: StructuredDataset;
};

export type DatasetContextResolution =
  | {
      status: 'resolved';
      resolved: ResolvedDatasetContext;
    }
  | {
      status: 'needs_clarification';
      message: string;
      candidates: DatasetResolutionCandidate[];
    }
  | {
      status: 'not_found' | 'error';
      message: string;
    };

type DatasetResolutionContext = {
  chatId?: string;
  userId?: string;
  messages?: ChatContextMessage[];
  targetAttachmentId?: string;
  targetMessageId?: string;
};

type AttachmentCandidateScore = {
  attachment: MessageAttachmentRecord;
  score: number;
};

export async function resolveDatasetFromChatContext(
  context: DatasetResolutionContext
): Promise<DatasetContextResolution> {
  const latestUserMessage = findLatestUserMessage(context.messages);
  const userPrompt = latestUserMessage?.content ?? '';

  if (context.chatId && context.userId && context.targetAttachmentId) {
    const attachments = await getAttachmentsByIdsForChat(
      context.chatId,
      context.userId,
      [context.targetAttachmentId]
    );
    const attachment = attachments[0];

    if (attachment) {
      const parsed = await processAttachmentToDataset(attachment, {
        sourceName: attachment.originalName,
        promptText: userPrompt,
      });

      return mapDatasetProcessingResult(
        parsed,
        {
          ...attachment,
          messageId: context.targetMessageId ?? '',
          position: 0,
        },
        'current_message'
      );
    }
  }

  if (latestUserMessage?.content.trim()) {
    const inlineResult = processTextToDataset(latestUserMessage.content, {
      sourceName: 'mensagem atual',
    });

    if (inlineResult.status === 'ready') {
      return {
        status: 'resolved',
        resolved: {
          sourceType: 'message_text',
          origin: 'current_message',
          messageId: latestUserMessage.id,
          dataset: inlineResult.dataset,
        },
      };
    }
  }

  const previousInlineResolution = resolvePreviousInlineDataset(context.messages, latestUserMessage?.id);
  if (previousInlineResolution) {
    return previousInlineResolution;
  }

  if (!context.chatId || !context.userId) {
    return {
      status: 'not_found',
      message: 'Contexto do chat indisponivel para localizar datasets anexados.',
    };
  }

  if (latestUserMessage?.id) {
    const currentMessageAttachments = await getDatasetAttachmentsForMessage(
      context.chatId,
      context.userId,
      latestUserMessage.id
    );

    const currentMessageResolution = await resolveFromAttachmentCandidates(
      currentMessageAttachments,
      userPrompt,
      'current_message'
    );

    if (currentMessageResolution) {
      return currentMessageResolution;
    }
  }

  const historyCandidates = await getLatestDatasetAttachmentsForChat(context.chatId, context.userId);
  const filteredHistoryCandidates = latestUserMessage?.id
    ? historyCandidates.filter((candidate) => candidate.messageId !== latestUserMessage.id)
    : historyCandidates;

  const historyResolution = await resolveFromAttachmentCandidates(
    filteredHistoryCandidates,
    userPrompt,
    'conversation_history'
  );

  if (historyResolution) {
    return historyResolution;
  }

  return {
    status: 'not_found',
    message:
      'Nao encontrei dados tabulares na mensagem atual nem anexos reutilizaveis no restante da conversa.',
  };
}

function resolvePreviousInlineDataset(
  messages: ChatContextMessage[] | undefined,
  latestUserMessageId?: string
): DatasetContextResolution | null {
  if (!messages || messages.length === 0) return null;

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (!message || message.role !== 'user') continue;
    if (latestUserMessageId && message.id === latestUserMessageId) continue;
    if (!message.content.trim()) continue;

    const inlineResult = processTextToDataset(message.content, {
      sourceName: 'mensagem anterior',
    });

    if (inlineResult.status === 'ready') {
      return {
        status: 'resolved',
        resolved: {
          sourceType: 'message_text',
          origin: 'conversation_history',
          messageId: message.id,
          dataset: inlineResult.dataset,
        },
      };
    }
  }

  return null;
}

function findLatestUserMessage(messages: ChatContextMessage[] | undefined) {
  if (!messages || messages.length === 0) return undefined;

  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index]?.role === 'user') {
      return messages[index];
    }
  }

  return undefined;
}

async function resolveFromAttachmentCandidates(
  attachments: MessageAttachmentRecord[],
  userPrompt: string,
  origin: 'current_message' | 'conversation_history'
): Promise<DatasetContextResolution | null> {
  if (attachments.length === 0) {
    return null;
  }

  if (attachments.length > 1) {
    const scoredCandidates = scoreAttachmentCandidates(attachments, userPrompt);
    const topCandidate = scoredCandidates[0];
    const secondCandidate = scoredCandidates[1];

    if (!topCandidate) {
      return null;
    }

    if (topCandidate.score <= 0 || secondCandidate?.score === topCandidate.score) {
      return {
        status: 'needs_clarification',
        message:
          origin === 'current_message'
            ? 'A mensagem atual possui mais de um anexo tabular plausivel. Diga qual arquivo devo usar.'
            : 'Encontrei mais de um dataset plausivel no historico do chat. Diga qual arquivo devo usar.',
        candidates: attachments.map((attachment) => toCandidate(attachment, origin)),
      };
    }

    return resolveAttachmentCandidate(topCandidate.attachment, userPrompt, origin);
  }

  return resolveAttachmentCandidate(attachments[0], userPrompt, origin);
}

async function resolveAttachmentCandidate(
  attachment: MessageAttachmentRecord,
  userPrompt: string,
  origin: 'current_message' | 'conversation_history'
): Promise<DatasetContextResolution> {
  const parsed = await processAttachmentToDataset(attachment, {
    sourceName: attachment.originalName,
    promptText: userPrompt,
  });

  return mapDatasetProcessingResult(parsed, attachment, origin);
}

function mapDatasetProcessingResult(
  result: DatasetProcessingResult,
  attachment: MessageAttachmentRecord,
  origin: 'current_message' | 'conversation_history'
): DatasetContextResolution {
  if (result.status === 'ready') {
    return {
      status: 'resolved',
      resolved: {
        sourceType: 'attachment',
        origin,
        messageId: attachment.messageId,
        attachmentId: attachment.id,
        attachmentName: attachment.originalName,
        dataset: result.dataset,
      },
    };
  }

  if (result.status === 'clarification_required') {
    return {
      status: 'needs_clarification',
      message: result.reason,
      candidates: result.candidates.map((candidate) => ({
        sourceType: 'attachment',
        origin,
        attachmentId: attachment.id,
        messageId: attachment.messageId,
        label: `${attachment.originalName} -> aba "${candidate.name}"`,
      })),
    };
  }

  return {
    status: result.status === 'unsupported' ? 'error' : result.status,
    message: result.reason,
  };
}

function scoreAttachmentCandidates(
  attachments: MessageAttachmentRecord[],
  userPrompt: string
): AttachmentCandidateScore[] {
  return attachments
    .map((attachment) => ({
      attachment,
      score: scoreAttachmentCandidate(attachment, userPrompt),
    }))
    .sort((left, right) => right.score - left.score);
}

function scoreAttachmentCandidate(attachment: MessageAttachmentRecord, userPrompt: string) {
  const normalizedPrompt = normalizeText(userPrompt);
  const filename = normalizeText(attachment.originalName);
  const basename = filename.replace(/\.[a-z0-9]+$/i, '');
  let score = 0;

  if (!normalizedPrompt) {
    return 0;
  }

  if (normalizedPrompt.includes(filename)) {
    score += 6;
  }

  if (basename && normalizedPrompt.includes(basename)) {
    score += 4;
  }

  const promptTokens = new Set(tokenize(normalizedPrompt));
  const fileTokens = tokenize(basename);

  for (const token of fileTokens) {
    if (token.length < 3) continue;
    if (promptTokens.has(token)) {
      score += 1;
    }
  }

  return score;
}

function toCandidate(
  attachment: MessageAttachmentRecord,
  origin: 'current_message' | 'conversation_history'
): DatasetResolutionCandidate {
  return {
    sourceType: 'attachment',
    origin,
    attachmentId: attachment.id,
    messageId: attachment.messageId,
    label: attachment.originalName,
  };
}

function normalizeText(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function tokenize(value: string) {
  return normalizeText(value).split(/[^a-z0-9]+/).filter(Boolean);
}
