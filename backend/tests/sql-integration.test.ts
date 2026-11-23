// Testes contra um PostgreSQL real: validam que o SQL é aceito pelo banco, o que os
// testes com db.prepare substituído não verificam.
// Uso: TEST_DATABASE_URL=postgres://.../logos_ai_test npm test
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import jwt from '@fastify/jwt';

const url = process.env.TEST_DATABASE_URL;
const skip = url ? false : 'TEST_DATABASE_URL não definida';

if (url) process.env.DATABASE_URL = url;

const userId = randomUUID();
const otherId = randomUUID();
let app: FastifyInstance;
let db: typeof import('../src/database/db.js').db;

function headers(id = userId) {
  const token = app.jwt.sign({ id, name: 'Teste', email: `${id}@test.local` });
  return { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
}

before(async () => {
  if (!url) return;
  const database = await import('../src/database/db.js');
  const { chatRoutes } = await import('../src/routes/chat.routes.js');
  const { templatesRoutes } = await import('../src/routes/templates.routes.js');
  db = database.db;
  await database.initializeDatabase();

  app = Fastify({ logger: false });
  await app.register(jwt, { secret: 'test-secret' });
  await app.register(chatRoutes);
  await app.register(templatesRoutes);

  const now = new Date().toISOString();
  for (const id of [userId, otherId]) {
    await db.query('INSERT INTO users (id, name, email, password_hash, created_at) VALUES ($1, $1, $1, $2, $3)', [id, 'x', now]);
    await db.query('INSERT INTO chats (id, user_id, title, created_at, updated_at) VALUES ($1, $2, $3, $4, $4)', [`chat-${id}`, id, 'Vendas', now]);
    await db.query('INSERT INTO messages (id, chat_id, role, content, created_at) VALUES ($1, $2, $3, $4, $5)', [`msg-${id}`, `chat-${id}`, 'user', 'Analise as vendas do trimestre.', now]);
  }
});

after(async () => {
  if (!url) return;
  await db.query('DELETE FROM users WHERE id = ANY($1)', [[userId, otherId]]);
  await app.close();
  // O pool do módulo permanece aberto; encerra o processo de teste.
  setImmediate(() => process.exit());
});

test('GET /chats/search encontra a mensagem do próprio usuário', { skip }, async () => {
  const res = await app.inject({ method: 'GET', url: '/chats/search?q=trimestre', headers: headers() });
  assert.equal(res.statusCode, 200, res.body);
  const { results } = res.json();
  assert.deepEqual(results.map((r: { message_id: string }) => r.message_id), [`msg-${userId}`]);
  assert.match(results[0].snippet, /<mark>trimestre<\/mark>/);
});

test('rotas de templates criam, listam, alteram, recusam duplicado e excluem', { skip }, async () => {
  const list = await app.inject({ method: 'GET', url: '/api/templates', headers: headers() });
  assert.equal(list.statusCode, 200, list.body);
  assert.equal(list.json().templates.length, 4, 'templates padrão');

  const payload = JSON.stringify({ name: 'meu-modelo', title: 'Meu modelo', content: 'Olá {nome}' });
  const created = await app.inject({ method: 'POST', url: '/api/templates', headers: headers(), payload });
  assert.equal(created.statusCode, 201, created.body);
  const { id, variables } = created.json().template;
  assert.deepEqual(variables, ['nome']);

  const duplicated = await app.inject({ method: 'POST', url: '/api/templates', headers: headers(), payload });
  assert.equal(duplicated.statusCode, 409, duplicated.body);

  const foreign = await app.inject({ method: 'PUT', url: `/api/templates/${id}`, headers: headers(otherId), payload: JSON.stringify({ title: 'x' }) });
  assert.equal(foreign.statusCode, 404);

  const updated = await app.inject({ method: 'PUT', url: `/api/templates/${id}`, headers: headers(), payload: JSON.stringify({ title: 'Novo' }) });
  assert.equal(updated.statusCode, 200, updated.body);
  assert.equal(updated.json().template.title, 'Novo');

  const removed = await app.inject({ method: 'DELETE', url: `/api/templates/${id}`, headers: { authorization: headers().authorization } });
  assert.equal(removed.statusCode, 204, removed.body);
});
