import { randomUUID } from 'crypto';
import { db } from '../database/db.js';
import type { AiProvider } from './ai-provider.config.js';

export type UserAiConfig = {
  provider: AiProvider;
  apiKey: string | null;
  model: string | null;
  baseUrl: string | null;
  updatedAt: string;
};

type UserAiConfigRow = {
  provider: string;
  api_key: string | null;
  model: string | null;
  base_url: string | null;
  updated_at: string | Date;
};

function mapRow(row: UserAiConfigRow): UserAiConfig {
  const normalize = (value: string | null) => {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  };

  return {
    provider: row.provider as AiProvider,
    apiKey: normalize(row.api_key),
    model: normalize(row.model),
    baseUrl: normalize(row.base_url),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at,
  };
}

export async function getUserAiConfig(userId: string, provider: AiProvider): Promise<UserAiConfig | null> {
  const row = await db
    .prepare(
      `SELECT provider, api_key, model, base_url, updated_at
       FROM user_ai_configs
       WHERE user_id = $1 AND provider = $2`
    )
    .get<UserAiConfigRow>(userId, provider);
  return row ? mapRow(row) : null;
}

export async function listUserAiConfigs(userId: string): Promise<UserAiConfig[]> {
  const rows = await db
    .prepare(
      `SELECT provider, api_key, model, base_url, updated_at
       FROM user_ai_configs
       WHERE user_id = $1
       ORDER BY provider`
    )
    .all<UserAiConfigRow>(userId);
  return rows.map(mapRow);
}

export async function upsertUserAiConfig(
  userId: string,
  provider: AiProvider,
  data: { apiKey?: string | null; model?: string | null; baseUrl?: string | null }
): Promise<UserAiConfig> {
  const now = new Date().toISOString();
  const id = randomUUID();
  const row = await db
    .prepare(
      `INSERT INTO user_ai_configs (id, user_id, provider, api_key, model, base_url, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (user_id, provider) DO UPDATE SET
         api_key = EXCLUDED.api_key,
         model = EXCLUDED.model,
         base_url = EXCLUDED.base_url,
         updated_at = EXCLUDED.updated_at
       RETURNING provider, api_key, model, base_url, updated_at`
    )
    .get<UserAiConfigRow>(id, userId, provider, data.apiKey ?? null, data.model ?? null, data.baseUrl ?? null, now, now);

  if (!row) throw new Error('Falha ao salvar configuracao de IA.');
  return mapRow(row);
}

export async function getUserAiConfigOverride(
  userId: string,
  provider: AiProvider
): Promise<{ apiKey: string | null; model: string | null; baseUrl: string | null } | undefined> {
  const config = await getUserAiConfig(userId, provider);
  if (!config || (!config.apiKey && !config.model && !config.baseUrl)) return undefined;
  return { apiKey: config.apiKey, model: config.model, baseUrl: config.baseUrl };
}

export async function deleteUserAiConfig(userId: string, provider: AiProvider): Promise<void> {
  await db
    .prepare(`DELETE FROM user_ai_configs WHERE user_id = $1 AND provider = $2`)
    .run(userId, provider);
}
