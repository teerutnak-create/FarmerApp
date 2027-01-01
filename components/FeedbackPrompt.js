// ถามความพึงพอใจเมื่อออกจากฟังก์ชัน ไม่เกินวันละครั้งต่อฟังก์ชันต่อผู้ใช้
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Modal, StyleSheet, Text as EmojiText, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../supabase';
import { Text, TextInput } from './ui/Typography';

const FACES = ['😡', '😕', '😐', '🙂', '😍'];
const TABS = ['network', 'notifications', 'news', 'settings', 'chat', 'supply', 'roles'];
const NAMES = {
  form: 'บันทึกประจำวัน', plot: 'ข้อมูลแปลง', yield: 'ผลผลิต', history: 'ประวัติการบันทึก', gapRisk: 'เสี่ยง GAP',
  withdrawals: 'เบิกสินค้า', supply: 'เบิกสินค้า', roles: 'จัดการบทบาท', assistant: 'ผู้ช่วย AI', chat: 'แชต AI',
  network: 'เครือข่าย', notifications: 'แจ้งเตือน', news: 'ราคา/ข่าว', settings: 'บัญชีและตั้งค่า',
  farmers: 'รายชื่อเกษตรกร', map: 'แผนที่', audit: 'ตรวจแปลง', farmer_history: 'ประวัติเกษตรกร',
};

const ReportContext = createContext(() => {});

// feature = ฟังก์ชันที่เปิดอยู่ · null = หน้าหลัก · undefined = พัก (เช่น ระหว่างสอนใช้)
export function useFeedbackFeature(feature) {
  const report = useContext(ReportContext);
  useEffect(() => { report(feature); }, [feature, report]);
}

export function withFeedback(Screen, role) {
  return function ScreenWithFeedback(props) {
    const userId = props.user?.id || 'guest';
    const last = useRef(null);
    const [asking, setAsking] = useState(null);
    const [rating, setRating] = useState(0);
    const [comment, setComment] = useState('');

    const report = useCallback(async (feature) => {
      const previous = last.current;
      last.current = feature || null;
      const left = previous && (feature === null || (TABS.includes(previous) && TABS.includes(feature)));
      if (!left || previous === feature) return;
      try {
        const key = `feedback_asked_${userId}`;
        const asked = JSON.parse((await AsyncStorage.getItem(key)) || '{}');
        const today = new Date().toDateString();
        if (asked[previous] === today) return;
        await AsyncStorage.setItem(key, JSON.stringify({ ...asked, [previous]: today }));
        setRating(0);
        setComment('');
        setAsking(previous);
      } catch (error) {
        console.warn('Feedback prompt skipped:', error);
      }
    }, [userId]);

    const send = (value, text = '') => {
      setAsking(null);
      // ส่งไม่สำเร็จไม่ขวางการใช้งาน
      supabase.from('app_feedback')
        .insert({ role, feature: asking, rating: value, comment: text.trim() || null })
        .then(({ error }) => { if (error) console.warn('Feedback not saved:', error.message); });
    };

    return (
      <ReportContext.Provider value={report}>
        <Screen {...props} />
        <Modal visible={Boolean(asking)} transparent animationType="fade" onRequestClose={() => setAsking(null)}>
          <View style={s.overlay}>
            <View style={s.card}>
              <Text style={s.title}>พอใจ “{NAMES[asking] || asking}” แค่ไหน</Text>
              <View style={s.faces}>
                {FACES.map((face, index) => (
                  <TouchableOpacity
                    key={face}
                    style={[s.face, rating === index + 1 && s.faceOn]}
                    onPress={() => (index === 4 ? send(5) : setRating(index + 1))}
                    accessibilityRole="button"
                    accessibilityLabel={`ให้ ${index + 1} คะแนน`}
                  >
                    <EmojiText style={s.emoji}>{face}</EmojiText>
                  </TouchableOpacity>
                ))}
              </View>
              {rating > 0 && (
                <>
                  <TextInput style={s.input} value={comment} onChangeText={setComment} multiline maxLength={500} placeholder="อยากให้พัฒนาอะไร (ไม่บังคับ)" placeholderTextColor="#9ca3af" />
                  <TouchableOpacity style={s.send} onPress={() => send(rating, comment)} accessibilityRole="button">
                    <Text style={s.sendText}>ส่ง</Text>
                  </TouchableOpacity>
                </>
              )}
              <TouchableOpacity style={s.close} onPress={() => setAsking(null)} accessibilityRole="button">
                <Text style={s.closeText}>✕ ปิด</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </ReportContext.Provider>
    );
  };
}

const s = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 20 },
  card: { backgroundColor: '#ffffff', borderRadius: 18, padding: 18, width: '100%', maxWidth: 420, alignSelf: 'center' },
  title: { fontSize: 18, fontWeight: '800', color: '#1f2937', textAlign: 'center' },
  faces: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 },
  face: { padding: 2, borderRadius: 12, borderWidth: 2, borderColor: 'transparent' },
  faceOn: { borderColor: '#1f8a4c', backgroundColor: '#e8f5e9' },
  emoji: { fontSize: 28, lineHeight: 36 },
  input: { borderWidth: 1, borderColor: '#d1d5db', borderRadius: 12, padding: 12, minHeight: 80, marginTop: 14, fontSize: 15, color: '#1f2937', textAlignVertical: 'top' },
  send: { backgroundColor: '#1f8a4c', borderRadius: 999, paddingVertical: 12, alignItems: 'center', marginTop: 10 },
  sendText: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
  close: { alignItems: 'center', paddingVertical: 10, marginTop: 6 },
  closeText: { color: '#6b7280', fontSize: 15 },
});
