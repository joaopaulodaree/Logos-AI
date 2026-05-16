const DEFAULT_CHAT_AGENT_BASE_URL = 'http://localhost:8001';
const DEFAULT_CHAT_AGENT_TIMEOUT_MS = 120_000;

function readPositiveInt(value: string | undefined, fallback: number) {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getChatAgentUrl() {
  const baseUrl = (process.env.CHAT_AGENT_BASE_URL ?? DEFAULT_CHAT_AGENT_BASE_URL).trim();
  return `${baseUrl.replace(/\/+$/, '')}/agents/chat/run`;
}

export async function streamChatAgent(request: unknown, signal?: AbortSignal): Promise<Response> {
  const timeoutMs = readPositiveInt(process.env.CHAT_AGENT_TIMEOUT_MS, DEFAULT_CHAT_AGENT_TIMEOUT_MS);
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const fetchSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;

  return fetch(getChatAgentUrl(), {
    method: 'POST',
    headers: {
      Accept: 'text/event-stream',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(request),
    signal: fetchSignal,
  });
}
