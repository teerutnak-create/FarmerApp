// Text และ TextInput ของแอป
// - ใช้ฟอนต์ IBM Plex Sans Thai Looped (เรียบ ทันสมัย และเป็นแบบมีหัว ผู้สูงอายุอ่านง่าย) ตามน้ำหนักตัวอักษร
// - อีโมจิในข้อความจะแสดงเป็นไอคอนของแอปแทน โดยตัวข้อความในโค้ดไม่เปลี่ยน
import { Fragment, createContext, forwardRef, useContext } from 'react';
import { Platform, StyleSheet, Text as RNText, TextInput as RNTextInput, View } from 'react-native';
import AppIcon, { ICON_NAMES } from './AppIcon';
import { mapColor, mapStyle, useThemeMode } from './theme';

export const FONT = {
  regular: 'IBMPlexSansThaiLooped_400Regular',
  semiBold: 'IBMPlexSansThaiLooped_600SemiBold',
  bold: 'IBMPlexSansThaiLooped_700Bold',
};

export const FONT_FILES = {
  [FONT.regular]: require('@expo-google-fonts/ibm-plex-sans-thai-looped/400Regular/IBMPlexSansThaiLooped_400Regular.ttf'),
  [FONT.semiBold]: require('@expo-google-fonts/ibm-plex-sans-thai-looped/600SemiBold/IBMPlexSansThaiLooped_600SemiBold.ttf'),
  [FONT.bold]: require('@expo-google-fonts/ibm-plex-sans-thai-looped/700Bold/IBMPlexSansThaiLooped_700Bold.ttf'),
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
  const dark = useThemeMode() === 'dark';
  const style = dark ? mapStyle(rawStyle) : rawStyle;
  const flat = StyleSheet.flatten(style) || {};
  const fontSize = flat.fontSize ?? parent?.fontSize ?? 14;

  const color = flat.color ?? parent?.color;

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
    <RNText ref={ref} {...props} style={[style, font]}>
      <InsideText.Provider value={{ fontSize, color }}>
        {renderIcons(children, iconSize(fontSize), isWhite(color))}
      </InsideText.Provider>
    </RNText>
  );
});

export const TextInput = forwardRef(function TextInput({ style: rawStyle, placeholderTextColor, ...props }, ref) {
  const dark = useThemeMode() === 'dark';
  const style = dark ? mapStyle(rawStyle) : rawStyle;
  const flat = StyleSheet.flatten(style) || {};
  return (
    <RNTextInput
      ref={ref}
      {...props}
      placeholderTextColor={dark && placeholderTextColor ? mapColor(placeholderTextColor, 'text') : placeholderTextColor}
      style={[style, { fontFamily: familyFor(flat.fontWeight), fontWeight: 'normal' }]}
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
