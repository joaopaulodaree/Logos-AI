import { randomUUID } from 'crypto';

import { db } from '../database/db.js';
import type {
  GeneratedDashboardBlock,
  GeneratedDashboardExportFormat,
  GeneratedDashboardExportTarget,
  GeneratedDashboardToolResult,
} from './generated-dashboard.types.js';

const DEFAULT_ARTIFACT_TTL_HOURS = 24;

export type PersistedGeneratedDashboardArtifactRecord = {
  id: string;
  chatId: string;
  userId: string;
  messageId: string | null;
  toolCallId: string | null;
  format: GeneratedDashboardExportFormat;
  scope: GeneratedDashboardExportTarget['scope'];
  sourceArtifactId: string | null;
  targetBlockIds: string[];
  fileName: string;
  payload: GeneratedDashboardToolResult;
  createdAt: string;
  expiresAt: string;
};

type PersistGeneratedDashboardArtifactsInput = {
  chatId: string;
  userId: string;
  messageId?: string;
  toolCallId?: string;
  payload: GeneratedDashboardToolResult;
};

type PersistedArtifactDescriptor = {
  id: string;
  format: GeneratedDashboardExportFormat;
  scope: GeneratedDashboardExportTarget['scope'];
  fileName: string;
  endpoint: string;
  expiresAt: string;
};

export type PersistGeneratedDashboardArtifactsResult = {
  payload: GeneratedDashboardToolResult;
  artifacts: PersistedArtifactDescriptor[];
  expiresAt: string | null;
};

type ExportLookupResult =
  | { status: 'missing' }
  | { status: 'expired'; artifact: PersistedGeneratedDashboardArtifactRecord }
  | { status: 'ready'; artifact: PersistedGeneratedDashboardArtifactRecord };

export async function persistGeneratedDashboardArtifacts(
  input: PersistGeneratedDashboardArtifactsInput
): Promise<PersistGeneratedDashboardArtifactsResult> {
  await assertChatOwnership(input.chatId, input.userId);

  if (input.messageId) {
    await assertMessageBelongsToChat(input.chatId, input.userId, input.messageId);
  }

  await purgeExpiredGeneratedDashboardArtifacts();

  const exportDescriptors: PersistedArtifactDescriptor[] = [];
  const payload = clonePayload(input.payload);
  const allExports = collectExports(payload);

  if (allExports.length === 0) {
    return {
      payload,
      artifacts: [],
      expiresAt: null,
    };
  }

  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + getGeneratedArtifactTtlHours() * 60 * 60 * 1000
  ).toISOString();

  for (const entry of allExports) {
    const persistedId = randomUUID();
    const endpoint = buildArtifactEndpoint(input.chatId, persistedId, entry.exportItem.format);
    const fileName = ensureSafeFileName(entry.exportItem.fileName, entry.exportItem.format);
    const sourceArtifactId =
      entry.exportItem.scope === 'dashboard'
        ? entry.exportItem.artifactId ?? null
        : entry.ownerKind === 'block'
          ? entry.ownerId
          : entry.exportItem.artifactId ?? null;
    const targetBlockIds = dedupeBlockIds(
      entry.exportItem.scope === 'dashboard'
        ? entry.exportItem.targetBlockIds ?? []
        : entry.ownerKind === 'block'
          ? [entry.ownerId]
          : entry.exportItem.targetBlockIds ?? []
    );

    await db.prepare(
      `INSERT INTO generated_dashboard_artifacts (
        id,
        chat_id,
        user_id,
        message_id,
        tool_call_id,
        format,
        scope,
        source_artifact_id,
        target_block_ids,
        file_name,
        payload,
        created_at,
        expires_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11::jsonb, $12, $13)`
    ).run(
      persistedId,
      input.chatId,
      input.userId,
      input.messageId ?? null,
      input.toolCallId ?? null,
      entry.exportItem.format,
      entry.exportItem.scope,
      sourceArtifactId,
      JSON.stringify(targetBlockIds),
      fileName,
      JSON.stringify(payload),
      now.toISOString(),
      expiresAt
    );

    entry.exportItem.artifactId = persistedId;
    entry.exportItem.endpoint = endpoint;
    entry.exportItem.fileName = fileName;

    exportDescriptors.push({
      id: persistedId,
      format: entry.exportItem.format,
      scope: entry.exportItem.scope,
      fileName,
      endpoint,
      expiresAt,
    });
  }

  return {
    payload,
    artifacts: exportDescriptors,
    expiresAt,
  };
}

export async function getGeneratedDashboardArtifactForExport(params: {
  chatId: string;
  userId: string;
  artifactId: string;
  format: GeneratedDashboardExportFormat;
}): Promise<ExportLookupResult> {
  await purgeExpiredGeneratedDashboardArtifacts();

  const artifact = await db
    .prepare(
      `SELECT
        id,
        chat_id AS "chatId",
        user_id AS "userId",
        message_id AS "messageId",
        tool_call_id AS "toolCallId",
        format,
        scope,
        source_artifact_id AS "sourceArtifactId",
        target_block_ids AS "targetBlockIds",
        file_name AS "fileName",
        payload,
        created_at AS "createdAt",
        expires_at AS "expiresAt"
      FROM generated_dashboard_artifacts
      WHERE id = $1
        AND chat_id = $2
        AND user_id = $3
        AND format = $4`
    )
    .get<{
      id: string;
      chatId: string;
      userId: string;
      messageId: string | null;
      toolCallId: string | null;
      format: GeneratedDashboardExportFormat;
      scope: GeneratedDashboardExportTarget['scope'];
      sourceArtifactId: string | null;
      targetBlockIds: unknown;
      fileName: string;
      payload: GeneratedDashboardToolResult;
      createdAt: string;
      expiresAt: string;
    }>(params.artifactId, params.chatId, params.userId, params.format);

  if (!artifact) {
    return { status: 'missing' };
  }

  const record = {
    ...artifact,
    targetBlockIds: normalizeStringArray(artifact.targetBlockIds),
  } satisfies PersistedGeneratedDashboardArtifactRecord;

  if (Date.parse(record.expiresAt) <= Date.now()) {
    await deleteGeneratedDashboardArtifact(record.id);
    return {
      status: 'expired',
      artifact: record,
    };
  }

  return {
    status: 'ready',
    artifact: record,
  };
}

export async function purgeExpiredGeneratedDashboardArtifacts() {
  await db.prepare('DELETE FROM generated_dashboard_artifacts WHERE expires_at <= NOW()').run();
}

async function deleteGeneratedDashboardArtifact(id: string) {
  await db.prepare('DELETE FROM generated_dashboard_artifacts WHERE id = $1').run(id);
}

async function assertChatOwnership(chatId: string, userId: string) {
  const chat = await db
    .prepare('SELECT id FROM chats WHERE id = $1 AND user_id = $2')
    .get(chatId, userId);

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
    .get(messageId, chatId, userId);

  if (!message) {
    throw new Error('Mensagem nao encontrada para este chat.');
  }
}

function clonePayload(payload: GeneratedDashboardToolResult) {
  return JSON.parse(JSON.stringify(payload)) as GeneratedDashboardToolResult;
}

function collectExports(payload: GeneratedDashboardToolResult) {
  const entries: Array<{
    ownerKind: 'top_level' | 'block';
    ownerId: string;
    exportItem: GeneratedDashboardExportTarget;
  }> = [];

  for (const exportItem of payload.exports ?? []) {
    entries.push({
      ownerKind: 'top_level',
      ownerId: 'root',
      exportItem,
    });
  }

  for (const block of payload.blocks) {
    for (const exportItem of block.exports ?? []) {
      entries.push({
        ownerKind: 'block',
        ownerId: block.id,
        exportItem,
      });
    }
  }

  return entries;
}

function normalizeStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item): item is string => typeof item === 'string' && item.length > 0);
}

function dedupeBlockIds(blockIds: string[]) {
  return [...new Set(blockIds.filter(Boolean))];
}

function ensureSafeFileName(
  fileName: string | undefined,
  format: GeneratedDashboardExportFormat
) {
  const safeBase = (fileName ?? `dashboard-export.${format}`)
    .replace(/[\r\n"]/g, '_')
    .trim();

  if (safeBase.toLowerCase().endsWith(`.${format}`)) {
    return safeBase;
  }

  return `${safeBase}.${format}`;
}

function getGeneratedArtifactTtlHours() {
  const parsed = Number(process.env.GENERATED_DASHBOARD_ARTIFACT_TTL_HOURS);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_ARTIFACT_TTL_HOURS;
  }

  return parsed;
}

function buildArtifactEndpoint(
  chatId: string,
  artifactId: string,
  format: GeneratedDashboardExportFormat
) {
  return `/chats/${chatId}/generated-dashboard-artifacts/${artifactId}/exports/${format}`;
}
