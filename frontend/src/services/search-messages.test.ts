import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { searchMessages } from './chat.service';

const MOCK_RESULTS = [
  {
    chat_id: 'chat-1',
    chat_title: 'Análise de vendas',
    message_id: 'msg-1',
    role: 'user',
    snippet: 'Analise as <mark>vendas</mark> do trimestre.',
    created_at: '2026-05-01T10:00:00Z',
  },
];

function mockFetch(body: unknown, ok = true, status = 200) {
  return vi.fn().mockResolvedValue({
    ok,
    status,
    json: () => Promise.resolve(body),
  });
}

beforeEach(() => {
  localStorage.setItem('auth_token', 'test-token');
});

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('searchMessages', () => {
  it('returns array of results on success', async () => {
    vi.stubGlobal('fetch', mockFetch({ results: MOCK_RESULTS }));

    const results = await searchMessages('vendas');

    expect(results).toEqual(MOCK_RESULTS);
  });

  it('rejects on HTTP error so the UI can tell failure from no results', async () => {
    vi.stubGlobal('fetch', mockFetch({ error: 'Internal Server Error' }, false, 500));

    await expect(searchMessages('vendas')).rejects.toThrow('Internal Server Error');
  });

  it('encodes q correctly in the URL', async () => {
    const fetchMock = mockFetch({ results: [] });
    vi.stubGlobal('fetch', fetchMock);

    await searchMessages('análise financeira');

    const calledUrl = fetchMock.mock.calls[0][0] as string;
    expect(calledUrl).toContain('/chats/search');
    expect(calledUrl).toContain(encodeURIComponent('análise financeira'));
  });

  it('sends Authorization header with token', async () => {
    const fetchMock = mockFetch({ results: [] });
    vi.stubGlobal('fetch', fetchMock);

    await searchMessages('teste');

    const calledOptions = fetchMock.mock.calls[0][1] as RequestInit;
    expect((calledOptions.headers as Record<string, string>)?.Authorization).toBe(
      'Bearer test-token'
    );
  });
});
