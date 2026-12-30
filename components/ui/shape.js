// รูปทรงตามดีไซน์ของแอป (ใช้อัตโนมัติผ่าน View / ปุ่ม / ช่องกรอก ของแอป)
// - ปุ่มและช่องกรอก: มุม 16
// - ชิปและป้ายเตี้ยๆ: แคปซูล, ปุ่มไอคอนสี่เหลี่ยมเล็ก: วงกลม
// - การ์ด: มุม 18 ไม่มีเงา
import { StyleSheet } from 'react-native';
import { ACTION } from './theme';

export const PILL = 999;
export const RADIUS = { control: 16, card: 18 };
const CHIP_MAX = 36; // เตี้ยกว่านี้ถือเป็นชิป/ป้าย

const CORNER_KEYS = [
  'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomLeftRadius', 'borderBottomRightRadius',
  'borderTopStartRadius', 'borderTopEndRadius', 'borderBottomStartRadius', 'borderBottomEndRadius',
];

const hasOwnCorners = (flat) => CORNER_KEYS.some((key) => flat[key] !== undefined);

const isClear = (color) =>
  !color || color === 'transparent' || /^rgba\([^)]*,\s*0(\.0+)?\)$/.test(String(color).replace(/\s/g, ''));

// มีพื้นหรือเส้นขอบให้เห็นรูปทรงหรือไม่ (ลิงก์ตัวหนังสือเปล่าๆ ไม่ต้องเปลี่ยน)
const isVisibleBox = (flat) => !isClear(flat.backgroundColor) || (flat.borderWidth ?? 0) > 0;

const num = (value) => (typeof value === 'number' ? value : null);

const byHeight = (height) => ({ borderRadius: height < CHIP_MAX ? PILL : RADIUS.control });

// ลดมิติของกล่องและปุ่ม: ไม่มีขอบล่างหนา และการ์ดที่มีเส้นขอบแล้วไม่ต้องมีเงา (กล่องลอยยังมีเงาได้)
export const quietBox = (style) => {
  const flat = StyleSheet.flatten(style) || {};
  if (!flat.borderRadius && !hasOwnCorners(flat)) return null;
  if (flat.backgroundColor === ACTION) return null; // ปุ่มหลักสีเหลืองต้องมีขอบล่างหนาให้เห็นชัด
  const line = flat.borderWidth ?? 0;
  const thickEdge = (flat.borderBottomWidth ?? 0) >= 3;
  const cardShadow = flat.boxShadow && line > 0 && flat.position !== 'absolute';
  if (!thickEdge && !cardShadow) return null;
  return {
    ...(thickEdge ? { borderBottomWidth: line, borderBottomColor: flat.borderColor } : null),
    ...(cardShadow ? { boxShadow: 'none' } : null),
  };
};

// กล่องทั่วไป (View): เปลี่ยนเฉพาะกล่องที่มีพื้นและมุมโค้งตั้งแต่ 12 ขึ้นไป
// measured = ความสูงจริงที่วัดได้ (ถ้ามี): เตี้ยเป็นแคปซูล (เช่นป้าย) สูงเป็นการ์ด
// คืนค่า { shape, measure } โดย measure = ต้องวัดความสูงก่อนตัดสิน
export const boxShape = (style, measured) => {
  if (!style) return { shape: null, measure: false };
  const flat = StyleSheet.flatten(style) || {};
  const radius = num(flat.borderRadius);
  if (radius === null || radius < 12 || radius >= PILL || hasOwnCorners(flat) || !isVisibleBox(flat)) {
    return { shape: null, measure: false };
  }
  const w = num(flat.width);
  const h = num(flat.height) ?? measured ?? null;
  const smallest = Math.min(num(flat.width) ?? Infinity, num(flat.height) ?? Infinity);
  if (smallest !== Infinity && radius >= smallest / 2 - 1) return { shape: null, measure: false }; // วงกลมอยู่แล้ว
  if (h === null) return { shape: null, measure: true };
  if (h <= 60) {
    if (w !== null && w / h < 1.3) return { shape: { borderRadius: Math.round(Math.max(w, h) / 2) }, measure: false };
    return { shape: byHeight(h), measure: num(flat.height) === null };
  }
  return { shape: radius > RADIUS.card ? { borderRadius: RADIUS.card } : null, measure: num(flat.height) === null };
};

// ปุ่ม: ตัดสินจากขนาดจริงที่วัดได้
export const buttonShape = (style, size) => {
  if (!style || !size) return null;
  const flat = StyleSheet.flatten(style) || {};
  if (hasOwnCorners(flat) || !isVisibleBox(flat)) return null;
  const { width, height } = size;
  if (!width || !height) return null;
  if (height <= 60) {
    // ปุ่มไอคอน (กำหนดความกว้างไว้) -> วงกลม, ปุ่มข้อความ -> มุม 16, ชิปเตี้ย -> แคปซูล
    return num(flat.width) !== null && width / height < 1.3 ? { borderRadius: Math.round(Math.max(width, height) / 2) } : byHeight(height);
  }
  const radius = num(flat.borderRadius);
  if (radius === null || radius < 12) return null;
  return { borderRadius: RADIUS.card };
};

// ช่องกรอก: มุม 16 ทุกแบบ
export const inputShape = (style) => {
  if (!style) return null;
  const flat = StyleSheet.flatten(style) || {};
  const radius = num(flat.borderRadius);
  if (radius === null || radius <= 0 || hasOwnCorners(flat) || !isVisibleBox(flat)) return null;
  return { borderRadius: RADIUS.control };
};
