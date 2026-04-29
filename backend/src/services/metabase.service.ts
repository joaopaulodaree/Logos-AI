type MetabaseRequestOptions = {
  method?: 'GET' | 'POST';
  query?: Record<string, string | number | boolean | null | undefined>;
  body?: unknown;
};

function extractArrayResponse(response: unknown): any[] {
  if (Array.isArray(response)) return response;
  if (response && typeof response === 'object') {
    const payload = response as Record<string, unknown>;
    if (Array.isArray(payload.data)) return payload.data as any[];
    if (Array.isArray(payload.results)) return payload.results as any[];
  }
  return [];
}

function getMetabaseBaseUrl() {
  const baseUrl = process.env.METABASE_SITE_URL?.trim().replace(/\/+$/, '');

  if (!baseUrl) {
    throw new Error('METABASE_SITE_URL não configurada no backend.');
  }

  return baseUrl;
}

function getMetabaseApiKey() {
  const apiKey = process.env.METABASE_API_KEY?.trim();

  if (!apiKey) {
    throw new Error('METABASE_API_KEY não configurada no backend.');
  }

  return apiKey;
}

function buildPath(path: string, query?: MetabaseRequestOptions['query']) {
  const url = new URL(`${getMetabaseBaseUrl()}${path}`);

  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null) continue;
    url.searchParams.set(key, String(value));
  }

  return url;
}

export async function metabaseRequest<T>(
  path: string,
  options: MetabaseRequestOptions = {}
): Promise<T> {
  const url = buildPath(path, options.query);
  const apiKey = getMetabaseApiKey();

  console.log('[metabase] request', {
    method: options.method ?? 'GET',
    url: url.toString(),
    hasSiteUrl: Boolean(process.env.METABASE_SITE_URL?.trim()),
    hasApiKey: Boolean(apiKey),
    bodyKeys:
      options.body && typeof options.body === 'object' && !Array.isArray(options.body)
        ? Object.keys(options.body as Record<string, unknown>)
        : undefined,
  });

  const response = await fetch(url, {
    method: options.method ?? 'GET',
    headers: {
      'X-API-Key': apiKey,
      Accept: 'application/json',
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const responseText = await response.text().catch(() => '');

  console.log('[metabase] response', {
    url: url.toString(),
    status: response.status,
    ok: response.ok,
    bodyPreview: responseText.slice(0, 1000),
  });

  if (!response.ok) {
    throw new Error(`Metabase API ${response.status}: ${responseText || response.statusText}`);
  }

  return (responseText ? JSON.parse(responseText) : null) as T;
}

export async function listMetabaseDashboards() {
  const response = await metabaseRequest<unknown>('/api/dashboard', {
    query: { f: 'all' },
  });
  const dashboards = extractArrayResponse(response);

  return dashboards
    .filter((dashboard) => typeof dashboard.id === 'number' && typeof dashboard.name === 'string')
    .map((dashboard) => ({
      id: dashboard.id as number,
      name: dashboard.name as string,
      description: typeof dashboard.description === 'string' ? dashboard.description : undefined,
      collectionId:
        typeof dashboard.collection_id === 'number' ? dashboard.collection_id : undefined,
      archived: typeof dashboard.archived === 'boolean' ? dashboard.archived : undefined,
      enableEmbedding:
        typeof dashboard.enable_embedding === 'boolean' ? dashboard.enable_embedding : undefined,
    }));
}

export async function getMetabaseDashboard(dashboardId: number) {
  return metabaseRequest<Record<string, unknown>>(`/api/dashboard/${dashboardId}`);
}

export async function listMetabaseCards() {
  const response = await metabaseRequest<unknown>('/api/card', {
    query: { f: 'all' },
  });
  const cards = extractArrayResponse(response);

  return cards
    .filter((card) => typeof card.id === 'number' && typeof card.name === 'string')
    .map((card) => ({
      id: card.id as number,
      name: card.name as string,
      description: typeof card.description === 'string' ? card.description : undefined,
      display: typeof card.display === 'string' ? card.display : undefined,
      collectionId:
        typeof card.collection_id === 'number' || typeof card.collection_id === 'string'
          ? card.collection_id
          : undefined,
      dashboardId: typeof card.dashboard_id === 'number' ? card.dashboard_id : undefined,
      archived: typeof card.archived === 'boolean' ? card.archived : undefined,
      enableEmbedding:
        typeof card.enable_embedding === 'boolean' ? card.enable_embedding : undefined,
    }));
}

export async function getMetabaseCard(cardId: number) {
  return metabaseRequest<Record<string, unknown>>(`/api/card/${cardId}`, {
    query: { 'legacy-mbql': true },
  });
}

export async function listMetabaseDatabases() {
  const response = await metabaseRequest<unknown>('/api/database');
  const databases = extractArrayResponse(response);

  return databases
    .filter((database) => typeof database.id === 'number' && typeof database.name === 'string')
    .map((database) => ({
      id: database.id as number,
      name: database.name as string,
      engine: typeof database.engine === 'string' ? database.engine : undefined,
      isSample: typeof database.is_sample === 'boolean' ? database.is_sample : undefined,
    }));
}

export async function searchMetabaseItems(query: string) {
  return metabaseRequest<Record<string, unknown>[]>('/api/search', {
    query: {
      q: query,
      archived: false,
      model_ancestors: false,
      include_dashboard_questions: false,
      include_metadata: true,
    },
  });
}

export async function runMetabaseDatasetQuery(body: Record<string, unknown>) {
  return metabaseRequest<Record<string, unknown>>('/api/dataset', {
    method: 'POST',
    body,
  });
}
