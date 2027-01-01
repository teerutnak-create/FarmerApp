// ส่วนประกอบพื้นฐานที่รองรับธีมของแอป (ใช้แทนของ react-native ได้เลย)
// - แปลงสีเดิมเป็นสีของธีม (เขียวมิ้นต์/ฟ้า) และธีมมืด
// - ส่งสีพื้นหลังต่อให้ Text เลือกสีตัวอักษรที่อ่านออก
import { forwardRef, useContext, useState } from 'react';
import {
  ActivityIndicator as RNActivityIndicator,
  KeyboardAvoidingView as RNKeyboardAvoidingView,
  SafeAreaView as RNSafeAreaView,
  ScrollView as RNScrollView,
  Switch as RNSwitch,
  View as RNView,
} from 'react-native';
import { boxShape, quietBox } from './shape';
import { BackgroundContext, lastBackground, themeColor, themeStyle, useBrandRole, useThemeMode } from './theme';

// ครอบลูกด้วยสีพื้นหลังของกล่องนี้ (ถ้ามี) เพื่อให้ข้อความด้านในรู้ว่าอยู่บนสีอะไร
export function WithBackground({ style, children }) {
  const parent = useContext(BackgroundContext);
  const bg = lastBackground(style);
  if (!bg || bg === parent) return children;
  return <BackgroundContext.Provider value={bg}>{children}</BackgroundContext.Provider>;
}

export const View = forwardRef(function View({ style, children, onLayout, ...props }, ref) {
  const dark = useThemeMode() === 'dark';
  const role = useBrandRole();
  const themed = themeStyle(style, dark, role);
  // กล่องที่มีพื้นสี: เตี้ยเป็นแคปซูล สูงเป็นการ์ดมุม 16
  const [height, setHeight] = useState(null);
  const hasBackground = lastBackground(themed);
  const { shape, measure } = hasBackground ? boxShape(themed, height) : { shape: null, measure: false };
  const quiet = hasBackground ? quietBox(themed) : null;
  const handleLayout = measure
    ? (event) => {
        const h = Math.round(event.nativeEvent.layout.height);
        setHeight((prev) => (prev === h ? prev : h));
        onLayout?.(event);
      }
    : onLayout;
  return (
    <RNView ref={ref} {...props} onLayout={handleLayout} style={shape || quiet ? [themed, shape, quiet] : themed}>
      <WithBackground style={themed}>{children}</WithBackground>
    </RNView>
  );
});

export const SafeAreaView = forwardRef(function SafeAreaView({ style, children, ...props }, ref) {
  const dark = useThemeMode() === 'dark';
  const role = useBrandRole();
  const themed = themeStyle(style, dark, role);
  return (
    <RNSafeAreaView ref={ref} {...props} style={themed}>
      <WithBackground style={themed}>{children}</WithBackground>
    </RNSafeAreaView>
  );
});

export const KeyboardAvoidingView = forwardRef(function KeyboardAvoidingView({ style, children, ...props }, ref) {
  const dark = useThemeMode() === 'dark';
  const role = useBrandRole();
  const themed = themeStyle(style, dark, role);
  return (
    <RNKeyboardAvoidingView ref={ref} {...props} style={themed}>
      <WithBackground style={themed}>{children}</WithBackground>
    </RNKeyboardAvoidingView>
  );
});

export const ScrollView = forwardRef(function ScrollView({ style, contentContainerStyle, children, ...props }, ref) {
  const dark = useThemeMode() === 'dark';
  const role = useBrandRole();
  const themed = themeStyle(style, dark, role);
  const themedContent = themeStyle(contentContainerStyle, dark, role);
  return (
    <RNScrollView ref={ref} {...props} style={themed} contentContainerStyle={themedContent}>
      <WithBackground style={themed}>
        <WithBackground style={themedContent}>{children}</WithBackground>
      </WithBackground>
    </RNScrollView>
  );
});

export const Switch = forwardRef(function Switch({ trackColor, thumbColor, ...props }, ref) {
  const dark = useThemeMode() === 'dark';
  const role = useBrandRole();
  const track = trackColor
    ? {
        ...trackColor,
        false: trackColor.false ? themeColor(trackColor.false, 'bg', dark, role) : trackColor.false,
        true: trackColor.true ? themeColor(trackColor.true, 'line', false, role) : trackColor.true,
      }
    : trackColor;
  return <RNSwitch ref={ref} {...props} trackColor={track} thumbColor={thumbColor} />;
});

export const ActivityIndicator = forwardRef(function ActivityIndicator({ color, ...props }, ref) {
  const dark = useThemeMode() === 'dark';
  const role = useBrandRole();
  return <RNActivityIndicator ref={ref} {...props} color={color ? themeColor(color, 'text', dark, role) : color} />;
});
