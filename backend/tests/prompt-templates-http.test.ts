import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import jwt from '@fastify/jwt';

import { db } from '../src/database/db.js';
import { templatesRoutes } from '../src/routes/templates.routes.js';

// ─── DB stub ─────────────────────────────────────────────────────────────────

type TemplateRow = {
  id: string;
  user_id: string;
  name: string;
  title: string;
  content: string;
  variables: string;
  is_default: number;
  created_at: string;
  updated_at: string;
};

const originalPrepare = db.prepare.bind(db);

function installDbStub(rows: TemplateRow[]) {
  let store = [...rows];

  db.prepare = ((sql: string) => ({
    async all(...params: unknown[]) {
      if (sql.includes('FROM prompt_templates') && sql.includes('user_id')) {
        const userId = params[0] as string;
        return store
          .filter((r) => r.user_id === userId)
          .map((r) => ({ ...r, variables: JSON.parse(r.variables) }));
      }
      return [];
    },
    async get(...params: unknown[]) {
      if (sql.startsWith('DELETE FROM prompt_templates') && sql.includes('RETURNING')) {
        const [id, userId] = params as [string, string];
        const idx = store.findIndex((r) => r.id === id && r.user_id === userId);
        if (idx === -1) return undefined;
        store.splice(idx, 1);
        return { id };
      }
      if (sql.includes('FROM prompt_templates') && sql.includes('WHERE id')) {
        const [id, userId] = params as [string, string];
        const row = store.find((r) => r.id === id && r.user_id === userId);
        if (!row) return undefined;
        return { ...row, variables: JSON.parse(row.variables) };
      }
      return undefined;
    },
    async run(...params: unknown[]) {
      if (sql.startsWith('INSERT INTO prompt_templates')) {
        const [id, userId, name, title, content, variables, isDefault, createdAt, updatedAt] = params as string[];
        if (store.some((r) => r.user_id === userId && r.name === name)) {
          if (sql.includes('ON CONFLICT')) return { changes: 0 };
          const err = new Error('UNIQUE constraint failed: prompt_templates.user_id, prompt_templates.name') as NodeJS.ErrnoException;
          err.code = 'SQLITE_CONSTRAINT_UNIQUE';
          throw err;
        }
        store.push({ id, user_id: userId, name, title, content, variables, is_default: Number(isDefault), created_at: createdAt, updated_at: updatedAt });
        return { changes: 1 };
      }
      if (sql.startsWith('UPDATE prompt_templates')) {
        const lastParam = params[params.length - 1] as string;
        const secondLast = params[params.length - 2] as string;
        const idx = store.findIndex((r) => r.id === secondLast && r.user_id === lastParam);
        if (idx === -1) return { changes: 0 };
        const newName = sql.includes('name =') ? params[0] as string : store[idx].name;
        if (newName !== store[idx].name && store.some((r) => r.user_id === lastParam && r.name === newName && r.id !== secondLast)) {
          const err = new Error('UNIQUE constraint failed: prompt_templates.user_id, prompt_templates.name') as NodeJS.ErrnoException;
          err.code = 'SQLITE_CONSTRAINT_UNIQUE';
          throw err;
        }
        const row = { ...store[idx] } as Record<string, unknown>;
        if (sql.includes('name =')) row.name = params[0] as string;
        if (sql.includes('title =')) row.title = params[1] as string;
        if (sql.includes('content =')) row.content = params[2] as string;
        store[idx] = row as TemplateRow;
        return { changes: 1 };
      }
      return { changes: 0 };
    },
  })) as unknown as typeof db.prepare;

  return () => {
    db.prepare = originalPrepare;
    store = [...rows];
  };
}

// ─── App factory ─────────────────────────────────────────────────────────────

async function createApp() {
  const app = Fastify({ logger: false });
  await app.register(jwt, { secret: 'test-secret' });
  await app.register(templatesRoutes);
  return app;
}

function token(app: Awaited<ReturnType<typeof createApp>>, userId = 'user-1') {
  return app.jwt.sign({ id: userId, name: 'Test', email: `${userId}@test.com` });
}

// ─── Fixtures ────────────────────────────────────────────────────────────────

const ROW: TemplateRow = {
  id: 'tpl-1',
  user_id: 'user-1',
  name: 'analisar-csv',
  title: 'Analisar CSV',
  content: 'Analise {arquivo}.',
  variables: '["arquivo"]',
  is_default: 1,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
};

const ROW2: TemplateRow = {
  id: 'tpl-2',
  user_id: 'user-1',
  name: 'resumir-pdf',
  title: 'Resumir PDF',
  content: 'Resuma {documento}.',
  variables: '["documento"]',
  is_default: 0,
  created_at: '2026-01-02T00:00:00.000Z',
  updated_at: '2026-01-02T00:00:00.000Z',
};

// ─── Tests ───────────────────────────────────────────────────────────────────

test('GET /api/templates returns user templates', async () => {
  const restore = installDbStub([ROW]);
  const app = await createApp();

  const res = await app.inject({
    method: 'GET',
    url: '/api/templates',
    headers: { authorization: `Bearer ${token(app)}` },
  });

  restore();
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.ok(body.templates.length >= 1);
  assert.ok(body.templates.some((template: TemplateRow) => template.name === 'analisar-csv'));
});

test('GET /api/templates seeds default templates for existing accounts with no templates', async () => {
  const restore = installDbStub([]);
  const app = await createApp();

  const res = await app.inject({
    method: 'GET',
    url: '/api/templates',
    headers: { authorization: `Bearer ${token(app)}` },
  });

  restore();
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.ok(body.templates.length >= 1);
  assert.equal(body.templates[0].is_default, 1);
});

test('GET /api/templates returns 401 without token', async () => {
  const restore = installDbStub([]);
  const app = await createApp();

  const res = await app.inject({ method: 'GET', url: '/api/templates' });

  restore();
  assert.equal(res.statusCode, 401);
});

test('POST /api/templates creates a template and returns it', async () => {
  const restore = installDbStub([]);
  const app = await createApp();

  const res = await app.inject({
    method: 'POST',
    url: '/api/templates',
    headers: { authorization: `Bearer ${token(app)}`, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'meu-template', title: 'Meu Template', content: 'Olá {nome}.' }),
  });

  restore();
  assert.equal(res.statusCode, 201);
  const body = res.json();
  assert.equal(body.template.name, 'meu-template');
  assert.deepEqual(body.template.variables, ['nome']);
});

test('POST /api/templates returns 400 for invalid name slug', async () => {
  const restore = installDbStub([]);
  const app = await createApp();

  const res = await app.inject({
    method: 'POST',
    url: '/api/templates',
    headers: { authorization: `Bearer ${token(app)}`, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Nome Inválido', title: 'T', content: 'C' }),
  });

  restore();
  assert.equal(res.statusCode, 400);
});

test('POST /api/templates returns 400 when content is missing', async () => {
  const restore = installDbStub([]);
  const app = await createApp();

  const res = await app.inject({
    method: 'POST',
    url: '/api/templates',
    headers: { authorization: `Bearer ${token(app)}`, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'ok', title: 'OK' }),
  });

  restore();
  assert.equal(res.statusCode, 400);
});

test('PUT /api/templates/:id updates and returns the template', async () => {
  const restore = installDbStub([ROW]);
  const app = await createApp();

  const res = await app.inject({
    method: 'PUT',
    url: '/api/templates/tpl-1',
    headers: { authorization: `Bearer ${token(app)}`, 'content-type': 'application/json' },
    body: JSON.stringify({ title: 'Novo Título' }),
  });

  restore();
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.template.id, 'tpl-1');
});

test('PUT /api/templates/:id returns 404 for non-existent template', async () => {
  const restore = installDbStub([]);
  const app = await createApp();

  const res = await app.inject({
    method: 'PUT',
    url: '/api/templates/ghost',
    headers: { authorization: `Bearer ${token(app)}`, 'content-type': 'application/json' },
    body: JSON.stringify({ title: 'X' }),
  });

  restore();
  assert.equal(res.statusCode, 404);
});

test('DELETE /api/templates/:id removes template and returns 204', async () => {
  const restore = installDbStub([ROW]);
  const app = await createApp();

  const res = await app.inject({
    method: 'DELETE',
    url: '/api/templates/tpl-1',
    headers: { authorization: `Bearer ${token(app)}` },
  });

  restore();
  assert.equal(res.statusCode, 204);
});

test('DELETE /api/templates/:id returns 404 when template not found', async () => {
  const restore = installDbStub([]);
  const app = await createApp();

  const res = await app.inject({
    method: 'DELETE',
    url: '/api/templates/ghost',
    headers: { authorization: `Bearer ${token(app)}` },
  });

  restore();
  assert.equal(res.statusCode, 404);
});

test('POST /api/templates returns 409 when name already exists for user', async () => {
  const restore = installDbStub([ROW]);
  const app = await createApp();

  const res = await app.inject({
    method: 'POST',
    url: '/api/templates',
    headers: { authorization: `Bearer ${token(app)}`, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'analisar-csv', title: 'Duplicado', content: 'Conteúdo.' }),
  });

  restore();
  assert.equal(res.statusCode, 409);
});

test('PUT /api/templates/:id returns 409 when renaming to an existing name', async () => {
  const restore = installDbStub([ROW, ROW2]);
  const app = await createApp();

  const res = await app.inject({
    method: 'PUT',
    url: '/api/templates/tpl-2',
    headers: { authorization: `Bearer ${token(app)}`, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'analisar-csv' }),
  });

  restore();
  assert.equal(res.statusCode, 409);
});
