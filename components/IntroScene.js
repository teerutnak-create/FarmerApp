// ฉากอินโทร "จากเมล็ดสู่รวงทอง" ของหน้าล็อกอิน (ธีมทุ่งรวงทอง สไตล์กระดาษตัด)
// - RicePlant: เมล็ดหล่นลงดิน แล้วงอกเป็นรวงข้าวตามเวลา (วินาที)
// - SceneBackground: ท้องฟ้า เมฆ เนินนา และชั้นดิน เลื่อนขึ้นมาซ้อนกัน แล้วมีเปลือกข้าวปลิว
// - IntroTitle / GlowCard / ShineButton: ชื่อแอป การ์ดฟอร์ม และปุ่ม
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { TouchableOpacity } from './ui/Touch';
import { FONT, Text } from './ui/Typography';
import { ACTION_BUTTON } from './ui/theme';
import Svg, { Circle, Ellipse, G, Line, Path } from 'react-native-svg';

const USE_NATIVE_DRIVER = Platform.OS !== 'web';
const FILL = { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 };

// เวลา (วินาที) ที่ต้นข้าวโตเต็มที่ และเวลาที่เริ่มยกต้นข้าวขึ้นไปด้านบน
const GROW_END = 5.4;
export const REVEAL_AT = 5.2;
// ความยาวช่วงเปิดตัวชื่อแอปและฟอร์ม (วินาที)
export const REVEAL_DURATION = 3.4;

// พื้นที่วาดของต้นข้าว และจุดกึ่งกลางที่ใช้จัดวาง
const BOX = { x: -85, y: -30, w: 560, h: 760 };
export const PLANT = { width: 340, height: 520, cx: 195, cy: 340 };

const clamp = (value) => Math.min(1, Math.max(0, value));
const progress = (time, start, duration) => clamp((time - start) / duration);
const easeOut = (p) => 1 - (1 - p) ** 3;

export const cubicPoint = ([a, b, c, d], t, axis) => {
  const u = 1 - t;
  return u * u * u * a[axis] + 3 * u * u * t * b[axis] + 3 * u * t * t * c[axis] + t * t * t * d[axis];
};
export const cubicSlope = ([a, b, c, d], t, axis) => {
  const u = 1 - t;
  return 3 * u * u * (b[axis] - a[axis]) + 6 * u * t * (c[axis] - b[axis]) + 3 * t * t * (d[axis] - c[axis]);
};
const toCurve = (points) => {
  let length = 0;
  let previous = points[0];
  for (let i = 1; i <= 40; i += 1) {
    const next = [cubicPoint(points, i / 40, 0), cubicPoint(points, i / 40, 1)];
    length += Math.hypot(next[0] - previous[0], next[1] - previous[1]);
    previous = next;
  }
  const [a, b, c, d] = points;
  return { d: `M${a} C${b} ${c} ${d}`, length: Math.ceil(length) + 1 };
};

export const STEMS = [
  { p: [[195, 520], [192, 420], [186, 300], [205, 212]], color: '#2f8a45', width: 5, dur: 1.7, delay: 1.5 },
  { p: [[205, 212], [228, 150], [268, 160], [296, 238]], color: '#a9740a', width: 2.4, dur: 1.1, delay: 2.7 },
  { p: [[190, 520], [182, 430], [154, 342], [126, 288]], color: '#3b9a4c', width: 4.2, dur: 1.5, delay: 1.8 },
  { p: [[126, 288], [98, 236], [66, 246], [46, 316]], color: '#a9740a', width: 2.2, dur: 1, delay: 2.9 },
  { p: [[200, 520], [210, 440], [234, 376], [264, 328]], color: '#3b9a4c', width: 4.2, dur: 1.5, delay: 1.95 },
  { p: [[264, 328], [294, 282], [330, 292], [348, 358]], color: '#a9740a', width: 2.2, dur: 1, delay: 3.05 },
  { p: [[194, 516], [170, 440], [120, 408], [44, 418]], color: '#4fa64f', width: 8, dur: 1.2, delay: 1.65 },
  { p: [[197, 516], [226, 450], [284, 420], [360, 432]], color: '#7cc05c', width: 8, dur: 1.2, delay: 1.8 },
  { p: [[193, 518], [178, 420], [150, 380], [100, 360]], color: '#2f8a45', width: 6, dur: 1.2, delay: 2.1 },
  { p: [[197, 518], [204, 416], [240, 352], [300, 262]], color: '#2f8a45', width: 4, dur: 1.4, delay: 2.2 },
  { p: [[192, 520], [176, 480], [136, 466], [80, 478]], color: '#4fa64f', width: 6, dur: 1, delay: 2 },
].map((stem) => ({ ...stem, ...toCurve(stem.p) }));

const ROOTS = [
  [[195, 522], [176, 545], [140, 540], [108, 566]],
  [[195, 522], [214, 548], [250, 542], [288, 562]],
  [[195, 522], [190, 552], [168, 566], [164, 596]],
  [[195, 522], [202, 550], [224, 566], [222, 598]],
  [[150, 543], [132, 560], [130, 578], [112, 590]],
  [[246, 544], [262, 564], [276, 568], [280, 590]],
].map((points, i) => ({ ...toCurve(points), delay: 1.3 + i * 0.12 }));

const GRAIN_COLORS = ['#f2ae1c', '#de930f', '#bf7606'];
const GRAINS = [
  { stem: 1, count: 20, start: 3.2 },
  { stem: 3, count: 15, start: 3.5 },
  { stem: 5, count: 15, start: 3.7 },
].flatMap(({ stem, count, start }) => {
  const points = STEMS[stem].p;
  return Array.from({ length: count }, (_, i) => {
    const t = 0.16 + (i / (count - 1)) * 0.84;
    const tx = cubicSlope(points, t, 0);
    const ty = cubicSlope(points, t, 1);
    const length = Math.hypot(tx, ty) || 1;
    const side = i % 2 ? 1 : -1;
    const offset = i === count - 1 ? 0 : 7.5;
    return {
      key: `${stem}-${i}`,
      x: cubicPoint(points, t, 0) + (-ty / length) * offset * side,
      y: cubicPoint(points, t, 1) + (tx / length) * offset * side,
      rotate: (Math.atan2(ty, tx) * 180) / Math.PI - 90 - side * 24,
      color: GRAIN_COLORS[i % 3],
      delay: start + i * 0.065,
    };
  });
});

// เศษดินและใบไม้กระดาษที่กระเด็นขึ้นตอนเมล็ดตกถึงดิน
const BURST_COLORS = ['#a9703d', '#4fa64f', '#ffc222', '#8a5a32', '#f08c7a'];
const BURST = Array.from({ length: 20 }, (_, i) => ({
  angle: ((200 + i * 7.4) * Math.PI) / 180,
  reach: 90 + ((i * 53) % 90),
  size: 5 + (i % 4) * 1.6,
  dur: 0.95 + (i % 5) * 0.13,
  color: BURST_COLORS[i % BURST_COLORS.length],
}));

// แฉกแสงกระดาษตัดรอบดวงอาทิตย์
const SUN = { x: 195, y: 250 };
const RAYS = Array.from({ length: 16 }, (_, i) => {
  const point = (degrees, radius) => {
    const angle = (degrees * Math.PI) / 180;
    return `${(SUN.x + Math.cos(angle) * radius).toFixed(1)} ${(SUN.y + Math.sin(angle) * radius).toFixed(1)}`;
  };
  return `M${point(i * 22.5 - 5, 172)}L${point(i * 22.5, 206)}L${point(i * 22.5 + 5, 172)}Z`;
}).join('');

// วนค่า 0 -> 1 ไปเรื่อยๆ
const useLoop = (duration, delay = 0) => {
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(value, {
        toValue: 1,
        duration,
        easing: Easing.linear,
        useNativeDriver: USE_NATIVE_DRIVER,
      })
    );
    let active = true;
    let timer = null;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduceMotion) => {
        if (active && !reduceMotion) timer = setTimeout(() => loop.start(), delay);
      });
    return () => {
      active = false;
      clearTimeout(timer);
      loop.stop();
    };
  }, [value, duration, delay]);
  return value;
};

const useGrowClock = (finished) => {
  const [time, setTime] = useState(0);
  useEffect(() => {
    if (finished) return undefined;
    let frame;
    let startedAt = null;
    let drawn = 0;
    const tick = (now) => {
      if (startedAt === null) startedAt = now;
      const elapsed = Math.min(GROW_END, (now - startedAt) / 1000);
      // วาดประมาณ 30 เฟรมต่อวินาที ลดภาระของมือถือรุ่นเก่า
      if (elapsed - drawn >= 0.032 || elapsed === GROW_END) {
        drawn = elapsed;
        setTime(elapsed);
      }
      if (elapsed < GROW_END) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [finished]);
  return finished ? GROW_END : time;
};

export function RicePlant({ scale, finished }) {
  const time = useGrowClock(finished);
  const spin = useLoop(60000);
  const sway = useLoop(5500);

  const size = { width: BOX.w * scale, height: BOX.h * scale };
  const viewBox = `${BOX.x} ${BOX.y} ${BOX.w} ${BOX.h}`;
  const origin = (x, y) => `${(x - BOX.x) * scale}px ${(y - BOX.y) * scale}px`;

  // ดวงอาทิตย์ค่อยๆ โตขึ้นหลังรวงข้าว
  const sun = easeOut(progress(time, 2.4, 1.6));
  const rays = easeOut(progress(time, 3.6, 0.9));
  const mound = easeOut(progress(time, 1.15, 0.5));

  // เมล็ดหล่น: เร่งลงเรื่อยๆ และหมุนไปด้วย
  const fall = progress(time, 0.15, 1);
  const seedY = 520 - 560 * (1 - fall * fall);
  const seedX = SUN.x + 26 * Math.sin(fall * Math.PI);

  return (
    <View style={size}>
      {/* ดวงอาทิตย์กระดาษ */}
      {sun > 0 && (
        <Animated.View
          style={[
            styles.layer,
            {
              transformOrigin: origin(SUN.x, SUN.y),
              transform: [
                { rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) },
              ],
            },
          ]}
        >
          <Svg {...size} viewBox={viewBox}>
            <Circle cx={SUN.x} cy={SUN.y} r={160 * sun} fill="#fff1c2" />
            <Circle cx={SUN.x} cy={SUN.y} r={138 * sun} fill="#ffe08a" />
            <Path d={RAYS} fill="#ffc222" opacity={rays} />
          </Svg>
        </Animated.View>
      )}

      {/* ราก */}
      <Svg {...size} viewBox={viewBox} style={styles.layer}>
        {ROOTS.map((root) => {
          const drawn = easeOut(progress(time, root.delay, 1.3));
          return drawn > 0 ? (
            <Path
              key={root.d}
              d={root.d}
              fill="none"
              stroke="#6b4020"
              strokeWidth="2.4"
              strokeLinecap="round"
              opacity={0.75}
              strokeDasharray={[root.length, root.length]}
              strokeDashoffset={root.length * (1 - drawn)}
            />
          ) : null;
        })}
      </Svg>

      {/* ลำต้น ใบ และเมล็ดข้าว (ไหวตามลม) */}
      <Animated.View
        style={[
          styles.layer,
          {
            transformOrigin: origin(195, 520),
            transform: [
              {
                rotate: sway.interpolate({
                  inputRange: [0, 0.25, 0.5, 0.75, 1],
                  outputRange: ['0deg', '1.8deg', '0deg', '-1.8deg', '0deg'],
                }),
              },
            ],
          },
        ]}
      >
        <Svg {...size} viewBox={viewBox}>
          {STEMS.map((stem) => {
            const drawn = easeOut(progress(time, stem.delay, stem.dur));
            return drawn > 0 ? (
              <Path
                key={stem.d}
                d={stem.d}
                fill="none"
                stroke={stem.color}
                strokeWidth={stem.width}
                strokeLinecap="round"
                strokeDasharray={[stem.length, stem.length]}
                strokeDashoffset={stem.length * (1 - drawn)}
              />
            ) : null;
          })}
          {GRAINS.map((grain) => {
            const p = progress(time, grain.delay, 0.55);
            if (p <= 0) return null;
            const pop = p < 0.65 ? (p / 0.65) * 1.9 : 1.9 - ((p - 0.65) / 0.35) * 0.9;
            return (
              <G key={grain.key} transform={`translate(${grain.x} ${grain.y}) rotate(${grain.rotate}) scale(${pop})`}>
                <Ellipse cx="0" cy="0" rx="4.6" ry="9.5" fill={grain.color} />
                <Line x1="0" y1="-9" x2="0" y2="-17" stroke="#8f5f08" strokeWidth="0.8" />
              </G>
            );
          })}
        </Svg>
      </Animated.View>

      {/* กองดิน เศษดินกระเด็น และเมล็ดพันธุ์ที่หล่นลงมา */}
      <Svg {...size} viewBox={viewBox} style={styles.layer}>
        <Path
          d={`M${SUN.x - 84 * mound} 530Q${SUN.x - 40 * mound} ${530 - 26 * mound} ${SUN.x} ${530 - 26 * mound}T${SUN.x + 84 * mound} 530Q${SUN.x} 546 ${SUN.x - 84 * mound} 530Z`}
          fill="#a9703d"
          opacity={mound}
        />
        {BURST.map((bit) => {
          const p = progress(time, 1.15, bit.dur);
          if (p <= 0 || p >= 1) return null;
          const x = SUN.x + Math.cos(bit.angle) * bit.reach * easeOut(p);
          const y = 520 + Math.sin(bit.angle) * bit.reach * 1.5 * (4 * p * (1 - p)) + 20 * p;
          return (
            <Ellipse
              key={bit.angle}
              cx="0"
              cy="0"
              rx={bit.size}
              ry={bit.size * 0.55}
              fill={bit.color}
              opacity={p > 0.8 ? (1 - p) / 0.2 : 1}
              transform={`translate(${x} ${y}) rotate(${p * 420 + bit.reach})`}
            />
          );
        })}
        {fall > 0 && fall < 1 && (
          <G>
            {[-12, 0, 12].map((dx) => (
              <Line key={dx} x1={seedX + dx} y1={seedY - 34} x2={seedX + dx} y2={seedY - 60 - (12 - Math.abs(dx)) * 2} stroke="#ffffff" strokeWidth="4" strokeLinecap="round" />
            ))}
            <G transform={`translate(${seedX} ${seedY}) rotate(${fall * 540})`}>
              <Ellipse cx="0" cy="0" rx="10" ry="20" fill="#de930f" />
              <Path d="M0 -20Q5 0 0 20" fill="none" stroke="#8f5f08" strokeWidth="2" />
            </G>
          </G>
        )}
      </Svg>
    </View>
  );
}

// เปลือกข้าวและใบไม้ที่ปลิวตามลม
const HUSK_COLORS = ['#ffc222', '#8ccb6b', '#f08c7a', '#ffffff'];
// อยู่ริมซ้ายและขวา ไม่ให้ปลิวผ่านชื่อแอปและข้อความ
const HUSKS = Array.from({ length: Platform.OS === 'web' ? 10 : 6 }, (_, i) => ({
  left: `${(i % 2 ? 86 : 0) + ((i * 7) % 6)}%`,
  size: 8 + (i % 3) * 3,
  duration: 9000 + (i % 5) * 1700,
  delay: (i % 7) * 1100,
  color: HUSK_COLORS[i % HUSK_COLORS.length],
}));

function Husk({ left, size, duration, delay, color, distance }) {
  const value = useLoop(duration, delay);
  return (
    <Animated.View
      style={{
        position: 'absolute',
        top: -30,
        left,
        width: size,
        height: size * 1.9,
        borderRadius: size,
        backgroundColor: color,
        transform: [
          { translateY: value.interpolate({ inputRange: [0, 1], outputRange: [0, distance + 60] }) },
          { translateX: value.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, 14, 2, 18, 8] }) },
          { rotate: value.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '540deg'] }) },
        ],
      }}
    />
  );
}

function Cloud({ width, duration, style }) {
  const value = useLoop(duration);
  return (
    <Animated.View
      style={[
        styles.layer,
        style,
        { transform: [{ translateX: value.interpolate({ inputRange: [0, 0.5, 1], outputRange: [-14, 22, -14] }) }] },
      ]}
    >
      <Svg width={width} height={width * 0.42} viewBox="0 0 100 42">
        <Path d="M14 42a14 14 0 0 1 3-27a22 22 0 0 1 41-5a16 16 0 0 1 24 12a10.5 10.5 0 0 1 5 20z" fill="#ffffff" />
      </Svg>
    </Animated.View>
  );
}

// ชั้นกระดาษของทุ่งนา จากไกลมาใกล้ · top = ขอบบนเทียบกับผิวดิน (px) · slide = ระยะที่เลื่อนขึ้นมาตอนเปิดฉาก
const LAYERS = [
  { key: 'far', top: -150, slide: 220, color: '#bfe3a0', d: 'M0 44Q60 8 130 30T270 22T400 34V60H0z' },
  { key: 'mid', top: -92, slide: 300, color: '#8ccb6b', d: 'M0 20Q80 50 170 22T330 24Q370 32 400 16V60H0z' },
  { key: 'near', top: -46, slide: 380, color: '#4fa64f', d: 'M0 34Q90 4 190 28T400 16V60H0z' },
  { key: 'soil', top: -6, slide: 460, color: '#c99662', d: 'M0 12Q70 2 150 9T300 6T400 12V60H0z' },
];
const LAYER_HEAD = 60;

// ground = ระยะจากขอบบนจอถึงผิวดิน ให้ตรงกับโคนต้นข้าว
export function SceneBackground({ finished, ground }) {
  const { height } = useWindowDimensions();
  const [rise] = useState(() => new Animated.Value(finished ? 1 : 0));

  useEffect(() => {
    if (finished) {
      rise.setValue(1);
      return undefined;
    }
    const animation = Animated.timing(rise, {
      toValue: 1,
      duration: 1000,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    animation.start();
    return () => animation.stop();
  }, [finished, rise]);

  return (
    <View style={styles.background}>
      <Cloud width={120} duration={26000} style={{ left: -18, top: 92 }} />
      <Cloud width={92} duration={32000} style={{ left: '74%', top: 168 }} />
      {LAYERS.map((layer) => (
        <Animated.View
          key={layer.key}
          style={[
            styles.land,
            {
              top: ground + layer.top,
              height: Math.max(LAYER_HEAD, height - ground - layer.top + 80),
              transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [layer.slide, 0] }) }],
            },
          ]}
        >
          <Svg width="100%" height={LAYER_HEAD} viewBox="0 0 400 60" preserveAspectRatio="none">
            <Path d={layer.d} fill="#ffffff" opacity="0.55" transform="translate(0 -3)" />
            <Path d={layer.d} fill={layer.color} />
          </Svg>
          <View style={{ flex: 1, marginTop: -1, backgroundColor: layer.color }} />
        </Animated.View>
      ))}
      {HUSKS.map((husk, i) => (
        // เปลือกข้าวเริ่มปลิวหลังต้นข้าวโตแล้ว
        <Husk key={i} {...husk} distance={height} delay={husk.delay + (finished ? 0 : 3400)} />
      ))}
    </View>
  );
}

const appear = (reveal, from, duration, outputRange) =>
  reveal.interpolate({
    inputRange: [from, from + duration],
    outputRange,
    extrapolate: 'clamp',
  });

const STEPS = ['ปลูก', 'ดูแล', 'เก็บเกี่ยว', 'ตรวจสอบ'];

// ชื่อแอปและเส้นตรวจสอบย้อนกลับ โดย reveal คือเวลาเป็นวินาที
export function IntroTitle({ reveal }) {
  const word = (from) => ({
    opacity: appear(reveal, from, 0.8, [0, 1]),
    transform: [
      { translateY: appear(reveal, from, 0.8, [34, 0]) },
      { scale: appear(reveal, from, 0.8, [1.7, 1]) },
    ],
  });

  return (
    <View style={styles.titleBlock}>
      <View style={styles.titleRow} accessible accessibilityRole="header" accessibilityLabel="แปลงใจ">
        <Animated.Text style={[styles.title, word(0.4)]}>แปลง</Animated.Text>
        <Animated.Text style={[styles.title, styles.titleAccent, word(0.75)]}>ใจ</Animated.Text>
      </View>
      <Animated.Text
        style={[
          styles.subtitle,
          {
            opacity: appear(reveal, 1.1, 0.9, [0, 1]),
            transform: [{ translateY: appear(reveal, 1.1, 0.9, [22, 0]) }],
          },
        ]}
      >
        จากเมล็ดพันธุ์ สู่รวงข้าวที่ตรวจสอบย้อนกลับได้
      </Animated.Text>

      <View style={styles.steps}>
        <Animated.View
          style={[styles.stepLine, { transform: [{ scaleX: appear(reveal, 1.5, 1.2, [0, 1]) }] }]}
        />
        {STEPS.map((label, i) => {
          const from = 1.5 + i * 0.36;
          return (
            <Animated.View key={label} style={[styles.step, { opacity: appear(reveal, from, 0.5, [0, 1]) }]}>
              <Animated.View
                style={[styles.stepDot, { transform: [{ scale: appear(reveal, from, 0.5, [0, 1]) }] }]}
              />
              <Text style={styles.stepLabel}>{label}</Text>
            </Animated.View>
          );
        })}
      </View>
    </View>
  );
}

// การ์ดกระดาษที่ใส่ฟอร์ม
export function GlowCard({ children }) {
  return <View style={styles.card}>{children}</View>;
}

// ปุ่มหลักสีรวงทอง
export function ShineButton({ label, onPress }) {
  return (
    <TouchableOpacity style={styles.button} onPress={onPress} accessibilityRole="button" activeOpacity={0.85}>
      <Text style={styles.buttonText}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', top: 0, left: 0 },
  background: { ...FILL, overflow: 'hidden', pointerEvents: 'none', backgroundColor: '#a9ddf0' },
  land: { position: 'absolute', left: 0, right: 0 },

  titleBlock: { alignItems: 'center', alignSelf: 'stretch' },
  titleRow: { flexDirection: 'row', gap: 3 },
  title: { fontFamily: FONT.heading, fontSize: 50, lineHeight: 74, fontWeight: 'normal', color: '#17301f' },
  titleAccent: {
    backgroundColor: '#ffc222',
    borderRadius: 18,
    overflow: 'hidden',
    paddingHorizontal: 12,
  },
  subtitle: { fontFamily: FONT.medium, fontSize: 17, lineHeight: 26, color: '#17301f', textAlign: 'center' },
  steps: { flexDirection: 'row', alignSelf: 'stretch', marginTop: 14, marginBottom: 14 },
  stepLine: {
    position: 'absolute',
    top: 9,
    left: '12.5%',
    right: '12.5%',
    height: 2,
    backgroundColor: '#17693a',
    transformOrigin: 'left',
  },
  step: { flex: 1, alignItems: 'center', gap: 6 },
  stepDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 3,
    borderColor: '#17693a',
    backgroundColor: '#ffc222',
  },
  stepLabel: { fontSize: 15, fontWeight: '600', color: '#17301f' },

  card: {
    alignSelf: 'stretch', borderRadius: 24, padding: 20, backgroundColor: '#ffffff', borderWidth: 1.5, borderColor: '#e3ddc4',
    boxShadow: '0 8px 20px rgba(23,48,31,0.14)',
  },
  button: {
    ...ACTION_BUTTON, alignSelf: 'stretch', height: 56, borderRadius: 16, marginBottom: 4, alignItems: 'center', justifyContent: 'center',
  },
  buttonText: { color: '#17301f', fontSize: 19, fontWeight: '700' },
});
