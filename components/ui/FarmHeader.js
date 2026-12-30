// หัวจอ "ผืนนาแปลงใจ" ที่ใช้ทุกหน้า: ฉากทุ่งนา ขอบล่างเป็นคลื่น สีเปลี่ยนตามบทบาทและธีมมืดเอง
// - HomeHero: หัวหน้าหลัก ใส่คำทักทาย/ช่องค้นหาเป็นลูก
// - FarmHeader: หัวแท็บและหน้าย่อย (ใส่ onBack = มีปุ่มกลับ และหัวเตี้ยลง)
import { StyleSheet, View as RNView, useWindowDimensions } from 'react-native';
import { View } from './Primitives';
import { TouchableOpacity } from './Touch';
import { Text } from './Typography';
import { BasketArt, FarmScene, HutArt, RiceStage, WaveEdge, useSkyColor } from './FarmArt';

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
      <View style={[s.heroScene, { height: scene.height }]}><FarmScene viewBox={scene.viewBox} buffalo={width > 900 ? undefined : 416} skyTop={92} /></View>
      <View style={s.heroArt}>{ART[art]}</View>
      <View style={s.edge}><WaveEdge /></View>
      {children}
    </View>
  );
}

export default function FarmHeader({ title, subtitle, onBack, backLabel = 'กลับ', right, art }) {
  return (
    <View style={[s.header, onBack && s.headerSub, onBack && subtitle && s.headerSubTall]}>
      <View style={s.fill}><FarmScene viewBox={onBack ? '20 170 430 200' : '420 165 430 200'} /></View>
      {art && !right ? <View style={s.art}>{ART[art]}</View> : null}
      <View style={s.edge}><WaveEdge height={onBack ? 20 : 26} /></View>
      <View style={s.row}>
        {onBack ? (
          <TouchableOpacity style={s.back} onPress={onBack} accessibilityRole="button" accessibilityLabel={backLabel}>
            <Text style={s.backText}>‹ {backLabel}</Text>
          </TouchableOpacity>
        ) : null}
        <View style={[s.texts, art && !right && s.textsWithArt]}>
          <Text style={onBack ? s.titleSub : s.title} numberOfLines={2} accessibilityRole="header">{title}</Text>
          {subtitle ? <Text style={s.subtitle} numberOfLines={1}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
    </View>
  );
}

const DEEP = '#0e3b2c';
const s = StyleSheet.create({
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, pointerEvents: 'none' },
  edge: { position: 'absolute', left: 0, right: 0, bottom: -1, pointerEvents: 'none' },
  art: { position: 'absolute', right: 14, bottom: 12, pointerEvents: 'none' },

  hero: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 116, overflow: 'hidden' },
  heroScene: { position: 'absolute', left: 0, right: 0, bottom: 0, pointerEvents: 'none' },
  heroArt: { position: 'absolute', right: 18, bottom: 14, pointerEvents: 'none' },

  header: { minHeight: 132, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 44, overflow: 'hidden' },
  headerSub: { minHeight: 0, paddingTop: 12, paddingBottom: 30, paddingHorizontal: 14 },
  headerSubTall: { paddingBottom: 38 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  texts: { flex: 1, minWidth: 0 },
  textsWithArt: { paddingRight: 104 },
  title: { fontSize: 26, lineHeight: 35, fontWeight: '700', color: DEEP },
  titleSub: { fontSize: 19, lineHeight: 27, fontWeight: '700', color: DEEP },
  subtitle: { fontSize: 15, fontWeight: '600', color: DEEP },
  back: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 999, backgroundColor: '#ffffff' },
  backText: { fontSize: 16, fontWeight: '700', color: DEEP },
});
