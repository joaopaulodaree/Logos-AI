import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const dbSource = readFileSync(path.resolve(process.cwd(), 'src/database/db.ts'), 'utf8');

test('database init defines prompt_templates table', () => {
  assert.match(dbSource, /CREATE TABLE IF NOT EXISTS prompt_templates/);
});

test('prompt_templates has id UUID primary key', () => {
  assert.match(dbSource, /id TEXT PRIMARY KEY/);
});

test('prompt_templates has user_id with cascade delete', () => {
  assert.match(dbSource, /user_id TEXT NOT NULL REFERENCES users\(id\) ON DELETE CASCADE/);
});

test('prompt_templates has name, title, content columns', () => {
  assert.match(dbSource, /name TEXT NOT NULL/);
  assert.match(dbSource, /title TEXT NOT NULL/);
  assert.match(dbSource, /content TEXT NOT NULL/);
});

test('prompt_templates has variables JSONB column', () => {
  assert.match(dbSource, /variables JSONB/);
});

test('prompt_templates has is_default boolean column', () => {
  assert.match(dbSource, /is_default BOOLEAN/);
});

test('database creates unique index on (user_id, name) for prompt_templates', () => {
  assert.match(dbSource, /idx_prompt_templates_user_name[\s\S]*ON prompt_templates\(user_id, name\)/);
});

test('auth controller seeds default templates on signup', () => {
  const authSource = readFileSync(
    path.resolve(process.cwd(), 'src/controllers/auth.controller.ts'),
    'utf8'
  );
  assert.match(authSource, /seedDefaultTemplates/);
});

test('auth controller also ensures default templates on login', () => {
  const authSource = readFileSync(
    path.resolve(process.cwd(), 'src/controllers/auth.controller.ts'),
    'utf8'
  );
  assert.match(authSource, /export async function login[\s\S]*seedDefaultTemplates\(user\.id\)/);
});
