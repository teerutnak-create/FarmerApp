import { Platform } from 'react-native';
import * as Speech from 'expo-speech';

let requestId = 0;
let activePlaybackId = null;

function splitSpeechText(text, maxLength) {
  const chunks = [];
  let start = 0;

  while (start < text.length) {
    let end = Math.min(start + maxLength, text.length);

    if (end < text.length) {
      const whitespace = Math.max(
        text.lastIndexOf(' ', end - 1),
        text.lastIndexOf('\n', end - 1),
        text.lastIndexOf('\t', end - 1)
      );
      if (whitespace > start + maxLength * 0.75) {
        end = whitespace + 1;
      } else if (text.charCodeAt(end) >= 0xdc00 && text.charCodeAt(end) <= 0xdfff) {
        end -= 1;
      }
    }

    if (end <= start) {
      throw new Error('อุปกรณ์ไม่รองรับความยาวของข้อความนี้');
    }

    chunks.push(text.slice(start, end));
    start = end;
  }

  return chunks;
}

// Chrome โหลดรายการเสียงทีหลัง: ครั้งแรกที่เรียก getVoices() มักได้ [] → รอ voiceschanged สักครู่
function waitForWebVoices(timeoutMs = 2000) {
  const synth = window.speechSynthesis;
  const now = synth.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((resolve) => {
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      synth.removeEventListener?.('voiceschanged', done);
      resolve(synth.getVoices());
    };
    synth.addEventListener?.('voiceschanged', done);
    setTimeout(done, timeoutMs);
  });
}

const isThaiVoice = (voice) => /^th(?:[-_]|$)/i.test(voice.lang || '');

// เสียงไทยแบบธรรมชาติ (ออนไลน์) ก่อน เช่น Microsoft Premwadee/Niwat Online (Natural) ของ Edge
// ไม่มีเน็ต หรือเสียงออนไลน์เคยพังในช่วง 5 นาทีที่ผ่านมา → ใช้เสียงในเครื่อง
const ONLINE_RETRY_MS = 5 * 60 * 1000;
const failedOnlineVoices = new Map(); // voiceURI → เวลาที่พัง
const naturalScore = (voice) => (/natural|neural/i.test(voice.name || '') ? 2 : 0) + (/online/i.test(voice.name || '') ? 1 : 0);

function pickThaiVoice(thai) {
  const online = typeof navigator === 'undefined' || navigator.onLine !== false;
  const now = Date.now();
  const usable = thai
    .filter((voice) => !voice.localService)
    .filter((voice) => now - (failedOnlineVoices.get(voice.voiceURI) || 0) > ONLINE_RETRY_MS)
    .sort((a, b) => naturalScore(b) - naturalScore(a));
  if (online && usable.length) return usable[0];
  return thai.find((voice) => voice.localService) || thai[0];
}

export function stopSpeechPlayback() {
  requestId += 1;
  activePlaybackId = null;
  return Speech.stop().catch((error) => {
    console.warn('Stopping device speech failed:', error);
  });
}

export async function playSpeech(text, onPlaybackError, playbackId = null) {
  if (playbackId && activePlaybackId === playbackId) {
    await stopSpeechPlayback();
    return 'stopped';
  }

  const speechStop = stopSpeechPlayback();
  const currentRequestId = requestId;

  if (Platform.OS !== 'web') {
    await speechStop;
  }
  if (currentRequestId !== requestId) return;

  if (
    Platform.OS === 'web' &&
    (typeof window === 'undefined' ||
      typeof window.speechSynthesis?.speak !== 'function' ||
      typeof window.SpeechSynthesisUtterance !== 'function')
  ) {
    throw new Error('เบราว์เซอร์นี้ไม่รองรับระบบอ่านออกเสียง');
  }

  let thaiVoiceId;
  let canFallBack = false; // ใช้เสียงออนไลน์อยู่ และมีเสียงในเครื่องสำรอง
  if (Platform.OS === 'web') {
    const voices = await waitForWebVoices();
    if (currentRequestId !== requestId) return;
    const thai = voices.filter(isThaiVoice);
    if (!thai.length) {
      throw new Error('เบราว์เซอร์นี้ยังไม่มีเสียงภาษาไทย ลองเปิดแอปด้วย Microsoft Edge หรือบนมือถือ');
    }
    const chosen = pickThaiVoice(thai);
    thaiVoiceId = chosen.voiceURI;
    canFallBack = !chosen.localService && thai.some((voice) => voice.localService);
  }

  const maxLength = Number.isFinite(Speech.maxSpeechInputLength)
    ? Math.max(1, Speech.maxSpeechInputLength)
    : Number.MAX_SAFE_INTEGER;
  const chunks = splitSpeechText(text, maxLength);
  if (!chunks.length) return 'device';

  activePlaybackId = playbackId;
  const isActivePlayback = () =>
    currentRequestId === requestId && activePlaybackId === playbackId;

  let retried = false;
  try {
    chunks.forEach((chunk, index) => {
      if (currentRequestId !== requestId) return;
      Speech.speak(chunk, {
        language: 'th-TH',
        ...(thaiVoiceId ? { voice: thaiVoiceId } : {}),
        rate: 0.9,
        volume: 1,
        onError: (error) => {
          if (!isActivePlayback() || retried) return;
          if (canFallBack) {
            // เสียงออนไลน์พัง (เน็ตหลุด ฯลฯ) → อ่านใหม่ด้วยเสียงในเครื่อง
            retried = true;
            failedOnlineVoices.set(thaiVoiceId, Date.now());
            activePlaybackId = null;
            playSpeech(text, onPlaybackError, playbackId).catch((retryError) => onPlaybackError?.(retryError));
            return;
          }
          stopSpeechPlayback();
          onPlaybackError?.(error);
        },
        onDone:
          index === chunks.length - 1
            ? () => {
                if (isActivePlayback()) activePlaybackId = null;
              }
            : undefined,
      });
    });
  } catch (error) {
    if (isActivePlayback()) activePlaybackId = null;
    throw error;
  }

  return 'device';
}
