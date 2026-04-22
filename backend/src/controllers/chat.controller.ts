import { FastifyRequest, FastifyReply } from 'fastify';
import { generateChatTitle, streamAIReply } from '../services/ai.service.js';
import { randomUUID } from 'crypto';
import { db } from '../database/db.js';
import { z } from 'zod';

type JWTUser = { id: string; name: string; email: string };

async function verifyAuth(request: FastifyRequest, reply: FastifyReply): Promise<JWTUser | null> {
  try {
    await request.jwtVerify();
    return request.user as JWTUser;
  } catch {
    reply.status(401).send({ error: 'Não autorizado. Faça login novamente.' });
    return null;
  }
}

// GET /chats — list all chats for the authenticated user
export async function listChats(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const chats = db
    .prepare(
      `SELECT id, title, created_at, updated_at
       FROM chats
       WHERE user_id = ?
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
  });

  const parsed = bodySchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ error: parsed.error.issues[0].message });
  }

  const id = randomUUID();
  const now = new Date().toISOString();
  const title = parsed.data.title ?? 'Novo chat';

  db.prepare(
    'INSERT INTO chats (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, user.id, title, now, now);

  return reply.status(201).send({ chat: { id, title, created_at: now, updated_at: now } });
}

// PATCH /chats/:chatId — update chat title
export async function updateChatTitle(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const { chatId } = request.params as { chatId: string };

  const bodySchema = z.object({ title: z.string().min(1).max(200) });
  const parsed = bodySchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ error: parsed.error.issues[0].message });
  }

  const chat = db
    .prepare('SELECT id FROM chats WHERE id = ? AND user_id = ?')
    .get(chatId, user.id);

  if (!chat) {
    return reply.status(404).send({ error: 'Chat não encontrado.' });
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE chats SET title = ?, updated_at = ? WHERE id = ?').run(
    parsed.data.title,
    now,
    chatId
  );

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

  const chat = db
    .prepare('SELECT id, title, created_at, updated_at FROM chats WHERE id = ? AND user_id = ?')
    .get(chatId, user.id) as
    | { id: string; title: string; created_at: string; updated_at: string }
    | undefined;

  if (!chat) {
    return reply.status(404).send({ error: 'Chat não encontrado.' });
  }

  try {
    const title = await generateChatTitle(parsed.data.messages);
    const now = new Date().toISOString();

    db.prepare('UPDATE chats SET title = ?, updated_at = ? WHERE id = ?').run(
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

  const chat = db
    .prepare('SELECT id FROM chats WHERE id = ? AND user_id = ?')
    .get(chatId, user.id);

  if (!chat) {
    return reply.status(404).send({ error: 'Chat não encontrado.' });
  }

  db.prepare('DELETE FROM chats WHERE id = ?').run(chatId);

  return reply.send({ success: true });
}

// GET /chats/:chatId/messages — get messages from a chat
export async function getChatMessages(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const { chatId } = request.params as { chatId: string };

  const chat = db
    .prepare('SELECT id FROM chats WHERE id = ? AND user_id = ?')
    .get(chatId, user.id);

  if (!chat) {
    return reply.status(404).send({ error: 'Chat não encontrado.' });
  }

  const messages = db
    .prepare(
      `SELECT id, role, content, created_at
       FROM messages
       WHERE chat_id = ?
       ORDER BY created_at ASC`
    )
    .all(chatId);

  return reply.send({ messages });
}

// POST /chats/:chatId/messages — save a message
export async function saveMessage(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const { chatId } = request.params as { chatId: string };

  const bodySchema = z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string().min(1),
  });

  const parsed = bodySchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ error: parsed.error.issues[0].message });
  }

  const chat = db
    .prepare('SELECT id FROM chats WHERE id = ? AND user_id = ?')
    .get(chatId, user.id);

  if (!chat) {
    return reply.status(404).send({ error: 'Chat não encontrado.' });
  }

  const id = randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    'INSERT INTO messages (id, chat_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, chatId, parsed.data.role, parsed.data.content, now);

  // Update chat's updated_at timestamp
  db.prepare('UPDATE chats SET updated_at = ? WHERE id = ?').run(now, chatId);

  return reply.status(201).send({
    message: { id, role: parsed.data.role, content: parsed.data.content, created_at: now },
  });
}

// PATCH /chats/:chatId/messages/:messageId — update an assistant message
export async function updateAssistantMessage(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const { chatId, messageId } = request.params as { chatId: string; messageId: string };

  const bodySchema = z.object({
    content: z.string().min(1),
  });

  const parsed = bodySchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ error: parsed.error.issues[0].message });
  }

  const message = db
    .prepare(
      `SELECT messages.id, messages.created_at
       FROM messages
       INNER JOIN chats ON chats.id = messages.chat_id
       WHERE messages.id = ?
         AND messages.chat_id = ?
         AND messages.role = 'assistant'
         AND chats.user_id = ?`
    )
    .get(messageId, chatId, user.id) as { id: string; created_at: string } | undefined;

  if (!message) {
    return reply.status(404).send({ error: 'Mensagem não encontrada.' });
  }

  const now = new Date().toISOString();

  db.prepare('UPDATE messages SET content = ? WHERE id = ?').run(
    parsed.data.content,
    messageId
  );
  db.prepare('UPDATE chats SET updated_at = ? WHERE id = ?').run(now, chatId);

  return reply.send({
    message: {
      id: messageId,
      role: 'assistant',
      content: parsed.data.content,
      created_at: message.created_at,
    },
  });
}

// POST /chats/:chatId/stream — get AI response as a stream
export async function streamChatReply(request: FastifyRequest, reply: FastifyReply) {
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

  const chat = db
    .prepare('SELECT id FROM chats WHERE id = ? AND user_id = ?')
    .get(chatId, user.id);

  if (!chat) {
    return reply.status(404).send({ error: 'Chat não encontrado.' });
  }

  const origin = request.headers.origin;

  reply.raw.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'Access-Control-Allow-Origin': origin ?? '*',
    'Access-Control-Allow-Credentials': 'true',
    'Vary': 'Origin',
  });

  try {
    await streamAIReply(parsed.data.messages, (chunk) => {
      reply.raw.write(`data: ${JSON.stringify({ chunk })}\n\n`);
    });
    reply.raw.write(`data: ${JSON.stringify({ done: true, chatId })}\n\n`);
    reply.raw.end();
  } catch (error) {
    reply.raw.write(
      `data: ${JSON.stringify({
        error: error instanceof Error ? error.message : "Erro interno",
      })}\n\n`
    );
    reply.raw.end();
  }
}
