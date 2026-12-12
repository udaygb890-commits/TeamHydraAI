import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { AgentId, ProviderRuntimeConfig } from '../../shared/types';

export interface ModelCallTelemetry {
  runId: string;
  candidateId?: string;
  fileName?: string;
  agentId?: AgentId;
  onEvent: (event: {
    status: 'started' | 'succeeded' | 'failed';
    provider: string;
    model: string;
    latencyMs?: number;
    attempt: number;
    message: string;
    details?: Record<string, unknown>;
  }) => void;
}

export interface ActiveProviderSelection {
  provider: 'gemini' | 'openai_compatible';
  model: string;
}

export const DEFAULT_GEMINI_MODEL_ID = 'gemini-3.5-flash-lite';
export const DEFAULT_OPENAI_MODEL_ID = 'gpt-4o-mini';
export const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1';

export function resolveProviderFromEnv(
  env: Record<string, string | undefined> = process.env
): ActiveProviderSelection {
  const rawProvider = (env.LLM_PROVIDER || 'gemini').trim().toLowerCase();
  const isOpenAi =
    rawProvider === 'openai_compatible' ||
    rawProvider === 'openai' ||
    rawProvider === 'openai-compatible';

  if (isOpenAi) {
    const model =
      env.OPENAI_MODEL?.trim() ||
      env.LLM_MODEL?.trim() ||
      DEFAULT_OPENAI_MODEL_ID;
    return { provider: 'openai_compatible', model };
  }

  const model =
    env.GEMINI_MODEL?.trim() ||
    env.LLM_MODEL?.trim() ||
    DEFAULT_GEMINI_MODEL_ID;
  return { provider: 'gemini', model };
}

export function resolveOptionalOpenAiBaseUrl(
  env: Record<string, string | undefined> = process.env
): string {
  const raw = env.OPENAI_BASE_URL?.trim();
  if (!raw) {
    return DEFAULT_OPENAI_BASE_URL;
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(
      'Invalid OPENAI_BASE_URL configured on the server. Expected a valid http(s) URL.'
    );
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(
      'Invalid OPENAI_BASE_URL protocol. Only http: and https: URLs are supported.'
    );
  }
  return parsed.toString().replace(/\/+$/, '');
}

let currentSelection: ActiveProviderSelection = resolveProviderFromEnv(process.env);

export function getProviderRuntimeConfig(
  env: Record<string, string | undefined> = process.env
): ProviderRuntimeConfig {
  const geminiConfigured = Boolean(
    env.GEMINI_API_KEY?.trim() &&
      env.GEMINI_API_KEY.trim() !== 'MY_GEMINI_API_KEY'
  );
  const openAiConfigured = Boolean(env.OPENAI_API_KEY?.trim());
  const defaultOpenAiModel =
    env.OPENAI_MODEL?.trim() || DEFAULT_OPENAI_MODEL_ID;

  return {
    provider: currentSelection.provider,
    model: currentSelection.model,
    availableProviders: [
      {
        id: 'gemini',
        label: 'Google Gemini (Default · Server Env)',
        configured: geminiConfigured,
        defaultModel: env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL_ID,
        suggestedModels: [
          'gemini-3.5-flash-lite',
          'gemini-4-hydrogen',
          'gemini-4-neon',
        ],
      },
      {
        id: 'openai_compatible',
        label: 'OpenAI-Compatible (Optional · Server Env)',
        configured: openAiConfigured,
        defaultModel: defaultOpenAiModel,
        suggestedModels: [defaultOpenAiModel, 'gpt-4.1-mini', 'gpt-4o'],
      },
    ],
  };
}

export function setProviderSelection(
  provider: 'gemini' | 'openai_compatible',
  model: string
): ProviderRuntimeConfig {
  const trimmedModel = model.trim();
  if (!trimmedModel) {
    throw new Error('Model identifier cannot be empty.');
  }
  if (!/^[a-zA-Z0-9._:/-]{2,80}$/.test(trimmedModel)) {
    throw new Error(
      'Invalid model identifier format. Use alphanumeric characters, dots, hyphens, colons, or slashes.'
    );
  }
  currentSelection = {
    provider,
    model: trimmedModel,
  };
  return getProviderRuntimeConfig();
}

export function resetProviderSelectionFromEnv(
  env: Record<string, string | undefined> = process.env
): ActiveProviderSelection {
  currentSelection = resolveProviderFromEnv(env);
  return currentSelection;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    const match = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (match && match[1]) {
      return match[1].trim();
    }
  }
  return trimmed;
}

function formatProviderError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as {
      error?: { code?: number; status?: string; message?: string };
    };
    if (parsed?.error?.message) {
      const code = parsed.error.code ? `${parsed.error.code} ` : '';
      const status = parsed.error.status ? `${parsed.error.status}: ` : '';
      const firstSentence = parsed.error.message.split('\n')[0];
      return `Provider error (${code}${status}${firstSentence})`.slice(0, 280);
    }
  } catch {
    // Not raw JSON
  }
  return raw.slice(0, 280);
}

function isRetryableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  if (
    msg.includes('API_KEY_INVALID') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('not configured') ||
    msg.includes('GenerateRequestsPerDay') ||
    msg.includes('401') ||
    msg.includes('403') ||
    msg.includes('404')
  ) {
    return false;
  }
  return true;
}

async function callUnderlyingModel(
  systemInstruction: string,
  userPrompt: string,
  selection: ActiveProviderSelection
): Promise<{ text: string; usage?: Record<string, unknown> }> {
  if (selection.provider === 'gemini') {
    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: selection.model,
      contents: userPrompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
      },
    });
    const text = response.text;
    if (!text) {
      throw new Error('Gemini returned an empty response.');
    }
    return {
      text,
      usage: response.usageMetadata
        ? {
            promptTokens: response.usageMetadata.promptTokenCount,
            candidatesTokens: response.usageMetadata.candidatesTokenCount,
            totalTokens: response.usageMetadata.totalTokenCount,
          }
        : undefined,
    };
  }

  // Optional OpenAI-compatible server-side provider (only evaluated if explicitly selected)
  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  if (!openAiKey) {
    throw new Error(
      'OPENAI_API_KEY is optional and not configured on the server. Switch to Google Gemini or set OPENAI_API_KEY in server environment.'
    );
  }
  const baseUrl = resolveOptionalOpenAiBaseUrl(process.env);

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${openAiKey}`,
    },
    body: JSON.stringify({
      model: selection.model,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const bodyText = await res.text().catch(() => '');
    throw new Error(
      `Provider request failed (${res.status}): ${bodyText.slice(0, 300)}`
    );
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: Record<string, unknown>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('OpenAI-compatible provider returned empty content.');
  }
  return { text: content, usage: data.usage };
}

/**
 * Executes a genuine server-side model call with Zod structured output validation
 * and bounded retries (max 3 attempts total). Never fabricates fallback responses.
 */
export async function invokeStructuredModel<T>(options: {
  systemInstruction: string;
  userPrompt: string;
  schema: z.ZodType<T>;
  taskLabel: string;
  telemetry: ModelCallTelemetry;
  maxAttempts?: number;
}): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 3;
  const selection = { ...currentSelection };
  let lastError: unknown;
  let retryFeedback = '';

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const startedAt = Date.now();
    options.telemetry.onEvent({
      status: 'started',
      provider: selection.provider,
      model: selection.model,
      attempt,
      message: `${options.taskLabel} via ${selection.model} (attempt ${attempt}/${maxAttempts})`,
    });

    try {
      const promptWithFeedback = retryFeedback
        ? `${options.userPrompt}\n\n[PREVIOUS ATTEMPT VALIDATION ERROR - FIX JSON SCHEMA COMPLIANCE]:\n${retryFeedback}`
        : options.userPrompt;

      const { text, usage } = await callUnderlyingModel(
        options.systemInstruction,
        promptWithFeedback,
        selection
      );

      const jsonText = extractJsonText(text);
      const parsedJson = JSON.parse(jsonText);
      const validated = options.schema.parse(parsedJson);
      const latencyMs = Date.now() - startedAt;

      options.telemetry.onEvent({
        status: 'succeeded',
        provider: selection.provider,
        model: selection.model,
        latencyMs,
        attempt,
        message: `${options.taskLabel} completed in ${latencyMs}ms`,
        details: usage,
      });

      return validated;
    } catch (err) {
      const cleanMessage = formatProviderError(err);
      lastError = new Error(cleanMessage);
      const latencyMs = Date.now() - startedAt;

      options.telemetry.onEvent({
        status: 'failed',
        provider: selection.provider,
        model: selection.model,
        latencyMs,
        attempt,
        message: `${options.taskLabel} failed (attempt ${attempt}/${maxAttempts}): ${cleanMessage}`,
      });

      if (!isRetryableError(err) || attempt === maxAttempts) {
        break;
      }

      retryFeedback = cleanMessage;
      // Exponential backoff (400ms, 1200ms)
      await new Promise((r) => setTimeout(r, 400 * Math.pow(3, attempt - 1)));
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(String(lastError || 'Model invocation failed'));
}
