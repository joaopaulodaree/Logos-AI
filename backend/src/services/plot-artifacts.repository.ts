import { randomUUID } from 'node:crypto';

import { db } from '../database/db.js';

export type PlotArtifactRecord = {
  id: string;
  chatId: string;
  userId: string;
  messageId: string | null;
  toolCallId: string | null;
  mimeType: 'image/png';
  fileName: string;
  sizeBytes: number;
  width: number;
  height: number;
  metadata: Record<string, unknown>;
  createdAt: string;
};

export type PlotArtifactBlob = PlotArtifactRecord & {
  content: Buffer;
};

export type PersistPlotArtifactInput = {
  chatId: string;
  userId: string;
  messageId?: string;
  toolCallId?: string;
  fileName: string;
  width: number;
  height: number;
  content: Buffer;
  metadata?: Record<string, unknown>;
};

type PlotArtifactRow = {
  id: string;
  chat_id: string;
  user_id: string;
  message_id: string | null;
  tool_call_id: string | null;
  mime_type: 'image/png';
  file_name: string;
  size_bytes: number;
  width: number;
  height: number;
  content?: Buffer;
  metadata: unknown;
  created_at: string | Date;
};

export async function persistPlotArtifact(
  input: PersistPlotArtifactInput
): Promise<PlotArtifactRecord> {
  await assertChatOwnership(input.chatId, input.userId);

  if (input.messageId) {
    await assertMessageBelongsToChat(input.chatId, input.userId, input.messageId);
  }

  const id = randomUUID();
  const now = new Date().toISOString();
  const sizeBytes = input.content.byteLength;
  const metadata = input.metadata ?? {};

  const row = await db
    .prepare(
      `INSERT INTO plot_artifacts (
        id,
        chat_id,
        user_id,
        message_id,
        tool_call_id,
        mime_type,
        file_name,
        size_bytes,
        width,
        height,
        content,
        metadata,
        created_at
      ) VALUES ($1, $2, $3, $4, $5, 'image/png', $6, $7, $8, $9, $10, $11::jsonb, $12)
      RETURNING
        id,
        chat_id,
        user_id,
        message_id,
        tool_call_id,
        mime_type,
        file_name,
        size_bytes,
        width,
        height,
        metadata,
        created_at`
    )
    .get<PlotArtifactRow>(
      id,
      input.chatId,
      input.userId,
      input.messageId ?? null,
      input.toolCallId ?? null,
      input.fileName,
      sizeBytes,
      input.width,
      input.height,
      input.content,
      JSON.stringify(metadata),
      now
    );

  if (!row) {
    throw new Error('Nao foi possivel persistir o grafico.');
  }

  return toPlotArtifactRecord(row);
}

export async function getPlotArtifactForDisplay(
  chatId: string,
  userId: string,
  artifactId: string
): Promise<PlotArtifactBlob | null> {
  const row = await db
    .prepare(
      `SELECT
        id,
        chat_id,
        user_id,
        message_id,
        tool_call_id,
        mime_type,
        file_name,
        size_bytes,
        width,
        height,
        content,
        metadata,
        created_at
      FROM plot_artifacts
      WHERE id = $1
        AND chat_id = $2
        AND user_id = $3`
    )
    .get<PlotArtifactRow>(artifactId, chatId, userId);

  if (!row?.content) {
    return null;
  }

  return {
    ...toPlotArtifactRecord(row),
    content: row.content,
  };
}

async function assertChatOwnership(chatId: string, userId: string) {
  const chat = await db
    .prepare('SELECT id FROM chats WHERE id = $1 AND user_id = $2')
    .get<{ id: string }>(chatId, userId);

  if (!chat) {
    throw new Error('Chat nao encontrado.');
  }
}

async function assertMessageBelongsToChat(chatId: string, userId: string, messageId: string) {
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
    throw new Error('Mensagem nao encontrada para este chat.');
  }
}

function toPlotArtifactRecord(row: PlotArtifactRow): PlotArtifactRecord {
  return {
    id: row.id,
    chatId: row.chat_id,
    userId: row.user_id,
    messageId: row.message_id,
    toolCallId: row.tool_call_id,
    mimeType: row.mime_type,
    fileName: row.file_name,
    sizeBytes: row.size_bytes,
    width: row.width,
    height: row.height,
    metadata: normalizeMetadata(row.metadata),
    createdAt: formatDate(row.created_at),
  };
}

function normalizeMetadata(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') {
    const parsed = JSON.parse(value) as unknown;
    return normalizeMetadata(parsed);
  }

  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }

  return {};
}

function formatDate(value: string | Date) {
  return value instanceof Date ? value.toISOString() : value;
}
