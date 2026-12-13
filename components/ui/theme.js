// ธีมสว่าง/มืดของแอป
// - ธีมสว่างคือสีที่เขียนไว้ในหน้าจอตามปกติ
// - ธีมมืดแปลงสีตอนวาดหน้าจอ (พื้นหลัง/ตัวอักษร/เส้นขอบ) โดยไม่ต้องแก้สไตล์ทีละหน้า
import { createContext, useContext, useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const THEME_KEY = 'plangjai_theme_mode';

// ---------- ที่เก็บโหมดธีม ----------
const readInitialMode = () => {
  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      // ค่าเริ่มต้นเป็นธีมสว่าง ใช้ธีมมืดเฉพาะเมื่อผู้ใช้เคยเลือกไว้
      return window.localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
    }
  } catch (error) {
    console.warn('Unable to read theme setting:', error);
  }
  return 'light';
};

let currentMode = readInitialMode();
const listeners = new Set();

export const getThemeMode = () => currentMode;

export const setThemeMode = async (mode) => {
  const next = mode === 'dark' ? 'dark' : 'light';
  if (next === currentMode) return;
  currentMode = next;
  listeners.forEach((fn) => fn());
  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(THEME_KEY, next);
    }
    await AsyncStorage.setItem(THEME_KEY, next);
  } catch (error) {
    console.warn('Unable to save theme setting:', error);
  }
};

export const toggleThemeMode = () => setThemeMode(currentMode === 'dark' ? 'light' : 'dark');

// มือถือ: โหลดค่าที่บันทึกไว้ (เว็บอ่านได้ทันทีตอนเริ่มอยู่แล้ว)
export const initThemeMode = async () => {
  if (Platform.OS === 'web') return currentMode;
  try {
    const saved = await AsyncStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') {
      currentMode = saved;
      listeners.forEach((fn) => fn());
    }
  } catch (error) {
    console.warn('Unable to load theme setting:', error);
  }
  return currentMode;
};

const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

// ---------- context ----------
const ThemeContext = createContext('light');

export function ThemeProvider({ children }) {
  const mode = useSyncExternalStore(subscribe, getThemeMode, () => 'light');

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.style.colorScheme = mode;
    document.body.style.backgroundColor = mode === 'dark' ? PAGE_DARK : '#f4f1ea';
  }, [mode]);

  return <ThemeContext.Provider value={mode}>{children}</ThemeContext.Provider>;
}

// ล็อกให้ส่วนนี้เป็นธีมสว่างเสมอ (เช่น หน้าล็อกอิน)
export function ThemeLock({ mode = 'light', children }) {
  return <ThemeContext.Provider value={mode}>{children}</ThemeContext.Provider>;
}

export const useThemeMode = () => useContext(ThemeContext);

// ---------- แปลงสี ----------
const PAGE_DARK = '#0d1a14';
const CARD_DARK = '#16291f';
// สีพื้นหลังหน้าจอทั้งหน้าที่ใช้ในแอป (จะเป็นสีมืดที่สุด)
const PAGE_COLORS = new Set([
  '#f4f1ea', '#f5f8f4', '#f3faec', '#eff7ff', '#f4f7f2', '#f0f4f0', '#f1f8e9', '#f0f9ff', '#f1faf4', '#f4f9f5', '#f0fdf4', '#f6f3ec',
]);

const parseColor = (color) => {
  if (typeof color !== 'string') return null;
  const c = color.trim().toLowerCase();
  if (c === 'white') return { r: 255, g: 255, b: 255, a: 1 };
  let m = /^#([0-9a-f]{3})$/.exec(c);
  if (m) {
    const [r, g, b] = m[1].split('').map((x) => parseInt(x + x, 16));
    return { r, g, b, a: 1 };
  }
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(c);
  if (m) {
    const n = parseInt(m[1], 16);
    return { r: n >> 16, g: (n >> 8) & 255, b: n & 255, a: m[2] ? parseInt(m[2], 16) / 255 : 1 };
  }
  m = /^rgba?\(([^)]+)\)$/.exec(c);
  if (m) {
    const [r, g, b, a = 1] = m[1].split(',').map((x) => parseFloat(x));
    if ([r, g, b].every(Number.isFinite)) return { r, g, b, a: Number.isFinite(a) ? a : 1 };
  }
  return null;
};

const rgbToHsl = ({ r, g, b }) => {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h / 6, s, l];
};

const hslToHex = (h, s, l) => {
  const hue = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  let r;
  let g;
  let b;
  if (s === 0) {
    r = g = b = l;
  } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue(p, q, h + 1 / 3);
    g = hue(p, q, h);
    b = hue(p, q, h - 1 / 3);
  }
  const hex = (x) => Math.round(x * 255).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
};

const colorCache = new Map();

// kind: 'bg' พื้นหลัง | 'text' ตัวอักษร/ไอคอน | 'line' เส้นขอบ
export const mapColor = (color, kind) => {
  const key = `${kind}|${color}`;
  if (colorCache.has(key)) return colorCache.get(key);
  let result = color;
  const rgb = parseColor(color);
  if (rgb && rgb.a >= 0.95) {
    const [h, s, l] = rgbToHsl(rgb);
    if (kind === 'bg') {
      if (PAGE_COLORS.has(String(color).toLowerCase())) result = PAGE_DARK;
      else if (l >= 0.995) result = CARD_DARK;
      else if (l >= 0.68) result = hslToHex(h, s * 0.55, Math.min(0.42, Math.max(0.1, 0.08 + (1 - l))));
    } else if (kind === 'text') {
      if (l < 0.62) result = hslToHex(h, Math.min(1, s * 0.85), 0.93 - 0.55 * l);
    } else if (l >= 0.75) {
      result = hslToHex(h, s * 0.5, 0.17 + (1 - l) * 0.45);
    }
  }
  colorCache.set(key, result);
  return result;
};

const KIND = {
  backgroundColor: 'bg',
  color: 'text',
  tintColor: 'text',
  textDecorationColor: 'text',
  borderColor: 'line',
  borderTopColor: 'line',
  borderBottomColor: 'line',
  borderLeftColor: 'line',
  borderRightColor: 'line',
  borderStartColor: 'line',
  borderEndColor: 'line',
  outlineColor: 'line',
};

const styleCache = new WeakMap();

const mapObject = (style) => {
  const cached = styleCache.get(style);
  if (cached) return cached;
  let out = style;
  for (const key of Object.keys(style)) {
    const kind = KIND[key];
    const value = style[key];
    if (kind && typeof value === 'string') {
      const mapped = mapColor(value, kind);
      if (mapped !== value) {
        if (out === style) out = { ...style };
        out[key] = mapped;
      }
    }
  }
  styleCache.set(style, out);
  return out;
};

// แปลงสไตล์ (ออบเจ็กต์ หรืออาเรย์ซ้อน) ให้เป็นสีของธีมมืด
export const mapStyle = (style) => {
  if (!style) return style;
  if (Array.isArray(style)) return style.map(mapStyle);
  if (typeof style === 'object') return mapObject(style);
  return style;
};

// ใช้กับสไตล์/สีที่เขียนนอกคอมโพเนนต์ของแอป เช่น <select> บนเว็บ
export const useThemedStyle = (style) => {
  const mode = useThemeMode();
  return mode === 'dark' ? mapStyle(style) : style;
};

export const useThemedColor = (color, kind = 'text') => {
  const mode = useThemeMode();
  return mode === 'dark' ? mapColor(color, kind) : color;
};
