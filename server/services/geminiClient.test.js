import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_GEMINI_MODELS,
  getGeminiApiKey,
  generateGeminiText
} from './geminiClient.js';

function createMockLogger() {
  const logs = [];
  return {
    logs,
    log: (...args) => logs.push(args.join(' '))
  };
}

function mockJsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return body;
    }
  };
}

test('DEFAULT_GEMINI_MODELS is frozen and contains only active gemini-2.5-flash', () => {
  assert.equal(Object.isFrozen(DEFAULT_GEMINI_MODELS), true);
  assert.deepEqual(DEFAULT_GEMINI_MODELS, ['gemini-2.5-flash']);
  assert.equal(DEFAULT_GEMINI_MODELS.includes('gemini-2.5-pro'), false);
  assert.equal(DEFAULT_GEMINI_MODELS.includes('gemini-flash-latest'), false);
});

test('getGeminiApiKey enforces precedence, strips quotes, and ignores placeholders', () => {
  assert.equal(getGeminiApiKey({}), '');
  assert.equal(getGeminiApiKey(null), '');
  assert.equal(
    getGeminiApiKey({
      VITCHAT_API_KEY: '[SENSITIVE]',
      Gemini_API_Key: 'your_gemini_key',
      GEMINI_API_KEY: '  "AIzaSyValidKey123"  ',
      GOOGLE_AI_KEY: 'AIzaSyFallback'
    }),
    'AIzaSyValidKey123'
  );
  assert.equal(
    getGeminiApiKey({
      VITCHAT_API_KEY: "'AIzaSyVitChatKey'",
      GEMINI_API_KEY: 'AIzaSyOther'
    }),
    'AIzaSyVitChatKey'
  );
  assert.equal(
    getGeminiApiKey({
      GOOGLE_AI_KEY: 'AIzaSyGoogleKey'
    }),
    'AIzaSyGoogleKey'
  );
  assert.equal(
    getGeminiApiKey({
      VITE_GEMINI_API_KEY: 'AIzaSyViteKey'
    }),
    'AIzaSyViteKey'
  );
});

test('generateGeminiText validates inputs before invoking fetch', async () => {
  let fetchCalled = false;
  const spyFetch = async () => {
    fetchCalled = true;
    throw new Error('Should not be called');
  };

  await assert.rejects(
    () => generateGeminiText({ apiKey: '', contents: 'hi', fetchImpl: spyFetch }),
    (err) => err.statusCode === 400 && err.code === 'MISSING_GEMINI_API_KEY'
  );

  await assert.rejects(
    () => generateGeminiText({ apiKey: '[SENSITIVE]', contents: 'hi', fetchImpl: spyFetch }),
    (err) => err.statusCode === 400 && err.code === 'MISSING_GEMINI_API_KEY'
  );

  await assert.rejects(
    () => generateGeminiText({ apiKey: 'AIzaSyRealKey123', contents: '   ', fetchImpl: spyFetch }),
    (err) => err.statusCode === 400 && err.code === 'INVALID_GEMINI_CONTENTS'
  );

  await assert.rejects(
    () =>
      generateGeminiText({
        apiKey: 'AIzaSyRealKey123',
        contents: 'hi',
        models: ['../malicious/path', 'bad model'],
        fetchImpl: spyFetch
      }),
    (err) => err.statusCode === 400 && err.code === 'INVALID_GEMINI_MODELS'
  );

  assert.equal(fetchCalled, false);
});

test('generateGeminiText sends key strictly via x-goog-api-key header, logs usage, and filters thought parts', async () => {
  const logger = createMockLogger();
  let capturedUrl = '';
  let capturedInit = null;

  const mockFetch = async (url, init) => {
    capturedUrl = url;
    capturedInit = init;
    return mockJsonResponse(200, {
      candidates: [
        {
          content: {
            parts: [
              { thought: true, text: 'internal reasoning' },
              { text: 'Hello ' },
              { text: 'VIT Bhopal!' }
            ]
          }
        }
      ],
      usageMetadata: {
        promptTokenCount: 42,
        candidatesTokenCount: 18,
        thoughtsTokenCount: 7
      }
    });
  };

  const result = await generateGeminiText({
    apiKey: '  "AIzaSySecretHeaderOnly"  ',
    contents: 'Say hello',
    systemInstruction: 'Be concise.',
    generationConfig: { maxOutputTokens: 64, temperature: 0.3 },
    models: ['models/gemini-2.5-flash'],
    tag: 'ChatAI',
    fetchImpl: mockFetch,
    logger
  });

  assert.equal(
    capturedUrl,
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent'
  );
  assert.equal(capturedUrl.includes('key='), false);
  assert.equal(capturedUrl.includes('AIzaSySecretHeaderOnly'), false);
  assert.equal(capturedInit.method, 'POST');
  assert.equal(capturedInit.headers['x-goog-api-key'], 'AIzaSySecretHeaderOnly');
  assert.equal(capturedInit.headers['Content-Type'], 'application/json');
  assert.ok(capturedInit.signal instanceof AbortSignal);

  const sentBody = JSON.parse(capturedInit.body);
  assert.deepEqual(sentBody.contents, [{ parts: [{ text: 'Say hello' }] }]);
  assert.deepEqual(sentBody.systemInstruction, { parts: [{ text: 'Be concise.' }] });
  assert.deepEqual(sentBody.generationConfig, { maxOutputTokens: 64, temperature: 0.3 });

  assert.deepEqual(result, {
    text: 'Hello VIT Bhopal!',
    model: 'gemini-2.5-flash',
    usageMetadata: {
      promptTokenCount: 42,
      candidatesTokenCount: 18,
      thoughtsTokenCount: 7
    }
  });

  assert.equal(logger.logs.length, 1);
  assert.equal(logger.logs[0], '[TokenUsage][ChatAI:gemini-2.5-flash] prompt=42 out=18 thoughts=7');
});

test('generateGeminiText accepts structured contents/systemInstruction and omits usage log when missing', async () => {
  const logger = createMockLogger();
  let sentBody = null;

  const res = await generateGeminiText({
    apiKey: 'AIzaSyStructuredKey',
    contents: [{ role: 'user', parts: [{ text: 'Structured prompt' }] }],
    systemInstruction: { parts: [{ text: 'Structured system' }] },
    safetySettings: [{ category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_NONE' }],
    fetchImpl: async (_url, init) => {
      sentBody = JSON.parse(init.body);
      return mockJsonResponse(200, {
        candidates: [{ content: { parts: [{ text: 'OK' }] } }]
      });
    },
    logger
  });

  assert.equal(sentBody.contents[0].role, 'user');
  assert.equal(sentBody.systemInstruction.parts[0].text, 'Structured system');
  assert.equal(sentBody.safetySettings.length, 1);
  assert.equal(res.text, 'OK');
  assert.equal(res.usageMetadata, null);
  assert.equal(logger.logs.length, 0);
});

test('generateGeminiText fails fast on HTTP 400 without retry or model fallback', async () => {
  let callCount = 0;
  const mockFetch = async () => {
    callCount += 1;
    return mockJsonResponse(400, {
      error: { message: 'Invalid argument: bad schema' }
    });
  };

  await assert.rejects(
    () =>
      generateGeminiText({
        apiKey: 'AIzaSyBadReqKey',
        contents: 'Hello',
        models: ['gemini-2.5-flash', 'gemini-2.0-flash'],
        retries: 3,
        retryDelayMs: 0,
        fetchImpl: mockFetch,
        logger: createMockLogger()
      }),
    (err) =>
      err.statusCode === 400 &&
      err.code === 'GEMINI_BAD_REQUEST' &&
      err.model === 'gemini-2.5-flash' &&
      err.message.includes('Invalid argument')
  );

  assert.equal(callCount, 1);
});

test('generateGeminiText fails fast on HTTP 401/403 and scrubs secret key from error message', async () => {
  const secret = 'AIzaSyUltraSecretKey999';
  let callCount = 0;
  const mockFetch = async () => {
    callCount += 1;
    return mockJsonResponse(403, {
      error: { message: `API key ${secret} denied` }
    });
  };

  await assert.rejects(
    () =>
      generateGeminiText({
        apiKey: secret,
        contents: 'Hello',
        retries: 2,
        retryDelayMs: 0,
        fetchImpl: mockFetch,
        logger: createMockLogger()
      }),
    (err) =>
      err.statusCode === 403 &&
      err.message.includes('[REDACTED]') &&
      !err.message.includes(secret)
  );

  assert.equal(callCount, 1);
});

test('generateGeminiText retries on HTTP 429 and recovers on subsequent attempt', async () => {
  let callCount = 0;
  const mockFetch = async () => {
    callCount += 1;
    if (callCount === 1) {
      return mockJsonResponse(429, { error: { message: 'Rate limit exceeded' } });
    }
    return mockJsonResponse(200, {
      candidates: [{ content: { parts: [{ text: 'Recovered after 429' }] } }],
      usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 }
    });
  };

  const logger = createMockLogger();
  const res = await generateGeminiText({
    apiKey: 'AIzaSyRetry429Key',
    contents: 'Retry me',
    retries: 1,
    retryDelayMs: 5,
    tag: 'DrawerAI',
    fetchImpl: mockFetch,
    logger
  });

  assert.equal(callCount, 2);
  assert.equal(res.text, 'Recovered after 429');
  assert.equal(logger.logs[0], '[TokenUsage][DrawerAI:gemini-2.5-flash] prompt=10 out=5 thoughts=0');
});

test('generateGeminiText retries on HTTP >= 500 and throws structured error if retries exhausted', async () => {
  let callCount = 0;
  const mockFetch = async () => {
    callCount += 1;
    return mockJsonResponse(503, { error: { message: 'Service temporarily unavailable' } });
  };

  await assert.rejects(
    () =>
      generateGeminiText({
        apiKey: 'AIzaSyRetry503Key',
        contents: 'Hello',
        retries: 2,
        retryDelayMs: 1,
        fetchImpl: mockFetch,
        logger: createMockLogger()
      }),
    (err) => err.statusCode === 503 && err.code === 'GEMINI_HTTP_503'
  );

  assert.equal(callCount, 3);
});

test('generateGeminiText falls back to next model when first model returns empty text or 404', async () => {
  const seenModels = [];
  const mockFetch = async (url) => {
    seenModels.push(url);
    if (url.includes('model-a')) {
      return mockJsonResponse(200, {
        candidates: [{ finishReason: 'SAFETY', content: { parts: [] } }]
      });
    }
    return mockJsonResponse(200, {
      candidates: [{ content: { parts: [{ text: 'Fallback worked' }] } }]
    });
  };

  const res = await generateGeminiText({
    apiKey: 'AIzaSyFallbackKey',
    contents: 'Hello',
    models: ['model-a', 'model-b'],
    retryDelayMs: 0,
    fetchImpl: mockFetch,
    logger: createMockLogger()
  });

  assert.equal(seenModels.length, 2);
  assert.equal(res.model, 'model-b');
  assert.equal(res.text, 'Fallback worked');
});

test('generateGeminiText maps TimeoutError to 504 without retrying', async () => {
  let callCount = 0;
  const mockFetch = async () => {
    callCount += 1;
    const err = new Error('Timed out');
    err.name = 'TimeoutError';
    throw err;
  };

  await assert.rejects(
    () =>
      generateGeminiText({
        apiKey: 'AIzaSyTimeoutKey',
        contents: 'Slow prompt',
        timeoutMs: 100,
        retries: 2,
        retryDelayMs: 0,
        fetchImpl: mockFetch,
        logger: createMockLogger()
      }),
    (err) => err.statusCode === 504 && err.code === 'GEMINI_TIMEOUT'
  );

  assert.equal(callCount, 1);
});

test('generateGeminiText handles network errors and malformed JSON responses cleanly', async () => {
  await assert.rejects(
    () =>
      generateGeminiText({
        apiKey: 'AIzaSyNetErrKey',
        contents: 'Hello',
        retries: 0,
        fetchImpl: async () => {
          throw new TypeError('connection reset');
        },
        logger: createMockLogger()
      }),
    (err) => err.statusCode === 502 && err.code === 'GEMINI_NETWORK_ERROR'
  );

  await assert.rejects(
    () =>
      generateGeminiText({
        apiKey: 'AIzaSyBadJsonKey',
        contents: 'Hello',
        retries: 0,
        fetchImpl: async () => ({
          ok: true,
          status: 200,
          async json() {
            throw new SyntaxError('Unexpected end of JSON input');
          }
        }),
        logger: createMockLogger()
      }),
    (err) => err.statusCode === 502 && err.code === 'GEMINI_INVALID_JSON'
  );
});
