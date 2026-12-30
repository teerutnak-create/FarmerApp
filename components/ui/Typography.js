// Text และ TextInput ของแอป
// - ใช้ฟอนต์ IBM Plex Sans Thai Looped (เรียบ ทันสมัย และเป็นแบบมีหัว ผู้สูงอายุอ่านง่าย) ตามน้ำหนักตัวอักษร
// - อีโมจิในข้อความจะแสดงเป็นไอคอนของแอปแทน โดยตัวข้อความในโค้ดไม่เปลี่ยน
import { Fragment, createContext, forwardRef, useContext } from 'react';
import { Platform, StyleSheet, Text as RNText, TextInput as RNTextInput, View } from 'react-native';
import AppIcon, { ICON_NAMES } from './AppIcon';
import { inputShape } from './shape';
import { BackgroundContext, readableOn, themeStyle, useBrandRole, useThemeMode } from './theme';

export const FONT = {
  regular: 'Anuphan_400Regular',
  semiBold: 'Anuphan_600SemiBold',
  bold: 'Anuphan_700Bold',
};

export const FONT_FILES = {
  [FONT.regular]: require('@expo-google-fonts/anuphan/400Regular/Anuphan_400Regular.ttf'),
  [FONT.semiBold]: require('@expo-google-fonts/anuphan/600SemiBold/Anuphan_600SemiBold.ttf'),
  [FONT.bold]: require('@expo-google-fonts/anuphan/700Bold/Anuphan_700Bold.ttf'),
};

const familyFor = (weight) => {
  if (weight === 'bold' || Number(weight) >= 700) return FONT.bold;
  if (Number(weight) >= 500) return FONT.semiBold;
  return FONT.regular;
};

// เรียงชื่อยาวก่อน เพื่อให้อีโมจิแบบรวมหลายตัว (เช่น 👨‍🌾) จับคู่ได้ถูก
const ICON_PATTERN = new RegExp(
  `((?:${[...ICON_NAMES].sort((a, b) => b.length - a.length).join('|')})\\uFE0F?)`,
  'u'
);

// ตัวอักษรที่เขียนไว้เล็กกว่า 18 ขยายขึ้นตามสัดส่วน (ยิ่งเล็กยิ่งขยายมาก) ให้ผู้สูงอายุอ่านออกทุกหน้า
export const readableSize = (size) => (size >= 18 ? size : Math.round((size + (18 - size) * 0.35) * 10) / 10);
const enlarge = (flat) => {
  if (!flat.fontSize || flat.fontSize >= 18) return null;
  const fontSize = readableSize(flat.fontSize);
  return flat.lineHeight ? { fontSize, lineHeight: Math.round((flat.lineHeight * fontSize) / flat.fontSize) } : { fontSize };
};

const InsideText = createContext(null);

const iconSize = (fontSize) => Math.round(fontSize * 1.3);

// บนปุ่ม/หัวเว็บสีเข้ม (ตัวอักษรสีขาว) รองไอคอนด้วยวงกลมขาวให้มองเห็นชัด
const isWhite = (color) => /^#f{3}(f{3})?$/i.test(color ?? '');

const renderIcons = (children, size, onDark) => {
  if (Array.isArray(children)) {
    return children.map((child, index) => <Fragment key={child?.key ?? index}>{renderIcons(child, size, onDark)}</Fragment>);
  }
  if (typeof children !== 'string') return children;
  const parts = children.split(ICON_PATTERN);
  if (parts.length === 1) return children;
  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <View key={index} style={[styles.inline, { width: size, height: size }, onDark && styles.badge]}>
        <AppIcon name={part} size={onDark ? Math.round(size * 0.82) : size} />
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
  const bigger = enlarge(flat);
  const fontSize = bigger?.fontSize ?? flat.fontSize ?? parent?.fontSize ?? 14;

  // ตัวอักษรที่กลืนกับพื้นหลัง (เช่น ตัวขาวบนปุ่มสีมิ้นต์) เปลี่ยนเป็นสีที่อ่านออก
  const ownBg = typeof flat.backgroundColor === 'string' ? flat.backgroundColor : null;
  const readable = flat.color ? readableOn(flat.color, ownBg || background) : null;
  const style = readable && readable !== flat.color ? [themed, { color: readable }] : themed;
  const color = readable ?? parent?.color;

  // ช่องที่มีแต่ไอคอน (เมนู แถบล่าง ฯลฯ) วาดเป็นรูปตรงๆ จะจัดกึ่งกลางได้แม่นกว่า
  if (!parent && !props.onPress && !props.onLongPress && isOnlyIcon(children)) {
    const { margin, marginTop, marginBottom, marginLeft, marginRight, marginHorizontal, marginVertical, opacity, alignSelf } = flat;
    const size = iconSize(fontSize);
    return (
      <View
        {...props}
        style={{ margin, marginTop, marginBottom, marginLeft, marginRight, marginHorizontal, marginVertical, opacity, alignSelf }}
      >
        <AppIcon name={children.trim()} size={size} />
      </View>
    );
  }

  // ข้อความซ้อนที่ไม่กำหนดน้ำหนัก ให้ใช้ฟอนต์เดียวกับข้อความแม่
  const font = flat.fontWeight || !parent ? { fontFamily: familyFor(flat.fontWeight), fontWeight: 'normal' } : null;

  return (
    <RNText ref={ref} {...props} style={[style, bigger, font]}>
      <InsideText.Provider value={{ fontSize, color }}>
        {renderIcons(children, iconSize(fontSize), isWhite(color))}
      </InsideText.Provider>
    </RNText>
  );
});

// ข้อความตัวอย่างในช่องกรอก: สีเดียวกันทุกหน้า อ่านออกแต่จางกว่าข้อความที่กรอกจริง
const PLACEHOLDER = { farmer: '#54776a', officer: '#52738a', committee: '#7f6a3f' };

export const TextInput = forwardRef(function TextInput({ style: rawStyle, placeholderTextColor: _ignored, ...props }, ref) {
  const dark = useThemeMode() === 'dark';
  const role = useBrandRole();
  const themed = themeStyle(rawStyle, dark, role);
  const shape = inputShape(themed, props.multiline);
  const style = shape ? [themed, shape] : themed;
  const flat = StyleSheet.flatten(style) || {};
  return (
    <RNTextInput
      ref={ref}
      {...props}
      placeholderTextColor={dark ? '#9fb5a8' : PLACEHOLDER[role] || PLACEHOLDER.farmer}
      style={[style, enlarge(flat), { fontFamily: familyFor(flat.fontWeight), fontWeight: 'normal' }]}
    />
  );
});

const styles = StyleSheet.create({
  badge: { backgroundColor: '#ffffff', borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  inline: Platform.select({
    web: { display: 'inline-block', verticalAlign: 'middle' },
    default: { transform: [{ translateY: 3 }] },
  }),
});
