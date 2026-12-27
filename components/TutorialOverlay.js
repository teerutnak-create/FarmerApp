// หน้าสอนใช้แบบกดตาม: ทำหน้าจอมืด เหลือช่องสว่างตรงปุ่มที่ต้องกด
// rect = ตำแหน่งปุ่มบนจอ { x, y, width, height } (จาก measureInWindow) · ไม่มี rect = การ์ดอธิบายพร้อมปุ่ม "ต่อไป"
import React from 'react';
import { Modal, StyleSheet, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { Text } from './ui/Typography';

const PAD = 6; // ระยะขอบรอบปุ่ม

export default function TutorialOverlay({ visible, title, text, rect, index, total, nextLabel = 'ต่อไป', onPressTarget, onNext, onSkip }) {
  const screen = useWindowDimensions();
  if (!visible) return null;

  const hole = rect && {
    left: Math.max(rect.x - PAD, 0),
    top: Math.max(rect.y - PAD, 0),
    width: rect.width + PAD * 2,
    height: rect.height + PAD * 2,
  };
  // ปุ่มอยู่ครึ่งบน = การ์ดอยู่ใต้ปุ่ม · ครึ่งล่าง = การ์ดอยู่เหนือปุ่ม
  const cardPosition = !hole ? { bottom: 24 }
    : hole.top + hole.height / 2 < screen.height / 2 ? { top: hole.top + hole.height + 12 }
    : { bottom: screen.height - hole.top + 12 };

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onSkip}>
      {hole ? (
        <>
          <View style={[s.dim, { left: 0, right: 0, top: 0, height: hole.top }]} />
          <View style={[s.dim, { left: 0, right: 0, top: hole.top + hole.height, bottom: 0 }]} />
          <View style={[s.dim, { left: 0, width: hole.left, top: hole.top, height: hole.height }]} />
          <View style={[s.dim, { left: hole.left + hole.width, right: 0, top: hole.top, height: hole.height }]} />
          <TouchableOpacity style={[s.hole, hole]} onPress={onPressTarget} accessibilityRole="button" accessibilityLabel={title} />
        </>
      ) : (
        <View style={[StyleSheet.absoluteFill, s.lightDim]} />
      )}

      <View style={[s.card, cardPosition]}>
        <Text style={s.count}>ขั้นที่ {index + 1} จาก {total}</Text>
        <Text style={s.title}>{title}</Text>
        <Text style={s.text}>{text}</Text>
        {hole ? <Text style={s.tap}>👉 กดตรงช่องสว่างเพื่อไปต่อ</Text> : null}
        <View style={s.actions}>
          <TouchableOpacity style={s.skip} onPress={onSkip} accessibilityRole="button">
            <Text style={s.skipText}>ข้ามการสอน</Text>
          </TouchableOpacity>
          {!hole && (
            <TouchableOpacity style={s.next} onPress={onNext} accessibilityRole="button">
              <Text style={s.nextText}>{nextLabel}</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  dim: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.75)' },
  lightDim: { backgroundColor: 'rgba(0,0,0,0.25)' },
  hole: { position: 'absolute', borderWidth: 3, borderColor: '#ffd54f', borderRadius: 16 },
  card: { position: 'absolute', alignSelf: 'center', width: '90%', maxWidth: 420, backgroundColor: '#ffffff', borderRadius: 18, padding: 16 },
  count: { fontSize: 13, color: '#6b7280' },
  title: { fontSize: 19, fontWeight: '800', color: '#15693a', marginTop: 2 },
  text: { fontSize: 16, color: '#1f2937', marginTop: 6 },
  tap: { fontSize: 14, fontWeight: '700', color: '#b45309', marginTop: 8 },
  actions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 },
  skip: { paddingVertical: 8 },
  skipText: { fontSize: 14, color: '#6b7280' },
  next: { backgroundColor: '#1f8a4c', paddingVertical: 10, paddingHorizontal: 24, borderRadius: 999 },
  nextText: { fontSize: 16, fontWeight: '700', color: '#ffffff' },
});
