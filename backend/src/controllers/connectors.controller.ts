import { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  deleteMetabaseConnector,
  deleteTavilyConnector,
  listUserConnectors,
  saveMetabaseConnectorBasics,
  saveTavilyConnector,
} from '../services/connectors.service.js';
import { resetToolCachesForUser } from '../tools/index.js';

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

export async function listConnectors(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const connectors = await listUserConnectors(user.id);
  return reply.send({ connectors });
}

export async function getMetabaseConnector(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const connectors = await listUserConnectors(user.id);
  const metabase = connectors.find(
    (connector) => connector.provider === 'metabase' && connector.name === 'Metabase'
  );

  return reply.send({ connector: metabase ?? null });
}

export async function saveMetabaseConnector(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const bodySchema = z.object({
    siteUrl: z.string().url().optional(),
    apiKey: z.string().min(1).optional(),
    secretKey: z.string().min(1).optional(),
  });

  const parsed = bodySchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ error: parsed.error.issues[0].message });
  }

  const hasAnyValue = Object.values(parsed.data).some((value) => Boolean(value && value.trim?.() !== ''));
  if (!hasAnyValue) {
    return reply.status(400).send({ error: 'Informe ao menos um campo do conector Metabase.' });
  }

  const connector = await saveMetabaseConnectorBasics(user.id, parsed.data);
  resetToolCachesForUser(user.id);
  return reply.send({ connector });
}

export async function removeMetabaseConnector(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  await deleteMetabaseConnector(user.id);
  resetToolCachesForUser(user.id);
  return reply.send({ success: true });
}

export async function getTavilyConnector(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const connectors = await listUserConnectors(user.id);
  const tavily = connectors.find((c) => c.provider === 'tavily' && c.name === 'Tavily');
  return reply.send({ connector: tavily ?? null });
}

export async function saveTavilyConnectorHandler(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  const bodySchema = z.object({
    apiKey: z.string().min(1),
  });

  const parsed = bodySchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.status(400).send({ error: parsed.error.issues[0].message });
  }

  const connector = await saveTavilyConnector(user.id, parsed.data);
  return reply.send({ connector });
}

export async function removeTavilyConnector(request: FastifyRequest, reply: FastifyReply) {
  const user = await verifyAuth(request, reply);
  if (!user) return;

  await deleteTavilyConnector(user.id);
  return reply.send({ success: true });
}
