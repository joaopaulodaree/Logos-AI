import { describe, expect, it } from 'vitest';

import {
  getPlotArtifactImageUrl,
  parsePlotImageToolResult,
} from './chat.service';

describe('plot image tool parsing', () => {
  it('parses ready plot image payload', () => {
    const parsed = parsePlotImageToolResult(
      JSON.stringify({
        kind: 'plot_image',
        version: '1',
        status: 'ready',
        message: 'Grafico gerado.',
        title: 'Vendas por mes',
        artifactId: 'plot-1',
        image: {
          mimeType: 'image/png',
          width: 1200,
          height: 800,
          sizeBytes: 12345,
          endpoint: '/chats/chat-1/plot-artifacts/plot-1/image',
        },
        plot: {
          chartType: 'bar',
          x: 'mes',
          y: 'vendas',
          series: ['vendas'],
        },
        dataset: {
          sourceType: 'message_text',
          rowCount: 2,
          columnCount: 2,
        },
      })
    );

    expect(parsed?.status).toBe('ready');
    expect(parsed?.image?.mimeType).toBe('image/png');
    expect(parsed?.plot?.chartType).toBe('bar');
    expect(parsed?.dataset?.rowCount).toBe(2);
  });

  it('parses error plot image payload', () => {
    const parsed = parsePlotImageToolResult(
      JSON.stringify({
        kind: 'plot_image',
        version: '1',
        status: 'error',
        message: 'Preciso de dados tabulares.',
        error: {
          code: 'NO_DATA',
          cause: 'No tabular data found.',
          recoverable: true,
          clarificationPrompt: 'Envie uma tabela.',
        },
      })
    );

    expect(parsed?.status).toBe('error');
    expect(parsed?.error?.code).toBe('NO_DATA');
    expect(parsed?.error?.clarificationPrompt).toBe('Envie uma tabela.');
  });

  it('rejects invalid plot payload', () => {
    expect(
      parsePlotImageToolResult(
        JSON.stringify({
          kind: 'plot_image',
          version: '1',
          status: 'ready',
          message: 'missing image',
        })
      )
    ).toBeNull();
  });

  it('builds authenticated image endpoint url', () => {
    expect(getPlotArtifactImageUrl('chat-1', 'plot-1')).toContain(
      '/chats/chat-1/plot-artifacts/plot-1/image'
    );
    expect(
      getPlotArtifactImageUrl('chat-1', 'plot-1', '/chats/chat-1/plot-artifacts/plot-1/image')
    ).toContain('/chats/chat-1/plot-artifacts/plot-1/image');
  });
});
