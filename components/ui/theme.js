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
    document.body.style.backgroundColor = mode === 'dark' ? PAGE_DARK : BRAND.farmer.page;
  }, [mode]);

  return <ThemeContext.Provider value={mode}>{children}</ThemeContext.Provider>;
}

// ล็อกให้ส่วนนี้เป็นธีมสว่างเสมอ (เช่น หน้าล็อกอิน)
export function ThemeLock({ mode = 'light', children }) {
  // ไม่รับสีพื้นหลังจากหน้าด้านนอก (ซึ่งอาจเป็นธีมมืด) ไม่อย่างนั้นตัวหนังสือจะถูกเปลี่ยนเป็นสีขาว
  return (
    <ThemeContext.Provider value={mode}>
      <BackgroundContext.Provider value={null}>{children}</BackgroundContext.Provider>
    </ThemeContext.Provider>
  );
}

export const useThemeMode = () => useContext(ThemeContext);

// ---------- แปลงสี ----------
const PAGE_DARK = '#0d1a14';
const CARD_DARK = '#16291f';
// สีพื้นหลังหน้าจอทั้งหน้าที่ใช้ในแอป (จะเป็นสีมืดที่สุด)
const PAGE_COLORS = new Set([
  '#f4f1ea', '#f5f8f4', '#f3faec', '#eff7ff', '#f4f7f2', '#f0f4f0', '#f1f8e9', '#f0f9ff', '#f1faf4', '#f4f9f5', '#f0fdf4', '#f6f3ec',
  '#fbf8ec', '#f5f9fb', '#fcf7f3', '#f6f8f5', '#f5f8fa', '#faf7f0', '#eaf6ef', '#e8f5fb', '#fbf5e6',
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

// ---------- ธีมสีของแอป "ทุ่งรวงทอง" (เกษตรกร = เขียวนา, เจ้าหน้าที่ ICS = น้ำเงินน้ำนา, กรรมการวิสาหกิจ = ม่วงเปลือกมังคุด) ----------
// สีเขียว/ฟ้าเดิมที่เขียนไว้ในหน้าจอ จะถูกแปลงเป็นโทนของธีมนี้ตามความสว่าง
// accent = ปุ่มหลัก (ตัวอักษรขาว), accentDark = ปุ่มหลักในธีมมืด, tint = พื้นของสิ่งที่เลือก, leaf = เส้นขอบสีธีม
export const BRAND = {
  farmer: {
    page: '#fbf8ec', tint: '#ddf1dc', soft: '#c9e6bd', accent: '#17693a', accentDark: '#23804b',
    leaf: '#6f9f6a', mid: '#1a6e3e', deep: '#17301f', onAccent: '#ffffff',
  },
  officer: {
    page: '#f5f9fb', tint: '#dcedf7', soft: '#c3e0ef', accent: '#175f93', accentDark: '#2873a8',
    leaf: '#6495b5', mid: '#1c669a', deep: '#0f2e45', onAccent: '#ffffff',
  },
  committee: {
    page: '#fcf7f3', tint: '#f7e3ec', soft: '#efc9da', accent: '#8e2f63', accentDark: '#a3457a',
    leaf: '#b47a98', mid: '#8a3463', deep: '#3e1230', onAccent: '#ffffff',
  },
};

// ปุ่มหลักของหน้า (สีรวงทอง) ใช้หน้าละปุ่มเดียว: พื้นเหลืองกลืนกับพื้นครีม จึงต้องมีขอบเข้มเสมอ
export const ACTION = '#ffc222';
const ON_ACTION = BRAND.farmer.deep;
export const ACTION_BUTTON = { backgroundColor: ACTION, borderWidth: 1.5, borderColor: '#9a6500', boxShadow: '0 4px 0 #9a6500' };

// สีชุดเดิมที่ยังเขียนไว้ในบางหน้า -> ช่องสีชุดใหม่
const LEGACY = {
  '#54ffb1': 'accent', '#36d695': 'leaf', '#bff3d9': 'soft', '#d2f3e2': 'tint', '#eaf6ef': 'page', '#f1fff7': 'page',
  '#f6f8f5': 'page', '#e3f1e8': 'tint', '#cfe6d8': 'soft', '#1b6b45': 'accent', '#267a54': 'accentDark',
  '#6b9c85': 'leaf', '#1d6b4e': 'mid', '#0e3b2c': 'deep',
};

const GREEN_PAGES = new Set([
  '#f4f1ea', '#f5f8f4', '#f3faec', '#f4f7f2', '#f0f4f0', '#f1f8e9', '#f1faf4', '#f4f9f5', '#f0fdf4', '#f6f3ec',
]);
const BLUE_PAGES = new Set(['#eff7ff', '#f0f9ff']);

const familyOf = (h, s) => {
  if (s < 0.2) return null;
  const deg = h * 360;
  if (deg >= 85 && deg <= 170) return BRAND.farmer;
  if (deg >= 185 && deg <= 228) return BRAND.officer;
  return null;
};

// บทบาทของหน้าจอ: ใต้หน้าของเจ้าหน้าที่ สีเขียวเดิมจะเป็นโทนฟ้าด้วย
export const BrandRoleContext = createContext('farmer');
export const useBrandRole = () => useContext(BrandRoleContext);

const BRAND_VALUES = new Set(Object.values(BRAND).flatMap((family) => Object.values(family)));
const brandCache = new Map();

// แปลงสีเดิมให้เป็นสีของธีม (ใช้ทั้งธีมสว่างและก่อนแปลงเป็นธีมมืด)
export const brandColor = (color, kind, role = 'farmer') => {
  const key = `${role}|${kind}|${color}`;
  if (brandCache.has(key)) return brandCache.get(key);
  let result = color;
  let lower = typeof color === 'string' ? color.trim().toLowerCase() : '';
  if (LEGACY[lower]) {
    result = BRAND.farmer[LEGACY[lower]];
    lower = result;
  }
  const rgb = parseColor(lower || color);
  const roleBrand = role === 'farmer' ? null : BRAND[role]; // null = ใช้สีตามที่เขียนไว้
  if (BRAND_VALUES.has(lower)) {
    // สีธีมเกษตรกรที่เขียนไว้ตรงๆ ใต้หน้าเจ้าหน้าที่ ให้ใช้สีตำแหน่งเดียวกันของธีมฟ้า
    const slot = roleBrand && Object.keys(BRAND.farmer).find((k) => BRAND.farmer[k] === lower);
    result = slot ? roleBrand[slot] : result;
  }
  else if (kind === 'bg' && GREEN_PAGES.has(lower)) result = (roleBrand || BRAND.farmer).page;
  else if (kind === 'bg' && BLUE_PAGES.has(lower)) result = (roleBrand || BRAND.officer).page;
  else if (rgb && rgb.a >= 0.95) {
    const [h, s, l] = rgbToHsl(rgb);
    const found = familyOf(h, s);
    const fam = roleBrand && found ? roleBrand : found;
    if (fam) {
      if (kind === 'bg') {
        if (l >= 0.97) result = color;
        else if (l >= 0.9) result = fam.tint;
        else if (l >= 0.78) result = fam.soft;
        else if (l >= 0.2) result = fam.accent;
        else result = fam.deep;
      } else if (kind === 'text') {
        if (l < 0.3) result = fam.deep;
        else if (l < 0.55) result = fam.mid;
        else if (l < 0.9) result = fam.soft;
      } else if (l >= 0.78) result = fam.soft;
      else if (l >= 0.2) result = fam.leaf;
      else result = fam.deep;
    }
  }
  brandCache.set(key, result);
  return result;
};

// ---------- ตัวอักษรอ่านออกเสมอ ----------
const luminance = (color) => {
  const rgb = parseColor(color);
  if (!rgb) return null;
  const f = (c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(rgb.r) + 0.7152 * f(rgb.g) + 0.0722 * f(rgb.b);
};

const MUTED = '#5b6960';
const contrastCache = new Map();

// ถ้าสีตัวอักษรกลืนกับพื้นหลัง (เช่น ตัวขาวบนปุ่มมิ้นต์) เปลี่ยนเป็นสีเข้ม/สว่างของธีมให้อ่านออก
export const readableOn = (color, background) => {
  if (!color || !background) return color;
  const key = `${color}|${background}`;
  if (contrastCache.has(key)) return contrastCache.get(key);
  let result = color;
  if (background.toLowerCase() === ACTION) {
    contrastCache.set(key, ON_ACTION); // บนปุ่มเหลืองใช้ตัวเขียวเข้มเสมอ รวมถึงธีมมืด
    return ON_ACTION;
  }
  const bgRgb = parseColor(background);
  const fg = luminance(color);
  const bg = luminance(background);
  if (bgRgb && bgRgb.a >= 0.95 && fg !== null && bg !== null) {
    const ratio = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
    if (bg > 0.4) {
      if (ratio < 2.2) {
        const fam = familyOf(...rgbToHsl(bgRgb));
        result = fam ? fam.deep : MUTED;
      } else if (ratio < 4.5 && rgbToHsl(parseColor(color))[1] < 0.2) {
        result = MUTED; // เทาจางเกินไปบนพื้นสว่าง
      }
    } else if (ratio < 3) {
      result = '#ffffff';
    }
  }
  contrastCache.set(key, result);
  return result;
};

// หาสีพื้นหลังสุดท้ายของสไตล์ (ออบเจ็กต์หรืออาเรย์ซ้อน) โดยไม่ต้อง flatten ทั้งหมด
export const lastBackground = (style) => {
  if (!style) return null;
  if (Array.isArray(style)) {
    for (let i = style.length - 1; i >= 0; i -= 1) {
      const found = lastBackground(style[i]);
      if (found) return found;
    }
    return null;
  }
  if (typeof style === 'object' && typeof style.backgroundColor === 'string') {
    const rgb = parseColor(style.backgroundColor);
    return rgb && rgb.a >= 0.95 ? style.backgroundColor : null;
  }
  return null;
};

// สีพื้นหลังที่อยู่ด้านหลังข้อความ ส่งต่อจาก View ไปยัง Text
export const BackgroundContext = createContext(null);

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

const styleCaches = {};
const cacheFor = (dark, role) => {
  const key = `${dark ? 'dark' : 'light'}|${role}`;
  if (!styleCaches[key]) styleCaches[key] = new WeakMap();
  return styleCaches[key];
};

// สีของธีม: สว่าง = แปลงเป็นโทนแบรนด์, มืด = แปลงโทนแบรนด์ต่อเป็นสีมืด
// ธีมมืดของเจ้าหน้าที่ใช้พื้นกรมท่าเข้ม และของกรรมการใช้พื้นน้ำตาลเข้ม แทนเขียวเข้ม
const ROLE_DARK = {
  officer: { '#0d1a14': '#0b1722', '#16291f': '#132635' },
  committee: { '#0d1a14': '#18130a', '#16291f': '#292013' },
};

export const themeColor = (color, kind, dark, role = 'farmer') => {
  const branded = brandColor(color, kind, role);
  if (!dark) return branded;
  const family = kind === 'bg' && Object.values(BRAND).find((item) => item.accent === branded);
  if (family) return family.accentDark;
  const mapped = mapColor(branded, kind);
  return ROLE_DARK[role]?.[mapped] || mapped;
};

const mapObject = (style, dark, role) => {
  const cache = cacheFor(dark, role);
  const cached = cache.get(style);
  if (cached) return cached;
  let out = style;
  for (const key of Object.keys(style)) {
    const kind = KIND[key];
    const value = style[key];
    if (kind && typeof value === 'string') {
      const mapped = themeColor(value, kind, dark, role);
      if (mapped !== value) {
        if (out === style) out = { ...style };
        out[key] = mapped;
      }
    }
  }
  cache.set(style, out);
  return out;
};

// แปลงสไตล์ (ออบเจ็กต์ หรืออาเรย์ซ้อน) ให้เป็นสีของธีม
export const themeStyle = (style, dark, role = 'farmer') => {
  if (!style) return style;
  if (Array.isArray(style)) return style.map((item) => themeStyle(item, dark, role));
  if (typeof style === 'object') return mapObject(style, dark, role);
  return style;
};

// แบบเดิม: แปลงเป็นสีของธีมมืด
export const mapStyle = (style) => themeStyle(style, true);

// ใช้กับสไตล์/สีที่เขียนนอกคอมโพเนนต์ของแอป เช่น <select> บนเว็บ
export const useThemedStyle = (style) => {
  const mode = useThemeMode();
  const role = useBrandRole();
  return themeStyle(style, mode === 'dark', role);
};

export const useThemedColor = (color, kind = 'text') => {
  const mode = useThemeMode();
  const role = useBrandRole();
  return themeColor(color, kind, mode === 'dark', role);
};
