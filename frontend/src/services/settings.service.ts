import type { UserSettings } from '../types/settings';
import { apiFetch } from './api';

export async function getSettings(): Promise<{ settings: UserSettings }> {
  return apiFetch<{ settings: UserSettings }>('/settings');
}

export async function patchSettings(
  input: Partial<Pick<UserSettings, 'theme' | 'language' | 'instructions'>>
) {
  return apiFetch<{ settings: UserSettings }>('/settings', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}
