// ภาพวาด "ผืนนาแปลงใจ" ที่ใช้ทั้งแอป: ฉากทุ่งนา ต้นข้าวบอกสถานะ ของในคลัง และลายทอ
// สไตล์กระดาษตัด: สีเรียบเป็นชั้นๆ มีขอบกระดาษสีอ่อน ไม่ไล่สีและไม่เรืองแสง
// เบาเครื่อง: เป็นเวกเตอร์นิ่ง มีเพียงดวงอาทิตย์กับเมฆบนหน้าหลักที่ขยับ (ปิดเมื่อตั้งค่าลดการเคลื่อนไหว)
import { memo, useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import { STEMS, cubicPoint, cubicSlope } from '../IntroScene';
import { BRAND, useBrandRole, useThemeMode, useThemedColor } from './theme';

const LIGHT = {
  page: BRAND.farmer.page, sky: '#a9ddf0', cloud: '#ffffff', sun: '#ffc222', halo: '#ffe59a',
  hills: ['#bfe3a0', '#8ccb6b', '#4fa64f'], water: ['#eaf8f5', '#d3eeea'], field: ['#3b8f45', '#17693a'], ink: '#17301f',
  roof: ['#e8a33a', '#c07a22'], wall: ['#c99662', '#94663a'],
};
const DARK = {
  page: '#0d1a14', sky: '#123142', cloud: '#2a5266', sun: '#ffe9a8', halo: '#35586a',
  hills: ['#1f5a3c', '#194b31', '#143d28'], water: ['#4f8f92', '#2d6670'], field: ['#0f3a23', '#0b2b1a'], ink: '#06140c',
  roof: ['#8a6a2a', '#5d4519'], wall: ['#5f4a32', '#3f301f'],
};
// เจ้าหน้าที่ ICS = ทุ่งนายามเช้าโทนฟ้า, กรรมการวิสาหกิจ = ทุ่งรวงทองยามเย็น
const PALETTES = {
  farmer: { light: LIGHT, dark: DARK },
  officer: {
    light: {
      ...LIGHT, page: BRAND.officer.page, sky: '#b9def2',
      hills: ['#a5d3ea', '#74b7db', '#4796c4'], water: ['#eef8fc', '#d2eaf6'], field: ['#2f7fb0', '#175f93'], ink: '#0f2e45',
    },
    dark: {
      ...DARK, page: '#0b1722', sky: '#10293b', cloud: '#28506a', sun: '#ffe9a8', halo: '#2f556e',
      hills: ['#1f5672', '#184860', '#123a50'], water: ['#6ab6d3', '#2a6f91'], field: ['#103a50', '#0b2a3b'], ink: '#050f17',
    },
  },
  committee: {
    light: {
      ...LIGHT, page: BRAND.committee.page, sky: '#f9cdbb', sun: '#ffc222', halo: '#ffe3ac',
      hills: ['#f3b6a8', '#d987a0', '#b45a86'], water: ['#fff3ea', '#fbdcd0'], field: ['#a3457a', '#8e2f63'], ink: '#3e1230',
      roof: ['#b5651d', '#8a4a12'],
    },
    dark: {
      ...DARK, page: '#18130a', sky: '#3a1a30', cloud: '#5f3450', sun: '#ffe9a8', halo: '#6b3c56',
      hills: ['#6d2f53', '#5a2545', '#481c37'], water: ['#a5678a', '#7a4466'], field: ['#3c152d', '#2a0e1f'], ink: '#150610',
    },
  },
};
const usePalette = () => (PALETTES[useBrandRole()] || PALETTES.farmer)[useThemeMode() === 'dark' ? 'dark' : 'light'];
export const useSkyColor = () => usePalette().sky;

// ───── ต้นข้าว 4 ระยะ (ต้นเดียวกับฉากเปิดแอป) ─────
const round = (n) => Math.round(n * 10) / 10;
const EARS = [{ stem: 1, count: 20 }, { stem: 3, count: 15 }, { stem: 5, count: 15 }];
const grainPaths = (size) => {
  const paths = ['', '', ''];
  EARS.forEach(({ stem, count }) => {
    const points = STEMS[stem].p;
    for (let i = 0; i < count; i += 1) {
      const t = 0.16 + (i / (count - 1)) * 0.84;
      const tx = cubicSlope(points, t, 0);
      const ty = cubicSlope(points, t, 1);
      const length = Math.hypot(tx, ty) || 1;
      const side = i % 2 ? 1 : -1;
      const offset = i === count - 1 ? 0 : 8.5;
      const x = cubicPoint(points, t, 0) - (ty / length) * offset * side;
      const y = cubicPoint(points, t, 1) + (tx / length) * offset * side;
      const angle = Math.atan2(ty, tx) - Math.PI / 2 - (side * 24 * Math.PI) / 180;
      const rx = 6.4 * size;
      const ry = 12 * size;
      const dx = -Math.sin(angle) * ry;
      const dy = Math.cos(angle) * ry;
      const turn = round((angle * 180) / Math.PI);
      paths[i % 3] += `M${round(x + dx)} ${round(y + dy)}A${rx} ${ry} ${turn} 1 0 ${round(x - dx)} ${round(y - dy)}A${rx} ${ry} ${turn} 1 0 ${round(x + dx)} ${round(y + dy)}Z`;
    }
  });
  return paths;
};
const GREEN_GRAINS = grainPaths(0.85);
const GOLD_GRAINS = grainPaths(1.1);
const LEAVES = [8, 9, 0, 2, 4, 6, 7, 10];
const WITH_EARS = [8, 9, 0, 2, 4, 1, 3, 5, 6, 7, 10];
const STAGES = {
  1: { stems: [6, 7, 8], width: 2.5, transform: 'translate(195 520) scale(0.62) translate(-195 -520)' },
  2: { stems: LEAVES, width: 2 },
  3: { stems: WITH_EARS, width: 2, grains: GREEN_GRAINS, colors: ['#c6e86a', '#a9d94f', '#8cc63f'] },
  4: { stems: WITH_EARS, width: 2, grains: GOLD_GRAINS, colors: ['#ffd84d', '#f2b01e', '#d9920f'] },
};

function RiceShapes({ stage }) {
  const { stems, width, transform, grains, colors } = STAGES[stage];
  return (
    <G transform={transform}>
      {stems.map((i) => (
        <Path key={i} d={STEMS[i].d} fill="none" stroke={STEMS[i].color} strokeWidth={STEMS[i].width * width} strokeLinecap="round" />
      ))}
      {grains?.map((d, i) => <Path key={colors[i]} d={d} fill={colors[i]} />)}
    </G>
  );
}

export const RiceStage = memo(function RiceStage({ stage, size = 80, faded = false }) {
  return (
    <Svg width={size * 0.91} height={size} viewBox="20 140 350 385" opacity={faded ? 0.28 : 1}>
      <RiceShapes stage={stage} />
    </Svg>
  );
});

// ───── ฉากทุ่งนา ─────
const seedlings = (y, from, to, bend, count, height) =>
  Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1);
    const x = Math.round(from + (to - from) * t);
    const yy = Math.round(y + Math.sin(t * Math.PI) * bend);
    const lean = round(height * 0.4);
    return `M${x} ${yy}l-${lean} -${height}M${x} ${yy}v-${round(height * 1.25)}M${x} ${yy}l${lean} -${height}`;
  }).join('');
const FAR_ROW = seedlings(318, 20, 880, -8, 58, 9);
const NEAR_ROW = seedlings(378, 10, 890, -6, 38, 17);
const STARS = [[60, 40], [130, 156], [210, 130], [300, 170], [352, 124], [400, 150], [470, 144], [640, 130], [700, 156], [760, 118], [830, 144]];
const FIREFLIES = [[240, 300], [330, 326], [420, 310], [498, 320], [610, 302], [660, 318]];

function Hut({ c, transform }) {
  return (
    <G transform={transform}>
      <Path d="M-38 0V-34M-12 0V-34M14 0V-34M40 0V-34" stroke={c.wall[1]} strokeWidth="6" />
      <Path d="M-46-34H48V-40H-46z" fill={c.wall[1]} />
      <Path d="M-40-40V-78H42V-40z" fill={c.wall[0]} />
      <Path d="M8-40V-78H42V-40z" fill={c.wall[1]} opacity="0.55" />
      <Path d="M-28-40V-68H-8V-40z" fill={c.ink} />
      <Path d="M-22-50H-13V-44H-22z" fill={c.sun} opacity="0.8" />
      <Path d="M-58-72L-6-118Q4-122 12-116L62-72Q30-66 0-68T-58-72z" fill={c.roof[0]} />
      <Path d="M4-119Q9-119 12-116L62-72Q40-67 20-68z" fill={c.roof[1]} />
      <Path d="M-40-80H-6M-26-92H0M-14-103H4" stroke={c.roof[1]} strokeWidth="2.5" strokeLinecap="round" />
      <Path d="M50 0L58-38M58 0L66-38M52-10H62M54-20H64M56-30H66" stroke={c.wall[1]} strokeWidth="3.5" />
    </G>
  );
}

function Buffalo({ c, transform }) {
  return (
    <G transform={transform}>
      <Path d="M-40-44Q-20-60 14-53Q30-58 40-48Q56-46 58-34Q58-24 48-23Q40-22 36-30Q32-18 28-16L30 0H21L17-15Q-6-8-22-15L-24 0H-33L-34-18Q-46-26-40-44z" fill={c.ink} />
      <Path d="M-40-40Q-50-28-46-10" stroke={c.ink} strokeWidth="3.5" fill="none" />
      <Path d="M38-48Q30-72 12-72Q24-66 31-47zM44-48Q58-66 74-62Q62-60 52-44z" fill={c.wall[0]} />
      <Circle cx="47" cy="-38" r="2" fill={c.water[0]} />
      <G transform="translate(-12 -56)">
        <Path d="M-8 0Q-8-10 2-10Q8-12 8-20Q10-26 15-23L22-21L15-20Q14-8 7-2Q0 4-8 0z" fill="#ffffff" />
        <Path d="M-1 2V9M4 1V8" stroke={c.roof[0]} strokeWidth="1.6" />
      </G>
    </G>
  );
}

const HILLS = [
  'M0 236Q110 160 230 214T450 196Q560 150 680 206T900 190V460H0z',
  'M0 262Q140 200 300 246T600 232T900 244V460H0z',
  'M0 286Q200 246 420 274T900 262V460H0z',
];
const FULL = { width: '100%', height: '100%', preserveAspectRatio: 'xMidYMid slice' };

// เมฆกระดาษตัด · (x, y) = มุมล่างซ้าย
const cloudPath = (x, y, k) => `M${x} ${y}a${15 * k} ${15 * k} 0 0 1 ${4 * k} ${-28 * k}a${22 * k} ${22 * k} 0 0 1 ${40 * k} ${-8 * k}a${18 * k} ${18 * k} 0 0 1 ${30 * k} ${36 * k}z`;

// ดวงอาทิตย์ขึ้นหลังเนินครั้งแรกที่เปิดหน้าหลัก แล้วเมฆลอยช้าๆ
let sunHasRisen = false;
function useSkyMotion(moving) {
  const [rise] = useState(() => new Animated.Value(moving && !sunHasRisen ? 0 : 1));
  const [drift] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!moving) return undefined;
    let active = true;
    let loop = null;
    const useNativeDriver = Platform.OS !== 'web';
    const firstTime = !sunHasRisen;
    sunHasRisen = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduceMotion) => {
        if (!active) return;
        if (reduceMotion) {
          rise.setValue(1);
          return;
        }
        if (firstTime) Animated.timing(rise, { toValue: 1, duration: 1400, easing: Easing.out(Easing.cubic), useNativeDriver }).start();
        const step = (toValue) => Animated.timing(drift, { toValue, duration: 14000, easing: Easing.inOut(Easing.sin), useNativeDriver });
        loop = Animated.loop(Animated.sequence([step(1), step(0)]));
        loop.start();
      });
    return () => {
      active = false;
      loop?.stop();
      rise.stopAnimation();
      rise.setValue(1);
    };
  }, [moving, rise, drift]);
  return { rise, drift };
}

// viewBox เลือกมุมของทุ่ง · buffalo = ตำแหน่งแนวนอนของควาย (ไม่ใส่ = ไม่มี) · skyTop = ความสูงที่ท้องฟ้าเริ่ม · moving = ดวงอาทิตย์ขึ้นและเมฆลอย (หน้าหลัก)
// วางเป็นพื้นหลังเต็มกล่องแม่
export const FarmScene = memo(function FarmScene({ viewBox = '250 90 430 200', buffalo, skyTop = 0, moving = false, style }) {
  const c = usePalette();
  const dark = useThemeMode() === 'dark';
  const { rise, drift } = useSkyMotion(moving);
  const [sunX, sunY] = skyTop ? [592, skyTop + 90] : [560, 150];
  const layer = [StyleSheet.absoluteFill, style];
  return (
    <>
      <Svg style={layer} {...FULL} viewBox={viewBox}>
        <Rect x="0" y="0" width="900" height="460" fill={c.sky} />
        {dark && STARS.map(([x, y], i) => <Circle key={x} cx={x} cy={y} r={1.2 + (i % 3) * 0.7} fill={c.sun} />)}
      </Svg>
      <Animated.View style={[layer, { transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [90, 0] }) }] }]}>
        <Svg {...FULL} viewBox={viewBox}>
          <Circle cx={sunX} cy={sunY} r="52" fill={c.halo} />
          <Circle cx={sunX} cy={sunY} r="40" fill={c.sun} />
        </Svg>
      </Animated.View>
      <Animated.View style={[layer, { transform: [{ translateX: drift.interpolate({ inputRange: [0, 1], outputRange: [-10, 14] }) }] }]}>
        <Svg {...FULL} viewBox={viewBox}>
          <Path d={`${cloudPath(664, skyTop + 92, 0.9)}${cloudPath(170, skyTop + 70, 1)}`} fill={c.cloud} opacity="0.85" />
        </Svg>
      </Animated.View>
      <Svg style={layer} {...FULL} viewBox={viewBox}>
        {HILLS.map((d, i) => <Path key={d} d={d} fill={c.hills[i]} stroke={c.water[0]} strokeOpacity={dark ? 0.15 : 0.6} strokeWidth="2" />)}
        <Path d="M0 306Q230 268 470 296T900 282V326Q640 316 420 336T0 336z" fill={c.water[0]} />
        <Path d={FAR_ROW} stroke={c.field[0]} strokeWidth="2.2" fill="none" />
        <Path d="M0 334Q240 322 470 338T900 322V340Q640 332 430 352T0 350z" fill={c.field[0]} />
        <Path d="M0 350Q250 338 450 354T900 338V396Q620 380 400 404T0 398z" fill={c.water[1]} />
        <Path d={NEAR_ROW} stroke={c.field[1]} strokeWidth="3" fill="none" />
        {buffalo && <Buffalo c={c} transform={`translate(${buffalo} 340) scale(0.92)`} />}
        <Path d="M0 394Q230 378 450 402T900 384V460H0z" fill={c.field[1]} />
        {dark && FIREFLIES.map(([x, y], i) => <Circle key={x} cx={x} cy={y} r={2 + (i % 2)} fill={c.sun} />)}
      </Svg>
    </>
  );
});

// ขอบล่างของหัวจอเป็นคลื่น ต่อเนื่องกับหัวจอหน้าหลัก
export function WaveEdge({ height = 30 }) {
  const c = usePalette();
  return (
    <Svg width="100%" height={height} viewBox="0 0 390 52" preserveAspectRatio="none">
      <Path d="M0 52V34C60 44 110 50 180 24C250 0 330 46 390 12V52z" fill={c.page} />
    </Svg>
  );
}

export const HutArt = memo(function HutArt({ size = 112 }) {
  const c = usePalette();
  return (
    <Svg width={size} height={size * 0.92} viewBox="-70 -124 145 130">
      <Hut c={c} />
    </Svg>
  );
});

const BASKET_GRAINS = [[48, 38], [62, 28], [76, 22], [70, 40], [88, 34], [56, 44], [100, 42], [84, 44], [40, 45], [110, 46]];
export const BasketArt = memo(function BasketArt({ size = 120 }) {
  return (
    <Svg width={size} height={size * 0.86} viewBox="0 0 150 128">
      <Ellipse cx="76" cy="121" rx="56" ry="6" fill="#000000" opacity="0.18" />
      <Path d="M22 48Q74-12 128 48z" fill="#f2b01e" />
      <Path d="M80 18Q108 24 128 48H88z" fill="#d9920f" />
      {BASKET_GRAINS.map(([x, y], i) => (
        <Ellipse key={x} cx={x} cy={y} rx="3.2" ry="6" fill="#ffd84d" transform={`rotate(${i * 37} ${x} ${y})`} />
      ))}
      <Path d="M18 48H132L112 114Q75 126 38 114z" fill="#c99662" />
      <Path d="M98 48H132L112 114Q104 118 94 119z" fill="#94663a" />
      <Path d="M24 66H126M29 82H121M34 98H116" stroke="#94663a" strokeWidth="4" />
      <Path d="M44 50L54 116M62 50L67 119M82 50V120M102 50L95 118" stroke="#e8bb80" strokeWidth="4" opacity="0.75" />
      <Path d="M14 44H136Q140 52 134 56H16Q10 52 14 44z" fill="#e8bb80" />
    </Svg>
  );
});

// แถบลายทอ
const WEAVE = Array.from({ length: 60 }, (_, i) => {
  const x = i * 32;
  return `M${x + 16} 1l7 7-7 7-7-7zM${x + 16} 5l-3 3 3 3 3-3zM${x} 4l4 4-4 4-4-4z`;
}).join('');
export const WeaveBand = memo(function WeaveBand({ color = '#36d695', height = 14 }) {
  const fill = useThemedColor(color, 'line');
  return (
    <Svg width="100%" height={height} viewBox="0 0 1920 16" preserveAspectRatio="xMidYMid slice">
      <Path d={WEAVE} fill={fill} fillRule="evenodd" />
    </Svg>
  );
});

// ───── ของในคลัง: รูปตามหมวด สีต่างกันตามชื่อสินค้า ─────
const SEED_SACKS = [['#fff3d1', '#f2ae2e'], ['#f3e0ef', '#8a4b86'], ['#ffe5dc', '#c65a3a']];
const SOIL_SACKS = [['#ffffff', '#1d6b4e', '#bff3d9'], ['#d3a570', '#76502b', '#f8ecc9'], ['#dfe9ee', '#5f8ea6', '#ffffff']];
// กระปุกชีวภัณฑ์: [ฝา, เนื้อ, จุด] แยกสีตามชนิดเชื้อให้จำได้
const BIO_JARS = [
  [/ไรโซเบียม/, ['#c65a3a', '#f0a58a', '#7a2f1b']],
  [/บิวเวอ/, ['#2a6f91', '#f4f1e4', '#8fa3ad']],
  [/หัวเชื้อ|ปุ๋ยหมัก/, ['#76502b', '#c99662', '#4d3218']],
  [/./, ['#1d6b4e', '#36d695', '#0e3b2c']],
];
const pickBy = (list, name) => list[[...String(name || '')].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % list.length];

function Sack({ body, band, badge, children }) {
  return (
    <>
      <Path d="M22 20Q50 12 78 20Q84 52 82 88Q50 96 18 88Q16 52 22 20z" fill={body} />
      <Path d="M66 17L78 20Q84 52 82 88L68 91Q74 52 66 17z" fill="#000000" opacity="0.12" />
      <Path d="M26 28Q22 54 25 84" stroke="#ffffff" strokeWidth="4" opacity="0.55" fill="none" strokeLinecap="round" />
      <Path d="M22 20Q50 12 78 20L79 28Q50 20 21 28z" fill={band} />
      <Path d="M24 24l5 3 5-4 5 3 5-4 5 3 5-3 5 4 5-3 5 4 5-2" stroke="#ffffff" strokeWidth="1.6" fill="none" opacity="0.8" />
      <Circle cx="49" cy="56" r="22" fill={badge} />
      {children}
    </>
  );
}

function ProductShapes({ item }) {
  if (item.category === 'เมล็ดพันธุ์') {
    const [body, band] = pickBy(SEED_SACKS, item.name);
    return (
      <Sack body={body} band={band} badge="#fffaf0">
        <G transform="translate(29 33) scale(0.114) translate(-20 -140)"><RiceShapes stage={4} /></G>
      </Sack>
    );
  }
  if (item.category === 'ปุ๋ย') {
    const [body, band, badge] = pickBy(SOIL_SACKS, item.name);
    return (
      <Sack body={body} band={band} badge={badge}>
        <Path d="M50 71Q50 60 51 52" stroke="#1d6b4e" strokeWidth="3" fill="none" />
        <Path d="M51 58Q38 58 34 44Q48 44 51 58zM51 54Q53 40 67 39Q66 53 51 54z" fill="#1d6b4e" />
      </Sack>
    );
  }
  if (item.category === 'สารชีวภัณฑ์') {
    if (/ลิตร|มล|ซีซี|ขวด/.test(item.unit || '')) {
      return (
        <>
          <Path d="M41 10H59V22H41z" fill="#e8a33a" />
          <Path d="M36 22H64Q78 30 78 46V84Q78 92 70 92H30Q22 92 22 84V46Q22 30 36 22z" fill="#7fd0ea" />
          <Path d="M62 22H64Q78 30 78 46V84Q78 92 70 92H64z" fill="#2a6f91" />
          <Path d="M29 44Q29 34 37 28" stroke="#ffffff" strokeWidth="4" fill="none" opacity="0.6" strokeLinecap="round" />
          <Path d="M27 50H73V80H27z" fill="#ffffff" />
          <Path d="M50 53Q62 66 50 77Q38 66 50 53z" fill="#2a6f91" />
        </>
      );
    }
    const [lid, fillColor, dot] = BIO_JARS.find(([re]) => re.test(item.name || ' '))?.[1] || BIO_JARS[3][1];
    return (
      <>
        <Path d="M30 14H70V28H30z" fill={lid} />
        <Path d="M27 28H73Q80 34 80 42V84Q80 92 72 92H28Q20 92 20 84V42Q20 34 27 28z" fill="#e6fff0" />
        <Path d="M20 58Q50 48 80 58V84Q80 92 72 92H28Q20 92 20 84z" fill={fillColor} />
        <Path d="M66 28H73Q80 34 80 42V84Q80 92 72 92H66z" fill="#000000" opacity="0.12" />
        <Path d="M28 40V80" stroke="#ffffff" strokeWidth="4" opacity="0.7" strokeLinecap="round" />
        <Circle cx="42" cy="66" r="4" fill={dot} /><Circle cx="56" cy="73" r="5" fill={dot} /><Circle cx="58" cy="60" r="3" fill={dot} />
      </>
    );
  }
  if (item.category === 'อุปกรณ์') {
    return (
      <>
        <Path d="M46 8h8v52h-8z" fill="#c99662" />
        <Path d="M32 54H68V72Q60 90 50 93Q40 90 32 72z" fill="#a9bdb3" />
        <Path d="M52 54H68V72Q60 90 50 93z" fill="#7d9488" />
      </>
    );
  }
  return (
    <>
      <Path d="M16 38l34-14 34 14-34 14z" fill="#e8bb80" />
      <Path d="M16 38v36l34 17V52z" fill="#c99662" />
      <Path d="M84 38v36L50 91V52z" fill="#94663a" />
    </>
  );
}

export const ProductArt = memo(function ProductArt({ item, size = 104, faded = false }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" opacity={faded ? 0.4 : 1}>
      <Ellipse cx="52" cy="92" rx="38" ry="5" fill="#000000" opacity="0.18" />
      <ProductShapes item={item} />
    </Svg>
  );
});
