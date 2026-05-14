import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlotImageCard } from './PlotImageCard';
import type { PlotImageToolResult } from '../../services/chat.service';

const readyPlot: PlotImageToolResult = {
  kind: 'plot_image',
  version: '1',
  status: 'ready',
  message: 'Grafico pronto.',
  title: 'Receita por mes',
  artifactId: 'plot-1',
  image: {
    mimeType: 'image/png',
    width: 1200,
    height: 800,
    sizeBytes: 2048,
    endpoint: '/chats/chat-1/plot-artifacts/plot-1/image',
  },
  plot: {
    chartType: 'line',
    x: 'mes',
    y: 'receita',
  },
  dataset: {
    sourceType: 'attachment',
    attachmentName: 'receita.csv',
    rowCount: 12,
    columnCount: 2,
  },
};

const errorPlot: PlotImageToolResult = {
  kind: 'plot_image',
  version: '1',
  status: 'error',
  message: 'Nao foi possivel gerar grafico.',
  error: {
    code: 'NO_DATA',
    cause: 'Nao encontrei dados tabulares prontos.',
    recoverable: true,
    clarificationPrompt: 'Envie uma planilha ou indique quais dados devo usar.',
  },
};

describe('PlotImageCard', () => {
  beforeEach(() => {
    localStorage.setItem('auth_token', 'token-123');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        blob: async () => new Blob(['png'], { type: 'image/png' }),
      }))
    );
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:plot-image');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders a ready plot image with metadata and authenticated image request', async () => {
    render(<PlotImageCard plotImage={readyPlot} chatId="chat-1" />);

    expect(screen.getByText('Receita por mes')).toBeInTheDocument();
    expect(screen.getByText('Linha')).toBeInTheDocument();
    expect(screen.getByText('receita.csv')).toBeInTheDocument();
    expect(screen.getByText('12 linhas')).toBeInTheDocument();

    const image = await screen.findByRole('img', { name: 'Receita por mes' });
    expect(image).toHaveAttribute('src', 'blob:plot-image');
    expect(image).toHaveAttribute('width', '1200');
    expect(image).toHaveAttribute('height', '800');

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        'http://localhost:3001/chats/chat-1/plot-artifacts/plot-1/image',
        {
          headers: {
            Authorization: 'Bearer token-123',
          },
        }
      );
    });
  });

  it('renders safe error copy and clarification prompt', () => {
    render(<PlotImageCard plotImage={errorPlot} chatId="chat-1" />);

    expect(screen.getByLabelText('Erro ao gerar grafico')).toBeInTheDocument();
    expect(screen.getByText('Nao encontrei dados tabulares prontos.')).toBeInTheDocument();
    expect(
      screen.getByText('Envie uma planilha ou indique quais dados devo usar.')
    ).toBeInTheDocument();
  });
});
