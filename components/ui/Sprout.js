// ภาพประกอบต้นกล้าแบบเวกเตอร์ (ใช้บนแบนเนอร์ ไม่ต้องโหลดรูป)
import Svg, { Ellipse, Path } from 'react-native-svg';

export default function Sprout({ size = 96, leaf = '#ffffff', soil = 'rgba(255,255,255,0.35)', opacity = 0.95 }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" opacity={opacity}>
      <Ellipse cx="50" cy="88" rx="34" ry="8" fill={soil} />
      <Path d="M50 88 C50 70 50 58 51 44" stroke={leaf} strokeWidth="5" strokeLinecap="round" fill="none" />
      <Path d="M51 50 C34 50 20 40 16 22 C34 22 48 32 51 50 Z" fill={leaf} />
      <Path d="M51 44 C56 26 70 14 88 14 C86 34 70 46 51 44 Z" fill={leaf} />
    </Svg>
  );
}
