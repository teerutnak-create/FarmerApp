// กดพูดเพื่อตอบ: เว็บใช้ SpeechRecognition ของเบราว์เซอร์ (Chrome/Edge) · มือถือใช้ @react-native-voice/voice
// onPartial(ข้อความระหว่างพูด) · onFinal(ข้อความสุดท้าย) · onError(ข้อความแจ้ง)
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

const webRecognition = () => (typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null);

const ERROR_TEXT = {
  'no-speech': 'ไม่ได้ยินเสียงครับ กดไมค์แล้วพูดใหม่อีกครั้ง',
  'audio-capture': 'ไม่พบไมโครโฟนในเครื่องนี้',
  'not-allowed': 'กรุณาอนุญาตให้แอปใช้ไมโครโฟนก่อนครับ',
  'service-not-allowed': 'กรุณาอนุญาตให้แอปใช้ไมโครโฟนก่อนครับ',
  network: 'การฟังเสียงต้องใช้อินเทอร์เน็ต ตอนนี้กดปุ่มหรือพิมพ์ตอบแทนได้ครับ',
};

export function useVoiceInput({ onPartial, onFinal, onError }) {
  const [listening, setListening] = useState(false);
  const recRef = useRef(null);
  const nativeRef = useRef(null);
  const lastRef = useRef('');
  const cbRef = useRef({ onPartial, onFinal, onError });

  useEffect(() => {
    cbRef.current = { onPartial, onFinal, onError };
  }, [onPartial, onFinal, onError]);

  useEffect(() => () => {
    const rec = recRef.current;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try { rec.abort(); } catch { /* ไม่ต้องทำอะไร */ }
    }
    const voice = nativeRef.current;
    if (voice) voice.destroy().catch(() => {});
  }, []);

  const supported = Platform.OS !== 'web' || Boolean(webRecognition());

  const finish = () => {
    setListening(false);
    const text = lastRef.current.trim();
    lastRef.current = '';
    if (text) cbRef.current.onFinal?.(text);
  };

  const start = async () => {
    if (listening) return;
    lastRef.current = '';
    if (Platform.OS === 'web') {
      const Recognition = webRecognition();
      if (!Recognition) {
        cbRef.current.onError?.('เบราว์เซอร์นี้ฟังเสียงไม่ได้ ลองใช้ Google Chrome หรือ Microsoft Edge');
        return;
      }
      const rec = new Recognition();
      rec.lang = 'th-TH';
      rec.interimResults = true;
      rec.continuous = false;
      rec.onresult = (event) => {
        let text = '';
        for (let i = 0; i < event.results.length; i += 1) text += `${event.results[i][0].transcript} `;
        lastRef.current = text;
        cbRef.current.onPartial?.(text.trim());
      };
      rec.onerror = (event) => {
        if (event.error !== 'aborted') cbRef.current.onError?.(ERROR_TEXT[event.error] || 'ฟังเสียงไม่สำเร็จ ลองใหม่อีกครั้งครับ');
        lastRef.current = '';
      };
      rec.onend = () => {
        recRef.current = null;
        finish();
      };
      recRef.current = rec;
      try {
        rec.start();
        setListening(true);
      } catch (error) {
        recRef.current = null;
        cbRef.current.onError?.(error?.message || 'เริ่มฟังเสียงไม่สำเร็จ');
      }
      return;
    }
    try {
      const Voice = require('@react-native-voice/voice').default;
      nativeRef.current = Voice;
      Voice.onSpeechPartialResults = (event) => {
        if (event.value?.[0]) {
          lastRef.current = event.value[0];
          cbRef.current.onPartial?.(event.value[0]);
        }
      };
      Voice.onSpeechResults = (event) => {
        if (event.value?.[0]) lastRef.current = event.value[0];
      };
      Voice.onSpeechEnd = () => finish();
      Voice.onSpeechError = (event) => {
        setListening(false);
        lastRef.current = '';
        cbRef.current.onError?.(event?.error?.message || 'ฟังเสียงไม่สำเร็จ ลองใหม่อีกครั้งครับ');
      };
      if (!(await Voice.isAvailable())) {
        cbRef.current.onError?.('อุปกรณ์นี้ฟังเสียงไม่ได้');
        return;
      }
      setListening(true);
      await Voice.start('th-TH');
    } catch (error) {
      setListening(false);
      cbRef.current.onError?.(error?.message || 'กรุณาตรวจสอบสิทธิ์ไมโครโฟนแล้วลองอีกครั้ง');
    }
  };

  const stop = async () => {
    if (Platform.OS === 'web') {
      recRef.current?.stop();
      return;
    }
    try { await nativeRef.current?.stop(); } catch { setListening(false); }
  };

  return { listening, supported, start, stop };
}
