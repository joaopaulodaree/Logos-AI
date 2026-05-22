import { randomUUID } from 'node:crypto';
import { db } from '../database/db.js';
import { isDashboardDatasetAttachmentExtension } from './file-processing.service.js';

export type AttachmentProcessingStatus = 'ready' | 'error' | 'unsupported';

export type AttachmentRecord = {
  id: string;
  chatId: string;
  userId: string;
  originalName: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  storageKind: 'db';
  content: Buffer;
  extractedText?: string;
  processingStatus: AttachmentProcessingStatus;
  processingError?: string;
  createdAt: string;
};

export type AttachmentSummary = {
  id: string;
  originalName: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  status: AttachmentProcessingStatus;
  processingError?: string;
  createdAt: string;
};

export type AttachmentBlob = AttachmentSummary & {
  content: Buffer;
};

export type MessageAttachmentRecord = AttachmentRecord & {
  messageId: string;
  position: number;
};

export type CreateAttachmentInput = {
  chatId: string;
  userId: string;
  originalName: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  content: Buffer;
  extractedText?: string;
  processingStatus?: AttachmentProcessingStatus;
  processingError?: string;
};

type AttachmentRow = {
  id: string;
  chat_id: string;
  user_id: string;
  original_name: string;
  mime_type: string;
  extension: string;
  size_bytes: number;
  storage_kind: 'db';
  content: Buffer;
  extracted_text: string | null;
  processing_status: AttachmentProcessingStatus;
  processing_error: string | null;
  created_at: string | Date;
};

type AttachmentSummaryRow = Omit<
  AttachmentRow,
  'chat_id' | 'user_id' | 'storage_kind' | 'content' | 'extracted_text'
> & {
  message_id?: string;
  position?: number;
};

type MessageAttachmentRecordRow = AttachmentRow & {
  message_id: string;
  position: number;
};

function isImageAttachmentRecord(
  attachment: Pick<AttachmentRecord, 'extension' | 'mimeType'>
) {
  return (
    ['.png', '.jpg', '.jpeg'].includes(attachment.extension) &&
    ['image/png', 'image/jpeg'].includes(attachment.mimeType)
  );
}

function formatDate(value: string | Date) {
  return value instanceof Date ? value.toISOString() : value;
}

function toAttachmentRecord(row: AttachmentRow): AttachmentRecord {
  return {
    id: row.id,
    chatId: row.chat_id,
    userId: row.user_id,
    originalName: row.original_name,
    mimeType: row.mime_type,
    extension: row.extension,
    sizeBytes: row.size_bytes,
    storageKind: row.storage_kind,
    content: row.content,
    extractedText: row.extracted_text ?? undefined,
    processingStatus: row.processing_status,
    processingError: row.processing_error ?? undefined,
    createdAt: formatDate(row.created_at),
  };
}

function toAttachmentSummary(row: AttachmentSummaryRow): AttachmentSummary {
  return {
    id: row.id,
    originalName: row.original_name,
    mimeType: row.mime_type,
    extension: row.extension,
    sizeBytes: row.size_bytes,
    status: row.processing_status,
    processingError: row.processing_error ?? undefined,
    createdAt: formatDate(row.created_at),
  };
}

export async function chatBelongsToUser(chatId: string, userId: string) {
  const chat = await db
    .prepare('SELECT id FROM chats WHERE id = $1 AND user_id = $2')
    .get<{ id: string }>(chatId, userId);

  return Boolean(chat);
}

export async function createAttachment(input: CreateAttachmentInput): Promise<AttachmentRecord> {
  const chatExists = await chatBelongsToUser(input.chatId, input.userId);
  if (!chatExists) {
    throw new Error('Chat nao encontrado.');
  }

  const id = randomUUID();
  const now = new Date().toISOString();

  const row = await db
    .prepare(
      `INSERT INTO attachments (
        id,
        chat_id,
        user_id,
        original_name,
        mime_type,
        extension,
        size_bytes,
        storage_kind,
        content,
        extracted_text,
        processing_status,
        processing_error,
        created_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, 'db', $8, $9, $10, $11, $12)
      RETURNING
        id,
        chat_id,
        user_id,
        original_name,
        mime_type,
        extension,
        size_bytes,
        storage_kind,
        content,
        extracted_text,
        processing_status,
        processing_error,
        created_at`
    )
    .get<AttachmentRow>(
      id,
      input.chatId,
      input.userId,
      input.originalName,
      input.mimeType,
      input.extension,
      input.sizeBytes,
      input.content,
      input.extractedText ?? null,
      input.processingStatus ?? 'ready',
      input.processingError ?? null,
      now
    );

  if (!row) {
    throw new Error('Nao foi possivel criar anexo.');
  }

  return toAttachmentRecord(row);
}

export async function listChatAttachments(
  chatId: string,
  userId: string
): Promise<AttachmentSummary[]> {
  const rows = await db
    .prepare(
      `SELECT
        attachments.id,
        attachments.original_name,
        attachments.mime_type,
        attachments.extension,
        attachments.size_bytes,
        attachments.processing_status,
        attachments.processing_error,
        attachments.created_at
      FROM attachments
      INNER JOIN chats ON chats.id = attachments.chat_id
      WHERE attachments.chat_id = $1
        AND attachments.user_id = $2
        AND chats.user_id = $3
      ORDER BY attachments.created_at ASC`
    )
    .all<AttachmentSummaryRow>(chatId, userId, userId);

  return rows.map(toAttachmentSummary);
}

export async function getAttachmentsByIdsForChat(
  chatId: string,
  userId: string,
  attachmentIds: string[]
): Promise<AttachmentRecord[]> {
  if (attachmentIds.length === 0) return [];

  const rows = await db.query<AttachmentRow>(
    `SELECT
      attachments.id,
      attachments.chat_id,
      attachments.user_id,
      attachments.original_name,
      attachments.mime_type,
      attachments.extension,
      attachments.size_bytes,
      attachments.storage_kind,
      attachments.content,
      attachments.extracted_text,
      attachments.processing_status,
      attachments.processing_error,
      attachments.created_at
    FROM attachments
    INNER JOIN chats ON chats.id = attachments.chat_id
    WHERE attachments.chat_id = $1
      AND attachments.user_id = $2
      AND chats.user_id = $2
      AND attachments.id = ANY($3::text[])
    ORDER BY attachments.created_at ASC`,
    [chatId, userId, attachmentIds]
  );

  return rows.rows.map(toAttachmentRecord);
}

export async function linkAttachmentsToMessage(
  chatId: string,
  userId: string,
  messageId: string,
  attachmentIds: string[]
): Promise<void> {
  if (attachmentIds.length === 0) return;

  const uniqueAttachmentIds = [...new Set(attachmentIds)];

  const message = await db
    .prepare(
      `SELECT messages.id
       FROM messages
       INNER JOIN chats ON chats.id = messages.chat_id
       WHERE messages.id = $1
         AND messages.chat_id = $2
         AND chats.user_id = $3`
    )
    .get<{ id: string }>(messageId, chatId, userId);

  if (!message) {
    throw new Error('Mensagem nao encontrada.');
  }

  const ownedAttachments = await getAttachmentsByIdsForChat(chatId, userId, uniqueAttachmentIds);
  if (ownedAttachments.length !== uniqueAttachmentIds.length) {
    throw new Error('Um ou mais anexos nao pertencem a este chat.');
  }

  for (const [position, attachmentId] of uniqueAttachmentIds.entries()) {
    await db
      .prepare(
        `INSERT INTO message_attachments (message_id, attachment_id, position)
         VALUES ($1, $2, $3)
         ON CONFLICT(message_id, attachment_id)
         DO UPDATE SET position = excluded.position`
      )
      .run(messageId, attachmentId, position);
  }
}

export async function getMessageAttachments(
  chatId: string,
  userId: string
): Promise<Record<string, AttachmentSummary[]>> {
  const rows = await db
    .prepare(
      `SELECT
        message_attachments.message_id,
        message_attachments.position,
        attachments.id,
        attachments.original_name,
        attachments.mime_type,
        attachments.extension,
        attachments.size_bytes,
        attachments.processing_status,
        attachments.processing_error,
        attachments.created_at
      FROM message_attachments
      INNER JOIN attachments ON attachments.id = message_attachments.attachment_id
      INNER JOIN messages ON messages.id = message_attachments.message_id
      INNER JOIN chats ON chats.id = messages.chat_id
      WHERE messages.chat_id = $1
        AND attachments.chat_id = $2
        AND attachments.user_id = $3
        AND chats.user_id = $4
      ORDER BY messages.created_at ASC, message_attachments.position ASC`
    )
    .all<AttachmentSummaryRow>(chatId, chatId, userId, userId);

  return rows.reduce<Record<string, AttachmentSummary[]>>((grouped, row) => {
    if (!row.message_id) return grouped;

    grouped[row.message_id] ??= [];
    grouped[row.message_id].push(toAttachmentSummary(row));
    return grouped;
  }, {});
}

export async function getAttachmentRecordsForMessages(
  chatId: string,
  userId: string,
  messageIds: string[]
): Promise<Record<string, MessageAttachmentRecord[]>> {
  const uniqueMessageIds = [...new Set(messageIds)].filter(Boolean);
  if (uniqueMessageIds.length === 0) return {};

  const rows = await db.query<MessageAttachmentRecordRow>(
    `SELECT
      message_attachments.message_id,
      message_attachments.position,
      attachments.id,
      attachments.chat_id,
      attachments.user_id,
      attachments.original_name,
      attachments.mime_type,
      attachments.extension,
      attachments.size_bytes,
      attachments.storage_kind,
      attachments.content,
      attachments.extracted_text,
      attachments.processing_status,
      attachments.processing_error,
      attachments.created_at
    FROM message_attachments
    INNER JOIN attachments ON attachments.id = message_attachments.attachment_id
    INNER JOIN messages ON messages.id = message_attachments.message_id
    INNER JOIN chats ON chats.id = messages.chat_id
    WHERE messages.chat_id = $1
      AND attachments.chat_id = $1
      AND attachments.user_id = $2
      AND chats.user_id = $2
      AND message_attachments.message_id = ANY($3::text[])
    ORDER BY messages.created_at ASC, message_attachments.position ASC`,
    [chatId, userId, uniqueMessageIds]
  );

  return rows.rows.reduce<Record<string, MessageAttachmentRecord[]>>((grouped, row) => {
    grouped[row.message_id] ??= [];
    grouped[row.message_id].push({
      ...toAttachmentRecord(row),
      messageId: row.message_id,
      position: row.position,
    });
    return grouped;
  }, {});
}

export async function getImageAttachmentByIdForChat(
  chatId: string,
  userId: string,
  attachmentId: string
): Promise<AttachmentRecord | undefined> {
  const attachments = await getAttachmentsByIdsForChat(chatId, userId, [attachmentId]);
  const attachment = attachments[0];

  if (!attachment || !isImageAttachmentRecord(attachment)) {
    return undefined;
  }

  return attachment;
}

export async function getImageAttachmentsForMessage(
  chatId: string,
  userId: string,
  messageId: string
): Promise<MessageAttachmentRecord[]> {
  const attachmentsByMessageId = await getAttachmentRecordsForMessages(chatId, userId, [messageId]);
  const attachments = attachmentsByMessageId[messageId] ?? [];

  return attachments.filter(isImageAttachmentRecord);
}

export async function getDatasetAttachmentsForMessage(
  chatId: string,
  userId: string,
  messageId: string
): Promise<MessageAttachmentRecord[]> {
  const attachmentsByMessageId = await getAttachmentRecordsForMessages(chatId, userId, [messageId]);
  const attachments = attachmentsByMessageId[messageId] ?? [];

  return attachments.filter((attachment) =>
    isDashboardDatasetAttachmentExtension(attachment.extension)
  );
}

export async function getLatestDatasetAttachmentsForChat(
  chatId: string,
  userId: string,
  limit = 10
): Promise<MessageAttachmentRecord[]> {
  const row = await db.query<MessageAttachmentRecordRow>(
    `SELECT
      message_attachments.message_id,
      message_attachments.position,
      attachments.id,
      attachments.chat_id,
      attachments.user_id,
      attachments.original_name,
      attachments.mime_type,
      attachments.extension,
      attachments.size_bytes,
      attachments.storage_kind,
      attachments.content,
      attachments.extracted_text,
      attachments.processing_status,
      attachments.processing_error,
      attachments.created_at
    FROM message_attachments
    INNER JOIN attachments ON attachments.id = message_attachments.attachment_id
    INNER JOIN messages ON messages.id = message_attachments.message_id
    INNER JOIN chats ON chats.id = messages.chat_id
    WHERE messages.chat_id = $1
      AND attachments.chat_id = $1
      AND attachments.user_id = $2
      AND chats.user_id = $2
    ORDER BY messages.created_at DESC, message_attachments.position DESC
    LIMIT $3`,
    [chatId, userId, limit]
  );

  return row.rows
    .map((match) => ({
      ...toAttachmentRecord(match),
      messageId: match.message_id,
      position: match.position,
    }))
    .filter((attachment) => isDashboardDatasetAttachmentExtension(attachment.extension));
}

export async function getLatestImageAttachmentForChat(
  chatId: string,
  userId: string
): Promise<MessageAttachmentRecord | undefined> {
  const row = await db.query<MessageAttachmentRecordRow>(
    `SELECT
      message_attachments.message_id,
      message_attachments.position,
      attachments.id,
      attachments.chat_id,
      attachments.user_id,
      attachments.original_name,
      attachments.mime_type,
      attachments.extension,
      attachments.size_bytes,
      attachments.storage_kind,
      attachments.content,
      attachments.extracted_text,
      attachments.processing_status,
      attachments.processing_error,
      attachments.created_at
    FROM message_attachments
    INNER JOIN attachments ON attachments.id = message_attachments.attachment_id
    INNER JOIN messages ON messages.id = message_attachments.message_id
    INNER JOIN chats ON chats.id = messages.chat_id
    WHERE messages.chat_id = $1
      AND attachments.chat_id = $1
      AND attachments.user_id = $2
      AND chats.user_id = $2
      AND attachments.extension = ANY($3::text[])
      AND attachments.mime_type = ANY($4::text[])
    ORDER BY messages.created_at DESC, message_attachments.position DESC
    LIMIT 1`,
    [chatId, userId, ['.png', '.jpg', '.jpeg'], ['image/png', 'image/jpeg']]
  );

  const match = row.rows[0];
  if (!match) return undefined;

  const attachment = {
    ...toAttachmentRecord(match),
    messageId: match.message_id,
    position: match.position,
  };

  return isImageAttachmentRecord(attachment) ? attachment : undefined;
}

export async function getAttachmentForDownload(
  chatId: string,
  userId: string,
  attachmentId: string
): Promise<AttachmentBlob | undefined> {
  const row = await db
    .prepare(
      `SELECT
        attachments.id,
        attachments.original_name,
        attachments.mime_type,
        attachments.extension,
        attachments.size_bytes,
        attachments.processing_status,
        attachments.processing_error,
        attachments.created_at,
        attachments.content
      FROM attachments
      INNER JOIN chats ON chats.id = attachments.chat_id
      WHERE attachments.id = $1
        AND attachments.chat_id = $2
        AND attachments.user_id = $3
        AND chats.user_id = $4`
    )
    .get<AttachmentSummaryRow & { content: Buffer }>(attachmentId, chatId, userId, userId);

  if (!row) return undefined;

  return {
    ...toAttachmentSummary(row),
    content: row.content,
  };
}
