import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GenerateDashboardReplayPage } from './GenerateDashboardReplayPage';
import type { GeneratedDashboardToolResult } from '../services/chat.service';

const chartArtifact: GeneratedDashboardToolResult = {
  kind: 'generated_dashboard_artifacts',
  version: '1',
  status: 'ready',
  message: 'Artefatos gerados com sucesso.',
  title: 'Grafico de clientes',
  summary: '14 linhas analisadas.',
  dataset: {
    sourceType: 'message_text',
    attachmentName: 'customers_name_country.csv',
    rowCount: 14,
    columnCount: 2,
  },
  layout: {
    mode: 'grid',
    columns: 12,
  },
  blocks: [
    {
      id: 'chart-primary',
      kind: 'chart',
      title: 'Cliente por Inicial de Cliente',
      layout: { w: 8 },
      exports: [
        {
          format: 'pdf',
          scope: 'block',
          artifactId: 'replay-pdf',
          endpoint: '/generate-dashboard-replay/exports/replay-pdf.pdf',
          fileName: 'replay-pdf.pdf',
        },
      ],
      render: {
        chartType: 'bar',
        xAxis: { key: 'customer_name_initial', label: 'Inicial de Cliente', type: 'category' },
        yAxis: { key: 'customer_name', label: 'Cliente', type: 'number' },
        series: [{ key: 'customer_name', label: 'Cliente' }],
        data: [
          { customer_name_initial: 'A', customer_name: 2 },
          { customer_name_initial: 'B', customer_name: 2 },
        ],
      },
    },
  ],
};

describe('GenerateDashboardReplayPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders generated dashboard replay artifacts through the real UI cards', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          generatedAt: '2026-05-09T21:31:54.827Z',
          scenarios: [
            {
              id: 'inline-name-initial-bar',
              description: 'Grafico por inicial',
              turns: [
                {
                  label: 'initial-letter-bar',
                  prompt: 'gere um grafico de barra',
                  artifact: chartArtifact,
                },
              ],
            },
          ],
        }),
      }))
    );

    render(<GenerateDashboardReplayPage />);

    expect(await screen.findByText('Replay de dashboards gerados')).toBeInTheDocument();
    expect(screen.getByText('inline-name-initial-bar')).toBeInTheDocument();
    expect(screen.getByText('Cliente por Inicial de Cliente')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /exportar pdf/i })).not.toBeDisabled();

    await waitFor(() => {
      expect(document.querySelector('svg.generated-chart-svg')).toBeInTheDocument();
    });
  });
});
