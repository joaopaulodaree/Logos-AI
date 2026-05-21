import test from 'node:test';
import assert from 'node:assert/strict';

import { extractVariables } from '../src/services/prompt-templates.service.js';

test('extracts single variable from content', () => {
  const vars = extractVariables('Analise o arquivo {arquivo} e me mostre os dados.');
  assert.deepEqual(vars, ['arquivo']);
});

test('extracts multiple variables from content', () => {
  const vars = extractVariables('Analise {arquivo} nas colunas {colunas} com filtro {filtro}.');
  assert.deepEqual(vars, ['arquivo', 'colunas', 'filtro']);
});

test('returns empty array when content has no variables', () => {
  const vars = extractVariables('Resuma o documento em pontos principais.');
  assert.deepEqual(vars, []);
});

test('deduplicates repeated variables', () => {
  const vars = extractVariables('Compare {arquivo} com {arquivo} usando {metodo}.');
  assert.deepEqual(vars, ['arquivo', 'metodo']);
});

test('ignores empty braces', () => {
  const vars = extractVariables('Texto com {} chaves vazias.');
  assert.deepEqual(vars, []);
});

test('ignores variables with spaces inside braces', () => {
  const vars = extractVariables('Texto com { nome completo } e {valido}.');
  assert.deepEqual(vars, ['valido']);
});

test('handles multiline content', () => {
  const vars = extractVariables('Traduza para {idioma}:\n\n{texto}');
  assert.deepEqual(vars, ['idioma', 'texto']);
});
