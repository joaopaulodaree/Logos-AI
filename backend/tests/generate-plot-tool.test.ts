import test from 'node:test';
import assert from 'node:assert/strict';

import { db } from '../src/database/db.js';
import { runGeneratePlot, generatePlotInputSchema } from '../src/tools/generate-plot.tool.js';
import { availableTools } from '../src/tools/index.js';

type AttachmentRow = {
  id: string;
  chat_id: string;
  user_id: string;
  original_name: string;
  mime_type: string;
  extension: string;
  size_bytes: number;
  storage_kind: 'db';
  content: Buffer;
  extracted_text: string | null;
  processing_status: 'ready' | 'error' | 'unsupported';
  processing_error: string | null;
  created_at: string;
  message_id?: string;
  position?: number;
};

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

const originalFetch = globalThis.fetch;
const originalBaseUrl = process.env.PLOT_AGENT_BASE_URL;
const originalPrepare = db.prepare;
const originalQuery = db.query;
const originalConsoleInfo = console.info;
const originalConsoleWarn = console.warn;

function installFetchMock(handler: (body: any) => unknown) {
  const calls: any[] = [];

  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}'));
    calls.push(body);
    const payload = handler(body);
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  return calls;
}

function installDbStub(attachments: AttachmentRow[] = []) {
  const chats = new Map<string, { id: string; userId: string }>();
  const artifacts = new Map<string, PlotArtifactRow>();

  db.query = (async (_sql: string, params: unknown[] = []) => {
    const [chatId, userId, third] = params as [string, string, string[] | number];
    let rows = attachments.filter(
      (attachment) => attachment.chat_id === chatId && attachment.user_id === userId
    );

    if (Array.isArray(third)) {
      rows = rows.filter((attachment) => third.includes(attachment.id));
    } else if (typeof third === 'number') {
      rows = rows.slice(0, third);
    }

    return { rows };
  }) as typeof db.query;

  db.prepare = ((sql: string) => ({
    async get(...params: unknown[]) {
      if (sql.includes('SELECT id FROM chats')) {
        const [chatId, userId] = params as [string, string];
        const chat = chats.get(chatId);
        return chat?.userId === userId ? { id: chat.id } : undefined;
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
    artifacts,
  };
}

function restoreGlobals() {
  globalThis.fetch = originalFetch;
  db.prepare = originalPrepare;
  db.query = originalQuery;
  console.info = originalConsoleInfo;
  console.warn = originalConsoleWarn;

  if (originalBaseUrl === undefined) {
    delete process.env.PLOT_AGENT_BASE_URL;
  } else {
    process.env.PLOT_AGENT_BASE_URL = originalBaseUrl;
  }
}

function createReadyPayload(overrides: Record<string, unknown> = {}) {
  return {
    status: 'ready',
    message: 'Grafico gerado.',
    title: 'Vendas por mes',
    png_base64: Buffer.from('png-bytes').toString('base64'),
    mime_type: 'image/png',
    width: 640,
    height: 480,
    size_bytes: Buffer.byteLength('png-bytes'),
    plot: { chartType: 'bar', x: 'mes', y: 'vendas' },
    dataset: { sourceType: 'message_text', rowCount: 2, columnCount: 2 },
    ...overrides,
  };
}

test.afterEach(restoreGlobals);

test('generate_plot schema and registry expose plot intent input', () => {
  assert.equal(generatePlotInputSchema.parse({ userRequest: 'grafico de vendas' }).userRequest, 'grafico de vendas');
  assert.ok(availableTools.some((tool) => tool.id === 'generate_plot'));
});

test('runGeneratePlot sends pasted data context and persists PNG artifact', async () => {
  process.env.PLOT_AGENT_BASE_URL = 'http://plot-agent.test';
  const dbStore = installDbStub();
  dbStore.chats.set('chat-1', { id: 'chat-1', userId: 'user-1' });

  const calls = installFetchMock(() => createReadyPayload());

  const result = await runGeneratePlot(
    { userRequest: 'gere grafico de vendas por mes' },
    {
      chatId: 'chat-1',
      userId: 'user-1',
      messages: [
        {
          id: 'msg-1',
          role: 'user',
          content: 'mes,vendas\njan,10\nfev,20',
        },
      ],
    }
  );

  assert.equal(result.status, 'ready');
  assert.equal(result.kind, 'plot_image');
  assert.equal(result.image.mimeType, 'image/png');
  assert.match(result.image.endpoint, /^\/chats\/chat-1\/plot-artifacts\/.+\/image$/);
  assert.equal(dbStore.artifacts.size, 1);
  assert.equal(calls[0].prompt, 'gere grafico de vendas por mes');
  assert.equal(calls[0].conversation_context[0].content, 'mes,vendas\njan,10\nfev,20');
  assert.deepEqual(calls[0].attachments, []);
});

test('runGeneratePlot logs requestId on success and failure', async () => {
  const dbStore = installDbStub();
  dbStore.chats.set('chat-1', { id: 'chat-1', userId: 'user-1' });

  const infoCalls: unknown[][] = [];
  const warnCalls: unknown[][] = [];
  console.info = (...args: unknown[]) => {
    infoCalls.push(args);
  };
  console.warn = (...args: unknown[]) => {
    warnCalls.push(args);
  };

  installFetchMock(() => createReadyPayload());
  const success = await runGeneratePlot(
    { userRequest: 'grafico de sucesso' },
    { chatId: 'chat-1', userId: 'user-1', messages: [] }
  );
  assert.equal(success.status, 'ready');

  const successRequestId = String((infoCalls[0]?.[1] as { requestId?: string })?.requestId ?? '');
  assert.match(successRequestId, /^[0-9a-f-]{36}$/i);

  installFetchMock(() => ({
    status: 'error',
    message: 'Nao encontrei dados.',
    error: {
      code: 'NO_DATA',
      cause: 'No tabular data found.',
      recoverable: true,
      clarificationPrompt: 'Envie uma tabela.',
    },
  }));
  const failure = await runGeneratePlot(
    { userRequest: 'grafico de falha' },
    { chatId: 'chat-1', userId: 'user-1', messages: [] }
  );
  assert.equal(failure.status, 'error');

  const failureRequestId = String((warnCalls[0]?.[1] as { requestId?: string })?.requestId ?? '');
  assert.match(failureRequestId, /^[0-9a-f-]{36}$/i);
  assert.notEqual(successRequestId, failureRequestId);
});

test('runGeneratePlot includes ready attachment context for current chat user', async () => {
  const targetAttachmentId = '11111111-1111-4111-8111-111111111111';
  const dbStore = installDbStub([
    {
      id: targetAttachmentId,
      chat_id: 'chat-1',
      user_id: 'user-1',
      original_name: 'sales.csv',
      mime_type: 'text/csv',
      extension: '.csv',
      size_bytes: 24,
      storage_kind: 'db',
      content: Buffer.from('mes,vendas\njan,10'),
      extracted_text: 'mes,vendas\njan,10',
      processing_status: 'ready',
      processing_error: null,
      created_at: '2026-05-13T00:00:00.000Z',
      message_id: 'msg-1',
      position: 0,
    },
  ]);
  dbStore.chats.set('chat-1', { id: 'chat-1', userId: 'user-1' });

  const calls = installFetchMock(() => createReadyPayload({
    dataset: {
      sourceType: 'attachment',
      attachmentId: targetAttachmentId,
      attachmentName: 'sales.csv',
      rowCount: 1,
      columnCount: 2,
    },
  }));

  const result = await runGeneratePlot(
    { userRequest: 'grafico vendas', targetAttachmentId },
    { chatId: 'chat-1', userId: 'user-1', messages: [] }
  );

  assert.equal(result.status, 'ready');
  assert.equal(calls[0].attachments.length, 1);
  assert.equal(calls[0].attachments[0].id, targetAttachmentId);
  assert.equal(calls[0].attachments[0].extractedText, 'mes,vendas\njan,10');
  assert.equal(result.dataset?.attachmentId, targetAttachmentId);
});

test('runGeneratePlot normalizes Python agent error envelope', async () => {
  const dbStore = installDbStub();
  dbStore.chats.set('chat-1', { id: 'chat-1', userId: 'user-1' });

  installFetchMock(() => ({
    status: 'error',
    message: 'Nao encontrei dados.',
    error: {
      code: 'NO_DATA',
      cause: 'No tabular data found.',
      recoverable: true,
      clarificationPrompt: 'Envie uma tabela.',
    },
  }));

  const result = await runGeneratePlot(
    { userRequest: 'grafico' },
    { chatId: 'chat-1', userId: 'user-1', messages: [] }
  );

  assert.equal(result.status, 'error');
  assert.equal(result.kind, 'plot_image');
  assert.equal(result.error.code, 'NO_DATA');
  assert.equal(result.error.cause, 'No tabular data found.');
  assert.equal(result.error.clarificationPrompt, 'Envie uma tabela.');
  assert.equal(dbStore.artifacts.size, 0);
});

test('runGeneratePlot returns validation error when chat context missing', async () => {
  const result = await runGeneratePlot({ userRequest: 'grafico' }, { userId: 'user-1' });

  assert.equal(result.status, 'error');
  assert.equal(result.error.code, 'VALIDATION_FAILED');
  assert.equal(result.error.recoverable, true);
});
