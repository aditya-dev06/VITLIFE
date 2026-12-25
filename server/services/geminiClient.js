/**
 * Modular Gemini REST Client for VIT Life Backend
 *
 * Enforces header-based authentication (`x-goog-api-key`), active model defaults
 * (no dead/timing-out `gemini-2.5-pro` or `gemini-flash-latest`), strict request
 * timeouts, fail-fast HTTP 400 errors, bounded retry on 429/5xx, and token usage logging.
 */

import { hasRealCredential } from '../pyqSyncUtils.js';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const SAFE_MODEL_NAME_REGEX = /^[a-zA-Z0-9._-]+$/;
const DEFAULT_TIMEOUT_MS = 15000;
const DEFAULT_RETRIES = 1;
const MAX_RETRIES = 5;
const DEFAULT_RETRY_DELAY_MS = 150;

/**
 * Default active Gemini model list (excludes deprecated/timing-out models).
 */
export const DEFAULT_GEMINI_MODELS = Object.freeze(['gemini-2.5-flash']);

function cleanApiKey(rawKey) {
  if (typeof rawKey !== 'string') return '';
  return rawKey.trim().replace(/^["']+|["']+$/g, '').trim();
}

function scrubSecret(message, secret) {
  const safeMsg = typeof message === 'string' ? message : String(message || 'Unknown error');
  if (!secret || secret.length < 6) return safeMsg;
  return safeMsg.split(secret).join('[REDACTED]');
}

function createGeminiError(message, { statusCode = 500, code = 'GEMINI_ERROR', model = null, details = null, cause } = {}) {
  const err = new Error(message);
  err.name = 'GeminiClientError';
  err.statusCode = statusCode;
  err.code = code;
  if (model) err.model = model;
  if (details !== null) err.details = details;
  if (cause !== undefined) err.cause = cause;
  return err;
}

function normalizeContents(contents) {
  if (typeof contents === 'string') {
    const trimmed = contents.trim();
    if (!trimmed) return null;
    return [{ parts: [{ text: trimmed }] }];
  }
  if (Array.isArray(contents) && contents.length > 0) {
    return contents;
  }
  return null;
}

function normalizeSystemInstruction(systemInstruction) {
  if (systemInstruction === undefined || systemInstruction === null) return undefined;
  if (typeof systemInstruction === 'string') {
    const trimmed = systemInstruction.trim();
    return trimmed ? { parts: [{ text: trimmed }] } : undefined;
  }
  if (typeof systemInstruction === 'object' && !Array.isArray(systemInstruction)) {
    return systemInstruction;
  }
  return undefined;
}

function normalizeModels(models) {
  if (!Array.isArray(models)) return [];
  const cleaned = [];
  for (const raw of models) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim().replace(/^models\//, '');
    if (trimmed && SAFE_MODEL_NAME_REGEX.test(trimmed) && !cleaned.includes(trimmed)) {
      cleaned.push(trimmed);
    }
  }
  return cleaned;
}

function extractCandidateText(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .filter((part) => part && typeof part.text === 'string' && !part.thought)
    .map((part) => part.text)
    .join('')
    .trim();
}

function logTokenUsage(logger, tag, model, usageMetadata) {
  if (!usageMetadata || typeof logger?.log !== 'function') return;
  const prompt = usageMetadata.promptTokenCount ?? 0;
  const out = usageMetadata.candidatesTokenCount ?? 0;
  const thoughts = usageMetadata.thoughtsTokenCount ?? 0;
  logger.log(`[TokenUsage][${tag}:${model}] prompt=${prompt} out=${out} thoughts=${thoughts}`);
}

function sleep(ms) {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function isTimeoutError(err) {
  return err?.name === 'TimeoutError' || err?.name === 'AbortError';
}

function isRetryableStatus(status) {
  return status === 429 || status >= 500;
}

/**
 * Resolves the first real (non-empty, non-placeholder) Gemini API key from env.
 *
 * @param {NodeJS.ProcessEnv | Record<string, string | undefined>} [env=process.env]
 * @returns {string}
 */
export function getGeminiApiKey(env = process.env) {
  if (!env || typeof env !== 'object') return '';
  const candidates = [
    env.VITCHAT_API_KEY,
    env.Gemini_API_Key,
    env.GEMINI_API_KEY,
    env.GOOGLE_AI_KEY,
    env.VITE_GEMINI_API_KEY
  ];
  for (const raw of candidates) {
    const cleaned = cleanApiKey(raw);
    if (hasRealCredential(cleaned)) {
      return cleaned;
    }
  }
  return '';
}

/**
 * Calls the Gemini REST `generateContent` endpoint with header-based API key auth,
 * fail-fast HTTP 400 handling, bounded retry on 429/5xx, timeout enforcement, and
 * structured token usage logging.
 *
 * @param {object} options
 * @param {string} options.apiKey
 * @param {string | Array<object>} options.contents
 * @param {string | object} [options.systemInstruction]
 * @param {object} [options.generationConfig]
 * @param {Array<object>} [options.safetySettings]
 * @param {ReadonlyArray<string>} [options.models=DEFAULT_GEMINI_MODELS]
 * @param {number} [options.timeoutMs=15000]
 * @param {number} [options.retries=1]
 * @param {number} [options.retryDelayMs=150]
 * @param {string} [options.tag='Gemini']
 * @param {typeof fetch} [options.fetchImpl=fetch]
 * @param {{ log?: Function }} [options.logger=console]
 * @returns {Promise<{ text: string, model: string, usageMetadata: object | null }>}
 */
export async function generateGeminiText({
  apiKey,
  contents,
  systemInstruction,
  generationConfig,
  safetySettings,
  models = DEFAULT_GEMINI_MODELS,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  retries = DEFAULT_RETRIES,
  retryDelayMs = DEFAULT_RETRY_DELAY_MS,
  tag = 'Gemini',
  fetchImpl = fetch,
  logger = console
} = {}) {
  const cleanedKey = cleanApiKey(apiKey);
  if (!hasRealCredential(cleanedKey)) {
    throw createGeminiError('Missing or invalid Gemini API key.', {
      statusCode: 400,
      code: 'MISSING_GEMINI_API_KEY'
    });
  }

  const normalizedContents = normalizeContents(contents);
  if (!normalizedContents) {
    throw createGeminiError('Gemini request requires non-empty contents.', {
      statusCode: 400,
      code: 'INVALID_GEMINI_CONTENTS'
    });
  }

  const safeModels = normalizeModels(models);
  if (safeModels.length === 0) {
    throw createGeminiError('Gemini request requires at least one valid model name.', {
      statusCode: 400,
      code: 'INVALID_GEMINI_MODELS'
    });
  }

  if (typeof fetchImpl !== 'function') {
    throw createGeminiError('Invalid fetch implementation provided to Gemini client.', {
      statusCode: 500,
      code: 'INVALID_FETCH_IMPL'
    });
  }

  const safeTimeoutMs = Math.max(100, Number(timeoutMs) || DEFAULT_TIMEOUT_MS);
  const safeRetries = Math.max(
    0,
    Math.min(MAX_RETRIES, Number.isFinite(retries) ? Math.floor(retries) : DEFAULT_RETRIES)
  );
  const safeRetryDelayMs = Math.max(0, Number.isFinite(retryDelayMs) ? retryDelayMs : DEFAULT_RETRY_DELAY_MS);
  const safeTag = typeof tag === 'string' && tag.trim() ? tag.trim().slice(0, 48) : 'Gemini';

  const bodyPayload = {
    contents: normalizedContents
  };
  const normalizedSystem = normalizeSystemInstruction(systemInstruction);
  if (normalizedSystem) {
    bodyPayload.systemInstruction = normalizedSystem;
  }
  if (generationConfig && typeof generationConfig === 'object' && !Array.isArray(generationConfig)) {
    bodyPayload.generationConfig = generationConfig;
  }
  if (Array.isArray(safetySettings) && safetySettings.length > 0) {
    bodyPayload.safetySettings = safetySettings;
  }
  const serializedBody = JSON.stringify(bodyPayload);

  let lastError = null;

  for (const model of safeModels) {
    const endpoint = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;

    for (let attempt = 0; attempt <= safeRetries; attempt++) {
      let response;
      try {
        response = await fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': cleanedKey
          },
          body: serializedBody,
          signal: AbortSignal.timeout(safeTimeoutMs)
        });
      } catch (networkErr) {
        const timedOut = isTimeoutError(networkErr);
        lastError = createGeminiError(
          scrubSecret(
            timedOut
              ? `Gemini request timed out after ${safeTimeoutMs}ms for model ${model}.`
              : `Gemini network error for model ${model}: ${networkErr?.message || 'request failed'}`,
            cleanedKey
          ),
          {
            statusCode: timedOut ? 504 : 502,
            code: timedOut ? 'GEMINI_TIMEOUT' : 'GEMINI_NETWORK_ERROR',
            model,
            cause: networkErr
          }
        );
        // Do not retry timed-out requests to avoid exceeding serverless budgets
        break;
      }

      let data = null;
      try {
        data = await response.json();
      } catch (parseErr) {
        if (!response.ok && isRetryableStatus(response.status) && attempt < safeRetries) {
          await sleep(safeRetryDelayMs * Math.pow(2, attempt));
          continue;
        }
        lastError = createGeminiError(
          `Gemini returned invalid JSON (HTTP ${response.status}) for model ${model}.`,
          {
            statusCode: response.ok ? 502 : response.status,
            code: 'GEMINI_INVALID_JSON',
            model,
            cause: parseErr
          }
        );
        if (response.status === 400 || response.status === 401 || response.status === 403) {
          throw lastError;
        }
        break;
      }

      const usageMetadata = data?.usageMetadata || null;
      logTokenUsage(logger, safeTag, model, usageMetadata);

      if (!response.ok) {
        const rawUpstreamMsg = data?.error?.message || `Gemini HTTP ${response.status} error`;
        const upstreamMsg = scrubSecret(rawUpstreamMsg, cleanedKey);
        const structuredErr = createGeminiError(upstreamMsg, {
          statusCode: response.status,
          code: response.status === 400 ? 'GEMINI_BAD_REQUEST' : `GEMINI_HTTP_${response.status}`,
          model,
          details: data?.error || null
        });

        // Fail fast on HTTP 400 / 401 / 403 (never retry or mask client/auth errors)
        if (response.status === 400 || response.status === 401 || response.status === 403) {
          throw structuredErr;
        }

        lastError = structuredErr;

        if (isRetryableStatus(response.status) && attempt < safeRetries) {
          await sleep(safeRetryDelayMs * Math.pow(2, attempt));
          continue;
        }
        break;
      }

      const text = extractCandidateText(data);
      if (text) {
        return {
          text,
          model,
          usageMetadata
        };
      }

      const finishReason = data?.candidates?.[0]?.finishReason || data?.promptFeedback?.blockReason || '';
      const upstreamError = data?.error?.message ? scrubSecret(data.error.message, cleanedKey) : '';
      lastError = createGeminiError(
        upstreamError ||
          `Gemini returned empty text for model ${model}${finishReason ? ` (reason: ${finishReason})` : ''}.`,
        {
          statusCode: 502,
          code: 'GEMINI_EMPTY_RESPONSE',
          model,
          details: data?.error || data?.promptFeedback || null
        }
      );
      break;
    }
  }

  throw lastError || createGeminiError('Gemini text generation failed.', { statusCode: 502 });
}
