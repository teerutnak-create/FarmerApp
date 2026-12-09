import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const source = await readFile(new URL('../api/image.js', import.meta.url), 'utf8');
const moduleUrl = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const { default: handler } = await import(moduleUrl);

function createResponse() {
  return {
    headers: {},
    statusCode: 200,
    body: undefined,
    setHeader(name, value) {
      this.headers[name] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    send(body) {
      this.body = body;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    end() {
      return this;
    },
  };
}

test('image API reports missing Gemini credentials without provider contact', async () => {
  const previousKey = process.env.GEMINI_API_KEY;
  const previousFetch = globalThis.fetch;
  delete process.env.GEMINI_API_KEY;
  globalThis.fetch = async () => {
    throw new Error('Gemini should not be called without credentials');
  };

  try {
    const response = createResponse();
    await handler({ method: 'POST', body: { prompt: 'ทุ่งนา' } }, response);
    assert.equal(response.statusCode, 500);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey !== undefined) process.env.GEMINI_API_KEY = previousKey;
  }
});

test('image API stops on quota or billing responses', async () => {
  const previousKey = process.env.GEMINI_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.GEMINI_API_KEY = 'test-key';
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return { status: 429, ok: false, text: async () => 'quota exceeded' };
  };

  try {
    const response = createResponse();
    await handler({ method: 'POST', body: { prompt: 'ทุ่งนา' } }, response);
    assert.equal(response.statusCode, 429);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  }
});
