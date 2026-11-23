import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { streamAgUiChatReply, type ThinkingStep } from './chat.service';

// Cria um ReadableStream SSE a partir de uma lista de eventos AG-UI
function createSSEStream(events: object[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const raw = events.map(e => `data: ${JSON.stringify(e)}\n\n`).join('');
  const bytes = encoder.encode(raw);
  return new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

const CHAT_ID = 'chat-test-1';
const MESSAGES = [{ role: 'user' as const, content: 'Olá', id: 'msg-1' }];

beforeEach(() => {
  localStorage.setItem('auth_token', 'test-token');
});

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('streamAgUiChatReply — onThinkingStep', () => {
  it('should call onThinkingStep with a running step when TOOL_CALL_START is received', async () => {
    const events = [
      { type: 'RUN_STARTED', threadId: CHAT_ID, runId: 'run-1' },
      { type: 'TEXT_MESSAGE_START', messageId: 'msg-assistant', role: 'assistant' },
      { type: 'TOOL_CALL_START', toolCallId: 'tc-1', toolCallName: 'web_search' },
      { type: 'TOOL_CALL_END', toolCallId: 'tc-1' },
      { type: 'TOOL_CALL_RESULT', toolCallId: 'tc-1', content: '{}' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'msg-assistant', delta: 'Resposta.' },
      { type: 'TEXT_MESSAGE_END', messageId: 'msg-assistant' },
      { type: 'RUN_FINISHED', threadId: CHAT_ID, runId: 'run-1' },
    ];

    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      body: createSSEStream(events),
    })));

    const collectedSteps: ThinkingStep[] = [];

    await streamAgUiChatReply(
      CHAT_ID,
      MESSAGES,
      {
        onChunk: () => {},
        onThinkingStep: (step) => {
          collectedSteps.push({ ...step });
        },
      },
    );

    // Deve ter recebido pelo menos um step com status 'running' para tc-1
    const runningStep = collectedSteps.find(
      s => s.toolCallId === 'tc-1' && s.status === 'running'
    );
    expect(runningStep).toBeDefined();
    expect(runningStep?.toolName).toBe('web_search');
    expect(typeof runningStep?.startedAt).toBe('number');
  });

  it('should call onThinkingStep with a done step and duration when TOOL_CALL_RESULT is received', async () => {
    const events = [
      { type: 'RUN_STARTED', threadId: CHAT_ID, runId: 'run-1' },
      { type: 'TEXT_MESSAGE_START', messageId: 'msg-assistant', role: 'assistant' },
      { type: 'TOOL_CALL_START', toolCallId: 'tc-2', toolCallName: 'generate_plot' },
      { type: 'TOOL_CALL_END', toolCallId: 'tc-2' },
      { type: 'TOOL_CALL_RESULT', toolCallId: 'tc-2', content: '{}' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'msg-assistant', delta: 'Pronto.' },
      { type: 'TEXT_MESSAGE_END', messageId: 'msg-assistant' },
      { type: 'RUN_FINISHED', threadId: CHAT_ID, runId: 'run-1' },
    ];

    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      body: createSSEStream(events),
    })));

    const collectedSteps: ThinkingStep[] = [];

    await streamAgUiChatReply(
      CHAT_ID,
      MESSAGES,
      {
        onChunk: () => {},
        onThinkingStep: (step) => {
          collectedSteps.push({ ...step });
        },
      },
    );

    const doneStep = collectedSteps.find(
      s => s.toolCallId === 'tc-2' && s.status === 'done'
    );
    expect(doneStep).toBeDefined();
    expect(doneStep?.toolName).toBe('generate_plot');
    expect(typeof doneStep?.duration).toBe('number');
    expect(doneStep?.duration).toBeGreaterThanOrEqual(0);
  });

  it('should measure the tool until its result arrives and flag failed results', async () => {
    let now = 1_000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const encoder = new TextEncoder();
    const send = (controller: ReadableStreamDefaultController<Uint8Array>, event: object) =>
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
    const pending = [
      { type: 'TOOL_CALL_START', toolCallId: 'tc-9', toolCallName: 'generate_plot' },
      { type: 'TOOL_CALL_END', toolCallId: 'tc-9' },
      { type: 'TOOL_CALL_RESULT', toolCallId: 'tc-9', content: '{"status":"error"}' },
      { type: 'RUN_FINISHED', threadId: CHAT_ID, runId: 'run-9' },
    ];
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        const event = pending.shift();
        if (!event) return controller.close();
        if (event.type === 'TOOL_CALL_RESULT') now = 3_500;
        send(controller, event);
      },
    }, { highWaterMark: 0 });
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, body })));

    const collectedSteps: ThinkingStep[] = [];
    await streamAgUiChatReply(CHAT_ID, MESSAGES, {
      onChunk: () => {},
      onThinkingStep: (step) => collectedSteps.push({ ...step }),
    });

    const finished = collectedSteps.filter(s => s.status !== 'running');
    expect(finished).toHaveLength(1);
    expect(finished[0].status).toBe('error');
    expect(finished[0].duration).toBe(2_500);
  });

  it('should not call onThinkingStep when there are no tool calls', async () => {
    const events = [
      { type: 'RUN_STARTED', threadId: CHAT_ID, runId: 'run-1' },
      { type: 'TEXT_MESSAGE_START', messageId: 'msg-assistant', role: 'assistant' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'msg-assistant', delta: 'Oi!' },
      { type: 'TEXT_MESSAGE_END', messageId: 'msg-assistant' },
      { type: 'RUN_FINISHED', threadId: CHAT_ID, runId: 'run-1' },
    ];

    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      body: createSSEStream(events),
    })));

    const onThinkingStep = vi.fn();

    await streamAgUiChatReply(
      CHAT_ID,
      MESSAGES,
      {
        onChunk: () => {},
        onThinkingStep,
      },
    );

    expect(onThinkingStep).not.toHaveBeenCalled();
  });

  it('should call onThinkingStep for each tool call when multiple tools are used', async () => {
    const events = [
      { type: 'RUN_STARTED', threadId: CHAT_ID, runId: 'run-1' },
      { type: 'TEXT_MESSAGE_START', messageId: 'msg-assistant', role: 'assistant' },
      { type: 'TOOL_CALL_START', toolCallId: 'tc-a', toolCallName: 'web_search' },
      { type: 'TOOL_CALL_END', toolCallId: 'tc-a' },
      { type: 'TOOL_CALL_RESULT', toolCallId: 'tc-a', content: '{}' },
      { type: 'TOOL_CALL_START', toolCallId: 'tc-b', toolCallName: 'get_weather' },
      { type: 'TOOL_CALL_END', toolCallId: 'tc-b' },
      { type: 'TOOL_CALL_RESULT', toolCallId: 'tc-b', content: '{}' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'msg-assistant', delta: 'Feito.' },
      { type: 'TEXT_MESSAGE_END', messageId: 'msg-assistant' },
      { type: 'RUN_FINISHED', threadId: CHAT_ID, runId: 'run-1' },
    ];

    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      body: createSSEStream(events),
    })));

    const doneSteps: ThinkingStep[] = [];

    await streamAgUiChatReply(
      CHAT_ID,
      MESSAGES,
      {
        onChunk: () => {},
        onThinkingStep: (step) => {
          if (step.status === 'done') doneSteps.push({ ...step });
        },
      },
    );

    expect(doneSteps).toHaveLength(2);
    expect(doneSteps.map(s => s.toolName)).toEqual(['web_search', 'get_weather']);
  });
});
