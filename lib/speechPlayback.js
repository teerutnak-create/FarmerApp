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

  if (
    Platform.OS === 'web' &&
    !window.speechSynthesis
      .getVoices()
      .some((voice) => /^th(?:-|$)/i.test(voice.lang))
  ) {
    throw new Error('ไม่พบเสียงภาษาไทยในเบราว์เซอร์');
  }

  const maxLength = Number.isFinite(Speech.maxSpeechInputLength)
    ? Math.max(1, Speech.maxSpeechInputLength)
    : Number.MAX_SAFE_INTEGER;
  const chunks = splitSpeechText(text, maxLength);
  if (!chunks.length) return 'device';

  activePlaybackId = playbackId;
  const isActivePlayback = () =>
    currentRequestId === requestId && activePlaybackId === playbackId;

  try {
    chunks.forEach((chunk, index) => {
      if (currentRequestId !== requestId) return;
      Speech.speak(chunk, {
        language: 'th-TH',
        rate: 0.9,
        volume: 1,
        onError: (error) => {
          if (isActivePlayback()) stopSpeechPlayback();
          else return;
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
