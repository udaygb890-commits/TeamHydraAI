import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GEMINI_MODEL_ID,
  DEFAULT_OPENAI_BASE_URL,
  DEFAULT_OPENAI_MODEL_ID,
  getProviderRuntimeConfig,
  resolveOptionalOpenAiBaseUrl,
  resolveProviderFromEnv,
} from './providerClient';

test('defaults to Gemini runtime provider without any OpenAI credentials or base URLs', () => {
  const resolved = resolveProviderFromEnv({
    GEMINI_API_KEY: 'test-gemini-key',
  });
  assert.equal(resolved.provider, 'gemini');
  assert.equal(resolved.model, DEFAULT_GEMINI_MODEL_ID);

  const runtimeConfig = getProviderRuntimeConfig({
    GEMINI_API_KEY: 'test-gemini-key',
  });
  const geminiEntry = runtimeConfig.availableProviders.find(
    (p) => p.id === 'gemini'
  );
  const openAiEntry = runtimeConfig.availableProviders.find(
    (p) => p.id === 'openai_compatible'
  );
  assert.equal(geminiEntry?.configured, true);
  assert.equal(openAiEntry?.configured, false);
});

test('supports switching to OpenAI-compatible provider via environment variables', () => {
  const resolvedDefaultModel = resolveProviderFromEnv({
    LLM_PROVIDER: 'openai_compatible',
    OPENAI_API_KEY: 'sk-test-optional',
  });
  assert.equal(resolvedDefaultModel.provider, 'openai_compatible');
  assert.equal(resolvedDefaultModel.model, DEFAULT_OPENAI_MODEL_ID);

  const resolvedAlias = resolveProviderFromEnv({
    LLM_PROVIDER: 'openai',
    OPENAI_MODEL: 'gpt-4.1-mini',
  });
  assert.equal(resolvedAlias.provider, 'openai_compatible');
  assert.equal(resolvedAlias.model, 'gpt-4.1-mini');
});

test('respects GEMINI_MODEL and LLM_MODEL overrides for Gemini', () => {
  assert.equal(
    resolveProviderFromEnv({
      LLM_PROVIDER: 'gemini',
      GEMINI_MODEL: 'gemini-4-hydrogen',
    }).model,
    'gemini-4-hydrogen'
  );
  assert.equal(
    resolveProviderFromEnv({
      LLM_MODEL: 'gemini-4-neon',
    }).model,
    'gemini-4-neon'
  );
});

test('resolveOptionalOpenAiBaseUrl defaults cleanly when unset and validates custom URLs', () => {
  assert.equal(resolveOptionalOpenAiBaseUrl({}), DEFAULT_OPENAI_BASE_URL);
  assert.equal(
    resolveOptionalOpenAiBaseUrl({ OPENAI_BASE_URL: '   ' }),
    DEFAULT_OPENAI_BASE_URL
  );
  assert.equal(
    resolveOptionalOpenAiBaseUrl({
      OPENAI_BASE_URL: 'https://custom.gateway.example/v1/',
    }),
    'https://custom.gateway.example/v1'
  );
  assert.throws(
    () => resolveOptionalOpenAiBaseUrl({ OPENAI_BASE_URL: 'not-a-url' }),
    /Invalid OPENAI_BASE_URL/
  );
});
