import type { ZodType, ZodTypeDef } from 'zod';

export type AgentCallErrorCode = 'TIMEOUT' | 'NETWORK' | 'HTTP_ERROR' | 'INVALID_RESPONSE';

export class AgentCallError extends Error {
  readonly code: AgentCallErrorCode;
  readonly agentCause: string;
  readonly status?: number;

  constructor(code: AgentCallErrorCode, cause: string, status?: number) {
    super(cause);
    this.name = 'AgentCallError';
    this.code = code;
    this.agentCause = cause;
    this.status = status;
  }
}

export function agentTimeoutMs(envVar: string, defaultMs: number): number {
  const value = process.env[envVar];
  if (!value) return defaultMs;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : defaultMs;
}

function getAgentBaseUrl(): string {
  const base = (process.env.AGENT_BASE_URL ?? 'http://localhost:8000').trim();
  return base.replace(/\/+$/, '');
}

export async function callAgent<T>(
  path: string,
  requestId: string,
  body: unknown,
  schema: ZodType<T, ZodTypeDef, unknown>,
  options: { timeoutMs: number; signal?: AbortSignal }
): Promise<T> {
  const timeoutSignal = AbortSignal.timeout(options.timeoutMs);
  const fetchSignal = options.signal
    ? AbortSignal.any([options.signal, timeoutSignal])
    : timeoutSignal;

  let response: Response;
  try {
    response = await fetch(`${getAgentBaseUrl()}${path}`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Request-Id': requestId,
      },
      body: JSON.stringify(body),
      signal: fetchSignal,
    });
  } catch (error) {
    const timedOut =
      timeoutSignal.aborted || (error instanceof DOMException && error.name === 'AbortError');
    throw new AgentCallError(
      timedOut ? 'TIMEOUT' : 'NETWORK',
      timedOut ? 'Request timed out.' : 'Network error.'
    );
  }

  if (!response.ok) {
    throw new AgentCallError(
      'HTTP_ERROR',
      `Agent returned HTTP ${response.status}.`,
      response.status
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new AgentCallError('INVALID_RESPONSE', 'Agent returned invalid JSON.');
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new AgentCallError('INVALID_RESPONSE', 'Agent response failed schema validation.');
  }

  return parsed.data;
}
