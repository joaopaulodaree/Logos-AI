import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildPromptTemplateCommandContext,
  prependPromptTemplateCommandContext,
} from '../src/services/prompt-template-command-context.service.js';

const templates = [
  {
    name: 'analisar-csv',
    title: 'Analisar CSV',
    content: 'Analise o arquivo {arquivo} e destaque padrões.',
  },
  {
    name: 'resumir-pdf',
    title: 'Resumir PDF',
    content: 'Resuma {documento} em tópicos.',
  },
];

test('builds command context for slash template commands in user messages', () => {
  const context = buildPromptTemplateCommandContext(
    [{ role: 'user', content: '/resumir-pdf' }],
    templates
  );

  assert.ok(context);
  assert.match(context, /\/resumir-pdf/);
  assert.match(context, /Resumir PDF/);
  assert.match(context, /Resuma \{documento\} em tópicos\./);
  assert.doesNotMatch(context, /\/analisar-csv/);
});

test('keeps user message unchanged and prepends system command context', () => {
  const messages = prependPromptTemplateCommandContext(
    [{ role: 'user', content: 'Use /analisar-csv neste arquivo.' }],
    templates
  );

  assert.equal(messages.length, 2);
  assert.equal(messages[0].role, 'system');
  assert.match(messages[0].content, /\/analisar-csv/);
  assert.equal(messages[1].role, 'user');
  assert.equal(messages[1].content, 'Use /analisar-csv neste arquivo.');
});

test('does not add context when no known command is present', () => {
  const messages = prependPromptTemplateCommandContext(
    [{ role: 'user', content: 'Olá, tudo bem?' }],
    templates
  );

  assert.deepEqual(messages, [{ role: 'user', content: 'Olá, tudo bem?' }]);
});
