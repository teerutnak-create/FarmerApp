// หัวจอของแท็บย่อย (เครือข่าย แจ้งเตือน ราคา/ข่าว บัญชี ฯลฯ) ตามดีไซน์:
// แถบสีธีม ขอบล่างโค้ง ชื่อแท็บตัวใหญ่ และบรรทัดรอง
// ใต้หน้าของเจ้าหน้าที่ สีจะเปลี่ยนเป็นโทนฟ้าเองผ่านธีมของแอป
import { StyleSheet } from 'react-native';
import { View } from './Primitives';
import { Text } from './Typography';
import { useThemeMode } from './theme';

export default function TabHeader({ title, subtitle, right }) {
  const dark = useThemeMode() === 'dark';
  return (
    <View style={[styles.wrap, dark && styles.wrapDark]}>
      <View style={styles.texts}>
        <Text style={styles.title} numberOfLines={1} accessibilityRole="header">{title}</Text>
        {subtitle ? <Text style={styles.sub} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#54ffb1',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 22,
    borderBottomLeftRadius: 36,
    borderBottomRightRadius: 36,
    marginBottom: 8,
  },
  wrapDark: { backgroundColor: '#0e3b2c', borderBottomWidth: 2, borderBottomColor: '#36d695' },
  texts: { flex: 1, minWidth: 0 },
  title: { fontSize: 24, fontWeight: '700', color: '#0e3b2c' },
  sub: { fontSize: 13, color: '#0e3b2c', marginTop: 2 },
});
