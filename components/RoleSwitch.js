// ปุ่มสลับบทบาทของคนที่ควบ ICS + กรรมการวิสาหกิจ (คนที่มีบทบาทเดียวจะไม่เห็น)
import React from 'react';
import { StyleSheet } from 'react-native';
import { View } from './ui/Primitives';
import { TouchableOpacity } from './ui/Touch';
import { Text } from './ui/Typography';

const OPTIONS = [
  { key: 'officer', label: 'เจ้าหน้าที่ ICS' },
  { key: 'committee', label: 'กรรมการวิสาหกิจ' },
];

export default function RoleSwitch({ view, onChange, badge = 0, style }) {
  return (
    <View style={[st.wrap, style]} accessibilityRole="tablist">
      {OPTIONS.map((o) => {
        const on = view === o.key;
        const count = o.key === 'committee' && !on ? badge : 0;
        return (
          <TouchableOpacity
            key={o.key}
            style={[st.item, on && st.itemOn]}
            onPress={() => { if (!on) onChange(o.key); }}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`สลับเป็นบทบาท${o.label}`}
          >
            <Text style={[st.text, on && st.textOn]} numberOfLines={1}>{o.label}</Text>
            {count > 0 && <View style={st.badge}><Text style={st.badgeText}>{count}</Text></View>}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { flexDirection: 'row', backgroundColor: '#ffffff', borderRadius: 999, padding: 4, gap: 4 },
  item: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', minHeight: 44, borderRadius: 999, paddingHorizontal: 8 },
  itemOn: { backgroundColor: '#0e3b2c' },
  text: { fontSize: 14, fontWeight: '700', color: '#0e3b2c' },
  textOn: { color: '#ffffff' },
  badge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: '#b91c1c', alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#ffffff', fontSize: 12, fontWeight: '700' },
});
