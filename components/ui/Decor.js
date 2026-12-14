// ของตกแต่ง: พื้นไล่สี และภาพเคลื่อนไหวเบาๆ บนส่วนหัว
// ออกแบบให้เบาเครื่อง: เคลื่อนไหวเพียงไม่กี่ชิ้น ใช้ native driver และปิดเมื่อผู้ใช้ตั้งค่าลดการเคลื่อนไหว
import { useEffect, useId, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

export const GRADIENTS = {
  farmer: ['#2f9e58', '#4cbb5f', '#8ed16a'],
  officer: ['#1565c0', '#2589dc', '#5cbcf0'],
  button: ['#43b863', '#23864a'],
  page: ['#eefbe6', '#f8fdf3', '#fffaf0'],
};

const FILL = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 };

// พื้นไล่สี วางเป็นลูกตัวแรกของกล่อง (กล่องควรมี overflow: 'hidden' ถ้ามีมุมมน)
export function Gradient({ colors, diagonal = true }) {
  const id = `g${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <View style={styles.fill}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2={diagonal ? '1' : '0'} y2="1">
            {colors.map((color, index) => (
              <Stop key={color} offset={index / (colors.length - 1)} stopColor={color} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

// มิติสำหรับการ์ดไล่สี: เงามันด้านบน วงกลมโปร่งแสงที่มุม จุดลาย และกรอบเส้นในอีกชั้น
// วางต่อจาก <Gradient /> ในกล่องที่มี overflow: 'hidden'; radius = มุมโค้งของกล่อง
export function CardShine({ radius = 24, ring = true, dots = true }) {
  const id = `s${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <View style={styles.fill}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#ffffff" stopOpacity="0.22" />
            <Stop offset="0.45" stopColor="#ffffff" stopOpacity="0.04" />
            <Stop offset="1" stopColor="#000000" stopOpacity="0.10" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
      <View style={[styles.blob, styles.blobTop]} />
      <View style={[styles.blob, styles.blobBottom]} />
      {dots && (
        <Svg style={styles.dots} width="84" height="48" viewBox="0 0 84 48">
          {[0, 1, 2, 3].map((row) =>
            [0, 1, 2, 3, 4, 5, 6].map((col) => (
              <Circle key={`${row}-${col}`} cx={6 + col * 12} cy={6 + row * 12} r="1.8" fill="#ffffff" opacity={0.28 - row * 0.05} />
            ))
          )}
        </Svg>
      )}
      {ring && <View style={[styles.ring, { borderRadius: Math.max(radius - 5, 8) }]} />}
    </View>
  );
}

const useSway = (duration) => {
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let loop = null;
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduceMotion) => {
        if (!active || reduceMotion) return;
        const step = (toValue) =>
          Animated.timing(value, {
            toValue,
            duration,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: Platform.OS !== 'web',
          });
        loop = Animated.loop(Animated.sequence([step(1), step(0)]));
        loop.start();
      })
      .catch((error) => console.warn('Unable to read reduce motion setting:', error));
    return () => {
      active = false;
      loop?.stop();
    };
  }, [value, duration]);
  return value;
};

function RiceSprig({ height, right, duration }) {
  const sway = useSway(duration);
  return (
    <Animated.View
      style={{
        position: 'absolute',
        right,
        bottom: -4,
        opacity: 0.55,
        transformOrigin: 'bottom',
        transform: [{ rotate: sway.interpolate({ inputRange: [0, 1], outputRange: ['-6deg', '7deg'] }) }],
      }}
    >
      <Svg width={height * 0.6} height={height} viewBox="0 0 36 60">
        <Path d="M18 60C17 40 18 24 22 10M18 52C14 40 8 36 2 36" stroke="#e9ffd9" strokeWidth="2" fill="none" strokeLinecap="round" />
        {[
          [22, 9], [25, 16], [18, 17], [26, 24], [17, 26], [24, 32], [16, 34],
        ].map(([x, y]) => (
          <Ellipse key={`${x}-${y}`} cx={x} cy={y} rx="3" ry="5" fill="#ffe27a" />
        ))}
      </Svg>
    </Animated.View>
  );
}

// พระอาทิตย์ เนินนา และรวงข้าวไหว สำหรับการ์ดส่วนหัว
export function HeaderDecor({ small = false }) {
  const float = useSway(3200);
  return (
    <View style={styles.decor}>
      {!small && (
        <Svg style={styles.hills} width="100%" height="56" viewBox="0 0 300 56" preserveAspectRatio="none">
          <Path d="M0 34Q70 6 150 30T300 22V56H0Z" fill="#ffffff" opacity="0.12" />
          <Path d="M0 46Q90 22 180 42T300 38V56H0Z" fill="#ffffff" opacity="0.16" />
        </Svg>
      )}
      <Animated.View
        style={{
          position: 'absolute',
          right: small ? 70 : 84,
          top: small ? -18 : -22,
          transform: [{ translateY: float.interpolate({ inputRange: [0, 1], outputRange: [0, 6] }) }],
        }}
      >
        <Svg width="64" height="64">
          <Circle cx="32" cy="32" r="30" fill="#fff3a6" opacity="0.28" />
          <Circle cx="32" cy="32" r="18" fill="#ffe66d" opacity="0.65" />
        </Svg>
      </Animated.View>
      <RiceSprig height={small ? 40 : 58} right={8} duration={2600} />
      {!small && <RiceSprig height={42} right={34} duration={3100} />}
    </View>
  );
}

const styles = StyleSheet.create({
  // zIndex -1: อยู่หลังเนื้อหาในกล่องเสมอ แต่ยังอยู่เหนือสีพื้นของกล่อง
  fill: { ...FILL, zIndex: -1, pointerEvents: 'none' },
  decor: { ...FILL, zIndex: -1, overflow: 'hidden', pointerEvents: 'none' },
  hills: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  blob: { position: 'absolute', borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.10)' },
  blobTop: { width: 190, height: 190, top: -90, right: -60 },
  blobBottom: { width: 140, height: 140, bottom: -80, left: -40, backgroundColor: 'rgba(255,255,255,0.07)' },
  dots: { position: 'absolute', top: 12, right: 14 },
  ring: { position: 'absolute', top: 5, left: 5, right: 5, bottom: 5, borderWidth: 1, borderColor: 'rgba(255,255,255,0.30)' },
});
