// ฉากอินโทร "จากเมล็ดสู่รวงทอง" ของหน้าล็อกอิน (ธีมเขียวมิ้นต์ #54FFB1 และฟ้า #94E4FF)
// - RicePlant: ต้นข้าวที่งอกตามเวลา (วินาที)
// - SceneBackground: พื้นหลังมิ้นต์อ่อน แสง ดาว และหิ่งห้อย
// - IntroTitle / GlowCard / ShineButton: ชื่อแอป การ์ดฟอร์ม และปุ่ม
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { TouchableOpacity } from './ui/Touch';
import { FONT, Text } from './ui/Typography';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';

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
  { p: [[195, 520], [192, 420], [186, 300], [205, 212]], color: '#1d6b4e', width: 5, dur: 1.7, delay: 1.5 },
  { p: [[205, 212], [228, 150], [268, 160], [296, 238]], color: '#b8860b', width: 2.4, dur: 1.1, delay: 2.7 },
  { p: [[190, 520], [182, 430], [154, 342], [126, 288]], color: '#2f8a5f', width: 4.2, dur: 1.5, delay: 1.8 },
  { p: [[126, 288], [98, 236], [66, 246], [46, 316]], color: '#b8860b', width: 2.2, dur: 1, delay: 2.9 },
  { p: [[200, 520], [210, 440], [234, 376], [264, 328]], color: '#2f8a5f', width: 4.2, dur: 1.5, delay: 1.95 },
  { p: [[264, 328], [294, 282], [330, 292], [348, 358]], color: '#b8860b', width: 2.2, dur: 1, delay: 3.05 },
  { p: [[194, 516], [170, 440], [120, 408], [44, 418]], color: '#36d695', width: 8, dur: 1.2, delay: 1.65 },
  { p: [[197, 516], [226, 450], [284, 420], [360, 432]], color: '#54e6a3', width: 8, dur: 1.2, delay: 1.8 },
  { p: [[193, 518], [178, 420], [150, 380], [100, 360]], color: '#1d6b4e', width: 6, dur: 1.2, delay: 2.1 },
  { p: [[197, 518], [204, 416], [240, 352], [300, 262]], color: '#1d6b4e', width: 4, dur: 1.4, delay: 2.2 },
  { p: [[192, 520], [176, 480], [136, 466], [80, 478]], color: '#36d695', width: 6, dur: 1, delay: 2 },
].map((stem) => ({ ...stem, ...toCurve(stem.p) }));

const ROOTS = [
  [[195, 522], [176, 545], [140, 540], [108, 566]],
  [[195, 522], [214, 548], [250, 542], [288, 562]],
  [[195, 522], [190, 552], [168, 566], [164, 596]],
  [[195, 522], [202, 550], [224, 566], [222, 598]],
  [[150, 543], [132, 560], [130, 578], [112, 590]],
  [[246, 544], [262, 564], [276, 568], [280, 590]],
].map((points, i) => ({ ...toCurve(points), delay: 1.3 + i * 0.12 }));

const GRAIN_COLORS = ['#f9c933', '#eaa915', '#cf8a0a'];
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

const BURST = Array.from({ length: 30 }, (_, i) => ({
  angle: ((i * 12 + (i % 3) * 3) * Math.PI) / 180,
  width: 14 + (i % 4) * 9,
  dur: 0.9 + (i % 5) * 0.18,
  color: i % 3 === 0 ? '#1d6b4e' : '#36d695',
}));

const RAYS = Array.from({ length: 20 }, (_, i) => {
  const point = (degrees) => {
    const angle = (degrees * Math.PI) / 180;
    return `${(195 + Math.cos(angle) * 280).toFixed(1)} ${(250 + Math.sin(angle) * 280).toFixed(1)}`;
  };
  return `M195 250 L${point(i * 18)} L${point(i * 18 + 5)} Z`;
});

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
    const timer = setTimeout(() => loop.start(), delay);
    return () => {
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
  const spin = useLoop(40000);
  const sway = useLoop(5500);

  const size = { width: BOX.w * scale, height: BOX.h * scale };
  const viewBox = `${BOX.x} ${BOX.y} ${BOX.w} ${BOX.h}`;
  const origin = (x, y) => `${(x - BOX.x) * scale}px ${(y - BOX.y) * scale}px`;

  const halo = easeOut(progress(time, 3, 1.4));
  const rays = easeOut(progress(time, 3.2, 1.6));
  const rings = easeOut(progress(time, 3.4, 1.2));
  const ground = easeOut(progress(time, 1.2, 0.8));

  const comet = progress(time, 0.15, 1.1);
  const cometRest = 1 - comet * comet;
  const cometX = 195 + 190 * cometRest;
  const cometY = 520 - 620 * cometRest;

  const flash = progress(time, 1.15, 1);
  const flashOpacity = flash < 0.18 ? flash / 0.18 : 1 - (flash - 0.18) / 0.82;
  const flashRadius = 150 * (flash < 0.18 ? 0.1 + (0.9 * flash) / 0.18 : 1 + (0.4 * (flash - 0.18)) / 0.82);

  return (
    <View style={size}>
      {/* รัศมี ลำแสง และวงแหวน */}
      <Svg {...size} viewBox={viewBox} style={styles.layer}>
        <Defs>
          <RadialGradient id="introHalo" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor="#54ffb1" stopOpacity="0.75" />
            <Stop offset="1" stopColor="#54ffb1" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx="195" cy="250" r={150 * (0.2 + 0.8 * halo)} fill="url(#introHalo)" opacity={halo} />
      </Svg>
      <Animated.View
        style={[
          styles.layer,
          {
            transformOrigin: origin(195, 250),
            transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }],
          },
        ]}
      >
        <Svg {...size} viewBox={viewBox}>
          <Defs>
            <RadialGradient id="introRay" cx="195" cy="250" r="280" gradientUnits="userSpaceOnUse">
              <Stop offset="0.15" stopColor="#ffffff" stopOpacity="0.9" />
              <Stop offset="1" stopColor="#ffffff" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <G opacity={rays}>
            {RAYS.map((d) => (
              <Path key={d} d={d} fill="url(#introRay)" />
            ))}
          </G>
          <G opacity={rings} fill="none">
            <Circle cx="195" cy="250" r="165" stroke="#1d6b4e" strokeOpacity="0.45" strokeWidth="1.5" strokeDasharray="2 10" />
            <Circle cx="195" cy="250" r="150" stroke="#36d695" strokeOpacity="0.5" strokeWidth="1" strokeDasharray="60 18" />
            <Circle cx="195" cy="85" r="6" fill="#1d6b4e" />
            <Circle cx="195" cy="415" r="4" fill="#94e4ff" />
          </G>
        </Svg>
      </Animated.View>

      {/* ราก */}
      <Svg {...size} viewBox={viewBox} style={styles.layer}>
        {ROOTS.map((root) => {
          const drawn = easeOut(progress(time, root.delay, 1.3));
          return drawn > 0 ? (
            <Path
              key={root.d}
              d={root.d}
              fill="none"
              stroke="#1d6b4e"
              strokeWidth="1.6"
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
                <Line x1="0" y1="-9" x2="0" y2="-17" stroke="#a97c12" strokeWidth="0.8" />
              </G>
            );
          })}
        </Svg>
      </Animated.View>

      {/* เมล็ดพันธุ์พุ่งลงมา แสงวาบ และคลื่นกระแทก */}
      <Svg {...size} viewBox={viewBox} style={styles.layer}>
        <Defs>
          <RadialGradient id="introFlash" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor="#f6fffa" stopOpacity="1" />
            <Stop offset="0.35" stopColor="#54ffb1" stopOpacity="0.75" />
            <Stop offset="1" stopColor="#54ffb1" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="introGround" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor="#54ffb1" stopOpacity="0.85" />
            <Stop offset="1" stopColor="#54ffb1" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Ellipse cx="195" cy="523" rx={100 * ground} ry={15 * ground} fill="url(#introGround)" />
        {[
          { start: 1.2, dur: 1.3, color: '#1d6b4e', width: 2.5 },
          { start: 1.4, dur: 1.6, color: '#36d695', width: 2 },
          { start: 1.65, dur: 2, color: '#94e4ff', width: 1.5 },
        ].map((ring) => {
          const p = progress(time, ring.start, ring.dur);
          const grow = 0.05 + 5.95 * easeOut(p);
          return p > 0 && p < 1 ? (
            <Ellipse
              key={ring.start}
              cx="195"
              cy="520"
              rx={50 * grow}
              ry={20 * grow}
              fill="none"
              stroke={ring.color}
              strokeWidth={ring.width}
              opacity={1 - p}
            />
          ) : null;
        })}
        {BURST.map((spark) => {
          const p = progress(time, 1.2, spark.dur);
          if (p <= 0 || p >= 1) return null;
          const head = 190 * easeOut(p);
          const tail = Math.max(0, head - spark.width * (1 - p * 0.8));
          return (
            <Line
              key={spark.angle}
              x1={195 + Math.cos(spark.angle) * tail}
              y1={520 + Math.sin(spark.angle) * tail}
              x2={195 + Math.cos(spark.angle) * head}
              y2={520 + Math.sin(spark.angle) * head}
              stroke={spark.color}
              strokeWidth="3"
              strokeLinecap="round"
              opacity={1 - p}
            />
          );
        })}
        {comet > 0 && comet < 1 && (
          <G>
            {[150, 100, 55].map((trail) => (
              <Line
                key={trail}
                x1={cometX}
                y1={cometY}
                x2={cometX + trail * 0.29}
                y2={cometY - trail * 0.96}
                stroke="#36d695"
                strokeWidth="6"
                strokeLinecap="round"
                opacity={0.35}
              />
            ))}
            <Circle cx={cometX} cy={cometY} r="20" fill="#54ffb1" opacity={0.5} />
            <Circle cx={cometX} cy={cometY} r="8" fill="#0e3b2c" />
          </G>
        )}
        {flash > 0 && flash < 1 && (
          <Circle cx="195" cy="520" r={flashRadius} fill="url(#introFlash)" opacity={flashOpacity} />
        )}
      </Svg>
    </View>
  );
}

const STARS = Array.from({ length: Platform.OS === 'web' ? 44 : 22 }, (_, i) => ({
  left: `${(i * 97) % 98}%`,
  top: `${(i * 163) % 96}%`,
  size: 2 + (i % 3),
  duration: 2000 + (i % 4) * 700,
  delay: (i % 11) * 300,
}));

const FIREFLIES = Array.from({ length: Platform.OS === 'web' ? 22 : 12 }, (_, i) => ({
  left: `${4 + ((i * 71) % 90)}%`,
  top: `${52 + ((i * 47) % 40)}%`,
  size: 4 + (i % 3) * 1.5,
  duration: 5000 + (i % 5) * 1100,
  delay: (i % 11) * 450,
}));

function Star({ left, top, size, duration, delay }) {
  const value = useLoop(duration, delay);
  return (
    <Animated.View
      style={[
        styles.star,
        {
          left,
          top,
          width: size,
          height: size,
          opacity: value.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.15, 1, 0.15] }),
        },
      ]}
    />
  );
}

function Firefly({ left, top, size, duration, delay }) {
  const value = useLoop(duration, delay);
  return (
    <Animated.View
      style={[
        styles.firefly,
        {
          left,
          top,
          width: size,
          height: size,
          opacity: value.interpolate({ inputRange: [0, 0.15, 0.8, 1], outputRange: [0, 1, 0.6, 0] }),
          transform: [
            { translateY: value.interpolate({ inputRange: [0, 1], outputRange: [0, -340] }) },
            { translateX: value.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 18, -14] }) },
          ],
        },
      ]}
    />
  );
}

function Aurora({ color, id, duration, style }) {
  const value = useLoop(duration);
  return (
    <Animated.View
      style={[
        styles.aurora,
        style,
        {
          transform: [
            { translateX: value.interpolate({ inputRange: [0, 0.5, 1], outputRange: [-40, 50, -40] }) },
            { translateY: value.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 26, 0] }) },
          ],
        },
      ]}
    >
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color} stopOpacity="0.85" />
            <Stop offset="1" stopColor={color} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Ellipse cx="50%" cy="50%" rx="50%" ry="50%" fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}

export function SceneBackground({ finished }) {
  return (
    <View style={styles.background}>
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id="introSky" cx="50%" cy="45%" rx="110%" ry="75%">
            <Stop offset="0" stopColor="#f6fffa" />
            <Stop offset="0.52" stopColor="#d2f3e2" />
            <Stop offset="1" stopColor="#a8f0cc" />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#introSky)" />
      </Svg>
      <Aurora id="introAuroraWhite" color="#ffffff" duration={9000} style={{ left: -80, top: 40 }} />
      <Aurora id="introAuroraGold" color="#94e4ff" duration={12000} style={{ right: -90, top: 130 }} />
      {STARS.map((star, i) => (
        <Star key={i} {...star} />
      ))}
      {FIREFLIES.map((fly, i) => (
        // หิ่งห้อยเริ่มลอยหลังต้นข้าวโตแล้ว
        <Firefly key={i} {...fly} delay={fly.delay + (finished ? 0 : 3000)} />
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

// การ์ดที่มีขอบแสงหมุนรอบ
export function GlowCard({ children }) {
  const spin = useLoop(6000);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const side = Math.ceil(Math.hypot(size.width, size.height));

  return (
    <View
      style={styles.cardFrame}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setSize({ width, height });
      }}
    >
      {side > 0 && (
        <Animated.View
          style={{
            position: 'absolute',
            width: side,
            height: side,
            left: (size.width - side) / 2,
            top: (size.height - side) / 2,
            transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }],
          }}
        >
          <Svg width={side} height={side}>
            <Defs>
              <LinearGradient id="introBorder" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#54ffb1" />
                <Stop offset="0.5" stopColor="#ffffff" />
                <Stop offset="1" stopColor="#94e4ff" />
              </LinearGradient>
            </Defs>
            <Rect width={side} height={side} fill="url(#introBorder)" />
          </Svg>
        </Animated.View>
      )}
      <View style={styles.cardBody}>{children}</View>
    </View>
  );
}

// ปุ่มหลักที่มีแสงกวาดผ่าน
export function ShineButton({ label, onPress }) {
  const sweep = useLoop(3500);
  return (
    <TouchableOpacity style={styles.button} onPress={onPress} accessibilityRole="button" activeOpacity={0.85}>
      <Animated.View
        style={[
          styles.shine,
          {
            transform: [
              { translateX: sweep.interpolate({ inputRange: [0, 0.6, 0.85, 1], outputRange: [-120, -120, 440, 440] }) },
              { skewX: '-20deg' },
            ],
          },
        ]}
      />
      <Text style={styles.buttonText}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', top: 0, left: 0 },
  background: { ...FILL, overflow: 'hidden', pointerEvents: 'none' },
  star: { position: 'absolute', borderRadius: 4, backgroundColor: '#ffffff', boxShadow: '0 0 8px 2px #ffffff' },
  firefly: {
    position: 'absolute',
    borderRadius: 6,
    backgroundColor: '#eafff5',
    boxShadow: '0 0 12px 3px rgba(54,214,149,0.75)',
  },
  aurora: { position: 'absolute', width: 420, height: 160 },

  titleBlock: { alignItems: 'center', alignSelf: 'stretch' },
  titleRow: { flexDirection: 'row', gap: 3 },
  title: { fontFamily: FONT.bold, fontSize: 52, lineHeight: 70, fontWeight: 'normal', color: '#0e3b2c' },
  titleAccent: {
    color: '#0e3b2c',
    backgroundColor: '#54ffb1',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderBottomRightRadius: 26,
    borderBottomLeftRadius: 10,
    overflow: 'hidden',
    paddingHorizontal: 12,
  },
  subtitle: { fontSize: 14, fontWeight: '500', color: '#0e3b2c', textAlign: 'center' },
  steps: { flexDirection: 'row', alignSelf: 'stretch', marginTop: 14, marginBottom: 14 },
  stepLine: {
    position: 'absolute',
    top: 9,
    left: '12.5%',
    right: '12.5%',
    height: 2,
    backgroundColor: '#1d6b4e',
    transformOrigin: 'left',
  },
  step: { flex: 1, alignItems: 'center', gap: 6 },
  stepDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 3,
    borderColor: '#1d6b4e',
    backgroundColor: '#ffffff',
    boxShadow: '0 0 14px #ffffff',
  },
  stepLabel: { fontSize: 13, fontWeight: '600', color: '#0e3b2c' },

  cardFrame: {
    alignSelf: 'stretch',
    padding: 2,
    borderRadius: 30,
    overflow: 'hidden',
    boxShadow: '0 20px 50px rgba(14,59,44,0.2)',
  },
  cardBody: { borderRadius: 28, padding: 20, backgroundColor: '#ffffff' },

  button: {
    alignSelf: 'stretch',
    height: 56,
    borderRadius: 28,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0e3b2c',
    boxShadow: '0 8px 24px rgba(14,59,44,0.35)',
  },
  shine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: 60,
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  buttonText: { color: '#54ffb1', fontSize: 19, fontWeight: '700' },
});
