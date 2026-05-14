import test from 'node:test';
import assert from 'node:assert/strict';

import { db } from '../src/database/db.js';
import {
  getPlotArtifactForDisplay,
  persistPlotArtifact,
} from '../src/services/plot-artifacts.repository.js';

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

function installPlotArtifactDbStub() {
  const chats = new Map<string, { id: string; userId: string }>();
  const messages = new Map<string, { id: string; chatId: string }>();
  const artifacts = new Map<string, PlotArtifactRow>();

  db.prepare = ((sql: string) => ({
    async get(...params: unknown[]) {
      if (sql.includes('SELECT id FROM chats')) {
        const [chatId, userId] = params as [string, string];
        const chat = chats.get(chatId);
        return chat?.userId === userId ? { id: chat.id } : undefined;
      }

      if (sql.includes('SELECT messages.id')) {
        const [messageId, chatId, userId] = params as [string, string, string];
        const chat = chats.get(chatId);
        const message = messages.get(messageId);
        return chat?.userId === userId && message?.chatId === chatId
          ? { id: message.id }
          : undefined;
      }

      if (sql.includes('INSERT INTO plot_artifacts')) {
        const [
          id,
          chatId,
          userId,
          messageId,
          toolCallId,
          fileName,
          sizeBytes,
          width,
          height,
          content,
          metadata,
          createdAt,
        ] = params as [
          string,
          string,
          string,
          string | null,
          string | null,
          string,
          number,
          number,
          number,
          Buffer,
          string,
          string,
        ];

        const row: PlotArtifactRow = {
          id,
          chat_id: chatId,
          user_id: userId,
          message_id: messageId,
          tool_call_id: toolCallId,
          mime_type: 'image/png',
          file_name: fileName,
          size_bytes: sizeBytes,
          width,
          height,
          content,
          metadata: JSON.parse(metadata),
          created_at: createdAt,
        };
        artifacts.set(id, row);
        return row;
      }

      if (sql.includes('FROM plot_artifacts')) {
        const [artifactId, chatId, userId] = params as [string, string, string];
        const artifact = artifacts.get(artifactId);
        if (!artifact || artifact.chat_id !== chatId || artifact.user_id !== userId) {
          return undefined;
        }
        return artifact;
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

  return {
    chats,
    messages,
    artifacts,
    restore() {
      db.prepare = originalPrepare;
    },
  };
}

test('persistPlotArtifact inserts PNG bytes and metadata', async () => {
  const store = installPlotArtifactDbStub();
  try {
    store.chats.set('chat-1', { id: 'chat-1', userId: 'user-1' });
    store.messages.set('msg-1', { id: 'msg-1', chatId: 'chat-1' });

    const record = await persistPlotArtifact({
      chatId: 'chat-1',
      userId: 'user-1',
      messageId: 'msg-1',
      toolCallId: 'tool-1',
      fileName: 'sales.png',
      width: 1200,
      height: 800,
      content: Buffer.from('png-bytes'),
      metadata: { requestId: 'req-1', chartType: 'bar' },
    });

    const stored = store.artifacts.get(record.id);
    assert.ok(stored);
    assert.equal(record.mimeType, 'image/png');
    assert.equal(record.sizeBytes, Buffer.byteLength('png-bytes'));
    assert.deepEqual(record.metadata, { requestId: 'req-1', chartType: 'bar' });
    assert.equal(stored?.message_id, 'msg-1');
    assert.equal(stored?.tool_call_id, 'tool-1');
  } finally {
    store.restore();
  }
});

test('getPlotArtifactForDisplay fetches owned artifact blob', async () => {
  const store = installPlotArtifactDbStub();
  try {
    store.chats.set('chat-1', { id: 'chat-1', userId: 'user-1' });
    const record = await persistPlotArtifact({
      chatId: 'chat-1',
      userId: 'user-1',
      fileName: 'plot.png',
      width: 640,
      height: 480,
      content: Buffer.from('owned-png'),
      metadata: {},
    });

    const artifact = await getPlotArtifactForDisplay('chat-1', 'user-1', record.id);

    assert.ok(artifact);
    assert.equal(artifact.fileName, 'plot.png');
    assert.equal(artifact.content.toString('utf8'), 'owned-png');
  } finally {
    store.restore();
  }
});

test('getPlotArtifactForDisplay returns null for missing artifact', async () => {
  const store = installPlotArtifactDbStub();
  try {
    const artifact = await getPlotArtifactForDisplay('chat-1', 'user-1', 'missing');
    assert.equal(artifact, null);
  } finally {
    store.restore();
  }
});

test('getPlotArtifactForDisplay rejects unrelated user artifact', async () => {
  const store = installPlotArtifactDbStub();
  try {
    store.chats.set('chat-1', { id: 'chat-1', userId: 'user-1' });
    const record = await persistPlotArtifact({
      chatId: 'chat-1',
      userId: 'user-1',
      fileName: 'plot.png',
      width: 640,
      height: 480,
      content: Buffer.from('private-png'),
      metadata: {},
    });

    const artifact = await getPlotArtifactForDisplay('chat-1', 'user-2', record.id);

    assert.equal(artifact, null);
  } finally {
    store.restore();
  }
});
