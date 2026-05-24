import { FastifyRequest, FastifyReply } from 'fastify';
import { EventEncoder } from '@ag-ui/encoder';
import { EventType, type BaseEvent } from '@ag-ui/core';
import { generateChatTitle } from '../services/ai.service.js';
import { randomUUID } from 'crypto';
import { db } from '../database/db.js';
import { z } from 'zod';
import {
  createAttachment,
  getMessageAttachments,
  getAttachmentForDownload,
  linkAttachmentsToMessage,
} from '../services/attachments.repository.js';
import { processUploadBuffer } from '../services/file-processing.service.js';
import {
  MAX_ATTACHMENTS_PER_MESSAGE,
  validateUploadFile,
} from '../utils/file-validation.js';
import { generatedDashboardToolResultSchema } from '../tools/generate-dashboard.schema.js';
import { buildGeneratedDashboardExport } from '../services/generated-dashboard-export.service.js';
import {
  getGeneratedDashboardArtifactForExport,
  persistGeneratedDashboardArtifacts,
} from '../services/generated-dashboard-persistence.service.js';
import { getPlotArtifactForDisplay } from '../services/plot-artifacts.repository.js';
import { readAiProvider, type AiProvider } from '../services/ai-provider.config.js';
import { getUserSettings } from '../services/user-settings.service.js';
import { getUserAiConfigOverride } from '../services/user-ai-config.service.js';
import { enrichMessagesWithAttachments } from '../services/attachment-context.service.js';
import { getProjectContextForChat } from '../services/projects.repository.js';
import { streamChatAgent, classifyIntentAgent } from '../services/chat-agent-gateway.js';
import { proxyChatStream } from '../services/chat-proxy.service.js';
import { resolveMetabaseConnectorConfig, resolveTavilyApiKey } from '../services/connectors.service.js';

type JWTUser = { id: string; name: string; email: string };

type FailedAttachmentUpload = {
  originalName: string;
  reason: string;
};
const DEFAULT_CHAT_TITLE = 'Novo chat';

const agUiMessageSchema = z.object({
  id: z.string().optional(),
  role: z.enum(['developer', 'system', 'user', 'assistant']),
  content: z.string().min(1),
});

function writeAgUiEvent(reply: FastifyReply, encoder: EventEncoder, event: BaseEvent) {
  if (reply.raw.destroyed || reply.raw.writableEnded) return;
  reply.raw.write(encoder.encode(event));
}

async function verifyAuth(request: FastifyRequest, reply: FastifyReply): Promise<JWTUser | null> {
  try {
    await request.jwtVerify();
    return request.user as JWTUser;
  } catch {
    reply.status(401).send({ error: 'Não autorizado. Faça login novamente.' });
    return null;
  }
}

function sanitizeDownloadFilename(filename: string) {
  return filename.replace(/[\r\n"]/g, '_');
}

const generatedDashboardArtifactPersistSchema = z.object({
  messageId: z.string().uuid().optional(),
  toolCallId: z.string().min(1).max(255).optional(),
  payload: generatedDashboardToolResultSchema,
});

// GET /chats — list all chats for the authenticated user
export async function listChats(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const chats = await db
    .prepare(
       `SELECT id, title, created_at, updated_at
       , project_id
       FROM chats
       WHERE user_id = $1
       ORDER BY updated_at DESC`
    )
    .all(user.id);

  return reply.send({ chats });
}

// POST /chats — create a new chat
export async function createChat(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const bodySchema = z.object({
    title: z.string().max(200).optional(),
    projectId: z.string().uuid().optional().nullable(),
  });

  const parsed = bodySchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ error: parsed.error.issues[0].message });
  }

  const id = randomUUID();
  const now = new Date().toISOString();
  const title = parsed.data.title ?? DEFAULT_CHAT_TITLE;
  let projectId = parsed.data.projectId ?? null;

  if (projectId) {
    const project = await db
      .prepare('SELECT id FROM projects WHERE id = $1 AND user_id = $2')
      .get(projectId, user.id);

    if (!project) {
      return reply.status(404).send({ error: 'Projeto nao encontrado.' });
    }
  }

  await db.prepare(
    'INSERT INTO chats (id, user_id, project_id, title, created_at, updated_at) VALUES ($1, $2, $3, $4, $5, $6)'
  ).run(id, user.id, projectId, title, now, now);

  if (projectId) {
    await db.prepare('UPDATE projects SET updated_at = $1 WHERE id = $2').run(now, projectId);
  }

  return reply.status(201).send({
    chat: { id, title, project_id: projectId, created_at: now, updated_at: now },
  });
}

// PATCH /chats/:chatId — update chat title and/or project
export async function updateChatTitle(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const { chatId } = request.params as { chatId: string };

  const bodySchema = z.object({
    title: z.string().min(1).max(200).optional(),
    projectId: z.string().uuid().nullable().optional(),
  }).refine(data => data.title !== undefined || data.projectId !== undefined, {
    message: 'title or projectId is required',
  });

  const parsed = bodySchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ error: parsed.error.issues[0].message });
  }

  const chat = await db
    .prepare('SELECT id FROM chats WHERE id = $1 AND user_id = $2')
    .get(chatId, user.id);

  if (!chat) {
    return reply.status(404).send({ error: 'Chat não encontrado.' });
  }

  if (parsed.data.projectId !== undefined) {
    const projectId = parsed.data.projectId;
    if (projectId !== null) {
      const project = await db
        .prepare('SELECT id FROM projects WHERE id = $1 AND user_id = $2')
        .get(projectId, user.id);
      if (!project) {
        return reply.status(404).send({ error: 'Projeto não encontrado.' });
      }
    }
  }

  const now = new Date().toISOString();

  if (parsed.data.title !== undefined && parsed.data.projectId !== undefined) {
    await db
      .prepare('UPDATE chats SET title = $1, project_id = $2, updated_at = $3 WHERE id = $4')
      .run(parsed.data.title, parsed.data.projectId, now, chatId);
  } else if (parsed.data.title !== undefined) {
    await db.prepare('UPDATE chats SET title = $1, updated_at = $2 WHERE id = $3').run(
      parsed.data.title,
      now,
      chatId
    );
  } else {
    await db
      .prepare('UPDATE chats SET project_id = $1, updated_at = $2 WHERE id = $3')
      .run(parsed.data.projectId, now, chatId);
  }

  return reply.send({ success: true });
}

// POST /chats/:chatId/title/suggest — generate and save AI title
export async function suggestChatTitle(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const { chatId } = request.params as { chatId: string };

  const bodySchema = z.object({
    messages: z
      .array(
        z.object({
          role: z.enum(['system', 'user', 'assistant']),
          content: z.string().min(1),
        })
      )
      .min(1),
  });

  const parsed = bodySchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ error: parsed.error.issues[0].message });
  }

  const chat = await db
    .prepare('SELECT id, title, created_at, updated_at, project_id FROM chats WHERE id = $1 AND user_id = $2')
    .get(chatId, user.id) as
    | { id: string; title: string; created_at: string; updated_at: string; project_id: string | null }
    | undefined;

  if (!chat) {
    return reply.status(404).send({ error: 'Chat não encontrado.' });
  }

  try {
    const firstUserMessage = parsed.data.messages.find(message => message.role === 'user');
    if (!firstUserMessage) {
      return reply.status(400).send({ error: 'A primeira mensagem do usuario e obrigatoria.' });
    }

    if (chat.title !== DEFAULT_CHAT_TITLE) {
      return reply.send({ chat });
    }

    const userSettings = await getUserSettings(user.id);
    const aiConfigOverride = await getUserAiConfigOverride(user.id, userSettings.aiProvider);
    const title = await generateChatTitle([firstUserMessage], userSettings.aiProvider, aiConfigOverride);
    const now = new Date().toISOString();

    await db.prepare('UPDATE chats SET title = $1, updated_at = $2 WHERE id = $3').run(
      title,
      now,
      chatId
    );

    return reply.send({
      chat: {
        ...chat,
        title,
        updated_at: now,
      },
    });
  } catch (error) {
    return reply.status(500).send({
      error: error instanceof Error ? error.message : 'Erro ao gerar título.',
    });
  }
}

// DELETE /chats/:chatId — delete a chat and its messages
export async function deleteChat(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const { chatId } = request.params as { chatId: string };

  const chat = await db
    .prepare('SELECT id FROM chats WHERE id = $1 AND user_id = $2')
    .get(chatId, user.id);

  if (!chat) {
    return reply.status(404).send({ error: 'Chat não encontrado.' });
  }

  await db.prepare('DELETE FROM chats WHERE id = $1').run(chatId);

  return reply.send({ success: true });
}

// POST /chats/:chatId/attachments — upload attachments for a chat
export async function uploadChatAttachments(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const { chatId } = request.params as { chatId: string };

  const chat = await db
    .prepare('SELECT id FROM chats WHERE id = $1 AND user_id = $2')
    .get(chatId, user.id);

  if (!chat) {
    return reply.status(404).send({ error: 'Chat nao encontrado.' });
  }

  if (!request.isMultipart()) {
    return reply.status(400).send({ error: 'Envie os arquivos como multipart/form-data.' });
  }

  const attachments = [];
  const failed: FailedAttachmentUpload[] = [];
  let fileCount = 0;

  try {
    for await (const file of request.files()) {
      fileCount += 1;

      if (fileCount > MAX_ATTACHMENTS_PER_MESSAGE) {
        failed.push({
          originalName: file.filename || `arquivo-${fileCount}`,
          reason: `Limite de ${MAX_ATTACHMENTS_PER_MESSAGE} arquivos por mensagem excedido.`,
        });
        file.file.resume();
        continue;
      }

      let content: Buffer;
      try {
        content = await file.toBuffer();
      } catch (error) {
        failed.push({
          originalName: file.filename || `arquivo-${fileCount}`,
          reason:
            error instanceof Error
              ? `Falha ao ler arquivo: ${error.message.slice(0, 200)}`
              : 'Falha ao ler arquivo.',
        });
        continue;
      }

      const validation = validateUploadFile({
        filename: file.filename,
        mimeType: file.mimetype,
        sizeBytes: content.byteLength,
      });

      if (!validation.ok) {
        failed.push({
          originalName: file.filename || `arquivo-${fileCount}`,
          reason: validation.reason,
        });
        continue;
      }

      const processed = await processUploadBuffer({
        originalName: file.filename,
        extension: validation.extension,
        mimeType: validation.mimeType,
        content,
      });

      const attachment = await createAttachment({
        chatId,
        userId: user.id,
        originalName: file.filename,
        mimeType: validation.mimeType,
        extension: validation.extension,
        sizeBytes: content.byteLength,
        content,
        extractedText: processed.extractedText,
        processingStatus: processed.processingStatus,
        processingError: processed.processingError,
      });

      attachments.push({
        id: attachment.id,
        originalName: attachment.originalName,
        mimeType: attachment.mimeType,
        extension: attachment.extension,
        sizeBytes: attachment.sizeBytes,
        status: attachment.processingStatus,
        processingError: attachment.processingError,
        createdAt: attachment.createdAt,
      });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Upload falhou.';
    return reply.status(400).send({ error: message });
  }

  return reply.status(201).send({ attachments, failed });
}

// GET /chats/:chatId/attachments/:attachmentId — download original attachment
export async function downloadChatAttachment(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const { chatId, attachmentId } = request.params as {
    chatId: string;
    attachmentId: string;
  };

  const attachment = await getAttachmentForDownload(chatId, user.id, attachmentId);

  if (!attachment) {
    return reply.status(404).send({ error: 'Anexo nao encontrado.' });
  }

  return reply
    .header('Content-Type', attachment.mimeType)
    .header(
      'Content-Disposition',
      `attachment; filename="${sanitizeDownloadFilename(attachment.originalName)}"`
    )
    .send(attachment.content);
}

// POST /chats/:chatId/generated-dashboard-artifacts — persist temporary dashboard artifacts
export async function persistChatGeneratedDashboardArtifacts(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const { chatId } = request.params as { chatId: string };
  const parsed = generatedDashboardArtifactPersistSchema.safeParse(request.body);

  if (!parsed.success) {
    return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Payload invalido.' });
  }

  try {
    const result = await persistGeneratedDashboardArtifacts({
      chatId,
      userId: user.id,
      messageId: parsed.data.messageId,
      toolCallId: parsed.data.toolCallId,
      payload: parsed.data.payload,
    });

    return reply.status(201).send(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Nao foi possivel persistir os artefatos.';
    const statusCode = /nao encontrado/i.test(message) ? 404 : 400;
    return reply.status(statusCode).send({ error: message });
  }
}

// GET /chats/:chatId/generated-dashboard-artifacts/:artifactId/exports/:format — download exported artifact
export async function downloadGeneratedDashboardArtifactExport(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const paramsSchema = z.object({
    chatId: z.string().uuid(),
    artifactId: z.string().uuid(),
    format: z.enum(['pdf', 'xlsx']),
  });

  const parsed = paramsSchema.safeParse(request.params);
  if (!parsed.success) {
    return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Parametros invalidos.' });
  }

  const lookup = await getGeneratedDashboardArtifactForExport({
    chatId: parsed.data.chatId,
    userId: user.id,
    artifactId: parsed.data.artifactId,
    format: parsed.data.format,
  });

  if (lookup.status === 'missing') {
    return reply.status(404).send({
      error: 'Artefato de exportacao nao encontrado para este chat.',
    });
  }

  if (lookup.status === 'expired') {
    return reply.status(410).send({
      error: 'Este artefato expirou. Gere o dashboard novamente para exportar um novo arquivo.',
    });
  }

  try {
    const exportedFile = await buildGeneratedDashboardExport(lookup.artifact);

    return reply
      .header('Content-Type', exportedFile.mimeType)
      .header(
        'Content-Disposition',
        `attachment; filename="${sanitizeDownloadFilename(exportedFile.fileName)}"`
      )
      .send(exportedFile.content);
  } catch {
    return reply.status(400).send({
      error: 'Nao foi possivel gerar a exportacao solicitada para este artefato.',
    });
  }
}

// GET /chats/:chatId/plot-artifacts/:artifactId/image — display generated plot PNG
export async function displayPlotArtifactImage(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const { chatId, artifactId } = request.params as {
    chatId: string;
    artifactId: string;
  };

  const artifact = await getPlotArtifactForDisplay(chatId, user.id, artifactId);

  if (!artifact) {
    return reply.status(404).send({ error: 'Grafico nao encontrado.' });
  }

  return reply
    .header('Content-Type', artifact.mimeType)
    .header('Content-Length', String(artifact.sizeBytes))
    .send(artifact.content);
}

// GET /chats/:chatId/messages — get messages from a chat
export async function getChatMessages(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const { chatId } = request.params as { chatId: string };

  const chat = await db
    .prepare('SELECT id FROM chats WHERE id = $1 AND user_id = $2')
    .get(chatId, user.id);

  if (!chat) {
    return reply.status(404).send({ error: 'Chat não encontrado.' });
  }

  const messages = await db
    .prepare(
      `SELECT id, role, content, created_at
       FROM messages
       WHERE chat_id = $1
       ORDER BY created_at ASC`
    )
    .all(chatId);

  const attachmentsByMessageId = await getMessageAttachments(chatId, user.id);
  const messagesWithAttachments = messages.map((message) => ({
    ...message,
    attachments: attachmentsByMessageId[String(message.id)] ?? [],
  }));

  return reply.send({ messages: messagesWithAttachments });
}

// POST /chats/:chatId/messages — save a message
export async function saveMessage(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const { chatId } = request.params as { chatId: string };

  const bodySchema = z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string().min(1),
    attachmentIds: z.array(z.string().min(1)).max(MAX_ATTACHMENTS_PER_MESSAGE).optional(),
  });

  const parsed = bodySchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ error: parsed.error.issues[0].message });
  }

  const chat = await db
    .prepare('SELECT id FROM chats WHERE id = $1 AND user_id = $2')
    .get(chatId, user.id);

  if (!chat) {
    return reply.status(404).send({ error: 'Chat não encontrado.' });
  }

  const id = randomUUID();
  const now = new Date().toISOString();
  const attachmentIds = [...new Set(parsed.data.attachmentIds ?? [])];

  if (attachmentIds.length > 0 && parsed.data.role !== 'user') {
    return reply.status(400).send({ error: 'Anexos so podem ser vinculados a mensagens do usuario.' });
  }

  await db.prepare(
    'INSERT INTO messages (id, chat_id, role, content, created_at) VALUES ($1, $2, $3, $4, $5)'
  ).run(id, chatId, parsed.data.role, parsed.data.content, now);

  if (attachmentIds.length > 0) {
    try {
      await linkAttachmentsToMessage(chatId, user.id, id, attachmentIds);
    } catch (error) {
      await db.prepare('DELETE FROM messages WHERE id = $1 AND chat_id = $2').run(id, chatId);
      return reply.status(400).send({
        error: error instanceof Error ? error.message : 'Nao foi possivel vincular anexos.',
      });
    }
  }

  // Update chat's updated_at timestamp
  await db.prepare('UPDATE chats SET updated_at = $1 WHERE id = $2').run(now, chatId);

  return reply.status(201).send({
    message: {
      id,
      role: parsed.data.role,
      content: parsed.data.content,
      created_at: now,
      attachments: attachmentIds.length > 0 ? (await getMessageAttachments(chatId, user.id))[id] ?? [] : [],
    },
  });
}

// PATCH /chats/:chatId/messages/:messageId — update an assistant message
export async function updateAssistantMessage(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const { chatId, messageId } = request.params as { chatId: string; messageId: string };

  const bodySchema = z.object({
    content: z.string().min(1),
    deleteAfter: z.boolean().optional(),
  });

  const parsed = bodySchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ error: parsed.error.issues[0].message });
  }

  const message = await db
    .prepare(
      `SELECT messages.id, messages.role, messages.created_at
       FROM messages
       INNER JOIN chats ON chats.id = messages.chat_id
       WHERE messages.id = $1
         AND messages.chat_id = $2
         AND chats.user_id = $3`
    )
    .get(messageId, chatId, user.id) as
    | { id: string; role: 'user' | 'assistant'; created_at: string }
    | undefined;

  if (!message) {
    return reply.status(404).send({ error: 'Mensagem não encontrada.' });
  }

  const now = new Date().toISOString();
  let deletedMessageIds: string[] = [];

  if (message.role === 'user') {
    const latestUserMessage = await db
      .prepare(
        `SELECT messages.id
         FROM messages
         INNER JOIN chats ON chats.id = messages.chat_id
         WHERE messages.chat_id = $1
           AND messages.role = 'user'
           AND chats.user_id = $2
         ORDER BY messages.created_at DESC
         LIMIT 1`
      )
      .get(chatId, user.id) as { id: string } | undefined;

    if (latestUserMessage?.id !== messageId) {
      return reply.status(400).send({ error: 'Apenas a ultima mensagem do usuario pode ser editada.' });
    }

    if (parsed.data.deleteAfter) {
      const messagesToDelete = await db
        .prepare(
          `SELECT id
           FROM messages
           WHERE chat_id = $1
             AND created_at > $2
           ORDER BY created_at ASC`
        )
        .all<{ id: string }>(chatId, message.created_at);

      deletedMessageIds = messagesToDelete.map(item => item.id);

      if (deletedMessageIds.length > 0) {
        await db.query(
          'DELETE FROM messages WHERE chat_id = $1 AND id = ANY($2::text[])',
          [chatId, deletedMessageIds]
        );
      }
    }
  }

  await db.prepare('UPDATE messages SET content = $1 WHERE id = $2').run(
    parsed.data.content,
    messageId
  );
  await db.prepare('UPDATE chats SET updated_at = $1 WHERE id = $2').run(now, chatId);

  return reply.send({
    message: {
      id: messageId,
      role: message.role,
      content: parsed.data.content,
      created_at: message.created_at,
    },
    deletedMessageIds,
  });
}

// POST /chats/:chatId/ag-ui — AG-UI compatible stream backed by Groq
export async function streamAgUiChatReply(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const { chatId } = request.params as { chatId: string };

  const bodySchema = z.object({
    threadId: z.string().optional(),
    runId: z.string().optional(),
    parentRunId: z.string().optional(),
    aiProvider: z.string().optional(),
    enableWebSearch: z.boolean().optional(),
    planningContext: z.string().optional(),
    messages: z.array(agUiMessageSchema).min(1),
  });

  const parsed = bodySchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ error: parsed.error.issues[0].message });
  }

  const chat = await db
    .prepare('SELECT id FROM chats WHERE id = $1 AND user_id = $2')
    .get(chatId, user.id);

  if (!chat) {
    return reply.status(404).send({ error: 'Chat não encontrado.' });
  }

  const origin = request.headers.origin;
  const encoder = new EventEncoder({
    accept: request.headers.accept,
  });

  reply.raw.writeHead(200, {
    'Content-Type': encoder.getContentType(),
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'Access-Control-Allow-Origin': origin ?? '*',
    'Access-Control-Allow-Credentials': 'true',
    'Vary': 'Origin',
  });

  const threadId = parsed.data.threadId ?? chatId;
  const runId = parsed.data.runId ?? randomUUID();
  const abortController = new AbortController();
  const userSettings = await getUserSettings(user.id);
  const requestedProvider = parsed.data.aiProvider
    ? (() => {
        try {
          return readAiProvider(parsed.data.aiProvider);
        } catch {
          return null;
        }
      })()
    : null;
  const selectedAiProvider: AiProvider = requestedProvider ?? userSettings.aiProvider;
  const aiConfigOverride = await getUserAiConfigOverride(user.id, selectedAiProvider);

  reply.raw.on('close', () => {
    abortController.abort();
  });

  try {
    const baseMessages = parsed.data.messages.map((message) => ({
      id: message.id,
      role: message.role === 'developer' ? 'system' : message.role,
      content: message.content,
    }));
    const enrichedMessages = await enrichMessagesWithAttachments(baseMessages, {
      chatId,
      userId: user.id,
    });
    const projectContext = await getProjectContextForChat(chatId, user.id);

    const metabaseConnectorConfig = await resolveMetabaseConnectorConfig(user.id);
    const metabaseConfig = metabaseConnectorConfig.source !== 'missing'
      ? {
          siteUrl: metabaseConnectorConfig.siteUrl,
          apiKey: metabaseConnectorConfig.apiKey,
          secretKey: metabaseConnectorConfig.secretKey,
        }
      : undefined;

    const tavilyApiKey = await resolveTavilyApiKey(user.id);

    const agentRequest = {
      requestId: randomUUID(),
      threadId,
      runId,
      context: {
        chatId,
        userId: user.id,
        locale: 'pt-BR',
        metabaseConfig,
        tavilyApiKey: tavilyApiKey ?? undefined,
        projectContext: projectContext
          ? [
              `Projeto ativo: ${projectContext.project.name}`,
              projectContext.sourceInstructions
                ? `Instruções do projeto: ${projectContext.sourceInstructions}`
                : '',
              '<project_sources_list>',
              ...projectContext.sources.map((source) =>
                [
                  `[Fonte]`,
                  `id: ${source.id}`,
                  `nome: ${source.originalName}`,
                  `tipo: ${source.mimeType}`,
                  `tamanho: ${source.sizeBytes} bytes`,
                  `status: ${source.processingStatus}`,
                ].join('\n')
              ),
              '</project_sources_list>',
              'Use a tool read_project_source(source_id) para ler o conteúdo de qualquer fonte. Você pode chamá-la múltiplas vezes.',
            ]
              .filter(Boolean)
              .join('\n\n')
          : undefined,
        projectSources: projectContext
          ? projectContext.sources.map((source) => ({
              id: source.id,
              name: source.originalName,
              mimeType: source.mimeType,
              extractedText: source.extractedText ?? null,
              ...(source.mimeType.startsWith('image/') && source.content?.length
                ? { base64Content: source.content.toString('base64') }
                : {}),
            }))
          : undefined,
        userInstructions: userSettings?.instructions ?? undefined,
        enableWebSearch: parsed.data.enableWebSearch ?? false,
        planningContext: parsed.data.planningContext ?? undefined,
        messages: enrichedMessages,
      },
      aiProvider: selectedAiProvider,
      aiConfig: aiConfigOverride,
    };

    const chatAgentResponse = await streamChatAgent(agentRequest, abortController.signal);
    if (!chatAgentResponse.ok) {
      throw new Error(`Chat agent retornou HTTP ${chatAgentResponse.status}.`);
    }

    await proxyChatStream(chatAgentResponse, reply, encoder, { chatId, userId: user.id });

    if (!reply.raw.destroyed && !reply.raw.writableEnded) {
      reply.raw.end();
    }
  } catch (error) {
    if (abortController.signal.aborted) {
      return;
    }

    writeAgUiEvent(reply, encoder, {
      type: EventType.RUN_ERROR,
      message: error instanceof Error ? error.message : 'Erro interno',
    });
    if (!reply.raw.destroyed && !reply.raw.writableEnded) {
      reply.raw.end();
    }
  }
}

interface SearchResult {
  chat_id: string;
  chat_title: string;
  message_id: string;
  role: string;
  snippet: string;
  created_at: string;
}

export async function searchMessages(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const q = (request.query as { q?: string }).q?.trim();

  if (!q || q.length < 2) {
    return reply.send({ results: [] });
  }

  const results = await db.prepare(`
    SELECT
      c.id        AS chat_id,
      c.title     AS chat_title,
      m.id        AS message_id,
      m.role,
      ts_headline(
        'portuguese',
        m.content,
        plainto_tsquery('portuguese', ?),
        'MaxWords=15, MinWords=5, StartSel=<mark>, StopSel=</mark>, HighlightAll=false'
      ) AS snippet,
      m.created_at
    FROM messages m
    JOIN chats c ON c.id = m.chat_id
    WHERE c.user_id = ?
      AND m.content_tsv @@ plainto_tsquery('portuguese', ?)
    ORDER BY m.created_at DESC
    LIMIT 20
  `).all<SearchResult>(q, user.id, q);

  return reply.send({ results });
}

// POST /chats/classify-intent — proxy to agents classify-intent endpoint
export async function classifyIntent(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const bodySchema = z.object({
    message: z.string().min(1),
    locale: z.string().default('pt-BR'),
    aiProvider: z.string().optional(),
  });

  const parsed = bodySchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ error: parsed.error.issues[0].message });
  }

  try {
    const agentResponse = await classifyIntentAgent({
      message: parsed.data.message,
      locale: parsed.data.locale,
      ...(parsed.data.aiProvider ? { aiProvider: parsed.data.aiProvider } : {}),
    });
    const data = await agentResponse.json();
    if (!agentResponse.ok) {
      request.log.warn({ status: agentResponse.status }, 'classify-intent agent returned error');
    }
    return reply.status(agentResponse.ok ? 200 : 502).send(data);
  } catch (err) {
    request.log.warn({ err }, 'classify-intent agent unreachable, returning fallback');
    return reply.status(200).send({ isPlanning: false, steps: [] });
  }
}
