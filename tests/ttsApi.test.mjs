import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createVerify, generateKeyPairSync } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const source = await readFile(new URL('../api/tts.js', import.meta.url), 'utf8');
const moduleUrl = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const { default: handler } = await import(moduleUrl);
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

function createResponse() {
  return {
    headers: {},
    statusCode: 200,
    body: undefined,
    listeners: {},
    setHeader(name, value) {
      this.headers[name] = value;
      return this;
    },
    on(name, listener) {
      this.listeners[name] = listener;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    send(body) {
      this.body = body;
      return this;
    },
    end() {
      return this;
    },
  };
}

function createCredentials(email) {
  return JSON.stringify({
    type: 'service_account',
    project_id: 'farmerapp-test',
    private_key: privateKey,
    client_email: email,
    token_uri: 'https://oauth2.googleapis.com/token',
  });
}

function verifyAssertion(assertion) {
  const [header, payload, signature] = assertion.split('.');
  const verifier = createVerify('RSA-SHA256');
  verifier.update(`${header}.${payload}`);
  assert.equal(verifier.verify(publicKey, Buffer.from(signature, 'base64url')), true);
  return {
    header: JSON.parse(Buffer.from(header, 'base64url').toString('utf8')),
    payload: JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')),
  };
}

test('returns MP3 for the exact text using a signed Google service-account token', async () => {
  const previousCredentials = process.env.GOOGLE_TTS_SERVICE_ACCOUNT_JSON;
  const previousFetch = globalThis.fetch;
  const email = 'speech-test@farmerapp-test.iam.gserviceaccount.com';
  const spokenText = 'ข้อความบนหน้าจอ 12.5% ต้องอ่านตรงกัน';
  process.env.GOOGLE_TTS_SERVICE_ACCOUNT_JSON = createCredentials(email);

  let tokenRequest;
  let speechRequest;
  globalThis.fetch = async (url, options) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      tokenRequest = { url, options };
      return {
        ok: true,
        json: async () => ({ access_token: 'test-access-token', expires_in: 3600 }),
      };
    }

    speechRequest = { url, options };
    return {
      ok: true,
      json: async () => ({
        audioContent: Buffer.from([73, 68, 51]).toString('base64'),
      }),
    };
  };

  try {
    const response = createResponse();
    await handler({ method: 'POST', body: { text: spokenText } }, response);

    assert.equal(response.statusCode, 200);
    assert.equal(response.headers['Content-Type'], 'audio/mpeg');
    assert.deepEqual(response.body, Buffer.from([73, 68, 51]));
    assert.equal(tokenRequest.url, 'https://oauth2.googleapis.com/token');

    const tokenBody = new URLSearchParams(tokenRequest.options.body);
    assert.equal(
      tokenBody.get('grant_type'),
      'urn:ietf:params:oauth:grant-type:jwt-bearer'
    );
    const assertion = verifyAssertion(tokenBody.get('assertion'));
    assert.equal(assertion.header.alg, 'RS256');
    assert.equal(assertion.payload.iss, email);
    assert.equal(
      assertion.payload.scope,
      'https://www.googleapis.com/auth/cloud-platform'
    );

    assert.equal(
      speechRequest.url,
      'https://texttospeech.googleapis.com/v1/text:synthesize'
    );
    assert.equal(speechRequest.options.headers.Authorization, 'Bearer test-access-token');
    const body = JSON.parse(speechRequest.options.body);
    assert.equal(body.input.text, spokenText);
    assert.equal(body.voice.languageCode, 'th-TH');
    assert.equal(body.voice.name, 'th-TH-Neural2-C');
    assert.equal(body.audioConfig.audioEncoding, 'MP3');
  } finally {
    globalThis.fetch = previousFetch;
    if (previousCredentials === undefined) {
      delete process.env.GOOGLE_TTS_SERVICE_ACCOUNT_JSON;
    } else {
      process.env.GOOGLE_TTS_SERVICE_ACCOUNT_JSON = previousCredentials;
    }
  }
});

test('splits long Thai text below the Google request byte limit and preserves its wording', async () => {
  const previousCredentials = process.env.GOOGLE_TTS_SERVICE_ACCOUNT_JSON;
  const previousFetch = globalThis.fetch;
  process.env.GOOGLE_TTS_SERVICE_ACCOUNT_JSON = createCredentials(
    'long-text-test@farmerapp-test.iam.gserviceaccount.com'
  );
  const spokenText = 'ก'.repeat(1800);
  const receivedChunks = [];
  let audioNumber = 0;

  globalThis.fetch = async (url, options) => {
    if (url === 'https://oauth2.googleapis.com/token') {
      return {
        ok: true,
        json: async () => ({ access_token: 'long-text-token', expires_in: 3600 }),
      };
    }

    const body = JSON.parse(options.body);
    receivedChunks.push(body.input.text);
    audioNumber += 1;
    const currentAudioNumber = audioNumber;
    return {
      ok: true,
      json: async () => ({
        audioContent: Buffer.from(`audio-${currentAudioNumber}`).toString('base64'),
      }),
    };
  };

  try {
    const response = createResponse();
    await handler({ method: 'POST', body: { text: spokenText } }, response);

    assert.equal(response.statusCode, 200);
    assert.equal(receivedChunks.join(''), spokenText);
    assert.ok(
      receivedChunks.every((chunk) => Buffer.byteLength(chunk, 'utf8') <= 5000)
    );
    assert.deepEqual(
      response.body,
      Buffer.concat(receivedChunks.map((_, index) => Buffer.from(`audio-${index + 1}`)))
    );
  } finally {
    globalThis.fetch = previousFetch;
    if (previousCredentials === undefined) {
      delete process.env.GOOGLE_TTS_SERVICE_ACCOUNT_JSON;
    } else {
      process.env.GOOGLE_TTS_SERVICE_ACCOUNT_JSON = previousCredentials;
    }
  }
});

test('reports missing Google credentials without contacting the provider', async () => {
  const previousCredentials = process.env.GOOGLE_TTS_SERVICE_ACCOUNT_JSON;
  const previousFetch = globalThis.fetch;
  delete process.env.GOOGLE_TTS_SERVICE_ACCOUNT_JSON;
  globalThis.fetch = async () => {
    throw new Error('Google should not be called without credentials');
  };

  try {
    const response = createResponse();
    await handler({ method: 'POST', body: { text: 'อ่านข้อความนี้' } }, response);

    assert.equal(response.statusCode, 503);
    assert.match(response.body, /Google Cloud TTS/);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousCredentials !== undefined) {
      process.env.GOOGLE_TTS_SERVICE_ACCOUNT_JSON = previousCredentials;
    }
  }
});

test('rejects text above the overall limit before contacting Google', async () => {
  const previousCredentials = process.env.GOOGLE_TTS_SERVICE_ACCOUNT_JSON;
  const previousFetch = globalThis.fetch;
  delete process.env.GOOGLE_TTS_SERVICE_ACCOUNT_JSON;
  globalThis.fetch = async () => {
    throw new Error('Google should not be called for oversized text');
  };

  try {
    const response = createResponse();
    await handler({ method: 'POST', body: { text: 'x'.repeat(60001) } }, response);

    assert.equal(response.statusCode, 413);
    assert.equal(response.body, 'ข้อความยาวเกินไปสำหรับสร้างเสียง');
  } finally {
    globalThis.fetch = previousFetch;
    if (previousCredentials !== undefined) {
      process.env.GOOGLE_TTS_SERVICE_ACCOUNT_JSON = previousCredentials;
    }
  }
});
