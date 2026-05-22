import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Fastify from 'fastify';
import jwt from '@fastify/jwt';

import { db } from '../src/database/db.js';
import { chatRoutes } from '../src/routes/chat.routes.js';

// ─── Types ────────────────────────────────────────────────────────────────────

type SearchResultRow = {
  chat_id: string;
  chat_title: string;
  message_id: string;
  role: string;
  snippet: string;
  created_at: string;
};

// ─── DB stub ──────────────────────────────────────────────────────────────────

const originalPrepare = db.prepare.bind(db);

function installSearchStub(rows: SearchResultRow[]) {
  db.prepare = ((sql: string) => ({
    async all(...params: unknown[]) {
      if (sql.includes('content_tsv') && sql.includes('JOIN chats')) {
        const userId = params[1] as string;
        return rows.filter((r) => r.chat_id.startsWith(userId));
      }
      // Delegate other queries (listChats, etc.) to real prepare or return []
      return [];
    },
    async get() { return undefined; },
    async run() { return undefined; },
  })) as unknown as typeof db.prepare;

  return () => { db.prepare = originalPrepare; };
}

// ─── App factory ──────────────────────────────────────────────────────────────

async function createApp() {
  const app = Fastify({ logger: false });
  await app.register(jwt, { secret: 'test-secret' });
  await app.register(chatRoutes);
  return app;
}

function token(app: Awaited<ReturnType<typeof createApp>>, userId = 'user-1') {
  return app.jwt.sign({ id: userId, name: 'Test', email: `${userId}@test.com` });
}

// ─── Fixtures ─────────────────────────────────────────────────────────────────

// Rows scoped to user-1: chat_id prefixed with userId so stub can filter
const USER1_ROWS: SearchResultRow[] = [
  {
    chat_id: 'user-1-chat-a',
    chat_title: 'Análise de vendas',
    message_id: 'msg-1',
    role: 'user',
    snippet: 'Analise as <mark>vendas</mark> do trimestre.',
    created_at: '2026-05-01T10:00:00Z',
  },
  {
    chat_id: 'user-1-chat-b',
    chat_title: 'Relatório mensal',
    message_id: 'msg-2',
    role: 'assistant',
    snippet: 'As <mark>vendas</mark> cresceram 12%.',
    created_at: '2026-05-02T10:00:00Z',
  },
];

// ─── Tests ────────────────────────────────────────────────────────────────────

// Tracer bullet: q com 1 char não deve atingir o DB
test('GET /chats/search returns [] for q with 1 character without querying DB', async () => {
  let dbHit = false;
  db.prepare = ((sql: string) => {
    if (sql.includes('content_tsv')) dbHit = true;
    return { async all() { return []; }, async get() { return undefined; }, async run() { return undefined; } };
  }) as unknown as typeof db.prepare;

  const app = await createApp();
  const res = await app.inject({
    method: 'GET',
    url: '/chats/search?q=a',
    headers: { authorization: `Bearer ${token(app)}` },
  });

  db.prepare = originalPrepare;

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { results: [] });
  assert.equal(dbHit, false, 'DB should not be hit for short queries');
});

test('GET /chats/search returns [] for empty q without querying DB', async () => {
  let dbHit = false;
  db.prepare = ((sql: string) => {
    if (sql.includes('content_tsv')) dbHit = true;
    return { async all() { return []; }, async get() { return undefined; }, async run() { return undefined; } };
  }) as unknown as typeof db.prepare;

  const app = await createApp();
  const res = await app.inject({
    method: 'GET',
    url: '/chats/search?q=',
    headers: { authorization: `Bearer ${token(app)}` },
  });

  db.prepare = originalPrepare;

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { results: [] });
  assert.equal(dbHit, false);
});

// Core happy path: resultados com snippet HTML
test('GET /chats/search returns results with snippet HTML for valid query', async () => {
  const restore = installSearchStub(USER1_ROWS);
  const app = await createApp();

  const res = await app.inject({
    method: 'GET',
    url: '/chats/search?q=vendas',
    headers: { authorization: `Bearer ${token(app, 'user-1')}` },
  });

  restore();

  assert.equal(res.statusCode, 200);
  const body = res.json() as { results: SearchResultRow[] };
  assert.ok(Array.isArray(body.results));
  assert.ok(body.results.length > 0);
  assert.ok(body.results[0].snippet.includes('<mark>'));
  assert.ok(body.results[0].chat_title, 'resultado deve ter título do chat');
});

// Segurança: user-2 não vê mensagens de user-1
test('GET /chats/search returns [] for user-2 when messages belong to user-1', async () => {
  const restore = installSearchStub(USER1_ROWS); // todas as rows são do user-1
  const app = await createApp();

  const res = await app.inject({
    method: 'GET',
    url: '/chats/search?q=vendas',
    headers: { authorization: `Bearer ${token(app, 'user-2')}` },  // user diferente
  });

  restore();

  assert.equal(res.statusCode, 200);
  const body = res.json() as { results: SearchResultRow[] };
  assert.deepEqual(body.results, [], 'user-2 não deve ver mensagens de user-1');
});

// Auth: sem token → 401
test('GET /chats/search returns 401 without auth token', async () => {
  const app = await createApp();

  const res = await app.inject({
    method: 'GET',
    url: '/chats/search?q=vendas',
  });

  assert.equal(res.statusCode, 401);
});

// Estático: SQL tem LIMIT 20
test('searchMessages SQL contains LIMIT 20', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/controllers/chat.controller.ts'), 'utf8');
  assert.match(src, /LIMIT 20/, 'SQL deve limitar resultados a 20');
});
