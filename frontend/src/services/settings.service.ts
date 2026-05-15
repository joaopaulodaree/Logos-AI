import type { AiProvider, UserSettings } from '../types/settings';
import { apiFetch } from './api';

export async function getSettings(): Promise<{ settings: UserSettings }> {
  return apiFetch<{ settings: UserSettings }>('/settings');
}

export async function patchSettings(
  input: Partial<Pick<UserSettings, 'theme' | 'language' | 'aiProvider' | 'instructions'>>
) {
  return apiFetch<{ settings: UserSettings }>('/settings', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export async function getAiProviders() {
  return apiFetch<{ providers: Array<UserSettings['aiProvider']>; defaultProvider: UserSettings['aiProvider'] }>(
    '/settings/ai/providers'
  );
}

export type UserAiConfig = {
  provider: AiProvider;
  apiKey: string | null;
  model: string | null;
  baseUrl: string | null;
  updatedAt: string;
};

export async function getAiConfigs(): Promise<{ configs: UserAiConfig[] }> {
  return apiFetch<{ configs: UserAiConfig[] }>('/settings/ai/configs');
}

export async function putAiConfig(
  provider: AiProvider,
  data: { apiKey?: string; model?: string; baseUrl?: string }
): Promise<{ config: UserAiConfig }> {
  return apiFetch<{ config: UserAiConfig }>(`/settings/ai/configs/${provider}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function deleteAiConfig(provider: AiProvider): Promise<{ ok: boolean }> {
  return apiFetch<{ ok: boolean }>(`/settings/ai/configs/${provider}`, {
    method: 'DELETE',
  });
}
