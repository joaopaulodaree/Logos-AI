import { callAgent, AgentCallError, agentTimeoutMs } from './agent-gateway.js';
import {
  imageAgentResponseSchema,
  type ImageAgentRequest,
  type ImageAgentResponse,
} from '../tools/image-agent.schema.js';

const TIMEOUT_MS = agentTimeoutMs('IMAGE_AGENT_TIMEOUT_MS', 30_000);

export async function runImageAgent(
  request: ImageAgentRequest,
  signal?: AbortSignal
): Promise<ImageAgentResponse | null> {
  try {
    return await callAgent('/agents/image-search/run', request.request_id, request, imageAgentResponseSchema, { timeoutMs: TIMEOUT_MS, signal });
  } catch (err) {
    if (err instanceof AgentCallError) {
      console.warn('image_agent failed', { requestId: request.request_id, code: err.code, cause: err.agentCause });
      return null;
    }
    throw err;
  }
}
