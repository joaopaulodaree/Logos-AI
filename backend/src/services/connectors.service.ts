import { randomUUID } from 'crypto';
import { db } from '../database/db.js';

export type ConnectorStatus = 'connected' | 'disconnected' | 'error';

export type MetabaseConnectorConfig = {
  siteUrl?: string;
  apiKey?: string;
  secretKey?: string;
};

export type TavilyConnectorConfig = {
  apiKey?: string;
};

export type ConnectorRecord = {
  id: string;
  user_id: string;
  provider: string;
  name: string;
  config: MetabaseConnectorConfig;
  status: ConnectorStatus;
  created_at: string;
  updated_at: string;
};

export type MetabaseResolvedConfig = {
  source: 'db' | 'env' | 'missing';
  siteUrl?: string;
  apiKey?: string;
  secretKey?: string;
};

function parseConfig(raw: string | MetabaseConnectorConfig | null | undefined): MetabaseConnectorConfig {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as MetabaseConnectorConfig;
    }
  } catch {
    return {};
  }

  return {};
}

function isConnectorReady(config: MetabaseConnectorConfig) {
  return Boolean(config.apiKey || config.siteUrl);
}

async function upsertConnectorConfig(
  userId: string,
  provider: string,
  name: string,
  config: MetabaseConnectorConfig,
  status: ConnectorStatus
) {
  const now = new Date().toISOString();
  const existing = await getUserConnector(userId, provider, name);
  const id = existing?.id ?? randomUUID();

  await db
    .prepare(
      `INSERT INTO connectors (id, user_id, provider, name, config, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT(user_id, provider, name)
       DO UPDATE SET config = excluded.config, status = excluded.status, updated_at = excluded.updated_at`
    )
    .run(
      id,
      userId,
      provider,
      name,
      JSON.stringify(config),
      status,
      existing?.created_at ?? now,
      now
    );

  return {
    id,
    user_id: userId,
    provider,
    name,
    config,
    status,
    created_at: existing?.created_at ?? now,
    updated_at: now,
  } satisfies ConnectorRecord;
}

export async function listUserConnectors(userId: string): Promise<ConnectorRecord[]> {
  const rows = await db
    .prepare(
      `SELECT id, user_id, provider, name, config, status, created_at, updated_at
       FROM connectors
       WHERE user_id = $1
       ORDER BY updated_at DESC`
    )
    .all(userId);

  return rows.map((row) => ({
    id: row.id,
    user_id: row.user_id,
    provider: row.provider,
    name: row.name,
    config: parseConfig(row.config),
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }));
}

export async function getUserConnector(
  userId: string,
  provider: string,
  name = 'default'
): Promise<ConnectorRecord | undefined> {
  const row = await db
    .prepare(
      `SELECT id, user_id, provider, name, config, status, created_at, updated_at
       FROM connectors
       WHERE user_id = $1 AND provider = $2 AND name = $3`
    )
    .get(userId, provider, name);

  if (!row) return undefined;

  return {
    id: row.id,
    user_id: row.user_id,
    provider: row.provider,
    name: row.name,
    config: parseConfig(row.config),
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function saveMetabaseConnectorBasics(
  userId: string,
  config: Pick<MetabaseConnectorConfig, 'siteUrl' | 'apiKey' | 'secretKey'>
): Promise<ConnectorRecord> {
  const existing = (await getUserConnector(userId, 'metabase', 'Metabase'))?.config ?? {};
  const merged: MetabaseConnectorConfig = {
    ...existing,
    siteUrl: config.siteUrl?.trim() || existing.siteUrl,
    apiKey: config.apiKey?.trim() || existing.apiKey,
    secretKey: config.secretKey?.trim() || existing.secretKey,
  };

  return upsertConnectorConfig(
    userId,
    'metabase',
    'Metabase',
    merged,
    isConnectorReady(merged) ? 'connected' : 'disconnected'
  );
}

export async function deleteMetabaseConnector(userId: string, name = 'Metabase') {
  await db
    .prepare('DELETE FROM connectors WHERE user_id = $1 AND provider = $2 AND name = $3')
    .run(userId, 'metabase', name);
}

export async function saveTavilyConnector(
  userId: string,
  config: Pick<TavilyConnectorConfig, 'apiKey'>
): Promise<ConnectorRecord> {
  const existing = (await getUserConnector(userId, 'tavily', 'Tavily'))?.config as TavilyConnectorConfig ?? {};
  const merged: TavilyConnectorConfig = {
    ...existing,
    apiKey: config.apiKey?.trim() || existing.apiKey,
  };

  return upsertConnectorConfig(
    userId,
    'tavily',
    'Tavily',
    merged as MetabaseConnectorConfig,
    merged.apiKey ? 'connected' : 'disconnected'
  );
}

export async function deleteTavilyConnector(userId: string) {
  await db
    .prepare('DELETE FROM connectors WHERE user_id = $1 AND provider = $2 AND name = $3')
    .run(userId, 'tavily', 'Tavily');
}

export async function resolveTavilyApiKey(userId?: string): Promise<string | undefined> {
  if (userId) {
    const connector = await getUserConnector(userId, 'tavily', 'Tavily');
    const config = connector?.config as TavilyConnectorConfig | undefined;
    if (config?.apiKey?.trim()) return config.apiKey.trim();
  }

  return process.env.TAVILY_API_KEY?.trim() || undefined;
}

export async function resolveMetabaseConnectorConfig(
  userId?: string
): Promise<MetabaseResolvedConfig> {
  if (userId) {
    const connector = await getUserConnector(userId, 'metabase', 'Metabase');

    if (connector?.config) {
      return {
        source: 'db',
        siteUrl: connector.config.siteUrl?.trim() || undefined,
        apiKey: connector.config.apiKey?.trim() || undefined,
        secretKey: connector.config.secretKey?.trim() || undefined,
      };
    }
  }

  const envSiteUrl = process.env.METABASE_SITE_URL?.trim();
  const envApiKey = process.env.METABASE_API_KEY?.trim();
  const envSecretKey = process.env.METABASE_SECRET_KEY?.trim();

  if (envSiteUrl || envApiKey || envSecretKey) {
    return {
      source: 'env',
      siteUrl: envSiteUrl || undefined,
      apiKey: envApiKey || undefined,
      secretKey: envSecretKey || undefined,
    };
  }

  return { source: 'missing' };
}
