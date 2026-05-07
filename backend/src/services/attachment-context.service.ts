import {
  getAttachmentRecordsForMessages,
  type MessageAttachmentRecord,
} from './attachments.repository.js';
import {
  buildAttachmentTextContext,
  isImageAttachment,
} from './file-processing.service.js';

export type ChatMessageWithOptionalId = {
  id?: string;
  role: 'system' | 'user' | 'assistant';
  content: string;
};

type OpenAITextPart = {
  type: 'text';
  text: string;
};

type OpenAIImagePart = {
  type: 'image_url';
  image_url: {
    url: string;
  };
};

type OpenAIContentPart = OpenAITextPart | OpenAIImagePart;

type OpenAICompatibleMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string | OpenAIContentPart[];
};

function buildDataUrl(attachment: MessageAttachmentRecord) {
  return `data:${attachment.mimeType};base64,${attachment.content.toString('base64')}`;
}

function buildAttachmentContextBlock(attachments: MessageAttachmentRecord[]) {
  return [
    '<attached_files_context>',
    ...attachments.map(buildAttachmentTextContext),
    '</attached_files_context>',
  ].join('\n\n');
}

function appendAttachmentContext(
  message: ChatMessageWithOptionalId,
  attachments: MessageAttachmentRecord[]
): OpenAICompatibleMessage {
  const textContext = buildAttachmentContextBlock(attachments);
  const combinedText = `${textContext}\n\nMensagem do usuario:\n${message.content}`;
  const imageParts: OpenAIImagePart[] = attachments
    .filter(isImageAttachment)
    .map((attachment) => ({
      type: 'image_url',
      image_url: {
        url: buildDataUrl(attachment),
      },
    }));

  if (imageParts.length === 0) {
    return {
      role: message.role,
      content: combinedText,
    };
  }

  return {
    role: message.role,
    content: [
      {
        type: 'text',
        text: combinedText,
      },
      ...imageParts,
    ],
  };
}

export async function enrichMessagesWithAttachments(
  messages: ChatMessageWithOptionalId[],
  context?: { chatId?: string; userId?: string }
): Promise<OpenAICompatibleMessage[]> {
  if (!context?.chatId || !context.userId) {
    return messages.map(({ role, content }) => ({ role, content }));
  }

  const messageIds = messages
    .filter((message) => message.role === 'user' && message.id)
    .map((message) => message.id as string);
  const attachmentsByMessageId = await getAttachmentRecordsForMessages(
    context.chatId,
    context.userId,
    messageIds
  );

  return messages.map((message) => {
    const attachments = message.id ? attachmentsByMessageId[message.id] ?? [] : [];

    if (message.role !== 'user' || attachments.length === 0) {
      return {
        role: message.role,
        content: message.content,
      };
    }

    return appendAttachmentContext(message, attachments);
  });
}
