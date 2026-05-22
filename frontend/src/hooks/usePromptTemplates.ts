import { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '../services/api';

export type PromptTemplate = {
  id: string;
  name: string;
  title: string;
  content: string;
  variables: string[];
  is_default: boolean;
};

type CreatePayload = { name: string; title: string; content: string };
type TemplatesResponse = { templates?: PromptTemplate[] };

export function usePromptTemplates() {
  const [templates, setTemplates] = useState<PromptTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTemplates = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<TemplatesResponse>('/api/templates');
      setTemplates(data.templates ?? []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro desconhecido.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTemplates();
  }, [fetchTemplates]);

  const createTemplate = useCallback(async (payload: CreatePayload) => {
    await apiFetch('/api/templates', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await fetchTemplates();
  }, [fetchTemplates]);

  const updateTemplate = useCallback(async (id: string, payload: Partial<CreatePayload>) => {
    await apiFetch(`/api/templates/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    await fetchTemplates();
  }, [fetchTemplates]);

  const deleteTemplate = useCallback(async (id: string) => {
    await apiFetch(`/api/templates/${id}`, { method: 'DELETE' });
    await fetchTemplates();
  }, [fetchTemplates]);

  return { templates, loading, error, createTemplate, updateTemplate, deleteTemplate, refetch: fetchTemplates };
}
