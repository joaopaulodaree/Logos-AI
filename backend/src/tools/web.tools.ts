import { createTool } from '@mastra/core/tools';
import { load } from 'cheerio';
import { randomUUID } from 'node:crypto';
import { validatePublicHttpUrl, isPrivateOrReservedIp } from '../utils/url-safety.js';
import { runWebAgent } from '../services/web-agent.client.js';
import {
  webAgentExtractRequestSchema,
  webAgentSearchRequestSchema,
} from './web-agent.schema.js';
import {
  DEFAULT_WEB_EXTRACT_MAX_CHARS,
  DEFAULT_WEB_SEARCH_COUNT,
  DEFAULT_WEB_SEARCH_PROVIDER,
  webExtractInputSchema,
  webExtractOutputSchema,
  webSearchInputSchema,
  webSearchOutputSchema,
  webSearchProviderSchema,
  webSourceSchema,
  type WebExtractInput,
  type WebExtractOutput,
  type WebSearchInput,
  type WebSearchOutput,
  type WebSearchProvider,
  type WebSource,
} from './web.schemas.js';

export { validatePublicHttpUrl, isPrivateOrReservedIp } from '../utils/url-safety.js';
export {
  webSearchProviderSchema,
  webSearchInputSchema,
  webSourceSchema,
  webSearchOutputSchema,
  webExtractInputSchema,
  webExtractOutputSchema,
};
export type {
  WebSearchProvider,
  WebSearchInput,
  WebSource,
  WebSearchOutput,
  WebExtractInput,
  WebExtractOutput,
};
export type WebExtractedContent = {
  text: string;
  finalUrl: string;
  contentType: string;
};
export type ParsedWebExtractContent = {
  title?: string;
  description?: string;
  canonicalUrl?: string;
  text: string;
};

export const DEFAULT_WEB_FETCH_TIMEOUT_MS = 10_000;
export const DEFAULT_WEB_EXTRACT_MAX_BYTES = 1_500_000;
export const DEFAULT_WEB_USER_AGENT = 'LogosAI-TCC/1.0';

export type WebToolConfig = {
  searchProvider: WebSearchProvider;
  braveSearchApiKey?: string;
  tavilyApiKey?: string;
  fetchTimeoutMs: number;
  extractMaxChars: number;
  extractMaxBytes: number;
  userAgent: string;
};

function readPositiveInt(value: string | undefined, fallback: number) {
  if (!value) return fallback;

  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function normalizeOptionalInt(value: number | string | undefined) {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return Number.parseInt(value, 10);
  return undefined;
}

function normalizeWebSearchInput(input: WebSearchInput) {
  return {
    ...input,
    count: normalizeOptionalInt(input.count) ?? DEFAULT_WEB_SEARCH_COUNT,
  };
}

function normalizeWebExtractInput(input: WebExtractInput) {
  return {
    ...input,
    maxChars: normalizeOptionalInt(input.maxChars),
  };
}

function readWebSearchProvider(value: string | undefined): WebSearchProvider {
  const parsed = webSearchProviderSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_WEB_SEARCH_PROVIDER;
}

function getAbortSignal(context: unknown) {
  if (!context || typeof context !== 'object') return undefined;
  const signal = (context as { signal?: unknown }).signal;
  return signal instanceof AbortSignal ? signal : undefined;
}

function readBooleanFlag(value: string | undefined, fallback: boolean) {
  if (value === undefined) return fallback;
  const normalized = value.trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
  return fallback;
}

function isWebAgentEnabled(env: NodeJS.ProcessEnv = process.env) {
  return readBooleanFlag(env.AGENT_WEB_ENABLED, false);
}

function isWebFallbackEnabled(env: NodeJS.ProcessEnv = process.env) {
  return readBooleanFlag(env.AGENT_WEB_FALLBACK_LEGACY, true);
}

export function getWebToolConfig(env: NodeJS.ProcessEnv = process.env): WebToolConfig {
  return {
    searchProvider: readWebSearchProvider(env.WEB_SEARCH_PROVIDER),
    braveSearchApiKey: env.BRAVE_SEARCH_API_KEY || undefined,
    tavilyApiKey: env.TAVILY_API_KEY || undefined,
    fetchTimeoutMs: readPositiveInt(env.WEB_FETCH_TIMEOUT_MS, DEFAULT_WEB_FETCH_TIMEOUT_MS),
    extractMaxChars: readPositiveInt(env.WEB_EXTRACT_MAX_CHARS, DEFAULT_WEB_EXTRACT_MAX_CHARS),
    extractMaxBytes: readPositiveInt(env.WEB_EXTRACT_MAX_BYTES, DEFAULT_WEB_EXTRACT_MAX_BYTES),
    userAgent: env.WEB_USER_AGENT || DEFAULT_WEB_USER_AGENT,
  };
}

type TavilySearchResult = {
  title?: unknown;
  url?: unknown;
  content?: unknown;
  published_date?: unknown;
};

type TavilySearchResponse = {
  results?: TavilySearchResult[];
};

type BraveSearchResponse = {
  web?: {
    results?: Array<{
      title?: unknown;
      url?: unknown;
      description?: unknown;
      age?: unknown;
    }>;
  };
};

const TAVILY_SEARCH_URL = 'https://api.tavily.com/search';
const BRAVE_SEARCH_URL = 'https://api.search.brave.com/res/v1/web/search';
const MAX_WEB_EXTRACT_REDIRECTS = 5;
const allowedExtractContentTypes = [
  'text/html',
  'text/plain',
  'application/xhtml+xml',
];

const tavilyCountryByIso2: Record<string, string> = {
  ar: 'argentina',
  br: 'brazil',
  ca: 'canada',
  cl: 'chile',
  co: 'colombia',
  de: 'germany',
  es: 'spain',
  fr: 'france',
  gb: 'united kingdom',
  it: 'italy',
  jp: 'japan',
  mx: 'mexico',
  pt: 'portugal',
  us: 'united states',
};

function asString(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function getHostname(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return undefined;
  }
}

async function fetchJson<T>(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<T> {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const fetchSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
  const response = await fetch(url, {
    ...init,
    signal: fetchSignal,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    const safeDetail = detail ? ` Detalhe: ${detail.slice(0, 300)}` : '';
    throw new Error(`Busca web falhou (${response.status}).${safeDetail}`);
  }

  return (await response.json()) as T;
}

function isAllowedExtractContentType(contentType: string) {
  const normalized = contentType.split(';')[0]?.trim().toLowerCase() ?? '';
  return allowedExtractContentTypes.includes(normalized);
}

async function readResponseText(response: Response, maxBytes: number) {
  const reader = response.body?.getReader();

  if (!reader) return '';

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;

    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel();
      throw new Error(`Conteudo excede limite de ${maxBytes} bytes.`);
    }

    chunks.push(value);
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

export async function fetchExtractableContent(
  rawUrl: string,
  config: WebToolConfig,
  signal?: AbortSignal
): Promise<WebExtractedContent> {
  let currentUrl = rawUrl;

  for (let redirectCount = 0; redirectCount <= MAX_WEB_EXTRACT_REDIRECTS; redirectCount += 1) {
    const validation = await validatePublicHttpUrl(currentUrl);
    const timeoutSignal = AbortSignal.timeout(config.fetchTimeoutMs);
    const fetchSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
    const response = await fetch(validation.url, {
      method: 'GET',
      redirect: 'manual',
      signal: fetchSignal,
      headers: {
        'Accept': 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1',
        'User-Agent': config.userAgent,
      },
    });

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) throw new Error('Redirect sem cabecalho Location.');

      currentUrl = new URL(location, validation.url).toString();
      continue;
    }

    if (!response.ok) {
      throw new Error(`Extracao web falhou (${response.status}).`);
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (!isAllowedExtractContentType(contentType)) {
      throw new Error(`Tipo de conteudo nao suportado: ${contentType || 'desconhecido'}.`);
    }

    const contentLength = Number.parseInt(response.headers.get('content-length') ?? '', 10);
    if (Number.isFinite(contentLength) && contentLength > config.extractMaxBytes) {
      throw new Error(`Conteudo excede limite de ${config.extractMaxBytes} bytes.`);
    }

    const text = await readResponseText(response, config.extractMaxBytes);

    return {
      text,
      finalUrl: response.url || validation.url.toString(),
      contentType,
    };
  }

  throw new Error(`Limite de ${MAX_WEB_EXTRACT_REDIRECTS} redirects excedido.`);
}

function cleanText(value: string) {
  return value
    .replace(/\r/g, '\n')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function truncateText(text: string, maxChars: number) {
  if (text.length <= maxChars) {
    return { text, truncated: false };
  }

  return {
    text: `${text.slice(0, maxChars).trimEnd()}\n\n[Conteudo truncado por limite de tamanho.]`,
    truncated: true,
  };
}

export function extractHtmlContent(html: string, url: string): ParsedWebExtractContent {
  const $ = load(html);

  $('script, style, noscript, svg, canvas, iframe, nav, footer, header').remove();
  $('br, p, div, li, section, article, h1, h2, h3, h4, h5, h6, blockquote, tr').append('\n');

  const title =
    cleanText($('meta[property="og:title"]').attr('content') ?? '') ||
    cleanText($('title').first().text()) ||
    undefined;
  const description =
    cleanText($('meta[name="description"]').attr('content') ?? '') ||
    cleanText($('meta[property="og:description"]').attr('content') ?? '') ||
    undefined;
  const canonicalHref = $('link[rel="canonical"]').attr('href');
  const canonicalUrl = canonicalHref ? new URL(canonicalHref, url).toString() : undefined;
  const contentRoot = $('main').first().length
    ? $('main').first()
    : $('article').first().length
      ? $('article').first()
      : $('body').first();
  const text = cleanText(contentRoot.text());

  return {
    title,
    description,
    canonicalUrl,
    text,
  };
}

export function buildExtractSource(url: string, title?: string, snippet?: string): WebSource {
  const source: WebSource = {
    title: title || getHostname(url) || url,
    url,
  };
  const hostname = getHostname(url);

  if (snippet) source.snippet = snippet;
  if (hostname) source.source = hostname;

  return source;
}

function normalizeResults(results: TavilySearchResult[]): WebSource[] {
  return results
    .map<WebSource | null>((result) => {
      const title = asString(result.title);
      const url = asString(result.url);

      if (!title || !url) return null;

      const source: WebSource = {
        title,
        url,
      };

      const snippet = asString(result.content);
      const hostname = getHostname(url);
      const publishedAt = asString(result.published_date);

      if (snippet) source.snippet = snippet;
      if (hostname) source.source = hostname;
      if (publishedAt) source.publishedAt = publishedAt;

      return source;
    })
    .filter((result): result is WebSource => Boolean(result));
}

export async function searchTavily(
  input: WebSearchInput,
  config: WebToolConfig,
  signal?: AbortSignal
): Promise<WebSearchOutput> {
  if (!config.tavilyApiKey) {
    return {
      success: false,
      message: 'TAVILY_API_KEY nao configurada.',
      query: input.query,
      provider: 'tavily',
      results: [],
    };
  }

  const country = input.country
    ? tavilyCountryByIso2[input.country.toLowerCase()]
    : undefined;

  const response = await fetchJson<TavilySearchResponse>(
    TAVILY_SEARCH_URL,
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${config.tavilyApiKey}`,
        'Content-Type': 'application/json',
        'User-Agent': config.userAgent,
      },
      body: JSON.stringify({
        query: input.query,
        max_results: input.count ?? DEFAULT_WEB_SEARCH_COUNT,
        search_depth: 'basic',
        include_answer: false,
        include_raw_content: false,
        include_images: false,
        include_favicon: false,
        ...(country ? { country } : {}),
      }),
    },
    config.fetchTimeoutMs,
    signal
  );

  const results = normalizeResults(response.results ?? []);

  return {
    success: true,
    message: `Busca concluida para "${input.query}".`,
    query: input.query,
    provider: 'tavily',
    results,
  };
}

export async function searchBrave(
  input: WebSearchInput,
  config: WebToolConfig,
  signal?: AbortSignal
): Promise<WebSearchOutput> {
  if (!config.braveSearchApiKey) {
    return {
      success: false,
      message: 'BRAVE_SEARCH_API_KEY nao configurada.',
      query: input.query,
      provider: 'brave',
      results: [],
    };
  }

  const url = new URL(BRAVE_SEARCH_URL);
  url.searchParams.set('q', input.query);
  url.searchParams.set('count', String(input.count ?? DEFAULT_WEB_SEARCH_COUNT));
  if (input.country) url.searchParams.set('country', input.country.toUpperCase());
  if (input.language) url.searchParams.set('search_lang', input.language);

  const response = await fetchJson<BraveSearchResponse>(
    url.toString(),
    {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'Accept-Encoding': 'gzip',
        'X-Subscription-Token': config.braveSearchApiKey,
        'User-Agent': config.userAgent,
      },
    },
    config.fetchTimeoutMs,
    signal
  );

  const results = (response.web?.results ?? [])
    .map<WebSource | null>((result) => {
      const title = asString(result.title);
      const url = asString(result.url);

      if (!title || !url) return null;

      const source: WebSource = {
        title,
        url,
      };

      const snippet = asString(result.description);
      const hostname = getHostname(url);
      const publishedAt = asString(result.age);

      if (snippet) source.snippet = snippet;
      if (hostname) source.source = hostname;
      if (publishedAt) source.publishedAt = publishedAt;

      return source;
    })
    .filter((result): result is WebSource => Boolean(result));

  return {
    success: true,
    message: `Busca concluida para "${input.query}".`,
    query: input.query,
    provider: 'brave',
    results,
  };
}

export async function runWebSearch(
  input: WebSearchInput,
  config: WebToolConfig = getWebToolConfig(),
  signal?: AbortSignal
): Promise<WebSearchOutput> {
  const normalizedInput = normalizeWebSearchInput(input);

  return config.searchProvider === 'tavily'
    ? searchTavily(normalizedInput, config, signal)
    : searchBrave(normalizedInput, config, signal);
}

export async function runWebExtract(
  input: WebExtractInput,
  config: WebToolConfig = getWebToolConfig(),
  signal?: AbortSignal
): Promise<WebExtractOutput> {
  const normalizedInput = normalizeWebExtractInput(input);
  const maxChars = normalizedInput.maxChars ?? config.extractMaxChars;
  const fetched = await fetchExtractableContent(normalizedInput.url, config, signal);
  const normalizedContentType = fetched.contentType.split(';')[0]?.trim().toLowerCase() ?? '';
  const parsed = normalizedContentType === 'text/plain'
    ? {
        title: getHostname(fetched.finalUrl),
        description: undefined,
        canonicalUrl: undefined,
        text: cleanText(fetched.text),
      }
    : extractHtmlContent(fetched.text, fetched.finalUrl);
  const limited = truncateText(parsed.text, maxChars);
  const excerpt = parsed.description ?? limited.text.slice(0, 300);
  const output: WebExtractOutput = {
    success: true,
    message: `Conteudo extraido de ${getHostname(fetched.finalUrl) ?? fetched.finalUrl}.`,
    url: normalizedInput.url,
    truncated: limited.truncated,
    text: limited.text,
    source: buildExtractSource(fetched.finalUrl, parsed.title, excerpt),
  };

  output.finalUrl = parsed.canonicalUrl ?? fetched.finalUrl;
  if (parsed.title) output.title = parsed.title;
  if (excerpt) output.excerpt = excerpt;
  if (fetched.contentType) output.contentType = fetched.contentType;

  return output;
}

export const webSearchTool = createTool({
  id: 'web_search',
  description:
    'Search the public web for current or external information. Returns source URLs and snippets for citation.',
  inputSchema: webSearchInputSchema,
  outputSchema: webSearchOutputSchema,
  execute: async (inputData, context: unknown) => {
    const input = normalizeWebSearchInput(webSearchInputSchema.parse(inputData));
    const config = getWebToolConfig();
    const signal = getAbortSignal(context);
    const requestId = randomUUID();

    try {
      if (isWebAgentEnabled()) {
        const agentRequest = webAgentSearchRequestSchema.parse({
          operation: 'search',
          request_id: requestId,
          input,
        });
        const agentResponse = await runWebAgent(agentRequest, signal);

        if (agentResponse?.operation === 'search') {
          return agentResponse.output;
        }

        if (!isWebFallbackEnabled()) {
          return {
            success: false,
            message: 'Web agent indisponivel e fallback legado desativado.',
            query: input.query,
            provider: config.searchProvider,
            results: [],
          };
        }
      }

      return await runWebSearch(input, config, signal);
    } catch (error) {
      return {
        success: false,
        message: error instanceof Error ? error.message : 'Busca web falhou.',
        query: input.query,
        provider: config.searchProvider,
        results: [],
      };
    }
  },
});

export const webExtractTool = createTool({
  id: 'web_extract',
  description:
    'Extract readable text from one public HTTP(S) URL. Use after web_search or when the user provides a URL.',
  inputSchema: webExtractInputSchema,
  outputSchema: webExtractOutputSchema,
  execute: async (inputData, context: unknown) => {
    const input = normalizeWebExtractInput(webExtractInputSchema.parse(inputData));
    const config = getWebToolConfig();
    const signal = getAbortSignal(context);
    const requestId = randomUUID();

    try {
      if (isWebAgentEnabled()) {
        const agentRequest = webAgentExtractRequestSchema.parse({
          operation: 'extract',
          request_id: requestId,
          input,
        });
        const agentResponse = await runWebAgent(agentRequest, signal);

        if (agentResponse?.operation === 'extract') {
          return agentResponse.output;
        }

        if (!isWebFallbackEnabled()) {
          return {
            success: false,
            message: 'Web agent indisponivel e fallback legado desativado.',
            url: input.url,
            truncated: false,
          };
        }
      }

      return await runWebExtract(input, config, signal);
    } catch (error) {
      return {
        success: false,
        message: error instanceof Error ? error.message : 'Extracao web falhou.',
        url: input.url,
        truncated: false,
      };
    }
  },
});
