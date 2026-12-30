// Text และ TextInput ของแอป
// - เนื้อหาใช้ Anuphan หัวข้อ (ตัวหนา ขนาด 18 ขึ้นไป) ใช้ Mitr
// - อีโมจิในข้อความจะแสดงเป็นไอคอนลายเส้นของแอปแทน โดยตัวข้อความในโค้ดไม่เปลี่ยน
// - โหมดตัวอักษรขนาดใหญ่ขยายที่นี่ที่เดียว จึงมีผลทั้งบนมือถือและเว็บ
import { Fragment, createContext, forwardRef, useContext, useSyncExternalStore } from 'react';
import { Platform, StyleSheet, Text as RNText, TextInput as RNTextInput, View } from 'react-native';
import AppIcon, { ICON_NAMES } from './AppIcon';
import { getLargeTextMode, subscribeLargeTextMode } from '../../utils/largeTextMode';
import { inputShape } from './shape';
import { BackgroundContext, readableOn, themeColor, themeStyle, useBrandRole, useThemeMode } from './theme';

export const FONT = {
  regular: 'Anuphan_400Regular',
  medium: 'Anuphan_500Medium',
  semiBold: 'Anuphan_600SemiBold',
  bold: 'Anuphan_700Bold',
  heading: 'Mitr_500Medium',
};

export const FONT_FILES = {
  [FONT.regular]: require('@expo-google-fonts/anuphan/400Regular/Anuphan_400Regular.ttf'),
  [FONT.medium]: require('@expo-google-fonts/anuphan/500Medium/Anuphan_500Medium.ttf'),
  [FONT.semiBold]: require('@expo-google-fonts/anuphan/600SemiBold/Anuphan_600SemiBold.ttf'),
  [FONT.bold]: require('@expo-google-fonts/anuphan/700Bold/Anuphan_700Bold.ttf'),
  [FONT.heading]: require('@expo-google-fonts/mitr/500Medium/Mitr_500Medium.ttf'),
};

const isBold = (weight) => weight === 'bold' || Number(weight) >= 600;
const HEADING_MIN = 18;
const HEADING_LINE = 1.45; // วรรณยุกต์ซ้อนของ Mitr สูงกว่า Anuphan ถ้าบรรทัดเตี้ยกว่านี้จะถูกตัดบน Android

const familyFor = (weight) => {
  if (weight === 'bold' || Number(weight) >= 700) return FONT.semiBold;
  if (Number(weight) >= 500) return FONT.medium;
  return FONT.regular;
};

// เรียงชื่อยาวก่อน เพื่อให้อีโมจิแบบรวมหลายตัว (เช่น 👨‍🌾) จับคู่ได้ถูก
const ICON_PATTERN = new RegExp(
  `((?:${[...ICON_NAMES].sort((a, b) => b.length - a.length).join('|')})\\uFE0F?)`,
  'u'
);

// ปัดขนาดเล็กที่เขียนไว้หลากหลายให้เหลือไม่กี่ขนาด และไม่เล็กกว่า 14 (ยกเว้นตัวเลขในป้ายเล็ก) ให้ผู้สูงอายุอ่านออก
export const readableSize = (size) => {
  if (size >= 18) return size;
  if (size >= 16) return 17;
  if (size >= 14) return 16;
  if (size > 12) return 15;
  return size > 9 ? 14 : 12;
};
const LARGE_SCALE = 1.18;
const useTextScale = () => (useSyncExternalStore(subscribeLargeTextMode, getLargeTextMode, () => false) ? LARGE_SCALE : 1);
const enlarge = (flat, scale) => {
  if (!flat.fontSize) return null;
  const fontSize = Math.round(readableSize(flat.fontSize) * scale * 10) / 10;
  if (fontSize === flat.fontSize) return null;
  return flat.lineHeight ? { fontSize, lineHeight: Math.round((flat.lineHeight * fontSize) / flat.fontSize) } : { fontSize };
};

const InsideText = createContext(null);
const ICON_DEFAULT = '#1d6b4e'; // ไอคอนที่ไม่กำหนดสี ใช้สีเข้มของธีม

const iconSize = (fontSize) => Math.round(fontSize * 1.15);

const renderIcons = (children, size, color) => {
  if (Array.isArray(children)) {
    return children.map((child, index) => <Fragment key={child?.key ?? index}>{renderIcons(child, size, color)}</Fragment>);
  }
  if (typeof children !== 'string') return children;
  const parts = children.split(ICON_PATTERN);
  if (parts.length === 1) return children;
  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <View key={index} style={[styles.inline, { width: size, height: size }]}>
        <AppIcon name={part} size={size} color={color} />
      </View>
    ) : (
      part
    )
  );
};

const isOnlyIcon = (children) => {
  if (typeof children !== 'string') return false;
  const parts = children.split(ICON_PATTERN);
  return parts.length === 3 && !parts[0].trim() && !parts[2].trim();
};

export const Text = forwardRef(function Text({ style: rawStyle, children, ...props }, ref) {
  const parent = useContext(InsideText);
  const background = useContext(BackgroundContext);
  const dark = useThemeMode() === 'dark';
  const role = useBrandRole();
  const themed = themeStyle(rawStyle, dark, role);
  const flat = StyleSheet.flatten(themed) || {};
  const scale = useTextScale();
  const bigger = flat.fontSize || parent ? enlarge(flat, scale) : { fontSize: Math.round(16 * scale) };
  const fontSize = bigger?.fontSize ?? flat.fontSize ?? parent?.fontSize ?? 16;

  // ตัวอักษรที่กลืนกับพื้นหลัง (เช่น ตัวขาวบนปุ่มสีมิ้นต์) เปลี่ยนเป็นสีที่อ่านออก
  const ownBg = typeof flat.backgroundColor === 'string' ? flat.backgroundColor : null;
  const readable = flat.color ? readableOn(flat.color, ownBg || background) : null;
  const style = readable && readable !== flat.color ? [themed, { color: readable }] : themed;
  const color = readable ?? parent?.color;
  const iconColor = color ?? readableOn(themeColor(ICON_DEFAULT, 'text', dark, role), ownBg || background);

  // ช่องที่มีแต่ไอคอน (เมนู แถบล่าง ฯลฯ) วาดเป็นรูปตรงๆ จะจัดกึ่งกลางได้แม่นกว่า
  if (!parent && !props.onPress && !props.onLongPress && isOnlyIcon(children)) {
    const { margin, marginTop, marginBottom, marginLeft, marginRight, marginHorizontal, marginVertical, opacity, alignSelf } = flat;
    const size = iconSize(fontSize);
    return (
      <View
        {...props}
        style={{ margin, marginTop, marginBottom, marginLeft, marginRight, marginHorizontal, marginVertical, opacity, alignSelf }}
      >
        <AppIcon name={children.trim()} size={size} color={iconColor} />
      </View>
    );
  }

  // ข้อความซ้อนที่ไม่กำหนดน้ำหนัก ให้ใช้ฟอนต์เดียวกับข้อความแม่
  const heading = isBold(flat.fontWeight) && (flat.fontSize ?? 0) >= HEADING_MIN;
  const font = flat.fontWeight || !parent ? { fontFamily: heading ? FONT.heading : familyFor(flat.fontWeight), fontWeight: 'normal' } : null;
  const line = bigger?.lineHeight ?? flat.lineHeight;
  const tall = heading && line && line < fontSize * HEADING_LINE ? { lineHeight: Math.ceil(fontSize * HEADING_LINE) } : null;

  return (
    <RNText ref={ref} {...props} style={[style, bigger, font, tall]}>
      <InsideText.Provider value={{ fontSize, color }}>
        {renderIcons(children, iconSize(fontSize), iconColor)}
      </InsideText.Provider>
    </RNText>
  );
});

// ข้อความตัวอย่างในช่องกรอก: สีเดียวกันทุกหน้า อ่านออกแต่จางกว่าข้อความที่กรอกจริง
const PLACEHOLDER = { farmer: '#54705c', officer: '#52738a', committee: '#80607a' };

export const TextInput = forwardRef(function TextInput({ style: rawStyle, placeholderTextColor: _ignored, ...props }, ref) {
  const dark = useThemeMode() === 'dark';
  const role = useBrandRole();
  const themed = themeStyle(rawStyle, dark, role);
  const scale = useTextScale();
  const shape = inputShape(themed);
  const style = shape ? [themed, shape] : themed;
  const flat = StyleSheet.flatten(style) || {};
  return (
    <RNTextInput
      ref={ref}
      {...props}
      placeholderTextColor={dark ? '#9fb5a8' : PLACEHOLDER[role] || PLACEHOLDER.farmer}
      style={[style, enlarge(flat, scale), { fontFamily: familyFor(flat.fontWeight), fontWeight: 'normal' }]}
    />
  );
});

const styles = StyleSheet.create({
  inline: Platform.select({
    web: { display: 'inline-block', verticalAlign: 'middle' },
    default: { transform: [{ translateY: 3 }] },
  }),
});
