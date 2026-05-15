import { randomUUID } from 'node:crypto';

import { EventEncoder } from '@ag-ui/encoder';
import type { FastifyReply } from 'fastify';

import { persistPlotArtifact } from './plot-artifacts.repository.js';

type ProxyContext = {
  chatId: string;
  userId: string;
};

function asObject(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

async function maybePersistPlotResult(payload: Record<string, unknown>, context: ProxyContext) {
  if (payload.type !== 'TOOL_CALL_RESULT') return payload;
  if (typeof payload.content !== 'string') return payload;

  let content: unknown;
  try {
    content = JSON.parse(payload.content);
  } catch {
    return payload;
  }

  const result = asObject(content);
  if (!result) return payload;
  if (typeof result.png_base64 !== 'string') return payload;
  if (typeof result.width !== 'number' || typeof result.height !== 'number') return payload;

  const png = Buffer.from(result.png_base64, 'base64');
  const artifact = await persistPlotArtifact({
    chatId: context.chatId,
    userId: context.userId,
    messageId: typeof payload.messageId === 'string' ? payload.messageId : undefined,
    toolCallId: typeof payload.toolCallId === 'string' ? payload.toolCallId : undefined,
    fileName: `plot-${randomUUID()}.png`,
    width: result.width,
    height: result.height,
    content: png,
    metadata: {
      requestId: typeof result.request_id === 'string' ? result.request_id : undefined,
      plot: result.plot,
      dataset: result.dataset,
    },
  });

  delete result.png_base64;
  const normalized = {
    kind: 'plot_image',
    version: '1',
    status: result.status ?? 'ready',
    message: result.message ?? 'Gráfico gerado.',
    title: result.title ?? 'Gráfico',
    artifactId: artifact.id,
    image: {
      mimeType: artifact.mimeType,
      width: artifact.width,
      height: artifact.height,
      sizeBytes: artifact.sizeBytes,
      endpoint: `/chats/${context.chatId}/plot-artifacts/${artifact.id}/image`,
    },
    plot: result.plot,
    dataset: result.dataset,
  };

  return { ...payload, content: JSON.stringify(normalized) };
}

export async function proxyChatStream(
  chatAgentResponse: Response,
  reply: FastifyReply,
  encoder: EventEncoder,
  context: ProxyContext
) {
  if (!chatAgentResponse.body) {
    throw new Error('Resposta de stream vazia do chat agent.');
  }

  const reader = chatAgentResponse.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let boundaryIndex = buffer.indexOf('\n\n');
    while (boundaryIndex >= 0) {
      const frame = buffer.slice(0, boundaryIndex);
      buffer = buffer.slice(boundaryIndex + 2);

      if (frame.startsWith('data: ')) {
        const rawJson = frame.slice('data: '.length).trim();
        try {
          const payload = JSON.parse(rawJson) as Record<string, unknown>;
          const maybePatched = await maybePersistPlotResult(payload, context);
          reply.raw.write(encoder.encode(maybePatched as never));
        } catch {
          reply.raw.write(`${frame}\n\n`);
        }
      } else if (frame.trim()) {
        reply.raw.write(`${frame}\n\n`);
      }
      boundaryIndex = buffer.indexOf('\n\n');
    }
  }
}
