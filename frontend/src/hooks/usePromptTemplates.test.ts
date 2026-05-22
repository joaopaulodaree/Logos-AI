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
    vi.fn().mockResolvedValue(mockResponse(data, status))
  );
}

function mockResponse(data: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(data),
  };
}

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('usePromptTemplates', () => {
  it('fetches templates on mount', async () => {
    localStorage.setItem('auth_token', 'token-123');
    mockFetch({ templates: MOCK_TEMPLATES });

    const { result } = renderHook(() => usePromptTemplates());

    await waitFor(() => expect(result.current.templates).toHaveLength(2));
    expect(result.current.templates[0].name).toBe('analisar-csv');
    expect(fetch).toHaveBeenCalledWith(
      'http://localhost:3001/api/templates',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer token-123' }),
      }),
    );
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
      .mockResolvedValueOnce(mockResponse({ templates: MOCK_TEMPLATES }))
      .mockResolvedValueOnce(mockResponse({ template: { id: '3', name: 'novo', title: 'Novo', content: 'C', variables: [], is_default: false } }, 201))
      .mockResolvedValueOnce(mockResponse({ templates: [...MOCK_TEMPLATES, { id: '3', name: 'novo', title: 'Novo', content: 'C', variables: [], is_default: false }] }));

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
      .mockResolvedValueOnce(mockResponse({ templates: MOCK_TEMPLATES }))
      .mockResolvedValueOnce(mockResponse({}))
      .mockResolvedValueOnce(mockResponse({ templates: [MOCK_TEMPLATES[1]] }));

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
