// 🧪 ปุ่มเมนูทดสอบ (เฉพาะแอปต้นแบบ) · รีเซตบัญชีเกษตรกรของตัวเองให้เหมือนเพิ่งสมัคร
import React, { useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet } from 'react-native';
import { View } from './ui/Primitives';
import { TouchableOpacity } from './ui/Touch';
import { Text } from './ui/Typography';
import { resetMyTestAccount } from '../services/testResetService';

const ACTIONS = [
  {
    key: 'all',
    icon: '♻️',
    title: 'รีเซตทั้งหมด (เหมือนเพิ่งสมัคร)',
    desc: 'ออกจากกลุ่ม · ลบประวัติเบิก ยอดค้าง · ลบบันทึกแปลงทั้งหมด',
    options: { membership: true, supply: true, logs: true },
    danger: true,
  },
  {
    key: 'membership',
    icon: '🚪',
    title: 'ออกจากกลุ่มวิสาหกิจ',
    desc: 'ไม่เป็นสมาชิก ใบสมัคร/คำขอเข้าร่วมหายด้วย · ประวัติเบิกและยอดค้างถูกลบด้วย',
    options: { membership: true },
  },
  {
    key: 'supply',
    icon: '🧾',
    title: 'ล้างประวัติเบิกสินค้า',
    desc: 'ลบคำขอ สลิป ยอดค้าง · คืนของเข้าคลัง · ยังเป็นสมาชิกเหมือนเดิม',
    options: { supply: true },
  },
  {
    key: 'logs',
    icon: '📝',
    title: 'ลบบันทึกแปลงทั้งหมด',
    desc: 'ลบบันทึกประจำวัน รูปแปลง ผลผลิต ฯลฯ ของบัญชีนี้',
    options: { logs: true },
  },
];

// ยังไม่เป็นสมาชิก: ไม่พูดถึงระบบเบิก และไม่มีรายการที่ใช้ได้เฉพาะสมาชิก
const NON_MEMBER_DESC = {
  all: 'ลบใบสมัคร/คำขอเข้าร่วม · ลบบันทึกแปลงทั้งหมด',
  logs: ACTIONS.find((a) => a.key === 'logs').desc,
};
const actionsFor = (member) => (member
  ? ACTIONS
  : ACTIONS.filter((a) => NON_MEMBER_DESC[a.key]).map((a) => ({ ...a, desc: NON_MEMBER_DESC[a.key] })));

const summary = (r) => {
  const parts = [];
  if (r.withdrawals) parts.push(`ลบรายการเบิก ${r.withdrawals} รายการ`);
  if (r.logs) parts.push(`ลบบันทึก ${r.logs} รายการ`);
  if (r.membership) parts.push('ออกจากสมาชิกแล้ว');
  return parts.length ? parts.join(' · ') : 'เรียบร้อย (ไม่มีข้อมูลให้ลบ)';
};

export default function TestCheatButton({ user, supplyMember = false, onDone }) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  const close = () => {
    if (busy) return;
    setOpen(false);
    setPicked(null);
    setMessage(null);
  };

  const run = async () => {
    if (!picked) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await resetMyTestAccount(user, picked.options);
      setMessage({ ok: true, text: `✅ ${picked.title}: ${summary(result)}` });
      setPicked(null);
      if (onDone) await onDone(picked.options);
    } catch (error) {
      setMessage({ ok: false, text: `❌ ${error.message || 'รีเซตไม่สำเร็จ'}` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <View pointerEvents="box-none" style={st.position}>
        <TouchableOpacity style={st.fab} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel="เมนูทดสอบ">
          <Text style={st.fabText}>🧪 ทดสอบ</Text>
        </TouchableOpacity>
      </View>

      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <View style={st.overlay}>
          <View style={st.card}>
            <Text style={st.title}>🧪 เมนูทดสอบ</Text>
            <Text style={st.sub}>สำหรับทดสอบแอปต้นแบบเท่านั้น · ลบแล้วกู้คืนไม่ได้ · ชื่อ เบอร์ และรหัสผ่านยังเหมือนเดิม</Text>

            {picked ? (
              <View style={st.confirmBox}>
                <Text style={st.confirmTitle}>{picked.icon} ยืนยัน “{picked.title}” ?</Text>
                <Text style={st.confirmDesc}>{picked.desc}</Text>
                <View style={st.row}>
                  <TouchableOpacity style={[st.btn, st.btnGhost]} onPress={() => setPicked(null)} disabled={busy}>
                    <Text style={st.btnGhostText}>ไม่ใช่</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[st.btn, st.btnDanger]} onPress={run} disabled={busy} accessibilityLabel="ยืนยันรีเซต">
                    {busy ? <ActivityIndicator color="#fff" /> : <Text style={st.btnDangerText}>ยืนยันรีเซต</Text>}
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              actionsFor(supplyMember).map((a) => (
                <TouchableOpacity key={a.key} style={[st.item, a.danger && st.itemDanger]} onPress={() => { setMessage(null); setPicked(a); }}>
                  <Text style={st.itemIcon}>{a.icon}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[st.itemTitle, a.danger && { color: '#b91c1c' }]}>{a.title}</Text>
                    <Text style={st.itemDesc}>{a.desc}</Text>
                  </View>
                </TouchableOpacity>
              ))
            )}

            {message && (
              <Text style={[st.msg, { color: message.ok ? '#166534' : '#b91c1c' }]}>{message.text}</Text>
            )}

            <TouchableOpacity style={st.closeBtn} onPress={close} disabled={busy}>
              <Text style={st.closeText}>ปิด</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </>
  );
}

const st = StyleSheet.create({
  position: { position: 'absolute', left: 16, bottom: 96, zIndex: 999, elevation: 9 },
  fab: {
    backgroundColor: '#fef3c7', borderColor: '#f59e0b', borderWidth: 1.5, borderRadius: 999,
    paddingHorizontal: 12, paddingVertical: 8,
  },
  fabText: { fontSize: 13, fontWeight: '700', color: '#92400e' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 },
  card: { backgroundColor: '#fff', borderRadius: 18, padding: 18, maxWidth: 480, width: '100%', alignSelf: 'center' },
  title: { fontSize: 18, fontWeight: '800', color: '#1f2937' },
  sub: { fontSize: 12.5, color: '#92400e', marginTop: 4, marginBottom: 12 },
  item: {
    flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12,
    borderWidth: 1, borderColor: '#e5e7eb', marginBottom: 8,
  },
  itemDanger: { borderColor: '#fca5a5', backgroundColor: '#fef2f2' },
  itemIcon: { fontSize: 22 },
  itemTitle: { fontSize: 15, fontWeight: '700', color: '#1f2937' },
  itemDesc: { fontSize: 12, color: '#6b7280', marginTop: 2 },
  confirmBox: { padding: 12, borderRadius: 12, backgroundColor: '#fef2f2', borderWidth: 1, borderColor: '#fca5a5' },
  confirmTitle: { fontSize: 15, fontWeight: '800', color: '#991b1b' },
  confirmDesc: { fontSize: 12.5, color: '#7f1d1d', marginTop: 4 },
  row: { flexDirection: 'row', gap: 10, marginTop: 12 },
  btn: { flex: 1, paddingVertical: 11, borderRadius: 10, alignItems: 'center' },
  btnGhost: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#d1d5db' },
  btnGhostText: { fontWeight: '700', color: '#374151' },
  btnDanger: { backgroundColor: '#dc2626' },
  btnDangerText: { fontWeight: '800', color: '#fff' },
  msg: { fontSize: 13, marginTop: 10, fontWeight: '600' },
  closeBtn: { marginTop: 12, alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 8 },
  closeText: { color: '#6b7280', fontWeight: '700' },
});
