import test from 'node:test';
import assert from 'node:assert/strict';

import { readFileSync } from 'node:fs';
import path from 'node:path';

import { validateTemplatePayload } from '../src/services/prompt-templates.service.js';

test('accepts valid payload', () => {
  const result = validateTemplatePayload({
    name: 'analisar-csv',
    title: 'Analisar CSV',
    content: 'Analise o arquivo {arquivo}.',
  });
  assert.equal(result.ok, true);
});

test('rejects payload missing name', () => {
  const result = validateTemplatePayload({ title: 'T', content: 'C' });
  assert.equal(result.ok, false);
  assert.ok(result.error?.includes('name'));
});

test('rejects payload missing title', () => {
  const result = validateTemplatePayload({ name: 'slug', content: 'C' });
  assert.equal(result.ok, false);
  assert.ok(result.error?.includes('title'));
});

test('rejects payload missing content', () => {
  const result = validateTemplatePayload({ name: 'slug', title: 'T' });
  assert.equal(result.ok, false);
  assert.ok(result.error?.includes('content'));
});

test('rejects name with spaces', () => {
  const result = validateTemplatePayload({ name: 'meu template', title: 'T', content: 'C' });
  assert.equal(result.ok, false);
  assert.ok(result.error?.includes('name'));
});

test('rejects name with uppercase letters', () => {
  const result = validateTemplatePayload({ name: 'AnalisarCSV', title: 'T', content: 'C' });
  assert.equal(result.ok, false);
  assert.ok(result.error?.includes('name'));
});

test('accepts name with hyphens and numbers', () => {
  const result = validateTemplatePayload({ name: 'analisar-csv-2', title: 'T', content: 'C' });
  assert.equal(result.ok, true);
});

test('rejects empty strings', () => {
  const result = validateTemplatePayload({ name: '', title: '', content: '' });
  assert.equal(result.ok, false);
});

test('default template seeding is idempotent per user and template name', () => {
  const source = readFileSync(path.resolve(process.cwd(), 'src/services/prompt-templates.service.ts'), 'utf8');
  assert.match(source, /INSERT[\s\S]+ON CONFLICT \(user_id, name\) DO NOTHING/);
});
