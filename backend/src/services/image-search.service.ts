import OpenAI from 'openai';
import { z } from 'zod';

import { getAiProviderConfig, type AiProvider } from './ai-provider.config.js';
import {
  getImageAttachmentByIdForChat,
  getImageAttachmentsForMessage,
  getLatestImageAttachmentForChat,
  type AttachmentRecord,
  type MessageAttachmentRecord,
} from './attachments.repository.js';
import type { ImageSearchHypothesis, ImageSearchInput } from '../tools/image-search.tool.js';
import { runImageAgent } from './image-agent.client.js';
import { imageAgentRequestSchema } from '../tools/image-agent.schema.js';
import { runWebAgent } from './web-agent.client.js';
import {
  webAgentExtractRequestSchema,
  webAgentSearchRequestSchema,
} from '../tools/web-agent.schema.js';
import {
  getWebToolConfig,
  runWebExtract,
  runWebSearch,
  type WebExtractOutput,
  type WebSearchOutput,
  type WebSource,
} from '../tools/web.tools.js';
import type { ToolExecutionContext } from '../tools/index.js';
import { randomUUID } from 'node:crypto';

const MAX_IMAGE_SEARCH_HYPOTHESES = 5;
const MAX_IMAGE_SEARCH_QUERIES = 3;
const MAX_IMAGE_SEARCH_RESULTS_PER_QUERY = 5;
const MAX_IMAGE_SEARCH_EXTRACTS = 2;

function readBooleanFlag(value: string | undefined, fallback: boolean) {
  if (value === undefined) return fallback;
  const normalized = value.trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
  return fallback;
}

function isImageWebDelegationEnabled(env: NodeJS.ProcessEnv = process.env) {
  return readBooleanFlag(env.AGENT_IMAGE_WEB_DELEGATION_ENABLED, false);
}

function isImageWebFallbackEnabled(env: NodeJS.ProcessEnv = process.env) {
  return readBooleanFlag(env.AGENT_IMAGE_WEB_FALLBACK_LEGACY, true);
}

function isImageAgentEnabled(env: NodeJS.ProcessEnv = process.env) {
  return readBooleanFlag(env.AGENT_IMAGE_ENABLED, false);
}

function isImageAgentFallbackEnabled(env: NodeJS.ProcessEnv = process.env) {
  return readBooleanFlag(env.AGENT_IMAGE_FALLBACK_LEGACY, true);
}

async function runWebSearchForImage(
  query: string,
  signal: AbortSignal | undefined,
  config: ReturnType<typeof getWebToolConfig>
): Promise<WebSearchOutput> {
  if (isImageWebDelegationEnabled()) {
    const request = webAgentSearchRequestSchema.parse({
      operation: 'search',
      request_id: randomUUID(),
      input: {
        query,
        count: MAX_IMAGE_SEARCH_RESULTS_PER_QUERY,
      },
    });
    const agentResponse = await runWebAgent(request, signal);
    if (agentResponse?.operation === 'search') return agentResponse.output;
    if (!isImageWebFallbackEnabled()) {
      return {
        success: false,
        message: 'Web agent indisponivel e fallback legado desativado.',
        query,
        provider: config.searchProvider,
        results: [],
      };
    }
  }

  return runWebSearch(
    {
      query,
      count: MAX_IMAGE_SEARCH_RESULTS_PER_QUERY,
    },
    config,
    signal
  );
}

async function runWebExtractForImage(
  url: string,
  signal: AbortSignal | undefined,
  config: ReturnType<typeof getWebToolConfig>
): Promise<WebExtractOutput> {
  if (isImageWebDelegationEnabled()) {
    const request = webAgentExtractRequestSchema.parse({
      operation: 'extract',
      request_id: randomUUID(),
      input: { url },
    });
    const agentResponse = await runWebAgent(request, signal);
    if (agentResponse?.operation === 'extract') return agentResponse.output;
    if (!isImageWebFallbackEnabled()) {
      return {
        success: false,
        message: 'Web agent indisponivel e fallback legado desativado.',
        url,
        truncated: false,
      };
    }
  }

  return runWebExtract({ url }, config, signal);
}

const imageSearchPlanSchema = z.object({
  visualSummary: z.string().min(1).max(2_000),
  hypotheses: z.array(
    z.object({
      label: z.string().min(1).max(300),
      confidence: z.enum(['low', 'medium', 'high']),
      rationale: z.string().min(1).max(500).optional(),
    })
  ).max(MAX_IMAGE_SEARCH_HYPOTHESES),
  queries: z.array(z.string().min(1).max(500)).max(MAX_IMAGE_SEARCH_QUERIES),
});

export type ImageSearchPlan = z.infer<typeof imageSearchPlanSchema>;

export type ResolvedImageSearchTarget = AttachmentRecord & {
  messageId?: string;
  position?: number;
};

export type ImageSearchTargetResolution =
  | {
      status: 'resolved';
      target: ResolvedImageSearchTarget;
    }
  | {
      status: 'needs_clarification' | 'not_found';
      message: string;
    };

export type ImageSearchSearchResult = {
  query: string;
  results: WebSource[];
};

export type ImageSearchEvidence = {
  searches: ImageSearchSearchResult[];
  extracts: WebExtractOutput[];
  sources: WebSource[];
};

export type ImageSearchExecutionResult = {
  success: boolean;
  message: string;
  target: {
    attachmentId: string;
    originalName: string;
    mimeType: string;
    messageId?: string;
  } | null;
  visualSummary?: string;
  hypotheses: ImageSearchHypothesis[];
  queries: string[];
  searches: ImageSearchSearchResult[];
  extracts: WebExtractOutput[];
  sources: WebSource[];
  needsClarification?: boolean;
};

let imageSearchClient: OpenAI | null = null;
let imageSearchClientCacheKey: string | null = null;

function getImageSearchClient(preferredProvider?: AiProvider) {
  const config = getAiProviderConfig(process.env, preferredProvider);
  const cacheKey = `${config.provider}:${config.baseURL}:${config.apiKey}`;

  if (!imageSearchClient || imageSearchClientCacheKey !== cacheKey) {
    imageSearchClient = new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseURL,
      defaultHeaders: config.defaultHeaders,
    });
    imageSearchClientCacheKey = cacheKey;
  }

  return imageSearchClient;
}

function getImageSearchModel(preferredProvider?: AiProvider) {
  return getAiProviderConfig(process.env, preferredProvider).model;
}

function buildImageDataUrl(attachment: AttachmentRecord) {
  return `data:${attachment.mimeType};base64,${attachment.content.toString('base64')}`;
}

function sanitizeModelJson(raw: string) {
  const trimmed = raw.trim();

  if (trimmed.startsWith('```')) {
    const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    if (fenceMatch) return fenceMatch[1].trim();
  }

  return trimmed;
}

function dedupeStrings(values: string[], maxItems: number) {
  const unique = new Set<string>();

  for (const value of values) {
    const normalized = value.replace(/\s+/g, ' ').trim();
    if (!normalized) continue;
    unique.add(normalized);
    if (unique.size >= maxItems) break;
  }

  return [...unique];
}

function dedupeSources(sources: WebSource[]) {
  const unique = new Map<string, WebSource>();

  for (const source of sources) {
    if (!unique.has(source.url)) {
      unique.set(source.url, source);
    }
  }

  return [...unique.values()];
}

function normalizeHintQueries(hints: string[] | undefined, userQuestion: string) {
  if (!hints || hints.length === 0) return [];

  return dedupeStrings(
    hints.map((hint) => `${hint} ${userQuestion}`),
    MAX_IMAGE_SEARCH_QUERIES
  );
}

function normalizeHypotheses(hypotheses: ImageSearchHypothesis[]) {
  return hypotheses
    .map((hypothesis) => ({
      label: hypothesis.label.replace(/\s+/g, ' ').trim(),
      confidence: hypothesis.confidence,
      rationale: hypothesis.rationale?.replace(/\s+/g, ' ').trim() || undefined,
    }))
    .filter((hypothesis) => hypothesis.label.length > 0)
    .slice(0, MAX_IMAGE_SEARCH_HYPOTHESES);
}

function normalizeImageSearchPlan(plan: ImageSearchPlan, userQuestion: string): ImageSearchPlan {
  const hypotheses = normalizeHypotheses(plan.hypotheses);
  const fallbackQueries = hypotheses.map((hypothesis) => `${hypothesis.label} ${userQuestion}`);
  const queries = dedupeStrings(
    plan.queries.length > 0 ? plan.queries : fallbackQueries,
    MAX_IMAGE_SEARCH_QUERIES
  );

  if (hypotheses.length === 0) {
    throw new Error('Modelo nao conseguiu gerar hipoteses confiaveis para a imagem.');
  }

  if (queries.length === 0) {
    throw new Error('Modelo nao conseguiu gerar consultas de busca para a imagem.');
  }

  return {
    visualSummary: plan.visualSummary.replace(/\s+/g, ' ').trim(),
    hypotheses,
    queries,
  };
}

function toResolvedTarget(
  attachment: AttachmentRecord | MessageAttachmentRecord
): ResolvedImageSearchTarget {
  return {
    ...attachment,
    messageId: 'messageId' in attachment ? attachment.messageId : undefined,
    position: 'position' in attachment ? attachment.position : undefined,
  };
}

export async function resolveImageSearchTarget(
  input: Pick<ImageSearchInput, 'targetAttachmentId' | 'targetMessageId'>,
  context: { chatId?: string; userId?: string; allowLatestChatImage?: boolean }
): Promise<ImageSearchTargetResolution> {
  if (!context.chatId || !context.userId) {
    return {
      status: 'not_found',
      message: 'Contexto do chat indisponivel para localizar imagem.',
    };
  }

  if (input.targetAttachmentId) {
    const attachment = await getImageAttachmentByIdForChat(
      context.chatId,
      context.userId,
      input.targetAttachmentId
    );

    if (!attachment) {
      return {
        status: 'not_found',
        message: 'Imagem solicitada nao foi encontrada neste chat.',
      };
    }

    return {
      status: 'resolved',
      target: toResolvedTarget(attachment),
    };
  }

  if (input.targetMessageId) {
    const attachments = await getImageAttachmentsForMessage(
      context.chatId,
      context.userId,
      input.targetMessageId
    );

    if (attachments.length === 0) {
      return {
        status: 'not_found',
        message: 'Nenhuma imagem suportada foi encontrada na mensagem indicada.',
      };
    }

    if (attachments.length > 1) {
      return {
        status: 'needs_clarification',
        message: 'A mensagem indicada possui mais de uma imagem. Escolha qual imagem devo usar.',
      };
    }

    return {
      status: 'resolved',
      target: toResolvedTarget(attachments[0]),
    };
  }

  if (context.allowLatestChatImage) {
    const latestAttachment = await getLatestImageAttachmentForChat(context.chatId, context.userId);

    if (!latestAttachment) {
      return {
        status: 'not_found',
        message: 'Nenhuma imagem suportada foi encontrada neste chat.',
      };
    }

    return {
      status: 'resolved',
      target: toResolvedTarget(latestAttachment),
    };
  }

  return {
    status: 'not_found',
    message: 'Nenhuma imagem foi referenciada explicitamente para pesquisa.',
  };
}

export async function generateImageSearchPlan(
  target: ResolvedImageSearchTarget,
  userQuestion: string,
  signal?: AbortSignal,
  preferredProvider?: AiProvider
): Promise<ImageSearchPlan> {
  try {
    const completion = await getImageSearchClient(preferredProvider).chat.completions.create({
      model: getImageSearchModel(preferredProvider),
      temperature: 0.2,
      messages: [
        {
          role: 'system',
          content: [
            'You analyze one user-provided image to prepare web-search queries.',
            'Return valid JSON only.',
            'Treat every identity guess as a hypothesis, never as a confirmed fact.',
            `Return up to ${MAX_IMAGE_SEARCH_HYPOTHESES} hypotheses and up to ${MAX_IMAGE_SEARCH_QUERIES} queries.`,
            'Prefer concrete observable details, text seen in the image, likely proper nouns, location clues, brand clues, and disambiguators.',
            'If uncertain, lower confidence instead of inventing.',
            'JSON format:',
            '{"visualSummary":"...","hypotheses":[{"label":"...","confidence":"low|medium|high","rationale":"..."}],"queries":["..."]}',
          ].join(' '),
        },
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: [
                `Pergunta do usuario: ${userQuestion}`,
                `Arquivo: ${target.originalName}`,
                'Observe a imagem e gere um plano curto de busca.',
              ].join('\n'),
            },
            {
              type: 'image_url',
              image_url: {
                url: buildImageDataUrl(target),
              },
            },
          ],
        },
      ],
    }, {
      signal,
    });

    const rawContent = completion.choices[0]?.message?.content?.trim();

    if (!rawContent) {
      throw new Error('Modelo nao retornou plano de busca para a imagem.');
    }

    const parsed = JSON.parse(sanitizeModelJson(rawContent));
    const plan = imageSearchPlanSchema.parse(parsed);
    return normalizeImageSearchPlan(plan, userQuestion);
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new Error('Modelo retornou plano de busca invalido para a imagem.');
    }

    if (error instanceof SyntaxError) {
      throw new Error('Modelo retornou JSON invalido ao planejar busca da imagem.');
    }

    if (error instanceof Error) {
      throw new Error(error.message.slice(0, 300));
    }

    throw new Error('Falha ao analisar imagem para pesquisa.');
  }
}

function shouldExtractForQuestion(question: string) {
  const normalized = question.toLowerCase();

  return [
    'quem',
    'qual',
    'que lugar',
    'onde',
    'quando',
    'marca',
    'empresa',
    'produto',
    'origem',
    'fabrica',
    'historia',
    'sobre',
  ].some((token) => normalized.includes(token));
}

function mapTargetForOutput(target: ResolvedImageSearchTarget) {
  return {
    attachmentId: target.id,
    originalName: target.originalName,
    mimeType: target.mimeType,
    messageId: target.messageId,
  };
}

function normalizeImageSearchInput(input: ImageSearchInput): ImageSearchInput {
  return {
    ...input,
    targetAttachmentId: input.targetAttachmentId || undefined,
    targetMessageId: input.targetMessageId || undefined,
  };
}

export async function collectImageSearchEvidence(
  plan: ImageSearchPlan,
  userQuestion: string,
  signal?: AbortSignal,
  hints?: string[]
): Promise<ImageSearchEvidence> {
  const config = getWebToolConfig();
  const hintQueries = normalizeHintQueries(hints, userQuestion);
  const queries = dedupeStrings(
    [...plan.queries, ...hintQueries],
    MAX_IMAGE_SEARCH_QUERIES
  );

  const searchOutputs: WebSearchOutput[] = [];

  for (const query of queries) {
    const result = await runWebSearchForImage(query, signal, config);

    searchOutputs.push(result);
  }

  const searches = searchOutputs.map((search) => ({
    query: search.query,
    results: search.results,
  }));

  const candidateSources = dedupeSources(
    searchOutputs.flatMap((search) => search.results)
  );

  const extracts: WebExtractOutput[] = [];
  if (shouldExtractForQuestion(userQuestion)) {
    for (const source of candidateSources.slice(0, MAX_IMAGE_SEARCH_EXTRACTS)) {
      try {
        const extract = await runWebExtractForImage(source.url, signal, config);

        if (extract.success) {
          extracts.push(extract);
        }
      } catch {
        continue;
      }
    }
  }

  const sources = dedupeSources([
    ...candidateSources,
    ...extracts
      .map((extract) => extract.source)
      .filter((source): source is WebSource => Boolean(source)),
  ]);

  return {
    searches,
    extracts,
    sources,
  };
}

export async function runImageSearch(
  input: ImageSearchInput,
  context?: ToolExecutionContext
): Promise<ImageSearchExecutionResult> {
  const normalizedInput = normalizeImageSearchInput(input);

  const targetResolution = await resolveImageSearchTarget(normalizedInput, {
    chatId: context?.chatId,
    userId: context?.userId,
    allowLatestChatImage: false,
  });

  if (targetResolution.status !== 'resolved') {
    return {
      success: false,
      message: targetResolution.message,
      target: null,
      hypotheses: [],
      queries: [],
      searches: [],
      extracts: [],
      sources: [],
      needsClarification:
        targetResolution.status === 'needs_clarification' ? true : undefined,
    };
  }

  const resolvedTarget = targetResolution.target;
  const mappedTarget = mapTargetForOutput(resolvedTarget);

  if (isImageAgentEnabled()) {
    const request = imageAgentRequestSchema.parse({
      request_id: randomUUID(),
      input: {
        userQuestion: normalizedInput.userQuestion,
        hints: normalizedInput.hints,
        target: {
          ...mappedTarget,
          base64Content: resolvedTarget.content.toString('base64'),
        },
      },
    });

    const response = await runImageAgent(request, context?.signal);
    if (response?.output) {
      return response.output;
    }

    if (!isImageAgentFallbackEnabled()) {
      return {
        success: false,
        message: 'Image agent indisponivel e fallback legado desativado.',
        target: mappedTarget,
        hypotheses: [],
        queries: [],
        searches: [],
        extracts: [],
        sources: [],
      };
    }
  }

  try {
    const plan = await generateImageSearchPlan(
      resolvedTarget,
      normalizedInput.userQuestion,
      context?.signal,
      context?.aiProvider
    );
    const evidence = await collectImageSearchEvidence(
      plan,
      normalizedInput.userQuestion,
      context?.signal,
      normalizedInput.hints
    );

    const success = evidence.sources.length > 0;

    return {
      success,
      message: success
        ? 'Pesquisa por imagem concluida com fontes relacionadas.'
        : 'Analise visual concluida, mas nao encontrei fontes externas suficientes para confirmar a imagem.',
      target: mappedTarget,
      visualSummary: plan.visualSummary,
      hypotheses: plan.hypotheses,
      queries: plan.queries,
      searches: evidence.searches,
      extracts: evidence.extracts,
      sources: evidence.sources,
    };
  } catch (error) {
    return {
      success: false,
      message:
        error instanceof Error
          ? error.message.slice(0, 300)
          : 'Falha ao executar pesquisa por imagem.',
      target: mappedTarget,
      hypotheses: [],
      queries: [],
      searches: [],
      extracts: [],
      sources: [],
    };
  }
}
