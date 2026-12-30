// คำขอเข้าร่วมกลุ่มจากบัญชีใหม่ที่ยังไม่มีกลุ่ม
// เกษตรกร: เลือกกลุ่มในพื้นที่ → ส่งคำขอ → รอเจ้าหน้าที่ติดต่อกลับ
// เจ้าหน้าที่: เห็นคำขอ → รับเรื่อง (เปิดใบสมัคร 5 ขั้น ผูกกับบัญชีเดิม) หรือไม่รับคำขอ
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { View } from '../ui/Primitives';
import { TouchableOpacity } from '../ui/Touch';
import { Text, TextInput } from '../ui/Typography';
import { findGroup, groupsNear } from '../../data/groups';
import { cancelJoinRequest, declineJoinRequest, sendJoinRequest } from '../../services/farmerNetworkService';
import { formatThaiDay } from './MembershipViews';

const CROP_OPTIONS = ['ข้าวหอมมะลิ 105', 'ถั่วเหลือง'];
const REQUEST_STATUS = {
  pending: { label: 'ส่งคำขอแล้ว · รอเจ้าหน้าที่ติดต่อกลับ', bg: '#fff7ed', fg: '#9a3412' },
  accepted: { label: 'เจ้าหน้าที่รับเรื่องแล้ว · เปิดใบสมัครให้แล้ว', bg: '#effaf2', fg: '#166534' },
  declined: { label: 'ยังไม่รับคำขอ', bg: '#fef2f2', fg: '#991b1b' },
};

const areaText = (r) => `${r.village ? `${r.village} ` : ''}ต.${r.subdistrict}${r.district ? ` อ.${r.district}` : ''} จ.${r.province}`;

// ฟอร์มสั้น ๆ สำหรับเกษตรกร (ไม่ใช่ใบสมัคร ไม่ต้องแนบเอกสาร)
export function JoinRequestForm({ state, user, run, onCancel }) {
  const [form, setForm] = useState({ phone: user?.phone || '', village: '', subdistrict: '', district: '', province: '', rai: '', crops: [], note: '', groupId: '' });
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const groups = groupsNear(form);
  const field = (key, label, placeholder, props = {}) => (
    <View style={r.field}>
      <Text style={r.label}>{label}</Text>
      <TextInput style={r.input} value={form[key]} onChangeText={(text) => set(key, text)} placeholder={placeholder} placeholderTextColor="#90a4ae" {...props} />
    </View>
  );
  return (
    <View style={r.card}>
      <Text style={r.title}>🤝 ส่งคำขอเข้าร่วมกลุ่มวิสาหกิจชุมชน</Text>
      <Text style={r.note}>คำขอนี้ส่งถึงเจ้าหน้าที่ของกลุ่ม เจ้าหน้าที่จะติดต่อกลับเพื่อรับใบสมัครและนัดตรวจเอกสาร · ยังไม่ใช่การสมัครสมาชิก</Text>
      {field('phone', 'เบอร์โทรให้เจ้าหน้าที่ติดต่อกลับ *', '08X-XXX-XXXX', { keyboardType: 'phone-pad' })}
      {field('village', 'หมู่บ้าน', 'เช่น บ้านหนองบัว')}
      <View style={r.row}>
        <View style={r.flex1}>{field('subdistrict', 'ตำบล *', 'ตำบล')}</View>
        <View style={r.flex1}>{field('district', 'อำเภอ', 'อำเภอ')}</View>
        <View style={r.flex1}>{field('province', 'จังหวัด *', 'จังหวัด')}</View>
      </View>
      {field('rai', 'พื้นที่ปลูกโดยประมาณ (ไร่)', 'เช่น 10', { keyboardType: 'numeric' })}
      <Text style={r.label}>พืชที่ปลูก</Text>
      <View style={r.chipRow}>
        {CROP_OPTIONS.map((crop) => {
          const on = form.crops.includes(crop);
          return (
            <TouchableOpacity key={crop} style={[r.chip, on && r.chipOn]} onPress={() => set('crops', on ? form.crops.filter((c) => c !== crop) : [...form.crops, crop])}>
              <Text style={[r.chipText, on && r.chipTextOn]}>{on ? '✓ ' : ''}{crop}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <Text style={r.label}>เลือกกลุ่มในพื้นที่ของคุณ *</Text>
      {groups.map((group) => (
        <TouchableOpacity key={group.id} style={[r.group, form.groupId === group.id && r.groupOn]} onPress={() => set('groupId', group.id)}>
          <Text style={r.groupName}>{form.groupId === group.id ? '◉' : '○'} {group.name}</Text>
          <Text style={r.groupSub}>🏠 {group.hq} · {group.matchLabel}</Text>
        </TouchableOpacity>
      ))}
      {field('note', 'ข้อความถึงเจ้าหน้าที่ (ถ้ามี)', 'เช่น สะดวกให้โทรช่วงเย็น')}
      <View style={r.btnRow}>
        <TouchableOpacity style={r.primaryBtn} onPress={() => run(() => sendJoinRequest(state, user, form))}>
          <Text style={r.primaryText}>📨 ส่งคำขอเข้าร่วมกลุ่ม</Text>
        </TouchableOpacity>
        {onCancel && <TouchableOpacity style={r.ghostBtn} onPress={onCancel}><Text style={r.ghostText}>ยกเลิก</Text></TouchableOpacity>}
      </View>
    </View>
  );
}

// สถานะคำขอของเกษตรกรเอง
export function JoinRequestStatus({ req, state, user, run }) {
  const info = REQUEST_STATUS[req.status] || REQUEST_STATUS.pending;
  return (
    <View style={r.card}>
      <Text style={r.title}>🤝 คำขอเข้าร่วม{findGroup(req.groupId)?.name || 'กลุ่ม'}</Text>
      <View style={[r.badge, { backgroundColor: info.bg }]}><Text style={[r.badgeText, { color: info.fg }]}>{info.label}</Text></View>
      <Text style={r.sub}>ส่งเมื่อ {formatThaiDay(req.createdAt)} · 📍 {areaText(req)} · โทร {req.phone}</Text>
      {req.status === 'pending' && <Text style={r.note}>เจ้าหน้าที่จะโทรติดต่อกลับเพื่อรับใบสมัคร เตรียมสำเนาบัตรประชาชนและเอกสารสิทธิ์ที่ดิน (หรือสัญญาเช่า) ไว้ได้เลย</Text>}
      {req.status === 'declined' && <Text style={r.note}>เหตุผล: {req.reason} · {req.decidedBy}</Text>}
      {req.status === 'pending' && (
        <TouchableOpacity style={[r.ghostBtn, { marginTop: 6 }]} onPress={() => run(() => cancelJoinRequest(state, user, req.id))}>
          <Text style={r.ghostText}>ยกเลิกคำขอ</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

// กล่องคำขอฝั่งเจ้าหน้าที่
export function JoinRequestInbox({ state, user, run, onAccept }) {
  const [declineId, setDeclineId] = useState(null);
  const [reason, setReason] = useState('');
  const pending = (state.joinRequests || []).filter((req) => req.status === 'pending');
  if (!pending.length) return null;
  return (
    <View style={r.inbox}>
      <Text style={r.title}>📥 คำขอเข้าร่วมกลุ่มจากบัญชีในแอป ({pending.length})</Text>
      <Text style={r.note}>ติดต่อกลับผู้ขอ แล้วกด «รับเรื่อง» เพื่อเปิดใบสมัคร 5 ขั้น (ผูกกับบัญชีเดิมของผู้ขอ ไม่ต้องสร้างบัญชีใหม่)</Text>
      {pending.map((req) => (
        <View key={req.id} style={r.reqItem}>
          <Text style={r.groupName}>{req.name}</Text>
          <Text style={r.sub}>📞 {req.phone} · 📍 {areaText(req)}</Text>
          <Text style={r.sub}>🌾 {(req.crops || []).join(' · ') || 'ไม่ระบุพืช'}{req.rai ? ` · ${req.rai} ไร่` : ''} · ส่งเมื่อ {formatThaiDay(req.createdAt)}</Text>
          {req.note ? <Text style={r.sub}>💬 {req.note}</Text> : null}
          {declineId === req.id ? (
            <>
              <TextInput style={r.input} value={reason} onChangeText={setReason} placeholder="เหตุผลที่ยังไม่รับคำขอ" placeholderTextColor="#90a4ae" />
              <View style={r.btnRow}>
                <TouchableOpacity style={r.dangerBtn} onPress={async () => { if (await run(() => declineJoinRequest(state, user, req.id, reason))) { setDeclineId(null); setReason(''); } }}>
                  <Text style={r.primaryText}>ยืนยันไม่รับคำขอ</Text>
                </TouchableOpacity>
                <TouchableOpacity style={r.ghostBtn} onPress={() => setDeclineId(null)}><Text style={r.ghostText}>กลับ</Text></TouchableOpacity>
              </View>
            </>
          ) : (
            <View style={r.btnRow}>
              <TouchableOpacity style={r.primaryBtn} onPress={() => onAccept(req)}>
                <Text style={r.primaryText}>📝 รับเรื่อง · เปิดใบสมัคร</Text>
              </TouchableOpacity>
              <TouchableOpacity style={r.ghostBtn} onPress={() => setDeclineId(req.id)}><Text style={r.ghostText}>✗ ไม่รับคำขอ</Text></TouchableOpacity>
            </View>
          )}
        </View>
      ))}
    </View>
  );
}

// แปลงคำขอเป็นข้อมูลตั้งต้นของใบสมัคร
export const requestToPrefill = (req) => ({
  name: req.name,
  phone: req.phone,
  dob: req.dob,
  village: req.village,
  place: { subdistrict: req.subdistrict, district: req.district, province: req.province },
  rai: req.rai,
  crops: req.crops,
});

const r = StyleSheet.create({
  card: { backgroundColor: '#ffffff', borderRadius: 20, padding: 14, gap: 8, borderWidth: 1.5, borderColor: '#e3ebe4' },
  inbox: { backgroundColor: '#f5f9ff', borderRadius: 20, padding: 14, gap: 8, borderWidth: 1.5, borderColor: '#cfe0f5' },
  title: { fontSize: 17, fontWeight: '800', color: '#1d2a22' },
  note: { fontSize: 13, color: '#5b6b61', lineHeight: 19 },
  sub: { fontSize: 13, color: '#475569', lineHeight: 19 },
  field: { gap: 4 },
  label: { fontSize: 13, fontWeight: '700', color: '#1d2a22' },
  input: { borderWidth: 1.5, borderColor: '#e3ebe4', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: '#1d2a22', backgroundColor: '#ffffff' },
  row: { flexDirection: 'row', gap: 6 },
  flex1: { flex: 1, minWidth: 0 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 20, borderWidth: 1.5, borderColor: '#e3ebe4', backgroundColor: '#ffffff', paddingHorizontal: 12, paddingVertical: 7 },
  chipOn: { backgroundColor: '#1f8a4c', borderColor: '#1f8a4c' },
  chipText: { fontSize: 14, fontWeight: '700', color: '#1d2a22' },
  chipTextOn: { color: '#ffffff' },
  group: { borderRadius: 14, borderWidth: 1.5, borderColor: '#e3ebe4', padding: 10, gap: 2 },
  groupOn: { borderColor: '#1f8a4c', backgroundColor: '#effaf2' },
  groupName: { fontSize: 15, fontWeight: '800', color: '#1d2a22' },
  groupSub: { fontSize: 12, color: '#5b6b61' },
  badge: { alignSelf: 'flex-start', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { fontSize: 13, fontWeight: '800' },
  reqItem: { backgroundColor: '#ffffff', borderRadius: 14, padding: 10, gap: 4, borderWidth: 1, borderColor: '#e3ebe4' },
  btnRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 },
  primaryBtn: { backgroundColor: '#1f8a4c', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 },
  dangerBtn: { backgroundColor: '#b91c1c', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 },
  primaryText: { color: '#ffffff', fontWeight: '800', fontSize: 14 },
  ghostBtn: { borderRadius: 14, borderWidth: 1.5, borderColor: '#e3ebe4', paddingHorizontal: 14, paddingVertical: 10 },
  ghostText: { color: '#475569', fontWeight: '700', fontSize: 14 },
});
