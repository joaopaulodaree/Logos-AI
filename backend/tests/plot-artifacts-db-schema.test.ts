import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const dbSource = readFileSync(path.resolve(process.cwd(), 'src/database/db.ts'), 'utf8');

test('database init defines plot artifacts table with image ownership fields', () => {
  assert.match(dbSource, /CREATE TABLE IF NOT EXISTS plot_artifacts/);
  assert.match(dbSource, /id TEXT PRIMARY KEY/);
  assert.match(dbSource, /chat_id TEXT NOT NULL REFERENCES chats\(id\) ON DELETE CASCADE/);
  assert.match(dbSource, /user_id TEXT NOT NULL REFERENCES users\(id\) ON DELETE CASCADE/);
  assert.match(dbSource, /message_id TEXT REFERENCES messages\(id\) ON DELETE SET NULL/);
  assert.match(dbSource, /\btool_call_id TEXT\b/);
  assert.match(dbSource, /mime_type TEXT NOT NULL CHECK\(mime_type = 'image\/png'\)/);
  assert.match(dbSource, /content BYTEA NOT NULL/);
  assert.match(dbSource, /metadata JSONB NOT NULL DEFAULT '\{\}'::jsonb/);
});

test('database init defines plot artifacts ownership index', () => {
  assert.match(dbSource, /idx_plot_artifacts_chat_user[\s\S]*ON plot_artifacts\(chat_id, user_id\)/);
});
