import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import jwt from '@fastify/jwt';

import { db } from '../src/database/db.js';
import { chatRoutes } from '../src/routes/chat.routes.js';

type PlotArtifactRow = {
  id: string;
  chat_id: string;
  user_id: string;
  message_id: string | null;
  tool_call_id: string | null;
  mime_type: 'image/png';
  file_name: string;
  size_bytes: number;
  width: number;
  height: number;
  content: Buffer;
  metadata: unknown;
  created_at: string;
};

const originalPrepare = db.prepare;

function installPlotArtifactLookupStub(artifacts: PlotArtifactRow[]) {
  db.prepare = ((sql: string) => ({
    async get(...params: unknown[]) {
      if (sql.includes('FROM plot_artifacts')) {
        const [artifactId, chatId, userId] = params as [string, string, string];
        return artifacts.find(
          (artifact) =>
            artifact.id === artifactId &&
            artifact.chat_id === chatId &&
            artifact.user_id === userId
        );
      }

      throw new Error(`Unexpected SQL: ${sql}`);
    },
    async all() {
      return [];
    },
    async run() {
      return undefined;
    },
  })) as unknown as typeof db.prepare;

  return () => {
    db.prepare = originalPrepare;
  };
}

async function createApp() {
  const app = Fastify({ logger: false });
  await app.register(jwt, { secret: 'test-secret' });
  await app.register(chatRoutes);
  return app;
}

function createToken(app: Awaited<ReturnType<typeof createApp>>, userId: string) {
  return app.jwt.sign({ id: userId, name: 'Test User', email: `${userId}@example.com` });
}

test('GET plot artifact image returns owned PNG bytes', async () => {
  const restore = installPlotArtifactLookupStub([
    {
      id: 'artifact-1',
      chat_id: 'chat-1',
      user_id: 'user-1',
      message_id: null,
      tool_call_id: null,
      mime_type: 'image/png',
      file_name: 'plot.png',
      size_bytes: Buffer.byteLength('png-bytes'),
      width: 640,
      height: 480,
      content: Buffer.from('png-bytes'),
      metadata: {},
      created_at: '2026-05-13T00:00:00.000Z',
    },
  ]);
  const app = await createApp();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/chats/chat-1/plot-artifacts/artifact-1/image',
      headers: {
        authorization: `Bearer ${createToken(app, 'user-1')}`,
      },
    });

    assert.equal(response.statusCode, 200);
    assert.equal(response.headers['content-type'], 'image/png');
    assert.equal(Buffer.from(response.rawPayload).toString('utf8'), 'png-bytes');
  } finally {
    await app.close();
    restore();
  }
});

test('GET plot artifact image returns 404 for foreign artifact', async () => {
  const restore = installPlotArtifactLookupStub([
    {
      id: 'artifact-1',
      chat_id: 'chat-1',
      user_id: 'user-1',
      message_id: null,
      tool_call_id: null,
      mime_type: 'image/png',
      file_name: 'plot.png',
      size_bytes: Buffer.byteLength('private-png'),
      width: 640,
      height: 480,
      content: Buffer.from('private-png'),
      metadata: {},
      created_at: '2026-05-13T00:00:00.000Z',
    },
  ]);
  const app = await createApp();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/chats/chat-1/plot-artifacts/artifact-1/image',
      headers: {
        authorization: `Bearer ${createToken(app, 'user-2')}`,
      },
    });

    assert.equal(response.statusCode, 404);
  } finally {
    await app.close();
    restore();
  }
});

test('GET plot artifact image requires auth', async () => {
  const restore = installPlotArtifactLookupStub([]);
  const app = await createApp();

  try {
    const response = await app.inject({
      method: 'GET',
      url: '/chats/chat-1/plot-artifacts/artifact-1/image',
    });

    assert.equal(response.statusCode, 401);
  } finally {
    await app.close();
    restore();
  }
});
