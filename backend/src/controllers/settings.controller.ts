import { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  ALLOWED_LANGUAGES,
  ALLOWED_THEMES,
  MAX_INSTRUCTIONS_LENGTH,
  getUserSettings,
  updateUserSettings,
} from '../services/user-settings.service.js';

type JWTUser = { id: string; name: string; email: string };

const settingsSchema = z
  .object({
    theme: z.enum(ALLOWED_THEMES).optional(),
    language: z.enum(ALLOWED_LANGUAGES).optional(),
    instructions: z.string().max(MAX_INSTRUCTIONS_LENGTH).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Informe ao menos um campo para atualizar.',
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

export async function getSettings(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const settings = await getUserSettings(user.id);
  return reply.send({ settings });
}

export async function patchSettings(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const parsed = settingsSchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Dados invalidos.' });
  }

  const settings = await updateUserSettings(user.id, parsed.data);
  return reply.send({ settings });
}
