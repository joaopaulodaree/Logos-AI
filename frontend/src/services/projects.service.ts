import { API_BASE } from '../config/api';
import { t } from '../i18n';
import { loadCachedSettings } from '../utils/user-preferences';
import type { AttachmentStatus, FailedAttachmentUpload } from './chat.service';

export interface Project {
  id: string;
  userId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  chatCount?: number;
  sourceCount?: number;
  sourceInstructions?: string;
}

export interface ProjectSource {
  id: string;
  originalName: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  status: AttachmentStatus;
  processingError?: string;
  createdAt: string;
}

async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const token = localStorage.getItem('auth_token');

  const headers: HeadersInit = {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  if (options?.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...headers,
      ...options?.headers,
    },
  });

  const data = await res.json();

  if (!res.ok) {
    throw new Error(data.error ?? 'Erro desconhecido');
  }

  return data as T;
}

export async function getProjects(): Promise<{ projects: Project[] }> {
  return apiFetch<{ projects: Project[] }>('/projects');
}

export async function createProject(name: string): Promise<{ project: Project }> {
  return apiFetch<{ project: Project }>('/projects', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
}

export async function deleteProject(projectId: string): Promise<{ success: boolean }> {
  return apiFetch<{ success: boolean }>(`/projects/${projectId}`, {
    method: 'DELETE',
  });
}

export async function getProjectSources(projectId: string): Promise<{ sources: ProjectSource[] }> {
  return apiFetch<{ sources: ProjectSource[] }>(`/projects/${projectId}/sources`);
}

export async function uploadProjectSources(
  projectId: string,
  files: File[]
): Promise<{ sources: ProjectSource[]; failed: FailedAttachmentUpload[] }> {
  const formData = new FormData();
  for (const file of files) {
    formData.append('files', file);
  }

  return apiFetch<{ sources: ProjectSource[]; failed: FailedAttachmentUpload[] }>(
    `/projects/${projectId}/sources`,
    {
      method: 'POST',
      body: formData,
    }
  );
}

export async function downloadProjectSource(projectId: string, sourceId: string): Promise<Blob> {
  const language = loadCachedSettings().language;
  const token = localStorage.getItem('auth_token');
  const response = await fetch(`${API_BASE}/projects/${projectId}/sources/${sourceId}`, {
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || t(language, 'projectSources.downloadProjectSourceFailed'));
  }

  return response.blob();
}

export async function deleteProjectSource(
  projectId: string,
  sourceId: string
): Promise<{ success: boolean }> {
  return apiFetch<{ success: boolean }>(`/projects/${projectId}/sources/${sourceId}`, {
    method: 'DELETE',
  });
}

export async function updateProjectInstructions(
  projectId: string,
  instructions: string
): Promise<{ success: boolean }> {
  return apiFetch<{ success: boolean }>(`/projects/${projectId}/instructions`, {
    method: 'PATCH',
    body: JSON.stringify({ instructions }),
  });
}
