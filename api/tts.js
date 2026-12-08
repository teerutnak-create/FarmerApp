import { Buffer } from 'node:buffer';
import { createSign } from 'node:crypto';

const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_TTS_URL = 'https://texttospeech.googleapis.com/v1/text:synthesize';
const GOOGLE_SCOPE = 'https://www.googleapis.com/auth/cloud-platform';
const GOOGLE_TTS_VOICE = 'th-TH-Neural2-C';
const MAX_REQUEST_TEXT_BYTES = 5000;
const MAX_TEXT_BYTES = 60000;
const MAX_CONCURRENT_SYNTHESIS_REQUESTS = 3;

let cachedAccessToken = null;
let cachedClientEmail = null;
let accessTokenExpiresAt = 0;

function getServiceAccount() {
  const credentials = process.env.GOOGLE_TTS_SERVICE_ACCOUNT_JSON?.trim();
  if (!credentials) return null;

  let account;
  try {
    account = JSON.parse(credentials);
  } catch {
    throw new Error('Google service account JSON is invalid');
  }

  if (
    typeof account.client_email !== 'string' ||
    typeof account.private_key !== 'string' ||
    !account.client_email ||
    !account.private_key
  ) {
    throw new Error('Google service account JSON is missing required fields');
  }

  const tokenUrl = account.token_uri || GOOGLE_TOKEN_URL;
  if (typeof tokenUrl !== 'string' || new URL(tokenUrl).protocol !== 'https:') {
    throw new Error('Google service account token URL is invalid');
  }

  return { ...account, token_uri: tokenUrl };
}

function encodeJwtPart(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function createServiceAccountAssertion(account) {
  const now = Math.floor(Date.now() / 1000);
  const header = encodeJwtPart({ alg: 'RS256', typ: 'JWT' });
  const payload = encodeJwtPart({
    iss: account.client_email,
    scope: GOOGLE_SCOPE,
    aud: account.token_uri,
    iat: now,
    exp: now + 3600,
  });
  const unsignedAssertion = `${header}.${payload}`;
  const signer = createSign('RSA-SHA256');
  signer.update(unsignedAssertion);
  signer.end();
  const signature = signer.sign(account.private_key).toString('base64url');
  return `${unsignedAssertion}.${signature}`;
}

async function getAccessToken(account, signal) {
  if (
    cachedAccessToken &&
    cachedClientEmail === account.client_email &&
    accessTokenExpiresAt > Date.now() + 60000
  ) {
    return cachedAccessToken;
  }

  const assertion = createServiceAccountAssertion(account);
  const response = await fetch(account.token_uri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
    signal,
  });

  if (!response.ok) {
    throw new Error(`Google OAuth token request failed with HTTP ${response.status}`);
  }

  const tokenResponse = await response.json();
  if (typeof tokenResponse.access_token !== 'string' || !tokenResponse.access_token) {
    throw new Error('Google OAuth response did not contain an access token');
  }

  cachedAccessToken = tokenResponse.access_token;
  cachedClientEmail = account.client_email;
  accessTokenExpiresAt =
    Date.now() + Math.max(0, Number(tokenResponse.expires_in) || 3600) * 1000;
  return cachedAccessToken;
}

function findLastBoundary(text) {
  let boundary = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (/[.!?。！？\n]/u.test(text[index])) boundary = index + 1;
  }
  return boundary;
}

function splitTextIntoChunks(text) {
  const chunks = [];
  let current = '';
  let currentBytes = 0;
  let lastBoundary = 0;

  for (const character of text) {
    const characterBytes = Buffer.byteLength(character, 'utf8');
    if (currentBytes + characterBytes > MAX_REQUEST_TEXT_BYTES) {
      if (lastBoundary > 0) {
        chunks.push(current.slice(0, lastBoundary));
        current = current.slice(lastBoundary);
        currentBytes = Buffer.byteLength(current, 'utf8');
        lastBoundary = findLastBoundary(current);
      } else {
        chunks.push(current);
        current = '';
        currentBytes = 0;
      }
    }

    current += character;
    currentBytes += characterBytes;
    if (/[.!?。！？\n]/u.test(character)) lastBoundary = current.length;
  }

  if (current) chunks.push(current);
  return chunks;
}

async function synthesizeChunk(text, accessToken, signal) {
  const response = await fetch(GOOGLE_TTS_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      input: { text },
      voice: { languageCode: 'th-TH', name: GOOGLE_TTS_VOICE },
      audioConfig: { audioEncoding: 'MP3', speakingRate: 0.95 },
    }),
    signal,
  });

  if (!response.ok) {
    throw new Error(`Google Cloud TTS request failed with HTTP ${response.status}`);
  }

  const result = await response.json();
  if (typeof result.audioContent !== 'string' || !result.audioContent) {
    throw new Error('Google Cloud TTS response did not contain audio');
  }

  const audio = Buffer.from(result.audioContent, 'base64');
  if (!audio.length) throw new Error('Google Cloud TTS returned empty audio');
  return audio;
}

async function synthesizeText(text, account, signal) {
  const accessToken = await getAccessToken(account, signal);
  const chunks = splitTextIntoChunks(text);
  const audioChunks = [];

  for (
    let index = 0;
    index < chunks.length;
    index += MAX_CONCURRENT_SYNTHESIS_REQUESTS
  ) {
    const batch = chunks.slice(index, index + MAX_CONCURRENT_SYNTHESIS_REQUESTS);
    audioChunks.push(
      ...(await Promise.all(
        batch.map((chunk) => synthesizeChunk(chunk, accessToken, signal))
      ))
    );
  }

  return Buffer.concat(audioChunks);
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', process.env.ALLOWED_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).send('Method not allowed');

  const text = typeof req.body?.text === 'string' ? req.body.text : '';
  if (!text.trim()) return res.status(400).send('กรุณาระบุข้อความที่ต้องการอ่าน');
  if (Buffer.byteLength(text, 'utf8') > MAX_TEXT_BYTES) {
    return res.status(413).send('ข้อความยาวเกินไปสำหรับสร้างเสียง');
  }

  let account;
  try {
    account = getServiceAccount();
  } catch (error) {
    console.error('Google Cloud TTS credentials are invalid:', error.message);
    return res.status(500).send('การตั้งค่า Google Cloud TTS ไม่ถูกต้อง');
  }
  if (!account) {
    return res.status(503).send('ระบบเสียงยังไม่ได้ตั้งค่า Google Cloud TTS บน Vercel');
  }

  const controller = new AbortController();
  const requestSignal = AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]);
  let clientDisconnected = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      clientDisconnected = true;
      controller.abort();
    }
  });

  try {
    const audio = await synthesizeText(text, account, requestSignal);
    if (!audio.length) {
      return res.status(502).send('บริการเสียงไม่ได้ส่งไฟล์เสียงกลับมา');
    }

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(audio);
  } catch (error) {
    if (clientDisconnected) return;
    controller.abort();
    console.error('Google Cloud TTS synthesis failed:', error.message);
    return res.status(502).send('สร้างเสียงไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
  }
}
