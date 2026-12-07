import { Alert, Platform } from 'react-native';

// แจ้งเตือนที่ใช้ได้ทั้งเว็บและมือถือ
export function notify(title, message, onOk) {
  if (Platform.OS === 'web') {
    window.alert(message ? `${title}\n\n${message}` : title);
    if (onOk) onOk();
  } else {
    Alert.alert(
      title,
      message,
      onOk ? [{ text: 'ตกลง', onPress: onOk }] : undefined
    );
  }
}

// ดึงค่าความชื้นล่าสุดจากเซนเซอร์ผ่าน API
export async function fetchLiveMoisture() {
  const configuredUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
  const fallbackUrl = Platform.OS === 'web'
    ? ''
    : 'https://farmer-rho-lime.vercel.app';
  const apiBaseUrl = configuredUrl || fallbackUrl;
  let configuredEndpoint = apiBaseUrl;
  if (configuredEndpoint && !/\/api\/sensor$/i.test(configuredEndpoint)) {
    configuredEndpoint = /\/api$/i.test(configuredEndpoint)
      ? `${configuredEndpoint}/sensor`
      : `${configuredEndpoint}/api/sensor`;
  }

  const urls = Platform.OS === 'web'
    ? [...new Set(['/api/sensor', configuredEndpoint].filter(Boolean))]
    : [...new Set([configuredEndpoint].filter(Boolean))];

  for (const url of urls) {
    try {
      const response = await fetch(url);
      if (!response.ok) continue;
      const data = await response.json();
      const value = data.moisture ?? data.humidity;
      const moisture = Number(value);
      if (Number.isFinite(moisture)) return moisture.toFixed(1);
    } catch (error) {
      console.error('Error fetching live moisture:', error);
    }
  }

  return null;
}