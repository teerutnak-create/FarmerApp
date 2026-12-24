// รูปทรงตามดีไซน์ของแอป (ใช้อัตโนมัติผ่าน View / ปุ่ม / ช่องกรอก ของแอป)
// - ปุ่มและช่องกรอกบรรทัดเดียว: แคปซูล
// - ปุ่มไอคอนสี่เหลี่ยมเล็ก: วงกลม
// - การ์ด: มุมโค้งใหญ่ มุมล่างซ้ายเล็กกว่า (ทรงใบไม้)
import { StyleSheet } from 'react-native';

export const PILL = 999;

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

// มุมของการ์ด: ใช้ความโค้งเดิมเป็นหลัก แล้วทำมุมล่างซ้ายให้เล็กลง
const leafCorners = (radius) => ({ borderBottomLeftRadius: Math.max(8, Math.round(radius * 0.35)) });

// กล่องทั่วไป (View): เปลี่ยนเฉพาะกล่องที่มีพื้นและมุมโค้งตั้งแต่ 12 ขึ้นไป
// measured = ความสูงจริงที่วัดได้ (ถ้ามี): เตี้ยเป็นแคปซูล (เช่นปุ่ม/ป้าย) สูงเป็นการ์ดทรงใบไม้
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
    return { shape: { borderRadius: PILL }, measure: num(flat.height) === null };
  }
  return { shape: radius >= 16 ? leafCorners(radius) : null, measure: num(flat.height) === null };
};

// ปุ่ม: ตัดสินจากขนาดจริงที่วัดได้
export const buttonShape = (style, size) => {
  if (!style || !size) return null;
  const flat = StyleSheet.flatten(style) || {};
  if (hasOwnCorners(flat) || !isVisibleBox(flat)) return null;
  const { width, height } = size;
  if (!width || !height) return null;
  if (height <= 60) {
    // ปุ่มไอคอนเกือบสี่เหลี่ยมจัตุรัส -> วงกลม, ปุ่มยาว -> แคปซูล
    return width / height < 1.3 ? { borderRadius: Math.round(Math.max(width, height) / 2) } : { borderRadius: PILL };
  }
  const radius = num(flat.borderRadius);
  if (radius === null || radius < 12) return null;
  return leafCorners(Math.max(radius, 20));
};

// ช่องกรอก: บรรทัดเดียวเป็นแคปซูล, หลายบรรทัดเป็นการ์ด
export const inputShape = (style, multiline) => {
  if (!style) return null;
  const flat = StyleSheet.flatten(style) || {};
  const radius = num(flat.borderRadius);
  if (radius === null || radius <= 0 || hasOwnCorners(flat) || !isVisibleBox(flat)) return null;
  const h = num(flat.height) ?? num(flat.minHeight);
  if (!multiline && (h === null || h <= 60)) return { borderRadius: PILL };
  return radius >= 12 ? leafCorners(Math.max(radius, 18)) : null;
};
