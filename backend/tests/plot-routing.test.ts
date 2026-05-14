import test from 'node:test';
import assert from 'node:assert/strict';

import {
  shouldForceGenerateDashboardTool,
  shouldForceGeneratePlotTool,
} from '../src/services/ai.service.js';

test('plot routing forces generate_plot for one static chart with inline data', () => {
  const messages = [
    {
      role: 'user' as const,
      content: 'mes,vendas\njan,10\nfev,20\n\nGere um grafico de barras em PNG.',
    },
  ];

  assert.equal(shouldForceGeneratePlotTool(messages), true);
  assert.equal(shouldForceGenerateDashboardTool(messages), false);
});

test('plot routing keeps dashboard for table and KPI requests', () => {
  const messages = [
    {
      role: 'user' as const,
      content: 'pais,clientes\nBrasil,10\nChile,4\n\nCrie uma tabela com ranking e KPI.',
    },
  ];

  assert.equal(shouldForceGeneratePlotTool(messages), false);
  assert.equal(shouldForceGenerateDashboardTool(messages), true);
});

test('plot routing keeps dashboard for multiple charts', () => {
  const messages = [
    {
      role: 'user' as const,
      content: 'mes,vendas,lucro\njan,10,3\nfev,20,8\n\nGere graficos de vendas e lucro.',
    },
  ];

  assert.equal(shouldForceGeneratePlotTool(messages), false);
  assert.equal(shouldForceGenerateDashboardTool(messages), true);
});

test('plot routing does not force without data', () => {
  const messages = [
    {
      role: 'user' as const,
      content: 'Qual grafico devo usar para comparar vendas?',
    },
  ];

  assert.equal(shouldForceGeneratePlotTool(messages), false);
  assert.equal(shouldForceGenerateDashboardTool(messages), false);
});
