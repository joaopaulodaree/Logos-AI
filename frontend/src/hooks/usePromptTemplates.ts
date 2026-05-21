import { useState, useEffect, useCallback } from 'react';

export type PromptTemplate = {
  id: string;
  name: string;
  title: string;
  content: string;
  variables: string[];
  is_default: boolean;
};

type CreatePayload = { name: string; title: string; content: string };

export function usePromptTemplates() {
  const [templates, setTemplates] = useState<PromptTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTemplates = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/templates');
      if (!res.ok) throw new Error('Falha ao carregar templates.');
      const data = await res.json();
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
    const res = await fetch('/api/templates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error ?? 'Falha ao criar template.');
    }
    await fetchTemplates();
  }, [fetchTemplates]);

  const updateTemplate = useCallback(async (id: string, payload: Partial<CreatePayload>) => {
    const res = await fetch(`/api/templates/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error ?? 'Falha ao atualizar template.');
    }
    await fetchTemplates();
  }, [fetchTemplates]);

  const deleteTemplate = useCallback(async (id: string) => {
    const res = await fetch(`/api/templates/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error ?? 'Falha ao deletar template.');
    }
    await fetchTemplates();
  }, [fetchTemplates]);

  return { templates, loading, error, createTemplate, updateTemplate, deleteTemplate, refetch: fetchTemplates };
}
