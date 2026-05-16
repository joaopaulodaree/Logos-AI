import test from 'node:test';
import assert from 'node:assert/strict';

import { getAiProviderConfig, isAiApiKeyCompatible } from '../src/services/ai-provider.config.js';

test('OpenRouter accepts OpenRouter key prefix', () => {
  assert.equal(isAiApiKeyCompatible('openrouter', 'sk-or-v1-test'), true);
  assert.equal(isAiApiKeyCompatible('openrouter', 'gsk_wrong_provider'), false);
});

test('OpenRouter ignores incompatible user key when env key exists', () => {
  const config = getAiProviderConfig(
    {
      OPENROUTER_API_KEY: 'sk-or-v1-env-key',
      OPENROUTER_BASE_URL: 'https://openrouter.ai/api/v1',
      OPENROUTER_MODEL: 'qwen/qwen3.5-9b',
    } as NodeJS.ProcessEnv,
    'openrouter',
    { apiKey: 'gsk_wrong_provider' }
  );

  assert.equal(config.apiKey, 'sk-or-v1-env-key');
});
