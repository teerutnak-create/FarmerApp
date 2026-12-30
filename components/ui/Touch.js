// ปุ่มกดของแอป ใช้แทน TouchableOpacity ได้ทันที (props เหมือนเดิมทุกอย่าง)
// ตอนกดปุ่มจะยุบลงเล็กน้อยและจางลงนิดหนึ่ง แล้วเด้งกลับเบาๆ เหมือนปุ่มบน iPhone
// เบาเครื่อง: ใช้ค่า Animated ตัวเดียวต่อปุ่ม และใช้ native driver บนมือถือ
import { forwardRef, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, StyleSheet } from 'react-native';
import { BRAND, lastBackground, themeStyle, useBrandRole, useThemeMode } from './theme';
import { WithBackground } from './Primitives';
import { buttonShape } from './shape';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const useNative = Platform.OS !== 'web';
const PRESS_DIM = 0.14;

// ปุ่มเล็กยุบมากหน่อย ปุ่มกว้าง/การ์ดยุบน้อยลงเพื่อไม่ให้ดูเหวี่ยง
const scaleFor = (width, height) => {
  const size = Math.max(width, height);
  if (size >= 280) return 0.985;
  if (size >= 120) return 0.96;
  return 0.92;
};

// ปุ่มหลักสีสด: มีขอบล่างเข้มให้ดูนูนน่ากด (เงาด้านใน จึงไม่ทำให้ขนาดปุ่มเปลี่ยน)
const EDGE = Object.fromEntries(Object.values(BRAND).map((family) => [family.accent, { boxShadow: `inset 0 -4px 0 ${family.leaf}` }]));
const raisedEdge = (flat, size) =>
  size && size.height >= 40 && size.width / size.height >= 1.3 && !flat.boxShadow && !flat.borderBottomWidth
    ? EDGE[lastBackground(flat)]
    : null;

// ปุ่มที่เตี้ยกว่า 44: ขยายพื้นที่กดออกด้านบน/ล่างข้างละไม่เกิน 6 (ไม่ให้ทับปุ่มข้างเคียง)
const easierHit = (size) => {
  const extra = size ? Math.min(6, Math.ceil((44 - size.height) / 2)) : 0;
  return extra > 0 ? { top: extra, bottom: extra } : undefined;
};

let reduceMotion = false;
AccessibilityInfo.isReduceMotionEnabled()
  .then((value) => {
    reduceMotion = Boolean(value);
  })
  .catch((error) => console.warn('Unable to read reduce motion setting:', error));

export const TouchableOpacity = forwardRef(function TouchableOpacity(
  { style: rawStyle, onPressIn, onPressOut, onLayout, activeOpacity, disabled, children, ...props },
  ref
) {
  const dark = useThemeMode() === 'dark';
  const role = useBrandRole();
  const themed = themeStyle(rawStyle, dark, role);
  // ขนาดจริงของปุ่ม ใช้เลือกทรงแคปซูล/วงกลม/การ์ดตามดีไซน์
  const [size, setSize] = useState(null);
  const shape = buttonShape(themed, size);
  const style = shape ? [themed, shape] : themed;
  const [press] = useState(() => new Animated.Value(0));
  // ระยะที่ปุ่มจะยุบ (ปรับตามขนาดปุ่มเมื่อวัดขนาดได้) เก็บเป็น Animated เพื่อไม่ต้อง render ใหม่
  const [squash] = useState(() => new Animated.Value(reduceMotion ? 0 : 0.04));
  const mounted = useRef(true);

  useEffect(
    () => () => {
      mounted.current = false;
    },
    []
  );

  const flat = StyleSheet.flatten(style) || {};
  const edge = raisedEdge(flat, size);
  const baseOpacity = flat.opacity ?? 1;
  const dim = activeOpacity !== undefined ? Math.min(0.5, Math.max(0, 1 - activeOpacity)) : PRESS_DIM;

  const animate = (toValue, bounce) => {
    if (!mounted.current) return;
    Animated.spring(press, {
      toValue,
      speed: toValue ? 60 : 22,
      bounciness: bounce,
      useNativeDriver: useNative,
    }).start();
  };

  const scale = Animated.subtract(1, Animated.multiply(press, squash));
  const opacity = press.interpolate({
    inputRange: [0, 1],
    outputRange: [baseOpacity, baseOpacity * (1 - dim)],
    extrapolate: 'clamp',
  });

  return (
    <AnimatedPressable
      ref={ref}
      hitSlop={easierHit(size)}
      {...props}
      disabled={disabled}
      style={[style, edge, { opacity, transform: [{ scale }] }]}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        squash.setValue(reduceMotion ? 0 : 1 - scaleFor(width, height));
        const w = Math.round(width);
        const h = Math.round(height);
        setSize((prev) => (prev && prev.width === w && prev.height === h ? prev : { width: w, height: h }));
        onLayout?.(event);
      }}
      onPressIn={(event) => {
        animate(1, 0);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        animate(0, 12);
        onPressOut?.(event);
      }}
    >
      {typeof children === 'function' ? children : <WithBackground style={style}>{children}</WithBackground>}
    </AnimatedPressable>
  );
});

export default TouchableOpacity;
