import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

import { usePromptTemplates } from './usePromptTemplates';

const MOCK_TEMPLATES = [
  { id: '1', name: 'analisar-csv', title: 'Analisar CSV', content: 'Analise {arquivo}.', variables: ['arquivo'], is_default: true },
  { id: '2', name: 'resumir-pdf', title: 'Resumir PDF', content: 'Resuma {documento}.', variables: ['documento'], is_default: true },
];

function mockFetch(data: unknown, status = 200) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: status >= 200 && status < 300,
      status,
      json: async () => data,
    })
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('usePromptTemplates', () => {
  it('fetches templates on mount', async () => {
    mockFetch({ templates: MOCK_TEMPLATES });

    const { result } = renderHook(() => usePromptTemplates());

    await waitFor(() => expect(result.current.templates).toHaveLength(2));
    expect(result.current.templates[0].name).toBe('analisar-csv');
  });

  it('starts with loading true and templates empty', () => {
    mockFetch({ templates: MOCK_TEMPLATES });

    const { result } = renderHook(() => usePromptTemplates());

    expect(result.current.loading).toBe(true);
    expect(result.current.templates).toHaveLength(0);
  });

  it('sets loading false after fetch completes', async () => {
    mockFetch({ templates: MOCK_TEMPLATES });

    const { result } = renderHook(() => usePromptTemplates());

    await waitFor(() => expect(result.current.loading).toBe(false));
  });

  it('createTemplate posts data and refetches', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ templates: MOCK_TEMPLATES }) })
      .mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ template: { id: '3', name: 'novo', title: 'Novo', content: 'C', variables: [], is_default: false } }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ templates: [...MOCK_TEMPLATES, { id: '3', name: 'novo', title: 'Novo', content: 'C', variables: [], is_default: false }] }) });

    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => usePromptTemplates());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.createTemplate({ name: 'novo', title: 'Novo', content: 'C' });
    });

    await waitFor(() => expect(result.current.templates).toHaveLength(3));
  });

  it('deleteTemplate sends DELETE and refetches', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ templates: MOCK_TEMPLATES }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ templates: [MOCK_TEMPLATES[1]] }) });

    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => usePromptTemplates());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.deleteTemplate('1');
    });

    await waitFor(() => expect(result.current.templates).toHaveLength(1));
    expect(result.current.templates[0].name).toBe('resumir-pdf');
  });

  it('sets error when fetch fails', async () => {
    mockFetch({}, 500);

    const { result } = renderHook(() => usePromptTemplates());

    await waitFor(() => expect(result.current.error).toBeTruthy());
  });
});
