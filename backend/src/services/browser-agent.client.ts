import { callAgent, AgentCallError, agentTimeoutMs } from './agent-gateway.js';
import {
  browserAgentResponseSchema,
  type BrowserAgentRequest,
  type BrowserAgentResponse,
} from '../tools/browser-agent.schema.js';

const TIMEOUT_MS = agentTimeoutMs('BROWSER_AGENT_TIMEOUT_MS', 15_000);

export async function runBrowserAgent(
  request: BrowserAgentRequest,
  signal?: AbortSignal
): Promise<BrowserAgentResponse | null> {
  try {
    return await callAgent('/agents/browser/run', request.request_id, request, browserAgentResponseSchema, { timeoutMs: TIMEOUT_MS, signal });
  } catch (err) {
    if (err instanceof AgentCallError) {
      console.warn('browser_agent failed', { requestId: request.request_id, code: err.code, cause: err.agentCause });
      return null;
    }
    throw err;
  }
}
