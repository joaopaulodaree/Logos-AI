import { FastifyReply, FastifyRequest } from 'fastify';
import { randomUUID } from 'crypto';
import { db } from '../database/db.js';
import { validateTemplatePayload, extractVariables, seedDefaultTemplates } from '../services/prompt-templates.service.js';

type JWTUser = { id: string; name: string; email: string };

async function verifyAuth(request: FastifyRequest, reply: FastifyReply): Promise<JWTUser | null> {
  try {
    await request.jwtVerify();
    return request.user as JWTUser;
  } catch {
    reply.status(401).send({ error: 'Não autorizado.' });
    return null;
  }
}

export async function listTemplates(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  await seedDefaultTemplates(user.id).catch(() => undefined);

  const templates = await db
    .prepare('SELECT id, user_id, name, title, content, variables, is_default, created_at, updated_at FROM prompt_templates WHERE user_id = ? ORDER BY created_at ASC')
    .all(user.id);

  return reply.send({ templates });
}

export async function createTemplate(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const body = request.body as Record<string, unknown>;
  const validation = validateTemplatePayload(body);
  if (!validation.ok) {
    return reply.status(400).send({ error: validation.error });
  }

  const { name, title, content } = body as { name: string; title: string; content: string };
  const variables = extractVariables(content);
  const id = randomUUID();
  const now = new Date().toISOString();

  try {
    await db
      .prepare('INSERT INTO prompt_templates (id, user_id, name, title, content, variables, is_default, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, user.id, name.trim(), title.trim(), content.trim(), JSON.stringify(variables), false, now, now);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE') && msg.includes('prompt_templates')) {
      return reply.status(409).send({ error: `Já existe um template com o nome "${name}".` });
    }
    throw err;
  }

  return reply.status(201).send({
    template: { id, user_id: user.id, name: name.trim(), title: title.trim(), content: content.trim(), variables, is_default: false, created_at: now, updated_at: now },
  });
}

export async function updateTemplate(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const { id } = request.params;
  const body = request.body as Record<string, unknown>;

  const existing = await db
    .prepare('SELECT * FROM prompt_templates WHERE id = ? AND user_id = ?')
    .get(id, user.id) as Record<string, unknown> | undefined;

  if (!existing) {
    return reply.status(404).send({ error: 'Template não encontrado.' });
  }

  const name = typeof body.name === 'string' ? body.name.trim() : (existing.name as string);
  const title = typeof body.title === 'string' ? body.title.trim() : (existing.title as string);
  const content = typeof body.content === 'string' ? body.content.trim() : (existing.content as string);
  const variables = extractVariables(content);
  const now = new Date().toISOString();

  try {
    await db
      .prepare('UPDATE prompt_templates SET name = ?, title = ?, content = ?, variables = ?, updated_at = ? WHERE id = ? AND user_id = ?')
      .run(name, title, content, JSON.stringify(variables), now, id, user.id);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE') && msg.includes('prompt_templates')) {
      return reply.status(409).send({ error: `Já existe um template com o nome "${name}".` });
    }
    throw err;
  }

  return reply.send({
    template: { ...existing, name, title, content, variables, updated_at: now },
  });
}

export async function deleteTemplate(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const { id } = request.params;

  const deleted = await db
    .prepare('DELETE FROM prompt_templates WHERE id = ? AND user_id = ? RETURNING id')
    .get<{ id: string }>(id, user.id);

  if (!deleted) {
    return reply.status(404).send({ error: 'Template não encontrado.' });
  }

  return reply.status(204).send();
}
