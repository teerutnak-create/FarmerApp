// หัวจอที่ใช้ทุกหน้า
// - HomeHero: หัวหน้าหลัก ฉากทุ่งนาเต็มความกว้าง ใส่ชื่อ/ช่องค้นหาเป็นลูก
// - FarmHeader: หัวแท็บและหน้าย่อย แถบเรียบ (ใส่ onBack = มีปุ่มกลับทางซ้าย)
import { StyleSheet, View as RNView, useWindowDimensions } from 'react-native';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import { View } from './Primitives';
import { TouchableOpacity } from './Touch';
import { Text } from './Typography';
import { BasketArt, FarmScene, HutArt, RiceStage, WaveEdge, useSkyColor } from './FarmArt';
import { useThemedColor } from './theme';

const ART = {
  rice: <RiceStage stage={4} size={104} />,
  basket: <BasketArt size={104} />,
  hut: <HutArt size={104} />,
};

// จอกว้างให้เห็นทุ่งนากว้างขึ้น (ฉากกว้างสุด 900) แทนการขยายภาพจนดวงอาทิตย์และควายถูกตัด
const SCENE_H = 286;
function heroSceneFor(width) {
  const w = Math.round(Math.min(900, Math.max(430, width * 1.1)));
  return { viewBox: `${Math.max(0, 760 - w)} 92 ${w} ${SCENE_H}`, height: Math.max(260, (width * SCENE_H) / w) };
}

export function HomeHero({ children, art = 'hut' }) {
  const sky = useSkyColor();
  const { width } = useWindowDimensions();
  const scene = heroSceneFor(width);
  return (
    <View style={s.hero}>
      <RNView style={[s.fill, { backgroundColor: sky }]} />
      <View style={[s.heroScene, { height: scene.height }]}><FarmScene viewBox={scene.viewBox} buffalo={width > 900 ? undefined : 416} skyTop={92} moving /></View>
      <View style={s.heroArt}>{ART[art]}</View>
      <View style={s.edge}><WaveEdge /></View>
      {children}
    </View>
  );
}

export default function FarmHeader({ title, subtitle, onBack, backLabel = 'กลับ', right }) {
  const backColor = useThemedColor('#1d6b4e');
  return (
    <View style={s.header}>
      {onBack ? (
        <TouchableOpacity style={s.back} onPress={onBack} accessibilityRole="button" accessibilityLabel={backLabel}>
          <ChevronLeft size={22} color={backColor} strokeWidth={2} />
          <Text style={s.backText}>{backLabel}</Text>
        </TouchableOpacity>
      ) : null}
      <View style={s.texts}>
        <Text style={s.title} numberOfLines={2} accessibilityRole="header">{title}</Text>
        {subtitle ? <Text style={s.subtitle} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

const DEEP = '#0e3b2c';
const s = StyleSheet.create({
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, pointerEvents: 'none' },
  edge: { position: 'absolute', left: 0, right: 0, bottom: -1, pointerEvents: 'none' },

  hero: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 116, overflow: 'hidden' },
  heroScene: { position: 'absolute', left: 0, right: 0, bottom: 0, pointerEvents: 'none' },
  heroArt: { position: 'absolute', right: 18, bottom: 14, pointerEvents: 'none' },

  header: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingHorizontal: 16, paddingVertical: 8,
    backgroundColor: '#ffffff', borderBottomWidth: 1, borderBottomColor: '#e3ddc4',
  },
  texts: { flex: 1, minWidth: 0 },
  title: { fontSize: 20, lineHeight: 30, fontWeight: '700', color: DEEP },
  subtitle: { fontSize: 14, color: '#4d5c54' },
  back: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 48, paddingRight: 4, marginLeft: -6 },
  backText: { fontSize: 16, fontWeight: '600', color: '#1d6b4e' },
});
