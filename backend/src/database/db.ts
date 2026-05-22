import { Pool, type QueryResultRow } from 'pg';

let pool: Pool | null = null;

function getPool() {
  if (pool) return pool;

  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error('DATABASE_URL não configurada no backend.');
  }

  pool = new Pool({
    connectionString,
    connectionTimeoutMillis: Number(process.env.DATABASE_CONNECTION_TIMEOUT_MS) || 5000,
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  });

  return pool;
}

function convertPlaceholders(sql: string) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

export const db = {
  prepare(sql: string) {
    const pgSql = convertPlaceholders(sql);

    return {
      async get<T extends QueryResultRow = QueryResultRow>(...params: unknown[]) {
        const result = await getPool().query<T>(pgSql, params);
        return result.rows[0];
      },

      async all<T extends QueryResultRow = QueryResultRow>(...params: unknown[]) {
        const result = await getPool().query<T>(pgSql, params);
        return result.rows;
      },

      async run(...params: unknown[]) {
        return getPool().query(pgSql, params);
      },
    };
  },

  async query<T extends QueryResultRow = QueryResultRow>(sql: string, params: unknown[] = []) {
    return getPool().query<T>(sql, params);
  },
};

export async function initializeDatabase() {
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT UNIQUE NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL
      );

      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL
      );

      CREATE TABLE IF NOT EXISTS chats (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
        title TEXT NOT NULL DEFAULT 'Novo chat',
        created_at TIMESTAMPTZ NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL
      );

      CREATE TABLE IF NOT EXISTS project_sources (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        original_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        extension TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        storage_kind TEXT NOT NULL DEFAULT 'db',
        content BYTEA NOT NULL,
        extracted_text TEXT,
        processing_status TEXT NOT NULL CHECK(processing_status IN ('ready', 'error', 'unsupported')),
        processing_error TEXT,
        created_at TIMESTAMPTZ NOT NULL
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
        content TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL
      );

      CREATE TABLE IF NOT EXISTS attachments (
        id TEXT PRIMARY KEY,
        chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        original_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        extension TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        storage_kind TEXT NOT NULL DEFAULT 'db',
        content BYTEA NOT NULL,
        extracted_text TEXT,
        processing_status TEXT NOT NULL CHECK(processing_status IN ('ready', 'error', 'unsupported')),
        processing_error TEXT,
        created_at TIMESTAMPTZ NOT NULL
      );

      CREATE TABLE IF NOT EXISTS message_attachments (
        message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
        attachment_id TEXT NOT NULL REFERENCES attachments(id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        PRIMARY KEY (message_id, attachment_id)
      );

      CREATE TABLE IF NOT EXISTS generated_dashboard_artifacts (
        id TEXT PRIMARY KEY,
        chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        message_id TEXT REFERENCES messages(id) ON DELETE SET NULL,
        tool_call_id TEXT,
        format TEXT NOT NULL CHECK(format IN ('pdf', 'xlsx')),
        scope TEXT NOT NULL CHECK(scope IN ('block', 'dashboard', 'dataset')),
        source_artifact_id TEXT,
        target_block_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
        file_name TEXT NOT NULL,
        payload JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL
      );

      CREATE TABLE IF NOT EXISTS plot_artifacts (
        id TEXT PRIMARY KEY,
        chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        message_id TEXT REFERENCES messages(id) ON DELETE SET NULL,
        tool_call_id TEXT,
        mime_type TEXT NOT NULL CHECK(mime_type = 'image/png'),
        file_name TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        width INTEGER NOT NULL,
        height INTEGER NOT NULL,
        content BYTEA NOT NULL,
        metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_settings (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        theme TEXT NOT NULL DEFAULT 'dark',
        language TEXT NOT NULL DEFAULT 'pt-BR',
        ai_provider TEXT NOT NULL DEFAULT 'groq',
        instructions TEXT NOT NULL DEFAULT '',
        updated_at TIMESTAMPTZ NOT NULL
      );

      CREATE TABLE IF NOT EXISTS connectors (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        provider TEXT NOT NULL,
        name TEXT NOT NULL,
        config TEXT NOT NULL DEFAULT '{}',
        status TEXT NOT NULL DEFAULT 'disconnected' CHECK(status IN ('connected', 'disconnected', 'error')),
        created_at TIMESTAMPTZ NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_ai_configs (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        provider TEXT NOT NULL CHECK(provider IN ('groq', 'openrouter', 'ollama')),
        api_key TEXT,
        model TEXT,
        base_url TEXT,
        created_at TIMESTAMPTZ NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL,
        UNIQUE(user_id, provider)
      );

      CREATE TABLE IF NOT EXISTS prompt_templates (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        variables JSONB NOT NULL DEFAULT '[]'::jsonb,
        is_default BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL
      );

    `);

    await db.query(`
      ALTER TABLE chats
      ADD COLUMN IF NOT EXISTS project_id TEXT REFERENCES projects(id) ON DELETE SET NULL;
    `);

    await db.query(`
      ALTER TABLE user_settings
      ADD COLUMN IF NOT EXISTS instructions TEXT NOT NULL DEFAULT '';
    `);

    await db.query(`
      ALTER TABLE user_settings
      ADD COLUMN IF NOT EXISTS ai_provider TEXT NOT NULL DEFAULT 'groq';
    `);

    await db.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_connectors_user_provider_name
        ON connectors(user_id, provider, name);

      CREATE INDEX IF NOT EXISTS idx_projects_user_id ON projects(user_id);
      CREATE INDEX IF NOT EXISTS idx_chats_user_id ON chats(user_id);
      CREATE INDEX IF NOT EXISTS idx_chats_project_id ON chats(project_id);
      CREATE INDEX IF NOT EXISTS idx_chats_updated_at ON chats(updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_messages_chat_id ON messages(chat_id);
      CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages(created_at);
      CREATE INDEX IF NOT EXISTS idx_attachments_chat_id ON attachments(chat_id);
      CREATE INDEX IF NOT EXISTS idx_attachments_user_id ON attachments(user_id);
      CREATE INDEX IF NOT EXISTS idx_generated_dashboard_artifacts_chat_user
        ON generated_dashboard_artifacts(chat_id, user_id);
      CREATE INDEX IF NOT EXISTS idx_generated_dashboard_artifacts_expires_at
        ON generated_dashboard_artifacts(expires_at);
      CREATE INDEX IF NOT EXISTS idx_plot_artifacts_chat_user
        ON plot_artifacts(chat_id, user_id);
      CREATE INDEX IF NOT EXISTS idx_project_sources_project_id ON project_sources(project_id);
      CREATE INDEX IF NOT EXISTS idx_project_sources_user_id ON project_sources(user_id);
      CREATE INDEX IF NOT EXISTS idx_message_attachments_attachment_id ON message_attachments(attachment_id);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_prompt_templates_user_name
        ON prompt_templates(user_id, name);
    `);

    await db.query(`
      ALTER TABLE messages
        ADD COLUMN IF NOT EXISTS content_tsv tsvector
        GENERATED ALWAYS AS (to_tsvector('portuguese', content)) STORED;
    `);

    await db.query(`
      CREATE INDEX IF NOT EXISTS idx_messages_content_tsv
        ON messages USING GIN (content_tsv);
    `);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Não foi possível conectar ao PostgreSQL. Verifique DATABASE_URL e se o banco está rodando. Detalhe: ${message}`);
  }

  console.log('✅ PostgreSQL database initialized');
}
