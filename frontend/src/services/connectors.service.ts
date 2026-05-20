import { API_BASE } from '../config/api';

async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const token = localStorage.getItem('auth_token');
  const hasBody = options?.body !== undefined && options?.body !== null;

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options?.headers,
    },
  });

  const text = await res.text();
  let data: any = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    throw new Error(data.error ?? 'Erro desconhecido');
  }

  return data as T;
}

export type ConnectorStatus = 'connected' | 'disconnected' | 'error';

export type MetabaseConnector = {
  id: string;
  user_id: string;
  provider: 'metabase';
  name: string;
  config: {
    siteUrl?: string;
    apiKey?: string;
    secretKey?: string;
  };
  status: ConnectorStatus;
  created_at: string;
  updated_at: string;
};

export async function listConnectors(): Promise<{ connectors: MetabaseConnector[] }> {
  return apiFetch<{ connectors: MetabaseConnector[] }>('/connectors');
}

export async function getMetabaseConnector(): Promise<{ connector: MetabaseConnector | null }> {
  return apiFetch<{ connector: MetabaseConnector | null }>('/connectors/metabase');
}

export async function saveMetabaseConnector(input: {
  siteUrl?: string;
  apiKey?: string;
  secretKey?: string;
}): Promise<{ connector: MetabaseConnector }> {
  return apiFetch<{ connector: MetabaseConnector }>('/connectors/metabase', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export async function removeMetabaseConnector(): Promise<{ success: boolean }> {
  return apiFetch<{ success: boolean }>('/connectors/metabase', {
    method: 'DELETE',
  });
}

export type TavilyConnector = {
  id: string;
  user_id: string;
  provider: 'tavily';
  name: string;
  config: { apiKey?: string };
  status: ConnectorStatus;
  created_at: string;
  updated_at: string;
};

export async function getTavilyConnector(): Promise<{ connector: TavilyConnector | null }> {
  return apiFetch<{ connector: TavilyConnector | null }>('/connectors/tavily');
}

export async function saveTavilyConnector(input: { apiKey: string }): Promise<{ connector: TavilyConnector }> {
  return apiFetch<{ connector: TavilyConnector }>('/connectors/tavily', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export async function removeTavilyConnector(): Promise<{ success: boolean }> {
  return apiFetch<{ success: boolean }>('/connectors/tavily', {
    method: 'DELETE',
  });
}
