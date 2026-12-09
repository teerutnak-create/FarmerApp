import React from 'react';
import { StyleSheet } from 'react-native';
import { View } from './Primitives';
import { TouchableOpacity } from './Touch';
import { Text } from './Typography';

// รายการผลค้นหาแบบเรียบง่าย: แสดงใต้ช่องค้นหา ไม่เปลี่ยนลอจิกของหน้า
export function filterSearchItems(items, query) {
  const q = (query || '').trim().toLowerCase();
  if (!q) return [];
  return items.filter((it) => `${it.label} ${it.keywords || ''}`.toLowerCase().includes(q));
}

export default function SearchResults({ query, items, onPick, accent = '#1f8a4c' }) {
  const results = filterSearchItems(items, query);
  if (!(query || '').trim()) return null;
  return (
    <View style={s.panel}>
      {results.length === 0 ? (
        <Text style={s.empty}>ไม่พบ “{query.trim()}” ลองคำอื่น เช่น บันทึก ราคา แปลง</Text>
      ) : (
        results.slice(0, 7).map((it) => (
          <TouchableOpacity
            key={it.key}
            style={s.row}
            onPress={() => {
              onPick && onPick();
              it.onPress();
            }}
          >
            <Text style={s.icon}>{it.icon}</Text>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.label} numberOfLines={1}>{it.label}</Text>
              {it.hint ? <Text style={s.hint} numberOfLines={1}>{it.hint}</Text> : null}
            </View>
            <Text style={[s.go, { color: accent }]}>›</Text>
          </TouchableOpacity>
        ))
      )}
    </View>
  );
}

const s = StyleSheet.create({
  panel: {
    marginHorizontal: 14,
    marginBottom: 6,
    backgroundColor: '#ffffff',
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: '#e2ddd0',
    paddingVertical: 4,
    boxShadow: '0 6px 18px rgba(29, 42, 34, 0.10)',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
  icon: { fontSize: 20 },
  label: { fontSize: 14, fontWeight: '700', color: '#1d2a22' },
  hint: { fontSize: 11, color: '#4d5a52', marginTop: 1 },
  go: { fontSize: 22, fontWeight: '700' },
  empty: { padding: 14, fontSize: 13, color: '#4d5a52' },
});
