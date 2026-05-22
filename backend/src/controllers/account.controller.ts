import bcrypt from 'bcryptjs';
import { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { db } from '../database/db.js';

type JWTUser = { id: string; name: string; email: string };

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Senha atual obrigatoria.'),
    newPassword: z.string().min(6, 'Nova senha deve ter pelo menos 6 caracteres.'),
    confirmPassword: z.string().min(1, 'Confirme a nova senha.'),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    message: 'As senhas nao coincidem.',
    path: ['confirmPassword'],
  });

const deleteAccountSchema = z
  .object({
    password: z.string().min(1, 'Senha obrigatoria.'),
    confirmation: z.literal('DELETE'),
  });

async function verifyAuth(request: FastifyRequest, reply: FastifyReply): Promise<JWTUser | null> {
  try {
    await request.jwtVerify();
    return request.user as JWTUser;
  } catch {
    reply.status(401).send({ error: 'Nao autorizado. Faca login novamente.' });
    return null;
  }
}

async function getUserAuthRow(userId: string) {
  return db
    .prepare('SELECT id, password_hash FROM users WHERE id = $1')
    .get<{ id: string; password_hash: string }>(userId);
}

export async function changePassword(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const parsed = changePasswordSchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Dados invalidos.' });
  }

  const userRow = await getUserAuthRow(user.id);
  if (!userRow) {
    return reply.status(404).send({ error: 'Usuario nao encontrado.' });
  }

  const passwordMatch = await bcrypt.compare(parsed.data.currentPassword, userRow.password_hash);
  if (!passwordMatch) {
    return reply.status(400).send({ error: 'Senha atual incorreta.' });
  }

  const nextPasswordHash = await bcrypt.hash(parsed.data.newPassword, 12);
  await db
    .prepare('UPDATE users SET password_hash = $1 WHERE id = $2')
    .run(nextPasswordHash, user.id);

  return reply.send({ success: true });
}

export async function deleteAccount(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const parsed = deleteAccountSchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Dados invalidos.' });
  }

  const userRow = await getUserAuthRow(user.id);
  if (!userRow) {
    return reply.status(404).send({ error: 'Usuario nao encontrado.' });
  }

  const passwordMatch = await bcrypt.compare(parsed.data.password, userRow.password_hash);
  if (!passwordMatch) {
    return reply.status(400).send({ error: 'Senha incorreta.' });
  }

  const deleted = await db
    .prepare('DELETE FROM users WHERE id = $1 RETURNING id')
    .get<{ id: string }>(user.id);

  if (!deleted) {
    return reply.status(500).send({ error: 'Falha ao excluir conta.' });
  }

  return reply.send({ success: true });
}
