// ประวัติการถามโรคจากรูปของผู้ใช้คนนี้ · เก็บในเครื่องนี้เท่านั้น 15 รายการล่าสุด
import React, { useEffect, useState } from 'react';
import { Image, Modal, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Text } from './ui/Typography';

const keyFor = (userId) => `ai_photo_history_${userId || 'guest'}`;
const load = async (userId) => JSON.parse((await AsyncStorage.getItem(keyFor(userId))) || '[]');

export async function savePhotoHistory(userId, entry) {
  try {
    const list = [{ id: String(Date.now()), time: new Date().toISOString(), ...entry }, ...(await load(userId))];
    await AsyncStorage.setItem(keyFor(userId), JSON.stringify(list.slice(0, 15)));
  } catch (error) {
    console.warn('Photo history save failed:', error);
  }
}

export default function PhotoHistoryModal({ visible, userId, onClose }) {
  const [items, setItems] = useState([]);
  const [openId, setOpenId] = useState(null);

  useEffect(() => {
    if (!visible) return;
    setOpenId(null);
    load(userId).then(setItems).catch(() => setItems([]));
  }, [visible, userId]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.overlay}>
        <View style={s.card}>
          <Text style={s.title}>📚 ประวัติสแกนโรคพืช</Text>
          <Text style={s.note}>เก็บในเครื่องนี้ 15 รายการล่าสุด · แตะรายการเพื่ออ่านคำตอบและดูรูปใหญ่</Text>
          <ScrollView style={s.list}>
            {!items.length && <Text style={s.note}>ยังไม่มีประวัติ</Text>}
            {items.map((item) => {
              const open = openId === item.id;
              return (
                <TouchableOpacity key={item.id} style={s.item} onPress={() => setOpenId(open ? null : item.id)}>
                  <Image source={{ uri: item.image }} style={open ? s.big : s.thumb} resizeMode={open ? 'contain' : 'cover'} />
                  <View style={open ? null : s.flex}>
                    <Text style={s.date}>{new Date(item.time).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}</Text>
                    <Text style={s.question}>{item.question}</Text>
                    <Text style={s.answer} numberOfLines={open ? undefined : 2}>{item.answer}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          <TouchableOpacity style={s.close} onPress={onClose} accessibilityRole="button">
            <Text style={s.closeText}>ปิด</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 16 },
  card: { backgroundColor: '#ffffff', borderRadius: 18, padding: 16, maxHeight: '90%', width: '100%', maxWidth: 520, alignSelf: 'center' },
  title: { fontSize: 18, fontWeight: '800', color: '#1f2937' },
  note: { fontSize: 13, color: '#6b7280', marginTop: 4 },
  list: { flexGrow: 0, flexShrink: 1, marginVertical: 10 },
  item: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#e5e7eb' },
  flex: { flex: 1 },
  thumb: { width: 64, height: 64, borderRadius: 10, backgroundColor: '#f3f4f6' },
  big: { width: '100%', height: 260, borderRadius: 10, backgroundColor: '#f3f4f6' },
  date: { fontSize: 12, color: '#6b7280' },
  question: { fontSize: 14, fontWeight: '700', color: '#1f2937' },
  answer: { fontSize: 14, color: '#374151', marginTop: 2 },
  close: { alignSelf: 'flex-end', backgroundColor: '#e5e7eb', borderRadius: 999, paddingVertical: 10, paddingHorizontal: 24 },
  closeText: { fontSize: 15, fontWeight: '700', color: '#1f2937' },
});
