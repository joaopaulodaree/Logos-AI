import { AgentCallError, agentTimeoutMs } from './agent-gateway.js';

const DEFAULT_CHAT_AGENT_BASE_URL = 'http://localhost:8001';

function getChatAgentBase(): string {
  return (process.env.CHAT_AGENT_BASE_URL ?? DEFAULT_CHAT_AGENT_BASE_URL).trim().replace(/\/+$/, '');
}

function getChatAgentUrl(): string {
  return `${getChatAgentBase()}/agents/chat/run`;
}

export async function classifyIntentAgent(body: unknown): Promise<Response> {
  const timeoutMs = 20_000;
  try {
    return await fetch(`${getChatAgentBase()}/agents/chat/classify-intent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === 'AbortError';
    throw new AgentCallError(
      timedOut ? 'TIMEOUT' : 'NETWORK',
      timedOut ? 'Classify intent timed out.' : 'Classify intent network error.'
    );
  }
}

export async function streamChatAgent(body: unknown, signal?: AbortSignal): Promise<Response> {
  const timeoutMs = agentTimeoutMs('CHAT_AGENT_TIMEOUT_MS', 120_000);
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const fetchSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;

  try {
    return await fetch(getChatAgentUrl(), {
      method: 'POST',
      headers: {
        Accept: 'text/event-stream',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: fetchSignal,
    });
  } catch (error) {
    const timedOut =
      timeoutSignal.aborted || (error instanceof DOMException && error.name === 'AbortError');
    throw new AgentCallError(
      timedOut ? 'TIMEOUT' : 'NETWORK',
      timedOut ? 'Chat agent request timed out.' : 'Chat agent network error.'
    );
  }
}
