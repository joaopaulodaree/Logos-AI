import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import {
  getMetabaseCard,
  getMetabaseDashboard,
  listMetabaseCards,
  listMetabaseDashboards,
  listMetabaseDatabases,
  searchMetabaseItems,
  runMetabaseDatasetQuery,
} from '../services/metabase.service.js';
import { resolveMetabaseConnectorConfig } from '../services/connectors.service.js';
import { createHmac } from 'crypto';

const filterValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.array(z.string()),
]);

const positiveIntegerInputSchema = z.union([
  z.number().int().positive(),
  z.string().regex(/^\d+$/),
]);

function normalizePositiveInteger(value: z.infer<typeof positiveIntegerInputSchema>) {
  return typeof value === 'string' ? Number.parseInt(value, 10) : value;
}

function base64Url(value: string | Buffer) {
  return Buffer.from(value)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function signJwt(payload: Record<string, unknown>, secret: string) {
  const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64Url(JSON.stringify(payload));
  const signature = createHmac('sha256', secret)
    .update(`${header}.${body}`)
    .digest();

  return `${header}.${body}.${base64Url(signature)}`;
}

async function getMetabaseEmbedUrl(
  dashboardId: number,
  filters?: Record<string, z.infer<typeof filterValueSchema>>,
  userId?: string
) {
  const config = await resolveMetabaseConnectorConfig(userId);
  const siteUrl = config.siteUrl?.replace(/\/+$/, '') || process.env.METABASE_SITE_URL?.replace(/\/+$/, '');
  const secretKey = config.secretKey?.trim() || process.env.METABASE_SECRET_KEY?.trim();

  if (!siteUrl || !secretKey) {
    return null;
  }

  const expSeconds = Number(process.env.METABASE_EMBED_EXP_SECONDS) || 10 * 60;
  const token = signJwt(
    {
      resource: { dashboard: dashboardId },
      params: filters ?? {},
      exp: Math.round(Date.now() / 1000) + expSeconds,
    },
    secretKey
  );

  return `${siteUrl}/embed/dashboard/${token}#bordered=true&titled=true`;
}

const dashboardListItemSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  description: z.string().optional(),
  collectionId: z.number().int().positive().optional(),
  archived: z.boolean().optional(),
  enableEmbedding: z.boolean().optional(),
});

const cardListItemSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  description: z.string().optional(),
  display: z.string().optional(),
  collectionId: z.union([z.number().int().positive(), z.string().min(1)]).optional(),
  dashboardId: z.number().int().positive().optional(),
  archived: z.boolean().optional(),
  enableEmbedding: z.boolean().optional(),
});

const databaseListItemSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  engine: z.string().optional(),
  isSample: z.boolean().optional(),
});

const metabaseDashboardListSchema = z.object({
  kind: z.literal('metabase_dashboard_list'),
  status: z.enum(['ready', 'setup_required']),
  dashboards: z.array(dashboardListItemSchema),
  message: z.string(),
});

const metabaseCardListSchema = z.object({
  kind: z.literal('metabase_card_list'),
  status: z.enum(['ready', 'setup_required']),
  cards: z.array(cardListItemSchema),
  message: z.string(),
});

const metabaseDatabaseListSchema = z.object({
  kind: z.literal('metabase_database_list'),
  status: z.enum(['ready', 'setup_required']),
  databases: z.array(databaseListItemSchema),
  message: z.string(),
});

function questionDatasetQuery(databaseId: number, sql: string) {
  return {
    database: databaseId,
    type: 'native',
    native: {
      query: sql,
    },
    parameters: [],
  };
}

export const searchMetabaseTool = createTool({
  id: 'search_metabase',
  description:
    'Search Metabase items using the Metabase API. Use this to discover dashboards, cards, collections, or databases by name.',
  inputSchema: z.object({
    query: z.string().min(1),
  }),
  outputSchema: z.object({
    kind: z.literal('metabase_search'),
    status: z.enum(['ready', 'setup_required']),
    results: z.array(z.record(z.string(), z.unknown())),
    message: z.string(),
  }),
  execute: async (inputData, context) => {
    try {
      const userId = (context as { userId?: string } | undefined)?.userId;
      const results = await searchMetabaseItems(inputData.query, userId);
      return {
        kind: 'metabase_search' as const,
        status: 'ready' as const,
        results,
        message: `Search complete for "${inputData.query}".`,
      };
    } catch (error) {
      return {
        kind: 'metabase_search' as const,
        status: 'setup_required' as const,
        results: [],
        message: error instanceof Error ? error.message : 'Metabase search failed.',
      };
    }
  },
});

export const listDatabasesTool = createTool({
  id: 'list_databases',
  description:
    'List databases visible to the current Metabase API key. Use this to discover database ids for SQL queries.',
  inputSchema: z.object({}),
  outputSchema: metabaseDatabaseListSchema,
  execute: async (_inputData, context) => {
    try {
      const userId = (context as { userId?: string } | undefined)?.userId;
      const databases = await listMetabaseDatabases(userId);
      return {
        kind: 'metabase_database_list' as const,
        status: 'ready' as const,
        databases,
        message: 'Databases fetched from Metabase.',
      };
    } catch (error) {
      console.error('[tool:list_databases] error', error);
      return {
        kind: 'metabase_database_list' as const,
        status: 'setup_required' as const,
        databases: [],
        message:
          error instanceof Error
            ? `${error.message} If dashboard/card access works but database listing fails, the API key group likely lacks database view or query permission.`
            : 'Open Configurações > Conectores and add your Metabase API key there.',
      };
    }
  },
});

export const listDashboardsTool = createTool({
  id: 'list_dashboards',
  description:
    'List dashboards visible to the current Metabase API key. Use this first when you do not know the exact dashboard id.',
  inputSchema: z.object({}),
  outputSchema: metabaseDashboardListSchema,
  execute: async (_inputData, context) => {
    try {
      const userId = (context as { userId?: string } | undefined)?.userId;
      const dashboards = await listMetabaseDashboards(userId);
      return {
        kind: 'metabase_dashboard_list' as const,
        status: 'ready' as const,
        dashboards,
        message: 'Dashboards fetched from Metabase.',
      };
    } catch (error) {
      console.error('[tool:list_dashboards] error', error);
      return {
        kind: 'metabase_dashboard_list' as const,
        status: 'setup_required' as const,
        dashboards: [],
        message:
          error instanceof Error
            ? error.message
            : 'Open Configurações > Conectores and add your Metabase API key there.',
      };
    }
  },
});

export const listCardsTool = createTool({
  id: 'list_cards',
  description:
    'List Metabase cards/questions visible to the current API key. Use this to inspect existing queries.',
  inputSchema: z.object({}),
  outputSchema: metabaseCardListSchema,
  execute: async (_inputData, context) => {
    try {
      const userId = (context as { userId?: string } | undefined)?.userId;
      const cards = await listMetabaseCards(userId);
      return {
        kind: 'metabase_card_list' as const,
        status: 'ready' as const,
        cards,
        message: 'Cards fetched from Metabase.',
      };
    } catch (error) {
      console.error('[tool:list_cards] error', error);
      return {
        kind: 'metabase_card_list' as const,
        status: 'setup_required' as const,
        cards: [],
        message:
          error instanceof Error
            ? error.message
            : 'Open Configurações > Conectores and add your Metabase API key there.',
      };
    }
  },
});

export const getDashboardTool = createTool({
  id: 'get_dashboard',
  description:
    'Return an embeddable Metabase dashboard by id. Use list_dashboards first if you do not know the id.',
  inputSchema: z.object({
    dashboardId: positiveIntegerInputSchema.describe('Metabase dashboard id.'),
    dashboardName: z.string().optional(),
    filters: z.record(z.string(), filterValueSchema).optional(),
  }),
  outputSchema: z.object({
    kind: z.literal('metabase_dashboard'),
    status: z.enum(['ready', 'setup_required']),
    dashboardId: z.number().int().positive(),
    title: z.string(),
    description: z.string().optional(),
    url: z.string().optional(),
    height: z.number(),
    message: z.string(),
  }),
  execute: async (inputData, context) => {
    try {
      const userId = (context as { userId?: string } | undefined)?.userId;
      const dashboardId = normalizePositiveInteger(inputData.dashboardId);
      const dashboard = await getMetabaseDashboard(dashboardId, userId);
      const title =
        typeof dashboard.name === 'string'
          ? dashboard.name
          : inputData.dashboardName || `Dashboard ${dashboardId}`;
      const description =
        typeof dashboard.description === 'string' ? dashboard.description : undefined;
      const enableEmbedding = dashboard.enable_embedding;

      if (enableEmbedding === false) {
        return {
          kind: 'metabase_dashboard' as const,
          status: 'setup_required' as const,
          dashboardId,
          title,
          description,
          height: 560,
        message:
          'Embedding is disabled for this dashboard. In Metabase, open Share > Embed and publish guest embedding.',
        };
      }

      const url = await getMetabaseEmbedUrl(dashboardId, inputData.filters, userId);

      if (!url) {
        return {
          kind: 'metabase_dashboard' as const,
          status: 'setup_required' as const,
          dashboardId,
          title,
          description,
          height: 560,
          message:
            'Open Configurações > Conectores to set the Metabase URL, API key, and embed secret key needed for dashboard embeds.',
        };
      }

      return {
        kind: 'metabase_dashboard' as const,
        status: 'ready' as const,
        dashboardId,
        title,
        description,
        url,
        height: 560,
        message: `Dashboard "${title}" ready for viewing.`,
      };
    } catch (error) {
      const dashboardId = normalizePositiveInteger(inputData.dashboardId);
      return {
        kind: 'metabase_dashboard' as const,
        status: 'setup_required' as const,
        dashboardId,
        title: inputData.dashboardName || `Dashboard ${dashboardId}`,
        height: 560,
        message: error instanceof Error ? error.message : 'Failed to load dashboard.',
      };
    }
  },
});

export const getCardTool = createTool({
  id: 'get_card',
  description: 'Fetch a Metabase card/question by id.',
  inputSchema: z.object({
    cardId: positiveIntegerInputSchema,
  }),
  outputSchema: z.object({
    kind: z.literal('metabase_card'),
    status: z.enum(['ready', 'setup_required']),
    cardId: z.number().int().positive(),
    card: z.record(z.string(), z.unknown()).optional(),
    message: z.string(),
  }),
  execute: async (inputData, context) => {
    try {
      const userId = (context as { userId?: string } | undefined)?.userId;
      const cardId = normalizePositiveInteger(inputData.cardId);
      const card = await getMetabaseCard(cardId, userId);
      return {
        kind: 'metabase_card' as const,
        status: 'ready' as const,
        cardId,
        card,
        message: `Card ${cardId} loaded.`,
      };
    } catch (error) {
      const cardId = normalizePositiveInteger(inputData.cardId);
      return {
        kind: 'metabase_card' as const,
        status: 'setup_required' as const,
        cardId,
        message: error instanceof Error ? error.message : 'Failed to load card.',
      };
    }
  },
});

export const metabaseQueryPreviewTool = createTool({
  id: 'preview_metabase_query',
  description:
    'Execute SQL against Metabase and return the raw result payload. Use this only for reading data.',
  inputSchema: z.object({
    databaseId: positiveIntegerInputSchema,
    sql: z.string().min(1),
  }),
  outputSchema: z.object({
    kind: z.literal('metabase_query_preview'),
    status: z.enum(['ready', 'setup_required']),
    rows: z.array(z.record(z.string(), z.unknown())).optional(),
    result: z.record(z.string(), z.unknown()).optional(),
    message: z.string(),
  }),
  execute: async (inputData, context) => {
    try {
      const databaseId = normalizePositiveInteger(inputData.databaseId);
      const result = await runMetabaseDatasetQuery(
        questionDatasetQuery(databaseId, inputData.sql),
        (context as { userId?: string } | undefined)?.userId
      );
      const rows = extractDatasetRows(result);

      return {
        kind: 'metabase_query_preview' as const,
        status: 'ready' as const,
        rows,
        result,
        message: rows.length
          ? `Query executed. ${rows.length} row(s) returned.`
          : 'Query executed. No rows returned or response shape is empty.',
      };
    } catch (error) {
      return {
        kind: 'metabase_query_preview' as const,
        status: 'setup_required' as const,
        message: error instanceof Error ? error.message : 'Failed to preview query.',
      };
    }
  },
});

function extractDatasetRows(result: unknown): Array<Record<string, unknown>> {
  if (!result || typeof result !== 'object') return [];

  const payload = result as Record<string, unknown>;

  const candidates = [
    payload.rows,
    payload.data,
    payload.result,
    payload.results,
    payload.data_rows,
  ];

  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      return candidate.filter((row): row is Record<string, unknown> => typeof row === 'object' && row !== null);
    }

    if (candidate && typeof candidate === 'object') {
      const nested = candidate as Record<string, unknown>;
      if (Array.isArray(nested.rows)) {
        return nested.rows.filter(
          (row): row is Record<string, unknown> => typeof row === 'object' && row !== null
        );
      }
    }
  }

  return [];
}
