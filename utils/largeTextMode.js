import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

// เก็บค่าโหมดตัวอักษรขนาดใหญ่ · การขยายจริงอยู่ใน components/ui/Typography.js (ใช้ได้ทุกแพลตฟอร์ม)
const LARGE_TEXT_KEY = 'plangjai_large_text_mode';

let currentEnabled = false;
const listeners = new Set();

function notify() {
  listeners.forEach((fn) => fn(currentEnabled));
}

export function getLargeTextMode() {
  return currentEnabled;
}

export async function initLargeTextMode() {
  try {
    let saved = null;
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      saved = window.localStorage.getItem(LARGE_TEXT_KEY);
    }
    if (saved === null) {
      saved = await AsyncStorage.getItem(LARGE_TEXT_KEY);
    }
    currentEnabled = saved === '1' || saved === 'true';
    notify();
  } catch (error) {
    console.warn('Unable to load large text setting:', error);
  }
  return currentEnabled;
}

export async function setLargeTextMode(enabled) {
  currentEnabled = Boolean(enabled);
  notify();

  try {
    const value = currentEnabled ? '1' : '0';
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LARGE_TEXT_KEY, value);
    }
    await AsyncStorage.setItem(LARGE_TEXT_KEY, value);
  } catch (error) {
    console.warn('Unable to save large text setting:', error);
  }
}

export function subscribeLargeTextMode(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}