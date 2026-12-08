import { Platform } from 'react-native';

const DEFAULT_TTS_URL = 'https://farmer-rho-lime.vercel.app/api/tts';

function getSpeechApiUrls() {
  const configuredUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
  let configuredEndpoint = configuredUrl;

  if (configuredEndpoint && /\/api\/assistant$/i.test(configuredEndpoint)) {
    configuredEndpoint = configuredEndpoint.replace(/assistant$/i, 'tts');
  } else if (configuredEndpoint && !/\/api\/tts$/i.test(configuredEndpoint)) {
    configuredEndpoint = /\/api$/i.test(configuredEndpoint)
      ? `${configuredEndpoint}/tts`
      : `${configuredEndpoint}/api/tts`;
  }

  if (Platform.OS === 'web') {
    return [...new Set(['/api/tts', configuredEndpoint, DEFAULT_TTS_URL].filter(Boolean))];
  }
  return [configuredEndpoint || DEFAULT_TTS_URL];
}

export async function requestSpeechAudio(text, signal) {
  const urls = getSpeechApiUrls();

  for (let index = 0; index < urls.length; index += 1) {
    const response = await fetch(urls[index], {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal,
    });

    if (!response.ok) {
      const errorText = await response.text();
      if (index < urls.length - 1 && [404, 405].includes(response.status)) {
        continue;
      }
      throw new Error(errorText || `HTTP ${response.status}`);
    }

    if (!response.headers.get('content-type')?.toLowerCase().startsWith('audio/')) {
      throw new Error('ระบบเสียงส่งข้อมูลเสียงกลับมาไม่ถูกต้อง');
    }

    const audio = new Uint8Array(await response.arrayBuffer());
    if (!audio.length) throw new Error('ระบบเสียงไม่ได้ส่งไฟล์เสียงกลับมา');
    return audio;
  }

  throw new Error('ไม่พบ API สำหรับสร้างเสียง');
}
