import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { classifyIntent } from './chat.service';

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('classifyIntent', () => {
  it('returns PlanningProposal when backend responds isPlanning=true', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        isPlanning: true,
        steps: [
          { id: 'step-1', title: 'Instalar Python', description: 'Baixar Python 3.11', enabled: true },
          { id: 'step-2', title: 'Aprender sintaxe', description: 'Variáveis e funções', enabled: true },
        ],
      }),
    });

    const result = await classifyIntent('Me dê um plano para aprender Python', 'pt-BR');

    expect(result).not.toBeNull();
    expect(result!.isPlanning).toBe(true);
    expect(result!.steps).toHaveLength(2);
    expect(result!.steps[0].id).toBe('step-1');
    expect(result!.steps[0].title).toBe('Instalar Python');
  });

  it('returns null when backend responds isPlanning=false', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ isPlanning: false, steps: [] }),
    });

    const result = await classifyIntent('Gere um gráfico de barras', 'pt-BR');

    expect(result).toBeNull();
  });

  it('returns null when fetch throws a network error', async () => {
    fetchMock.mockRejectedValueOnce(new Error('Network error'));

    const result = await classifyIntent('Me dê um plano', 'pt-BR');

    expect(result).toBeNull();
  });

  it('returns null when response status is not ok (500)', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({ detail: 'Internal Server Error' }),
    });

    const result = await classifyIntent('Me dê um plano', 'pt-BR');

    expect(result).toBeNull();
  });
});
