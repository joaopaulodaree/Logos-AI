import { FastifyRequest, FastifyReply } from 'fastify';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { db } from '../database/db.js';
import { z } from 'zod';
import {
  DEFAULT_AI_PROVIDER,
  DEFAULT_LANGUAGE,
  DEFAULT_THEME,
  getUserSettings,
} from '../services/user-settings.service.js';
import { seedDefaultTemplates } from '../services/prompt-templates.service.js';

const registerSchema = z.object({
  name: z.string().min(2, 'Nome deve ter pelo menos 2 caracteres').max(100),
  email: z.string().email('Email inválido'),
  password: z.string().min(6, 'Senha deve ter pelo menos 6 caracteres'),
});

const loginSchema = z.object({
  email: z.string().email('Email inválido'),
  password: z.string().min(1, 'Senha é obrigatória'),
});

export async function register(request: FastifyRequest, reply: FastifyReply) {
  const parsed = registerSchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({
      error: parsed.error.issues[0].message,
    });
  }

  const { name, email, password } = parsed.data;

  // Check if email already exists
  const existingEmail = await db
    .prepare('SELECT id FROM users WHERE email = $1')
    .get(email);
  if (existingEmail) {
    return reply.status(409).send({ error: 'Este email já está em uso.' });
  }

  // Check if name already exists
  const existingName = await db
    .prepare('SELECT id FROM users WHERE name = $1')
    .get(name);
  if (existingName) {
    return reply.status(409).send({ error: 'Este nome de usuário já está em uso.' });
  }

  const id = randomUUID();
  const password_hash = await bcrypt.hash(password, 12);
  const now = new Date().toISOString();

  await db.prepare(
    'INSERT INTO users (id, name, email, password_hash, created_at) VALUES ($1, $2, $3, $4, $5)'
  ).run(id, name, email, password_hash, now);

  // Create default settings for user
  await db.prepare(
    'INSERT INTO user_settings (user_id, theme, language, ai_provider, instructions, updated_at) VALUES ($1, $2, $3, $4, $5, $6)'
  ).run(id, DEFAULT_THEME, DEFAULT_LANGUAGE, DEFAULT_AI_PROVIDER, '', now);

  // Seed default prompt templates (best-effort — failure does not block signup)
  seedDefaultTemplates(id).catch(() => undefined);

  const settings = await getUserSettings(id);

  const token = await reply.jwtSign(
    { id, name, email },
    { expiresIn: '7d' }
  );

  return reply.status(201).send({
    token,
    user: { id, name, email, created_at: now },
    settings,
  });
}

export async function login(request: FastifyRequest, reply: FastifyReply) {
  const parsed = loginSchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({
      error: parsed.error.issues[0].message,
    });
  }

  const { email, password } = parsed.data;

  const user = await db
    .prepare('SELECT * FROM users WHERE email = $1')
    .get(email) as
    | { id: string; name: string; email: string; password_hash: string; created_at: string }
    | undefined;

  if (!user) {
    return reply.status(401).send({ error: 'Email ou senha incorretos.' });
  }

  const passwordMatch = await bcrypt.compare(password, user.password_hash);
  if (!passwordMatch) {
    return reply.status(401).send({ error: 'Email ou senha incorretos.' });
  }

  await seedDefaultTemplates(user.id).catch(() => undefined);

  const token = await reply.jwtSign(
    { id: user.id, name: user.name, email: user.email },
    { expiresIn: '7d' }
  );

  const settings = await getUserSettings(user.id);

  return reply.send({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      created_at: user.created_at,
    },
    settings,
  });
}

export async function getMe(request: FastifyRequest, reply: FastifyReply) {
  try {
    await request.jwtVerify();
  } catch {
    return reply.status(401).send({ error: 'Token inválido ou expirado.' });
  }

  const payload = request.user as { id: string; name: string; email: string };

  const user = await db
    .prepare('SELECT id, name, email, created_at FROM users WHERE id = $1')
    .get(payload.id) as
    | { id: string; name: string; email: string; created_at: string }
    | undefined;

  if (!user) {
    return reply.status(404).send({ error: 'Usuário não encontrado.' });
  }

  const settings = await getUserSettings(user.id);

  return reply.send({ user, settings });
}
