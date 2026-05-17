import { callAgent, AgentCallError, agentTimeoutMs } from './agent-gateway.js';
import {
  webAgentResponseSchema,
  type WebAgentRequest,
  type WebAgentResponse,
} from '../tools/web-agent.schema.js';

const TIMEOUT_MS = agentTimeoutMs('WEB_AGENT_TIMEOUT_MS', 20_000);

export async function runWebAgent(
  request: WebAgentRequest,
  signal?: AbortSignal
): Promise<WebAgentResponse | null> {
  try {
    const result = await callAgent('/agents/web/run', request.request_id, request, webAgentResponseSchema, { timeoutMs: TIMEOUT_MS, signal });
    if (result.operation !== request.operation) return null;
    return result;
  } catch (err) {
    if (err instanceof AgentCallError) {
      console.warn('web_agent failed', { requestId: request.request_id, operation: request.operation, code: err.code, cause: err.agentCause });
      return null;
    }
    throw err;
  }
}
